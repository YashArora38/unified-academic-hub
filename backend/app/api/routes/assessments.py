"""Assessment creation, quiz inspection, and assignment rubric evaluation routes."""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.api.deps import require_teacher_or_admin, verify_course_ownership
from app.core.rate_limit import get_client_identifier, limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.ai import AiAutoEvaluateRequest, AiAutoEvaluateResponse
from app.schemas.assessment import (
    AssessmentView,
    CreateAssessmentRequest,
    EvaluateSubmissionRequest,
    InclusiveAssessmentOptions,
    QuestionItem,
    QuizAnswerItem,
    RecordSubmissionRequest,
    SubmissionView,
)
from app.services.ai_service import detect_prompt_injection, evaluate_assignment_with_ai

router = APIRouter(prefix="/assessments", tags=["Assessments & Evaluation"])


def _to_submission_view(sub: dict[str, Any], student: dict[str, Any]) -> SubmissionView:
    return SubmissionView(
        id=sub["id"],
        assessment_id=sub["assessment_id"],
        student_id=sub["student_id"],
        student_name=student["full_name"],
        roll_number=student["roll_number"],
        accommodations=student.get("accommodations") or [],
        status=sub["status"],
        score=sub.get("score"),
        feedback=sub.get("feedback", ""),
        submitted_text=sub.get("submitted_text", ""),
        code_artifact=sub.get("code_artifact", ""),
        deliverables=sub.get("deliverables") or [],
        rubric_scores=sub.get("rubric_scores") or {},
        quiz_answers=[QuizAnswerItem(**qa) for qa in (sub.get("quiz_answers") or [])],
        similarity_score=sub.get("similarity_score"),
        submitted_at=sub.get("submitted_at"),
        evaluated_at=sub.get("evaluated_at"),
    )


def _pending_submission(assessment_id: str, student: dict[str, Any]) -> SubmissionView:
    return _to_submission_view({
        "id": f"{assessment_id}:{student['id']}",
        "assessment_id": assessment_id,
        "student_id": student["id"],
        "status": "pending",
    }, student)


def _build_assessment_view(
    assessment: dict[str, Any],
    submissions: list[dict[str, Any]],
    student_map: dict[str, dict[str, Any]],
) -> AssessmentView:
    submission_views: list[SubmissionView] = []
    for sub in submissions:
        st = student_map.get(sub["student_id"])
        if not st:
            continue
        submission_views.append(_to_submission_view(sub, st))

    if assessment["assessment_type"] == "assignment":
        represented = {sub.student_id for sub in submission_views}
        submission_views.extend(
            _pending_submission(assessment["id"], student)
            for student_id, student in student_map.items() if student_id not in represented
        )

    submission_views.sort(key=lambda s: s.roll_number)
    return AssessmentView(
        id=assessment["id"],
        course_id=assessment["course_id"],
        title=assessment["title"],
        description=assessment.get("description", ""),
        assessment_type=assessment["assessment_type"],
        max_score=float(assessment["max_score"]),
        due_date=assessment["due_date"],
        inclusive_options=InclusiveAssessmentOptions(**(assessment.get("inclusive_options") or {})),
        questions=[QuestionItem(**q) for q in (assessment.get("questions") or [])],
        submissions=submission_views,
    )


