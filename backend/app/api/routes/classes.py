"""Unified class lists, holistic student tracking, audit telemetry, and safe CSV export."""

import csv
from datetime import date
import io
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse

from app.api.deps import require_teacher_or_admin, verify_course_ownership
from app.core.config import get_settings
from app.core.rate_limit import get_client_identifier, limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.academic import (
    AuditLogEntry,
    AuditTelemetryResponse,
    CourseSummary,
    CreateInterventionRequest,
    EnrolledStudentResponse,
    EnrollStudentRequest,
    InterventionRecord,
    SecurityPostureTelemetry,
    UnifiedClassOverviewResponse,
)
from app.services.intervention_service import compute_holistic_student_metrics

router = APIRouter(prefix="/classes", tags=["Unified Class & Holistic Tracking"])


def _escape_csv_formula(value: Any) -> str:
    """Mitigate OWASP CSV Formula Injection by neutralizing leading trigger characters."""
    text = str(value if value is not None else "")
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


@router.get("", response_model=list[CourseSummary])
@limiter.limit("60/minute")
def list_courses(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> list[CourseSummary]:
    """List courses taught by the authenticated faculty member."""
    courses = repo.list_courses_for_teacher(current_user["id"], current_user["role"])
    summaries: list[CourseSummary] = []
    for c in courses:
        students = repo.list_students_by_course(c["id"])
        summaries.append(
            CourseSummary(
                id=c["id"],
                code=c["code"],
                title=c["title"],
                semester=c["semester"],
                schedule=c["schedule"],
                student_count=len(students),
            )
        )
    return summaries


@router.get("/audit-logs", response_model=AuditTelemetryResponse)
@limiter.limit("60/minute")
def get_audit_telemetry(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> AuditTelemetryResponse:
    """Return live institutional security telemetry and chronological audit trail."""
    settings = get_settings()
    raw_logs = repo.list_audit_logs(limit=120)
    if current_user["role"] != "admin":
        user_email = current_user["email"].lower()
        raw_logs = [
            entry
            for entry in raw_logs
            if entry.get("actor_email", "").lower() in (user_email, "system-security@chitkara.edu.in")
        ]

    posture = SecurityPostureTelemetry(
        cookie_policy=f"HttpOnly=True; Secure={settings.COOKIE_SECURE}; SameSite={settings.COOKIE_SAMESITE.capitalize()}",
        password_hashing="Argon2id (pwdlib memory-hard)",
        jwt_algorithm=f"{settings.JWT_ALGORITHM} (iss/aud/jti verified + refresh rotation)",
        rate_limit_auth="slowapi active (/login: 5/min, /register: 3/min, /refresh: 15/min)",
        input_sanitizer="Pydantic v2 strict + Rust nh3 HTML stripping",
        cors_mode=f"Explicit allowlist ({len(settings.ALLOWED_ORIGINS)} origin(s), credentials=True)",
        csp_policy="default-src 'self'; frame-ancestors 'none'; X-Frame-Options: DENY",
        rls_enforcement="PostgreSQL Row Level Security enabled across 10 tables",
    )

    return AuditTelemetryResponse(
        posture=posture,
        events=[AuditLogEntry(**entry) for entry in raw_logs],
    )


@router.get("/{course_id}/overview", response_model=UnifiedClassOverviewResponse)
@limiter.limit("60/minute")
def get_unified_class_overview(
    request: Request,
    response: Response,
    course_id: str,
    session_date: date | None = Query(default=None),
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> UnifiedClassOverviewResponse:
    """Return single-screen unified LMS + SIS + Attendance + Holistic Risk overview."""
    course = verify_course_ownership(repo, course_id, current_user)
    target_date_str = (session_date or date.today()).isoformat()

    students = repo.list_students_by_course(course_id)
    attendance = repo.list_attendance_by_course(course_id)
    assessments = repo.list_assessments_by_course(course_id)
    submissions = repo.list_submissions_for_course(course_id)
    raw_interventions = repo.list_interventions_by_course(course_id)

    holistic_students = compute_holistic_student_metrics(
        students=students,
        attendance_records=attendance,
        assessments=assessments,
        submissions=submissions,
        target_date=target_date_str,
    )

    student_name_map = {s["id"]: s["full_name"] for s in students}
    interventions = [
        InterventionRecord(
            id=item["id"],
            course_id=item["course_id"],
            student_id=item["student_id"],
            student_name=student_name_map.get(item["student_id"], "Student"),
            action_type=item["action_type"],
            note=item["note"],
            created_at=item["created_at"],
        )
        for item in raw_interventions
    ]

    total_students = len(holistic_students)
    avg_attendance = (
        round(sum(s["attendance_rate"] for s in holistic_students) / total_students, 1)
        if total_students
        else 0.0
    )
    pending_evals = sum(s["pending_evaluations"] for s in holistic_students)
    at_risk_count = sum(1 for s in holistic_students if s["risk_level"] in ("critical", "watch"))
    accommodated_count = sum(1 for s in holistic_students if s["accommodations"])

    return UnifiedClassOverviewResponse(
        course=CourseSummary(
            id=course["id"],
            code=course["code"],
            title=course["title"],
            semester=course["semester"],
            schedule=course["schedule"],
            student_count=total_students,
        ),
        session_date=target_date_str,
        stats={
            "total_students": total_students,
            "avg_attendance_pct": avg_attendance,
            "pending_evaluations": pending_evals,
            "at_risk_students": at_risk_count,
            "accommodated_students": accommodated_count,
        },
        students=holistic_students,
        interventions=interventions,
    )


@router.get("/{course_id}/export-csv")
@limiter.limit("20/minute")
def export_class_report_csv(
    request: Request,
    response: Response,
    course_id: str,
    session_date: date | None = Query(default=None),
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> StreamingResponse:
    """Export sanitized holistic class telemetry report with CSV formula injection defense."""
    course = verify_course_ownership(repo, course_id, current_user)
    target_date_str = (session_date or date.today()).isoformat()

    students = repo.list_students_by_course(course_id)
    attendance = repo.list_attendance_by_course(course_id)
    assessments = repo.list_assessments_by_course(course_id)
    submissions = repo.list_submissions_for_course(course_id)

    holistic_students = compute_holistic_student_metrics(
        students=students,
        attendance_records=attendance,
        assessments=assessments,
        submissions=submissions,
        target_date=target_date_str,
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Roll Number",
            "Student Name",
            "Email",
            "Accommodations",
            "Attendance %",
            "Sessions Attended",
            "Latest Session Status",
            "Assessment Average %",
            "Pending Evaluations",
            "Risk Tier",
            "Risk Indicators",
        ]
    )

    for st in holistic_students:
        writer.writerow(
            [
                _escape_csv_formula(st["roll_number"]),
                _escape_csv_formula(st["full_name"]),
                _escape_csv_formula(st["email"]),
                _escape_csv_formula("; ".join(st["accommodations"]) or "Standard"),
                st["attendance_rate"],
                f"{st['sessions_attended']}/{st['total_sessions']}",
                _escape_csv_formula(st["latest_attendance_status"]),
                st["average_score_pct"] if st["average_score_pct"] is not None else "N/A",
                st["pending_evaluations"],
                _escape_csv_formula(st["risk_level"].upper()),
                _escape_csv_formula(" | ".join(st["risk_reasons"])),
            ]
        )

    repo.add_audit_log(
        event_type="CLASS_REPORT_EXPORTED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"GET /api/v1/classes/{course['code']}/export-csv",
        details=f"Exported sanitized CSV telemetry for {len(holistic_students)} enrolled students.",
        ip_address=get_client_identifier(request),
    )

    buffer.seek(0)
    filename = f"{course['code'].lower()}-holistic-report-{target_date_str}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/{course_id}/interventions",
    response_model=InterventionRecord,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("30/minute")
def log_intervention(
    request: Request,
    response: Response,
    course_id: str,
    payload: CreateInterventionRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> InterventionRecord:
    """Log a timely faculty intervention note for a student in the course."""
    course = verify_course_ownership(repo, course_id, current_user)
    student = repo.get_student(payload.student_id)
    if not student or not repo.is_student_enrolled(payload.student_id, course_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not enrolled in this course.",
        )

    created = repo.create_intervention(
        {
            "course_id": course_id,
            "student_id": payload.student_id,
            "action_type": payload.action_type,
            "note": payload.note,
            "created_by": current_user["id"],
        }
    )

    repo.add_audit_log(
        event_type="INTERVENTION_LOGGED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/classes/{course['code']}/interventions",
        details=f"Logged '{payload.action_type}' support record for {student['roll_number']}.",
        ip_address=get_client_identifier(request),
    )

    return InterventionRecord(
        id=created["id"],
        course_id=created["course_id"],
        student_id=created["student_id"],
        student_name=student["full_name"],
        action_type=created["action_type"],
        note=created["note"],
        created_at=created["created_at"],
    )


@router.post(
    "/{course_id}/students",
    response_model=EnrolledStudentResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("20/minute")
def enroll_student_in_course(
    request: Request,
    response: Response,
    course_id: str,
    payload: EnrollStudentRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> EnrolledStudentResponse:
    """Create and enroll a new student record into the course (persisted to SQLite/PostgreSQL)."""
    course = verify_course_ownership(repo, course_id, current_user)
    existing = repo.list_students_by_course(course_id)
    if any(s["roll_number"].lower() == payload.roll_number.lower() for s in existing):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Student with roll number {payload.roll_number} is already enrolled.",
        )

    try:
        created = repo.create_student_and_enroll(
            {
                "roll_number": payload.roll_number,
                "full_name": payload.full_name,
                "email": payload.email,
                "accommodations": payload.accommodations,
                "learning_profile_notes": payload.learning_profile_notes,
            },
            course_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Unable to enroll student (duplicate roll number or constraint violation).",
        ) from exc

    repo.add_audit_log(
        event_type="STUDENT_ENROLLED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/classes/{course['code']}/students",
        details=f"Enrolled {created['full_name']} ({created['roll_number']}) with {len(created['accommodations'])} accommodation(s).",
        ip_address=get_client_identifier(request),
    )

    return EnrolledStudentResponse(
        id=created["id"],
        roll_number=created["roll_number"],
        full_name=created["full_name"],
        email=created["email"],
        course_id=course_id,
        accommodations=created["accommodations"],
        learning_profile_notes=created.get("learning_profile_notes", ""),
    )
