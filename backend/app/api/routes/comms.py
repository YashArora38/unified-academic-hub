"""Unified Student Chat, University Mail sync, and Batch Broadcaster routes."""

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.api.deps import require_teacher_or_admin, verify_course_ownership
from app.core.config import get_settings
from app.core.rate_limit import get_client_identifier, limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.comms import (
    BatchBroadcastRequest,
    BroadcastDispatchResponse,
    CommsMessageView,
    CommsThreadsResponse,
    SendDirectMessageRequest,
    StudentThreadSummary,
    UniversityMailOutboxView,
)
from app.services.intervention_service import compute_holistic_student_metrics

router = APIRouter(prefix="/comms", tags=["Unified Chat & University Mail"])


@router.get("/threads", response_model=CommsThreadsResponse)
@limiter.limit("60/minute")
def get_comms_threads(
    request: Request,
    response: Response,
    course_id: str = Query(...),
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> CommsThreadsResponse:
    """Return all 1-on-1 student chat threads, batch announcements, and University Mail outbox."""
    course = verify_course_ownership(repo, course_id, current_user)
    settings = get_settings()

    students = repo.list_students_by_course(course_id)
    attendance = repo.list_attendance_by_course(course_id)
    assessments = repo.list_assessments_by_course(course_id)
    submissions = repo.list_submissions_for_course(course_id)

    holistic = compute_holistic_student_metrics(
        students=students,
        attendance_records=attendance,
        assessments=assessments,
        submissions=submissions,
        target_date=date.today().isoformat(),
    )

    all_msgs = repo.list_comms_messages(course_id)
    batch_messages = [
        CommsMessageView(**m)
        for m in all_msgs
        if m["thread_type"] in ("batch", "defaulters")
    ]

    defaulter_count = sum(1 for st in holistic if st["attendance_rate"] < 75.0)
    threads: list[StudentThreadSummary] = []
    for st in holistic:
        st_msgs = [
            CommsMessageView(**m)
            for m in all_msgs
            if m["thread_type"] == "direct" and m.get("student_id") == st["id"]
        ]
        last_msg = st_msgs[-1] if st_msgs else None
        threads.append(
            StudentThreadSummary(
                student_id=st["id"],
                roll_number=st["roll_number"],
                full_name=st["full_name"],
                email=st["email"],
                accommodations=st["accommodations"],
                attendance_rate=st["attendance_rate"],
                risk_level=st["risk_level"],
                last_message_preview=last_msg.body[:90] if last_msg else "No direct messages yet",
                last_message_at=last_msg.created_at if last_msg else None,
                messages=st_msgs,
            )
        )

    outbox_rows = [UniversityMailOutboxView(**row) for row in repo.list_mail_outbox(course_id)]

    return CommsThreadsResponse(
        course_id=course_id,
        course_code=course["code"],
        university_email=settings.UNIVERSITY_MAIL_ADDRESS,
        total_students=len(holistic),
        defaulter_count=defaulter_count,
        batch_messages=batch_messages,
        student_threads=threads,
        outbox=outbox_rows,
    )


@router.post("/message", response_model=CommsMessageView, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
def send_direct_message(
    request: Request,
    response: Response,
    payload: SendDirectMessageRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> CommsMessageView:
    """Send an nh3-sanitized direct message to a student and optionally sync to University Mail."""
    course = verify_course_ownership(repo, payload.course_id, current_user)
    settings = get_settings()

    student = repo.get_student(payload.student_id)
    if not student or not repo.is_student_enrolled(payload.student_id, payload.course_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not enrolled in this course.",
        )

    created = repo.add_comms_message(
        {
            "course_id": payload.course_id,
            "thread_type": "direct",
            "student_id": payload.student_id,
            "sender_role": "teacher",
            "sender_name": current_user["full_name"],
            "subject": payload.subject,
            "body": payload.body,
            "email_synced": payload.send_email,
            "delivery_status": "In demo outbox" if payload.send_email else "Recorded",
        }
    )

    if payload.send_email:
        repo.add_mail_outbox_entry(
            {
                "course_id": payload.course_id,
                "sender_email": settings.UNIVERSITY_MAIL_ADDRESS,
                "recipient_summary": f"{student['full_name']} ({student['roll_number']})",
                "recipient_count": 1,
                "subject": payload.subject,
                "body_preview": payload.body,
                "delivery_status": "In demo outbox",
            }
        )

    repo.add_audit_log(
        event_type="COMMS_DIRECT_MESSAGE",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/comms/message ({course['code']})",
        details=f"Sent message to {student['roll_number']} (Demo outbox copy: {payload.send_email}).",
        ip_address=get_client_identifier(request),
    )

    return CommsMessageView(**created)


@router.post("/broadcast", response_model=BroadcastDispatchResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def send_batch_broadcast(
    request: Request,
    response: Response,
    payload: BatchBroadcastRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> BroadcastDispatchResponse:
    """Broadcast a sanitized announcement + University Mail to an entire batch or attendance defaulters."""
    course = verify_course_ownership(repo, payload.course_id, current_user)
    settings = get_settings()

    students = repo.list_students_by_course(payload.course_id)
    attendance = repo.list_attendance_by_course(payload.course_id)
    assessments = repo.list_assessments_by_course(payload.course_id)
    submissions = repo.list_submissions_for_course(payload.course_id)

    holistic = compute_holistic_student_metrics(
        students=students,
        attendance_records=attendance,
        assessments=assessments,
        submissions=submissions,
        target_date=date.today().isoformat(),
    )

    if payload.audience == "attendance_defaulters":
        targets = [st for st in holistic if st["attendance_rate"] < 75.0]
        thread_type = "defaulters"
        audience_label = f"{course['code']} Attendance Defaulters (<75%)"
    else:
        targets = holistic
        thread_type = "batch"
        audience_label = f"{course['code']} Entire Batch"

    recipient_count = len(targets)

    batch_msg = repo.add_comms_message(
        {
            "course_id": payload.course_id,
            "thread_type": thread_type,
            "student_id": None,
            "sender_role": "teacher",
            "sender_name": current_user["full_name"],
            "subject": payload.subject,
            "body": payload.body,
            "email_synced": payload.send_email,
            "delivery_status": "In demo outbox" if payload.send_email else "Recorded",
        }
    )

    # Mirror message into every targeted student's direct stream so history stays unified
    for st in targets:
        repo.add_comms_message(
            {
                "course_id": payload.course_id,
                "thread_type": "direct",
                "student_id": st["id"],
                "sender_role": "teacher",
                "sender_name": current_user["full_name"],
                "subject": payload.subject,
                "body": f"[{audience_label}] {payload.body}",
                "email_synced": payload.send_email,
                "delivery_status": "In demo outbox" if payload.send_email else "Recorded",
            }
        )

    outbox_view = None
    if payload.send_email:
        outbox_row = repo.add_mail_outbox_entry(
            {
                "course_id": payload.course_id,
                "sender_email": settings.UNIVERSITY_MAIL_ADDRESS,
                "recipient_summary": f"{audience_label} ({recipient_count} Students)",
                "recipient_count": recipient_count,
                "subject": payload.subject,
                "body_preview": payload.body,
                "delivery_status": "In demo outbox",
            }
        )
        outbox_view = UniversityMailOutboxView(**outbox_row)

    repo.add_audit_log(
        event_type="COMMS_BATCH_BROADCAST",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/comms/broadcast ({course['code']})",
        details=f"Dispatched '{payload.subject}' to {recipient_count} student(s) [{payload.audience}] (Demo outbox copy: {payload.send_email}).",
        ip_address=get_client_identifier(request),
    )

    return BroadcastDispatchResponse(
        message=CommsMessageView(**batch_msg),
        outbox_entry=outbox_view,
        recipient_count=recipient_count,
        audience=audience_label,
    )
