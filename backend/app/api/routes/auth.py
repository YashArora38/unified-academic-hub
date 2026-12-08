"""Rate-limited Chitkara TestPad authentication routes with Teacher ID registry & Email OTP."""

import hmac
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.api.deps import get_current_user, require_teacher_or_admin
from app.core.config import get_settings
from app.core.cookies import (
    clear_auth_cookies,
    get_refresh_token_from_cookie,
    set_auth_cookies,
)
from app.core.rate_limit import get_client_identifier, limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.auth import (
    AuthorizeTeacherRequest,
    AuthStatusResponse,
    LoginRequest,
    RegisterPendingOtpResponse,
    RegisterRequest,
    ResendOtpRequest,
    UserProfile,
    VerifyEmailOtpRequest,
)
from app.services.auth_service import (
    authenticate_user,
    create_new_email_otp,
    register_faculty_account,
    revoke_session_token,
    rotate_refresh_session,
    verify_email_otp_and_login,
)
from app.services.email_service import send_otp_email

router = APIRouter(prefix="/auth", tags=["Authentication & Faculty Registry"])


@router.post("/login", response_model=AuthStatusResponse)
@limiter.limit("5/minute")
def login(
    request: Request,
    response: Response,
    payload: LoginRequest,
    repo: AcademicRepository = Depends(get_repository),
) -> AuthStatusResponse:
    """Authenticate faculty credentials + Teacher ID + Email verification and set HttpOnly cookies."""
    client_ip = get_client_identifier(request)
    try:
        user_profile, access_token, refresh_token = authenticate_user(
            repo,
            email=payload.email,
            password=payload.password,
            teacher_id=payload.teacher_id,
        )
    except HTTPException as exc:
        repo.add_audit_log(
            event_type="AUTH_LOGIN_FAILED",
            severity="warning",
            actor_email=payload.email.lower(),
            resource="POST /api/v1/auth/login",
            details=f"Rejected login ({exc.detail}).",
            ip_address=client_ip,
        )
        raise

    set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    repo.add_audit_log(
        event_type="AUTH_LOGIN_SUCCESS",
        severity="info",
        actor_email=user_profile["email"],
        resource="POST /api/v1/auth/login",
        details=f"Authenticated Teacher ID {user_profile.get('teacher_id')} via HttpOnly cookie pair.",
        ip_address=client_ip,
    )
    return AuthStatusResponse(message="Signed in securely.", user=UserProfile(**user_profile))


