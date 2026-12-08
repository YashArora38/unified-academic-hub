"""Authentication, Chitkara TestPad Faculty Registry, and Email OTP schemas."""

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.validators import SafeIdentifier, SafeShortText


def _validate_phone(value: str) -> str:
    cleaned = re.sub(r"[\s\-()]", "", value.strip())
    if not re.fullmatch(r"(?:\+?91)?[6-9]\d{9}", cleaned):
        raise ValueError("Enter a valid 10-digit Indian mobile number (e.g., +919876543210).")
    return cleaned


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    teacher_id: str = Field(default="", max_length=32)


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    teacher_id: SafeIdentifier
    full_name: SafeShortText
    email: EmailStr
    phone_number: str = Field(min_length=10, max_length=20)
    department: SafeShortText = "Computer Science & Engineering"
    designation: Literal[
        "Assistant Professor",
        "Associate Professor",
        "Professor",
        "Senior Lecturer",
        "Lab Instructor",
        "Academic Admin",
    ] = "Assistant Professor"
    campus: Literal["Rajpura Campus (Punjab)", "Baddi Campus (Himachal Pradesh)"] = (
        "Rajpura Campus (Punjab)"
    )
    subjects_taught: SafeShortText = "CS201"
    password: str = Field(min_length=10, max_length=128)
    confirm_password: str = Field(min_length=10, max_length=128)
    role: Literal["teacher", "student"] = "teacher"
    invite_code: str = Field(default="", max_length=64)

    @field_validator("phone_number")
    @classmethod
    def check_phone(cls, v: str) -> str:
        return _validate_phone(v)

    @model_validator(mode="after")
    def check_passwords_match(self) -> "RegisterRequest":
        if self.password != self.confirm_password:
            raise ValueError("Password and Confirm Password do not match.")
        return self


class VerifyEmailOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr
    otp: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class ResendOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    email: EmailStr


class AuthorizeTeacherRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    teacher_id: SafeIdentifier
    department: SafeShortText = "Computer Science & Engineering"
    campus: Literal["Rajpura Campus (Punjab)", "Baddi Campus (Himachal Pradesh)"] = (
        "Rajpura Campus (Punjab)"
    )
    allowed_email: EmailStr | Literal[""] = ""


class UserProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    teacher_id: str | None = None
    email: EmailStr
    full_name: str
    role: Literal["teacher", "admin", "student"]
    department: str
    phone_number: str = ""
    designation: str = "Assistant Professor"
    campus: str = "Rajpura Campus (Punjab)"
    subjects_taught: str = ""
    email_verified: bool = True


class AuthStatusResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str
    user: UserProfile


class RegisterPendingOtpResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str
    requires_email_verification: bool = True
    email: EmailStr
    teacher_id: str
    delivery_channel: str
    email_delivered: bool
