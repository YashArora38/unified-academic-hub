"""Strict Pydantic schemas for Groq AI Syllabus-to-Quiz, Simplifier, and Grading Co-Pilot."""

from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.schemas.validators import SafeIdentifier, SafeShortText, sanitize_text


def validate_syllabus_or_notes(value: str) -> str:
    return sanitize_text(value, max_length=4000, allow_empty=False, reject_markup=True)


SafeSyllabusText = Annotated[str, AfterValidator(validate_syllabus_or_notes)]


class GenerateQuizRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    syllabus_text: SafeSyllabusText
    num_questions: int = Field(default=5, ge=3, le=10)
    difficulty: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    include_inclusive_variant: bool = True


class GeneratedQuizQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompt: str
    simplified_prompt: str = ""
    points: float
    question_type: Literal["mcq"] = "mcq"
    options: list[str]
    correct_option_index: int
    explanation: str


class GenerateQuizResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    description: str
    course_id: str
    difficulty: str
    engine: str
    include_inclusive_variant: bool
    questions: list[GeneratedQuizQuestion]


class SimplifyNotesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    raw_notes: SafeSyllabusText
    reading_level: Literal["dyslexia_friendly", "concise_bullets", "exam_revision"] = "dyslexia_friendly"


class KeyTermItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    term: str
    definition: str


class LessonSegment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    time_block: str
    phase: str
    activity: str


class SimplifyNotesResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    summary_bullets: list[str]
    key_terms: list[KeyTermItem]
    lesson_outline: list[LessonSegment] = Field(default_factory=list)
    read_aloud_script: str
    engine: str


class AiAutoEvaluateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    student_id: SafeIdentifier


class AiAutoEvaluateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assessment_id: str
    student_id: str
    suggested_score: float
    max_score: float
    rubric_scores: dict[str, float]
    strengths: list[str]
    gaps: list[str]
    suggested_feedback: str
    engine: str


class DraftAnnouncementRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    audience: Literal["all_batch", "attendance_defaulters", "direct_student"] = "all_batch"
    topic_hint: SafeSyllabusText


class DraftAnnouncementResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject: str
    body: str
    engine: str


class FetchLiveTopicRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    topic: SafeShortText


class LivePaperItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str
    authors: str
    published: str
    summary: str
    url: str


class FetchLiveTopicResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    topic: str
    source: str
    summary_text: str
    wikipedia_url: str = ""
    papers: list[LivePaperItem] = Field(default_factory=list)


class AstraChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    question: SafeSyllabusText
    include_live_web: bool = True


class AstraChatResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answer: str
    sources: list[str] = Field(default_factory=list)
    engine: str