@router.post(
    "/register",
    response_model=RegisterPendingOtpResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("3/minute")
async def register(
    request: Request,
    response: Response,
    payload: RegisterRequest,
    repo: AcademicRepository = Depends(get_repository),
) -> RegisterPendingOtpResponse:
    """Register a faculty account after verifying Teacher ID against backend whitelist & send Email OTP."""
    settings = get_settings()
    client_ip = get_client_identifier(request)
    if payload.role == "teacher" and settings.FACULTY_INVITE_CODE:
        if not hmac.compare_digest(payload.invite_code, settings.FACULTY_INVITE_CODE):
            repo.add_audit_log(
                event_type="AUTH_PRIVILEGE_ESCALATION_BLOCKED",
                severity="warning",
                actor_email=payload.email.lower(),
                resource="POST /api/v1/auth/register",
                details="Blocked teacher registration without valid faculty invite code.",
                ip_address=client_ip,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Valid faculty invite code is required to register a teacher account.",
            )

    try:
        user, otp_code = register_faculty_account(
            repo,
            teacher_id=payload.teacher_id,
            email=payload.email,
            full_name=payload.full_name,
            phone_number=payload.phone_number,
            password=payload.password,
            department=payload.department,
            designation=payload.designation,
            campus=payload.campus,
            subjects_taught=payload.subjects_taught,
            role=payload.role,
        )
    except HTTPException as exc:
        repo.add_audit_log(
            event_type="AUTH_REGISTER_REJECTED",
            severity="warning",
            actor_email=payload.email.lower(),
            resource="POST /api/v1/auth/register",
            details=f"Rejected Teacher ID {payload.teacher_id}: {exc.detail}",
            ip_address=client_ip,
        )
        raise

    mail_result = await send_otp_email(
        to_email=user["email"],
        full_name=user["full_name"],
        teacher_id=user["teacher_id"] or "",
        otp_code=otp_code,
    )

    repo.add_audit_log(
        event_type="AUTH_OTP_DISPATCHED" if mail_result["delivered"] else "AUTH_OTP_DELIVERY_UNAVAILABLE",
        severity="info" if mail_result["delivered"] else "warning",
        actor_email=user["email"],
        resource="POST /api/v1/auth/register",
        details=f"Provisioned unverified {user['teacher_id']}. OTP channel: {mail_result['channel']}.",
        ip_address=client_ip,
    )

    return RegisterPendingOtpResponse(
        message="Faculty details registered. Email verification is pending.",
        requires_email_verification=True,
        email=user["email"],
        teacher_id=user["teacher_id"] or "",
        delivery_channel=str(mail_result["channel"]),
        email_delivered=bool(mail_result["delivered"]),
    )


@router.post("/verify-email", response_model=AuthStatusResponse)
@limiter.limit("10/minute")
def verify_email(
    request: Request,
    response: Response,
    payload: VerifyEmailOtpRequest,
    repo: AcademicRepository = Depends(get_repository),
) -> AuthStatusResponse:
    """Verify 6-digit email OTP, activate faculty account, and issue HttpOnly JWT cookies."""
    client_ip = get_client_identifier(request)
    try:
        user_profile, access_token, refresh_token = verify_email_otp_and_login(
            repo,
            email=payload.email,
            otp=payload.otp,
        )
    except HTTPException as exc:
        repo.add_audit_log(
            event_type="AUTH_OTP_FAILED",
            severity="warning",
            actor_email=payload.email.lower(),
            resource="POST /api/v1/auth/verify-email",
            details=str(exc.detail),
            ip_address=client_ip,
        )
        raise

    set_auth_cookies(response, access_token=access_token, refresh_token=refresh_token)
    repo.add_audit_log(
        event_type="AUTH_EMAIL_VERIFIED",
        severity="info",
        actor_email=user_profile["email"],
        resource="POST /api/v1/auth/verify-email",
        details=f"Verified email OTP for Teacher ID {user_profile.get('teacher_id')} and issued session cookies.",
        ip_address=client_ip,
    )
    return AuthStatusResponse(
        message="Email verified! Welcome to Chitkara Unified TestPad.",
        user=UserProfile(**user_profile),
    )


@router.post("/resend-otp", response_model=RegisterPendingOtpResponse)
@limiter.limit("3/minute")
async def resend_otp(
    request: Request,
    response: Response,
    payload: ResendOtpRequest,
    repo: AcademicRepository = Depends(get_repository),
) -> RegisterPendingOtpResponse:
    """Resend a fresh 6-digit email verification OTP."""
    user, otp_code = create_new_email_otp(repo, email=payload.email)
    mail_result = await send_otp_email(
        to_email=user["email"],
        full_name=user["full_name"],
        teacher_id=user.get("teacher_id") or "",
        otp_code=otp_code,
    )
    repo.add_audit_log(
        event_type="AUTH_OTP_RESENT" if mail_result["delivered"] else "AUTH_OTP_DELIVERY_UNAVAILABLE",
        severity="info" if mail_result["delivered"] else "warning",
        actor_email=user["email"],
        resource="POST /api/v1/auth/resend-otp",
        details=f"Generated a fresh OTP. OTP channel: {mail_result['channel']}.",
        ip_address=get_client_identifier(request),
    )
    return RegisterPendingOtpResponse(
        message="A fresh verification code was generated.",
        requires_email_verification=True,
        email=user["email"],
        teacher_id=user.get("teacher_id") or "",
        delivery_channel=str(mail_result["channel"]),
        email_delivered=bool(mail_result["delivered"]),
    )


@router.post("/admin/authorize-teacher", status_code=status.HTTP_201_CREATED)
@limiter.limit("15/minute")
def authorize_teacher(
    request: Request,
    response: Response,
    payload: AuthorizeTeacherRequest,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> dict[str, Any]:
    """Feed a new valid Teacher ID into the backend faculty registry (Admin/Faculty authorized)."""
    if current_user["role"] != "admin" and current_user.get("teacher_id") != "CU-FAC-1001":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only institutional administrators can authorize new Teacher IDs.",
        )

    entry = repo.upsert_authorized_teacher(
        teacher_id=payload.teacher_id,
        department=payload.department,
        campus=payload.campus,
        allowed_email=payload.allowed_email,
        is_active=True,
    )
    repo.add_audit_log(
        event_type="FACULTY_ID_AUTHORIZED",
        severity="info",
        actor_email=current_user["email"],
        resource="POST /api/v1/auth/admin/authorize-teacher",
        details=f"Added Teacher ID '{entry['teacher_id']}' ({entry['department']}) to backend whitelist.",
        ip_address=get_client_identifier(request),
    )
    return {"message": f"Teacher ID {entry['teacher_id']} authorized in backend.", "record": entry}


@router.get("/admin/authorized-teachers")
@limiter.limit("30/minute")
def list_authorized_teachers(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> list[dict[str, Any]]:
    """List backend-authorized Teacher IDs (admin or primary faculty only)."""
    if current_user["role"] != "admin" and current_user.get("teacher_id") != "CU-FAC-1001":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only institutional administrators can inspect the full Teacher ID registry.",
        )
    return repo.list_authorized_teachers()


@router.post("/refresh", response_model=AuthStatusResponse)
@limiter.limit("15/minute")
def refresh_session(
    request: Request,
    response: Response,
    repo: AcademicRepository = Depends(get_repository),
) -> AuthStatusResponse:
    """Rotate refresh token from HttpOnly cookie and issue a fresh access cookie."""
    client_ip = get_client_identifier(request)
    refresh_cookie = get_refresh_token_from_cookie(request)
    try:
        user_profile, new_access, new_refresh = rotate_refresh_session(
            repo,
            refresh_token=refresh_cookie,
        )
    except HTTPException as exc:
        clear_auth_cookies(response)
        is_reuse = "reuse" in str(exc.detail).lower()
        repo.add_audit_log(
            event_type="TOKEN_REUSE_REVOCATION" if is_reuse else "TOKEN_REFRESH_DENIED",
            severity="critical" if is_reuse else "warning",
            actor_email="unverified-session@chitkara.edu.in",
            resource="POST /api/v1/auth/refresh",
            details=str(exc.detail),
            ip_address=client_ip,
        )
        raise
    except Exception:
        clear_auth_cookies(response)
        raise

    set_auth_cookies(response, access_token=new_access, refresh_token=new_refresh)
    repo.add_audit_log(
        event_type="TOKEN_ROTATED",
        severity="info",
        actor_email=user_profile["email"],
        resource="POST /api/v1/auth/refresh",
        details="Rotated refresh JTI and renewed HttpOnly access cookie.",
        ip_address=client_ip,
    )
    return AuthStatusResponse(message="Session refreshed.", user=UserProfile(**user_profile))


@router.post("/logout")
@limiter.limit("20/minute")
def logout(
    request: Request,
    response: Response,
    repo: AcademicRepository = Depends(get_repository),
) -> dict[str, str]:
    """Revoke active refresh token and clear all HttpOnly auth cookies."""
    refresh_cookie = get_refresh_token_from_cookie(request)
    revoke_session_token(repo, refresh_token=refresh_cookie)
    clear_auth_cookies(response)
    repo.add_audit_log(
        event_type="AUTH_LOGOUT",
        severity="info",
        actor_email="authenticated-session@chitkara.edu.in",
        resource="POST /api/v1/auth/logout",
        details="Revoked refresh token JTI and cleared HttpOnly session cookies.",
        ip_address=get_client_identifier(request),
    )
    return {"message": "Signed out cleanly."}


@router.get("/me", response_model=UserProfile)
@limiter.limit("60/minute")
def get_me(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> UserProfile:
    """Return authenticated user profile hydrated strictly from the HttpOnly access cookie."""
    return UserProfile(**current_user)
