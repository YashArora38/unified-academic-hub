"""Assessment creation, quiz inspection, and rubric evaluation schemas."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.validators import SafeIdentifier, SafeOptionalLongText, SafeShortText


class InclusiveAssessmentOptions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    extra_time_percent: int = Field(default=25, ge=0, le=100)
    audio_prompts: bool = True
    dyslexia_friendly_layout: bool = True


class QuestionItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str | None = None
    prompt: SafeShortText
    points: float = Field(gt=0, le=500)
    question_type: Literal["mcq", "short_answer"] = "mcq"
    options: list[SafeShortText] = Field(default_factory=list, max_length=6)
    correct_option_index: int | None = Field(default=None, ge=0, le=5)
    explanation: SafeOptionalLongText = ""


class QuizAnswerItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str
    selected_option_index: int | None = None
    answer_text: str = ""
    is_correct: bool | None = None
    points_awarded: float = 0.0


class CreateAssessmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    title: SafeShortText
    description: SafeOptionalLongText = ""
    assessment_type: Literal["quiz", "assignment", "exam"] = "quiz"
    max_score: float = Field(gt=0, le=1000)
    due_date: date
    inclusive_options: InclusiveAssessmentOptions = Field(default_factory=InclusiveAssessmentOptions)
    questions: list[QuestionItem] = Field(default_factory=list, max_length=50)


class SubmissionView(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    assessment_id: str
    student_id: str
    student_name: str
    roll_number: str
    accommodations: list[str]
    status: Literal["pending", "submitted", "evaluated"]
    score: float | None
    feedback: str
    submitted_text: str
    code_artifact: str = ""
    deliverables: list[str] = Field(default_factory=list)
    rubric_scores: dict[str, float] = Field(default_factory=dict)
    quiz_answers: list[QuizAnswerItem] = Field(default_factory=list)
    similarity_score: float | None = None
    submitted_at: str | None = None
    evaluated_at: str | None = None


class AssessmentView(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    course_id: str
    title: str
    description: str
    assessment_type: Literal["quiz", "assignment", "exam"]
    max_score: float
    due_date: str
    inclusive_options: InclusiveAssessmentOptions
    questions: list[QuestionItem]
    submissions: list[SubmissionView]


class EvaluateSubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    student_id: SafeIdentifier
    score: float = Field(ge=0, le=1000)
    feedback: SafeOptionalLongText = ""
    rubric_scores: dict[SafeShortText, float] = Field(default_factory=dict)

    @property
    def has_negative_rubric(self) -> bool:
        return any(val < 0 or val > 1000 for val in self.rubric_scores.values())


class RecordSubmissionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    submitted_text: str = Field(min_length=1, max_length=12000)
