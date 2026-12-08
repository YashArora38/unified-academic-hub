"""Authentication service with Teacher ID whitelist verification, Email OTP, Argon2id & JWT rotation."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from typing import Any

from fastapi import HTTPException, status

from app.core.config import get_settings
from app.core.security import (
    TokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_jti,
    hash_password,
    verify_password,
)
from app.db.supabase import AcademicRepository


def to_user_profile(user: dict[str, Any]) -> dict[str, Any]:
    """Return strictly non-sensitive user fields (never leak password_hash)."""
    return {
        "id": user["id"],
        "teacher_id": user.get("teacher_id"),
        "email": user["email"],
        "full_name": user["full_name"],
        "role": user["role"],
        "department": user.get("department", "Computer Science & Engineering"),
        "phone_number": user.get("phone_number", ""),
        "designation": user.get("designation", "Assistant Professor"),
        "campus": user.get("campus", "Rajpura Campus (Punjab)"),
        "subjects_taught": user.get("subjects_taught", ""),
        "email_verified": bool(user.get("email_verified", False)),
    }


def _hash_otp(email: str, otp_code: str) -> str:
    settings = get_settings()
    msg = f"{email.strip().lower()}:{otp_code}".encode("utf-8")
    return hmac.new(settings.JWT_SECRET_KEY.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def generate_otp_code() -> str:
    """Generate a cryptographically random 6-digit numeric OTP."""
    return f"{secrets.randbelow(900000) + 100000}"


def issue_session_tokens(repo: AcademicRepository, user: dict[str, Any]) -> tuple[str, str]:
    """Mint access + refresh JWT pair and persist refresh token JTI digest."""
    access_token, _, _ = create_access_token(
        user_id=user["id"],
        role=user["role"],
        email=user["email"],
    )
    refresh_token, refresh_jti, family_id, refresh_exp = create_refresh_token(
        user_id=user["id"],
    )
    repo.store_refresh_token(
        jti_hash=hash_jti(refresh_jti),
        user_id=user["id"],
        family_id=family_id,
        expires_at=refresh_exp,
    )
    return access_token, refresh_token


def authenticate_user(
    repo: AcademicRepository,
    *,
    email: str,
    password: str,
    teacher_id: str = "",
) -> tuple[dict[str, Any], str, str]:
    """Verify credentials, Teacher ID registry status, and email verification before issuing cookies."""
    settings = get_settings()
    user = repo.get_user_by_email(email)
    stored_hash = user["password_hash"] if user else None

    if not verify_password(password, stored_hash) or not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user_tid = (user.get("teacher_id") or "").strip().upper()
    provided_tid = teacher_id.strip().upper()
    if provided_tid and user_tid and provided_tid != user_tid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Teacher ID does not match this faculty account.",
        )

    if user["role"] == "teacher":
        if not user_tid:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Faculty account is missing an authorized Teacher ID.",
            )
        auth_record = repo.get_authorized_teacher(user_tid)
        if not auth_record or not auth_record.get("is_active", True):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Teacher ID '{user_tid}' is not active in the backend registry.",
            )

    if settings.REQUIRE_EMAIL_VERIFICATION and not user.get("email_verified", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Email verification pending. Please verify the 6-digit OTP sent to your email.",
        )

    access_token, refresh_token = issue_session_tokens(repo, user)
    return to_user_profile(user), access_token, refresh_token


def register_faculty_account(
    repo: AcademicRepository,
    *,
    teacher_id: str,
    email: str,
    full_name: str,
    phone_number: str,
    password: str,
    department: str,
    designation: str,
    campus: str,
    subjects_taught: str,
    role: str,
) -> tuple[dict[str, Any], str]:
    """Validate Teacher ID against backend whitelist, create user, and issue 6-digit Email OTP."""
    normalized_tid = teacher_id.strip().upper()
    normalized_email = email.strip().lower()

    auth_entry = repo.get_authorized_teacher(normalized_tid)
    if not auth_entry or not auth_entry.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Teacher ID '{normalized_tid}' is not registered in the backend faculty whitelist.",
        )

    allowed_email = (auth_entry.get("allowed_email") or "").strip().lower()
    if allowed_email and allowed_email != normalized_email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Teacher ID '{normalized_tid}' is bound to a different institutional email.",
        )

    if repo.get_user_by_teacher_id(normalized_tid):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Teacher ID '{normalized_tid}' has already been registered.",
        )

    if repo.get_user_by_email(normalized_email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = repo.create_user(
        {
            "teacher_id": normalized_tid,
            "email": normalized_email,
            "full_name": full_name,
            "phone_number": phone_number,
            "role": role,
            "department": department,
            "designation": designation,
            "campus": campus,
            "subjects_taught": subjects_taught,
            "email_verified": False,
            "password_hash": hash_password(password),
        }
    )
    repo.claim_teacher_id(normalized_tid, user["id"])

    otp_code = generate_otp_code()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    repo.create_email_otp(
        user_id=user["id"],
        email=normalized_email,
        otp_hash=_hash_otp(normalized_email, otp_code),
        expires_at=expires_at,
    )
    return user, otp_code


def create_new_email_otp(repo: AcademicRepository, *, email: str) -> tuple[dict[str, Any], str]:
    """Issue a fresh 6-digit OTP for an unverified user account with a 30-second cooldown."""
    user = repo.get_user_by_email(email)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No faculty account found with this email.",
        )
    if user.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is already verified. Please sign in.",
        )

    latest = repo.get_latest_email_otp(user["email"])
    if latest and not latest.get("verified"):
        created_at = datetime.fromisoformat(latest["created_at"])
        elapsed = (datetime.now(timezone.utc) - created_at).total_seconds()
        if elapsed < 30:
            wait_sec = max(1, int(30 - elapsed))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Please wait {wait_sec}s before requesting another OTP.",
            )

    otp_code = generate_otp_code()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    repo.create_email_otp(
        user_id=user["id"],
        email=user["email"],
        otp_hash=_hash_otp(user["email"], otp_code),
        expires_at=expires_at,
    )
    return user, otp_code


def verify_email_otp_and_login(
    repo: AcademicRepository,
    *,
    email: str,
    otp: str,
) -> tuple[dict[str, Any], str, str]:
    """Verify 6-digit email OTP, activate user, provision course batch, and mint session cookies."""
    normalized_email = email.strip().lower()
    user = repo.get_user_by_email(normalized_email)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    otp_record = repo.get_latest_email_otp(normalized_email)
    if not otp_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No active OTP found. Please request a new verification code.",
        )
    if otp_record.get("verified"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This OTP has already been used.",
        )
    if int(otp_record.get("attempts", 0)) >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Maximum OTP attempts exceeded. Please request a fresh OTP.",
        )

    expires_at = datetime.fromisoformat(otp_record["expires_at"])
    if expires_at <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification OTP has expired. Please request a new one.",
        )

    expected_hash = _hash_otp(normalized_email, otp.strip())
    if not hmac.compare_digest(otp_record["otp_hash"], expected_hash):
        repo.increment_otp_attempts(otp_record["id"])
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid 6-digit verification OTP.",
        )

    updated_user = repo.mark_email_verified(user_id=user["id"], otp_id=otp_record["id"]) or user
    updated_user["email_verified"] = True

    if updated_user["role"] == "teacher":
        repo.provision_courses_for_new_teacher(
            user_id=updated_user["id"],
            teacher_id=updated_user.get("teacher_id") or "CU-FAC",
            subjects_taught=updated_user.get("subjects_taught", ""),
        )

    access_token, refresh_token = issue_session_tokens(repo, updated_user)
    return to_user_profile(updated_user), access_token, refresh_token


def rotate_refresh_session(
    repo: AcademicRepository,
    *,
    refresh_token: str | None,
) -> tuple[dict[str, Any], str, str]:
    """Validate and rotate refresh token, revoking entire family on reuse detection."""
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh session cookie.",
        )

    try:
        payload = decode_token(refresh_token, expected_type="refresh")
    except TokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh session.",
        ) from exc

    jti_digest = hash_jti(payload["jti"])
    stored = repo.get_refresh_token(jti_digest)
    if not stored:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session not recognized.",
        )

    # Reuse detection: if an already-revoked refresh token is presented, revoke entire family
    if stored.get("revoked"):
        repo.revoke_token_family(stored["family_id"])
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session reuse detected. All related sessions have been revoked.",
        )

    expires_at = datetime.fromisoformat(stored["expires_at"])
    if expires_at <= datetime.now(timezone.utc):
        repo.revoke_refresh_token(jti_digest)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session expired.",
        )

    user = repo.get_user_by_id(payload["sub"])
    if not user:
        repo.revoke_token_family(stored["family_id"])
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account no longer exists.",
        )

    # Rotate: revoke current JTI and mint successor in same family
    repo.revoke_refresh_token(jti_digest)
    new_access, _, _ = create_access_token(
        user_id=user["id"],
        role=user["role"],
        email=user["email"],
    )
    new_refresh, new_jti, family_id, new_exp = create_refresh_token(
        user_id=user["id"],
        family_id=stored["family_id"],
    )
    repo.store_refresh_token(
        jti_hash=hash_jti(new_jti),
        user_id=user["id"],
        family_id=family_id,
        expires_at=new_exp,
    )
    return to_user_profile(user), new_access, new_refresh


def revoke_session_token(repo: AcademicRepository, *, refresh_token: str | None) -> None:
    """Revoke refresh token on explicit logout if valid."""
    if not refresh_token:
        return
    try:
        payload = decode_token(refresh_token, expected_type="refresh")
        repo.revoke_refresh_token(hash_jti(payload["jti"]))
    except TokenError:
        return
