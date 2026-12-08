"""Academic courses, class roster, holistic student tracking, and audit telemetry schemas."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.schemas.validators import SafeIdentifier, SafeOptionalLongText, SafeRequiredLongText, SafeShortText


class CourseSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    code: str
    title: str
    semester: str
    schedule: str
    student_count: int


class HolisticStudentItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    roll_number: str
    full_name: str
    email: str
    accommodations: list[str]
    learning_profile_notes: str
    attendance_rate: float
    sessions_attended: int
    total_sessions: int
    latest_attendance_status: Literal["present", "absent", "late", "unmarked"]
    average_score_pct: float | None
    pending_evaluations: int
    risk_level: Literal["critical", "watch", "on_track"]
    risk_reasons: list[str]


class InterventionRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    course_id: str
    student_id: str
    student_name: str
    action_type: str
    note: str
    created_at: str


class CreateInterventionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    student_id: SafeIdentifier
    action_type: SafeShortText = Field(min_length=2, max_length=80)
    note: SafeRequiredLongText


class UnifiedClassOverviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    course: CourseSummary
    session_date: str
    stats: dict[str, float | int]
    students: list[HolisticStudentItem]
    interventions: list[InterventionRecord]


class AuditLogEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    event_type: str
    severity: Literal["info", "warning", "critical"]
    actor_email: str
    resource: str
    details: str
    ip_address: str
    created_at: str


class SecurityPostureTelemetry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cookie_policy: str
    password_hashing: str
    jwt_algorithm: str
    rate_limit_auth: str
    input_sanitizer: str
    cors_mode: str
    csp_policy: str
    rls_enforcement: str


class AuditTelemetryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    posture: SecurityPostureTelemetry
    events: list[AuditLogEntry]


class EnrollStudentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    roll_number: SafeIdentifier
    full_name: SafeShortText
    email: EmailStr
    accommodations: list[SafeShortText] = Field(default_factory=list, max_length=6)
    learning_profile_notes: SafeOptionalLongText = ""


class EnrolledStudentResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    roll_number: str
    full_name: str
    email: str
    course_id: str
    accommodations: list[str]
    learning_profile_notes: str


class SystemMetricsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: str
    environment: str
    database_engine: str
    ai_engine: str
    uptime_seconds: float
    table_counts: dict[str, int]
    security_layers: list[str]
