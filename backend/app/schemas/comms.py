"""Strict Pydantic schemas for Unified Student Chat, University Mail, and Batch Broadcaster."""

from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.validators import SafeIdentifier, SafeRequiredLongText, SafeShortText


class SendDirectMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    student_id: SafeIdentifier
    subject: SafeShortText = "Faculty Direct Message"
    body: SafeRequiredLongText
    send_email: bool = False


class BatchBroadcastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    course_id: SafeIdentifier
    audience: Literal["all_batch", "attendance_defaulters"] = "all_batch"
    subject: SafeShortText
    body: SafeRequiredLongText
    send_email: bool = True


class CommsMessageView(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    course_id: str
    thread_type: Literal["direct", "batch", "defaulters"]
    student_id: str | None = None
    sender_role: Literal["teacher", "student"]
    sender_name: str
    subject: str
    body: str
    email_synced: bool
    delivery_status: str
    created_at: str


class StudentThreadSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    student_id: str
    roll_number: str
    full_name: str
    email: str
    accommodations: list[str]
    attendance_rate: float
    risk_level: Literal["critical", "watch", "on_track"]
    last_message_preview: str
    last_message_at: str | None = None
    messages: list[CommsMessageView]


class UniversityMailOutboxView(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    course_id: str
    sender_email: str
    recipient_summary: str
    recipient_count: int
    subject: str
    body_preview: str
    delivery_status: str
    created_at: str


class CommsThreadsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    course_id: str
    course_code: str
    university_email: str
    total_students: int
    defaulter_count: int
    batch_messages: list[CommsMessageView]
    student_threads: list[StudentThreadSummary]
    outbox: list[UniversityMailOutboxView]


class BroadcastDispatchResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: CommsMessageView
    outbox_entry: UniversityMailOutboxView | None = None
    recipient_count: int
    audience: str
