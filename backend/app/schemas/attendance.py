"""1-click attendance marking and summary schemas."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.validators import SafeIdentifier


class AttendanceMarkItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    student_id: SafeIdentifier
    status: Literal["present", "absent", "late"]


class BulkAttendanceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_date: date
    marks: list[AttendanceMarkItem] = Field(min_length=1, max_length=500)


class AttendanceBatchResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    course_id: str
    session_date: str
    updated_count: int