@router.get("/course/{course_id}", response_model=list[AssessmentView])
@limiter.limit("60/minute")
def list_course_assessments(
    request: Request,
    response: Response,
    course_id: str,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> list[AssessmentView]:
    """Return all tests/assignments and student submissions for a course."""
    verify_course_ownership(repo, course_id, current_user)
    students = repo.list_students_by_course(course_id)
    student_map = {s["id"]: s for s in students}

    assessments = repo.list_assessments_by_course(course_id)
    all_subs = repo.list_submissions_for_course(course_id)

    views: list[AssessmentView] = []
    for assessment in assessments:
        subs = [s for s in all_subs if s["assessment_id"] == assessment["id"]]
        views.append(_build_assessment_view(assessment, subs, student_map))
    return views


@router.get("/{assessment_id}", response_model=AssessmentView)
@limiter.limit("60/minute")
def get_assessment_detail(
    request: Request,
    response: Response,
    assessment_id: str,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> AssessmentView:
    """Return a full quiz or assignment detail payload with all student submissions."""
    assessment = repo.get_assessment(assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )
    verify_course_ownership(repo, assessment["course_id"], current_user)

    students = repo.list_students_by_course(assessment["course_id"])
    student_map = {s["id"]: s for s in students}
    subs = repo.list_submissions_for_assessment(assessment_id)
    return _build_assessment_view(assessment, subs, student_map)


@router.get("/{assessment_id}/submissions/{student_id}", response_model=SubmissionView)
@limiter.limit("60/minute")
def get_student_submission_detail(
    request: Request,
    response: Response,
    assessment_id: str,
    student_id: str,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> SubmissionView:
    """Fetch a single student's quiz responses or rich assignment submission."""
    assessment = repo.get_assessment(assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )
    verify_course_ownership(repo, assessment["course_id"], current_user)

    student = repo.get_student(student_id)
    if not student or not repo.is_student_enrolled(student_id, assessment["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not enrolled in this assessment's course.",
        )

    sub = repo.get_submission(assessment_id, student_id)
    if not sub:
        if assessment["assessment_type"] == "assignment":
            return _pending_submission(assessment_id, student)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission record not found.",
        )
    return _to_submission_view(sub, student)


@router.put("/{assessment_id}/submissions/{student_id}", response_model=SubmissionView)
@limiter.limit("45/minute")
def record_assignment_submission(
    request: Request,
    response: Response,
    assessment_id: str,
    student_id: str,
    payload: RecordSubmissionRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> SubmissionView:
    """Record text received by faculty for an enrolled student's assignment."""
    assessment = repo.get_assessment(assessment_id)
    if not assessment:
        raise HTTPException(status_code=404, detail="Assessment not found.")
    verify_course_ownership(repo, assessment["course_id"], current_user)
    if assessment["assessment_type"] != "assignment":
        raise HTTPException(status_code=422, detail="Only assignment submissions can be recorded here.")
    student = repo.get_student(student_id)
    if not student or not repo.is_student_enrolled(student_id, assessment["course_id"]):
        raise HTTPException(status_code=404, detail="Student not enrolled in this assessment's course.")
    submission = repo.record_assignment_submission(assessment_id, student_id, payload.submitted_text)
    if not submission:
        raise HTTPException(status_code=409, detail="This assignment already has a submission or grade.")
    return _to_submission_view(submission, student)


@router.post("", response_model=AssessmentView, status_code=status.HTTP_201_CREATED)
@limiter.limit("25/minute")
def create_assessment(
    request: Request,
    response: Response,
    payload: CreateAssessmentRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> AssessmentView:
    """Create a new inclusive assessment and initialize pending student submissions."""
    course = verify_course_ownership(repo, payload.course_id, current_user)

    created = repo.create_assessment(
        {
            "course_id": payload.course_id,
            "title": payload.title,
            "description": payload.description,
            "assessment_type": payload.assessment_type,
            "max_score": payload.max_score,
            "due_date": payload.due_date.isoformat(),
            "inclusive_options": payload.inclusive_options.model_dump(),
            "questions": [q.model_dump() for q in payload.questions],
            "created_by": current_user["id"],
        }
    )

    repo.add_audit_log(
        event_type="ASSESSMENT_PUBLISHED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/assessments ({course['code']})",
        details=f"Published {payload.assessment_type} '{payload.title}' ({payload.max_score} pts).",
        ip_address=get_client_identifier(request),
    )

    students = repo.list_students_by_course(payload.course_id)
    student_map = {s["id"]: s for s in students}
    subs = repo.list_submissions_for_assessment(created["id"])
    return _build_assessment_view(created, subs, student_map)


@router.post("/{assessment_id}/evaluate", response_model=SubmissionView)
@limiter.limit("45/minute")
def evaluate_submission(
    request: Request,
    response: Response,
    assessment_id: str,
    payload: EvaluateSubmissionRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> SubmissionView:
    """Grade and record sanitized rubric feedback for a student submission."""
    assessment = repo.get_assessment(assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )
    verify_course_ownership(repo, assessment["course_id"], current_user)

    if payload.score > float(assessment["max_score"]):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Score cannot exceed assessment max_score ({assessment['max_score']}).",
        )
    if payload.has_negative_rubric:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Rubric criterion scores must be between 0 and 1000.",
        )

    student = repo.get_student(payload.student_id)
    if not student or not repo.is_student_enrolled(payload.student_id, assessment["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not enrolled in this assessment's course.",
        )

    updated = repo.evaluate_submission(
        assessment_id=assessment_id,
        student_id=payload.student_id,
        score=payload.score,
        feedback=payload.feedback,
        rubric_scores=payload.rubric_scores,
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to save evaluation.",
        )

    repo.add_audit_log(
        event_type="GRADE_EVALUATION_COMMIT",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/assessments/{assessment_id[:8]}/evaluate",
        details=f"Graded {student['roll_number']} ({student['full_name']}) at {payload.score}/{assessment['max_score']}.",
        ip_address=get_client_identifier(request),
    )

    return _to_submission_view(updated, student)


@router.post("/{assessment_id}/ai-evaluate", response_model=AiAutoEvaluateResponse)
@limiter.limit("15/minute")
async def ai_auto_evaluate_submission(
    request: Request,
    response: Response,
    assessment_id: str,
    payload: AiAutoEvaluateRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> AiAutoEvaluateResponse:
    """AI Grading Co-Pilot analyzing submitted code and write-up for teacher review."""
    assessment = repo.get_assessment(assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )
    verify_course_ownership(repo, assessment["course_id"], current_user)

    student = repo.get_student(payload.student_id)
    if not student or not repo.is_student_enrolled(payload.student_id, assessment["course_id"]):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student not enrolled in this assessment's course.",
        )

    sub = repo.get_submission(assessment_id, payload.student_id)
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Submission record not found.",
        )

    max_score = float(assessment["max_score"])
    if detect_prompt_injection(sub.get("submitted_text", "")) or detect_prompt_injection(sub.get("code_artifact", "")):
        repo.add_audit_log(
            event_type="PROMPT_INJECTION_DETECTED",
            severity="critical",
            actor_email=current_user["email"],
            resource=f"POST /api/v1/assessments/{assessment_id[:8]}/ai-evaluate",
            details=f"Detected prompt-injection pattern in {student['roll_number']} submission; isolated inside untrusted delimiters.",
            ip_address=get_client_identifier(request),
        )

    ai_eval = await evaluate_assignment_with_ai(
        assessment_title=assessment["title"],
        max_score=max_score,
        student_name=f"Learner {student['roll_number'][-3:]}",
        submitted_text=sub.get("submitted_text", ""),
        code_artifact=sub.get("code_artifact", ""),
        deliverables=sub.get("deliverables") or [],
    )

    repo.add_audit_log(
        event_type="AI_COPILOT_EVALUATION",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/assessments/{assessment_id[:8]}/ai-evaluate",
        details=f"Generated AI rubric suggestion ({ai_eval['suggested_score']}/{max_score}) for {student['roll_number']} via {ai_eval['engine']}.",
        ip_address=get_client_identifier(request),
    )

    return AiAutoEvaluateResponse(
        assessment_id=assessment_id,
        student_id=payload.student_id,
        suggested_score=ai_eval["suggested_score"],
        max_score=max_score,
        rubric_scores=ai_eval["rubric_scores"],
        strengths=ai_eval["strengths"],
        gaps=ai_eval["gaps"],
        suggested_feedback=ai_eval["suggested_feedback"],
        engine=ai_eval["engine"],
    )


@router.delete("/{assessment_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("20/minute")
def delete_assessment(
    request: Request,
    response: Response,
    assessment_id: str,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> Response:
    """Delete an assessment and its associated submissions (ownership enforced)."""
    assessment = repo.get_assessment(assessment_id)
    if not assessment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment not found.",
        )
    verify_course_ownership(repo, assessment["course_id"], current_user)
    repo.delete_assessment(assessment_id)

    repo.add_audit_log(
        event_type="ASSESSMENT_DELETED",
        severity="warning",
        actor_email=current_user["email"],
        resource=f"DELETE /api/v1/assessments/{assessment_id[:8]}",
        details=f"Deleted assessment '{assessment['title']}'.",
        ip_address=get_client_identifier(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
