"""Rate-limited Groq AI endpoints for Syllabus-to-Quiz generation and Inclusive Notes simplification."""

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.api.deps import require_teacher_or_admin, verify_course_ownership
from app.core.rate_limit import get_client_identifier, limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.ai import (
    AstraChatRequest,
    AstraChatResponse,
    DraftAnnouncementRequest,
    DraftAnnouncementResponse,
    FetchLiveTopicRequest,
    FetchLiveTopicResponse,
    GenerateQuizRequest,
    GenerateQuizResponse,
    SimplifyNotesRequest,
    SimplifyNotesResponse,
)
from app.services.ai_service import (
    astra_copilot_chat,
    detect_prompt_injection,
    draft_announcement_with_ai,
    fetch_live_academic_topic,
    generate_quiz_from_syllabus,
    simplify_lecture_notes,
)
from app.services.intervention_service import compute_holistic_student_metrics

router = APIRouter(prefix="/ai", tags=["Groq AI Inclusive Tools"])


@router.post("/generate-quiz", response_model=GenerateQuizResponse)
@limiter.limit("10/minute")
async def generate_quiz(
    request: Request,
    response: Response,
    payload: GenerateQuizRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> GenerateQuizResponse:
    """Generate structured MCQs and dyslexia-friendly phrasing from syllabus text."""
    course = verify_course_ownership(repo, payload.course_id, current_user)

    result = await generate_quiz_from_syllabus(
        course_code=course["code"],
        course_title=course["title"],
        syllabus_text=payload.syllabus_text,
        num_questions=payload.num_questions,
        difficulty=payload.difficulty,
        include_inclusive_variant=payload.include_inclusive_variant,
    )

    repo.add_audit_log(
        event_type="AI_QUIZ_GENERATED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/ai/generate-quiz ({course['code']})",
        details=f"Generated {len(result['questions'])} MCQs ({payload.difficulty}) via {result['engine']}.",
        ip_address=get_client_identifier(request),
    )

    return GenerateQuizResponse(
        title=result["title"],
        description=result["description"],
        course_id=payload.course_id,
        difficulty=payload.difficulty,
        engine=result["engine"],
        include_inclusive_variant=payload.include_inclusive_variant,
        questions=result["questions"],
    )


@router.post("/simplify-notes", response_model=SimplifyNotesResponse)
@limiter.limit("15/minute")
async def simplify_notes(
    request: Request,
    response: Response,
    payload: SimplifyNotesRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> SimplifyNotesResponse:
    """Transform dense lecture notes into inclusive structured bullets and read-aloud text."""
    course = verify_course_ownership(repo, payload.course_id, current_user)

    result = await simplify_lecture_notes(
        course_code=course["code"],
        raw_notes=payload.raw_notes,
        reading_level=payload.reading_level,
    )

    repo.add_audit_log(
        event_type="AI_NOTES_SIMPLIFIED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/ai/simplify-notes ({course['code']})",
        details=f"Simplified notes ({payload.reading_level}) via {result['engine']}.",
        ip_address=get_client_identifier(request),
    )

    return SimplifyNotesResponse(**result)


@router.post("/draft-announcement", response_model=DraftAnnouncementResponse)
@limiter.limit("15/minute")
async def draft_announcement(
    request: Request,
    response: Response,
    payload: DraftAnnouncementRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> DraftAnnouncementResponse:
    """Draft a sanitized, empathetic faculty email or batch announcement via Groq AI."""
    course = verify_course_ownership(repo, payload.course_id, current_user)

    result = await draft_announcement_with_ai(
        course_code=course["code"],
        course_title=course["title"],
        audience=payload.audience,
        topic_hint=payload.topic_hint,
    )

    repo.add_audit_log(
        event_type="AI_ANNOUNCEMENT_DRAFTED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/ai/draft-announcement ({course['code']})",
        details=f"Drafted {payload.audience} mail/message via {result['engine']}.",
        ip_address=get_client_identifier(request),
    )

    return DraftAnnouncementResponse(**result)


@router.post("/fetch-live-topic", response_model=FetchLiveTopicResponse)
@limiter.limit("15/minute")
async def fetch_live_topic(
    request: Request,
    response: Response,
    payload: FetchLiveTopicRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> FetchLiveTopicResponse:
    """Fetch live academic summary & research citations from Wikipedia and OpenAlex."""
    course = verify_course_ownership(repo, payload.course_id, current_user)
    result = await fetch_live_academic_topic(topic=payload.topic)

    repo.add_audit_log(
        event_type="AI_LIVE_TOPIC_FETCHED",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/ai/fetch-live-topic ({course['code']})",
        details=f"Fetched live internet data for '{payload.topic}' ({result['source']}).",
        ip_address=get_client_identifier(request),
    )
    return FetchLiveTopicResponse(**result)


@router.post("/astra-chat", response_model=AstraChatResponse)
@limiter.limit("20/minute")
async def astra_chat(
    request: Request,
    response: Response,
    payload: AstraChatRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> AstraChatResponse:
    """Interactive Astra AI Co-Pilot grounded in live cohort telemetry and optional live web search."""
    course = verify_course_ownership(repo, payload.course_id, current_user)

    if detect_prompt_injection(payload.question):
        repo.add_audit_log(
            event_type="PROMPT_INJECTION_DETECTED",
            severity="critical",
            actor_email=current_user["email"],
            resource=f"POST /api/v1/ai/astra-chat ({course['code']})",
            details="Prompt-injection pattern detected in Astra query; isolated in untrusted delimiters.",
            ip_address=get_client_identifier(request),
        )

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
    avg_att = round(sum(s["attendance_rate"] for s in holistic) / len(holistic), 1) if holistic else 0.0
    at_risk = sum(1 for s in holistic if s["risk_level"] in ("critical", "watch"))
    accommodated = sum(1 for s in holistic if s["accommodations"])
    cohort_context = (
        f"{len(holistic)} students, avg attendance {avg_att}%, "
        f"{at_risk} at-risk/watch students, {accommodated} students with accessibility accommodations."
    )

    result = await astra_copilot_chat(
        course_code=course["code"],
        course_title=course["title"],
        cohort_context=cohort_context,
        question=payload.question,
        include_live_web=payload.include_live_web,
    )

    repo.add_audit_log(
        event_type="ASTRA_COPILOT_QUERY",
        severity="info",
        actor_email=current_user["email"],
        resource=f"POST /api/v1/ai/astra-chat ({course['code']})",
        details=f"Astra answered custom faculty query via {result['engine']} (live_web={payload.include_live_web}).",
        ip_address=get_client_identifier(request),
    )
    return AstraChatResponse(**result)
