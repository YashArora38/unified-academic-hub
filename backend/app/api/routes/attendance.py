"""1-click attendance marking routes with strict validation & course ownership checks."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.api.deps import require_teacher_or_admin, verify_course_ownership
from app.core.rate_limit import get_client_identifier, limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.attendance import AttendanceBatchResponse, BulkAttendanceRequest

router = APIRouter(prefix="/attendance", tags=["1-Click Attendance"])


@router.post("/{course_id}/mark", response_model=AttendanceBatchResponse)
@limiter.limit("45/minute")
def mark_course_attendance(
    request: Request,
    response: Response,
    course_id: str,
    payload: BulkAttendanceRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> AttendanceBatchResponse:
    """Save 1-click single or whole-class attendance marks for a session date."""
    course = verify_course_ownership(repo, course_id, current_user)

    enrolled_ids = {s["id"] for s in repo.list_students_by_course(course_id)}
    for item in payload.marks:
        if item.student_id not in enrolled_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Student {item.student_id} is not enrolled in this course.",
            )

    saved = repo.upsert_attendance_batch(
        course_id=course_id,
        session_date=payload.session_date.isoformat(),
        records=[{"student_id": m.student_id, "status": m.status} for m in payload.marks],
        marked_by=current_user["id"],
    )

    repo.add_audit_log(
        event_type="ATTENDANCE_BATCH_SAVED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/attendance/{course['code']}/mark",
        details=f"Recorded {len(saved)} attendance state(s) for session {payload.session_date.isoformat()}.",
        ip_address=get_client_identifier(request),
    )

    return AttendanceBatchResponse(
        course_id=course_id,
        session_date=payload.session_date.isoformat(),
        updated_count=len(saved),
    )
