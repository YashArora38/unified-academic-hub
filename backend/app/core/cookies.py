"""Strict HttpOnly, Secure, SameSite=Strict cookie helpers for JWT transport."""

from fastapi import Request, Response

from app.core.config import get_settings


def set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
) -> None:
    """Attach access and refresh JWTs strictly via hardened HttpOnly cookies."""
    settings = get_settings()
    auth_cookie_path = f"{settings.API_V1_PREFIX}/auth"

    response.set_cookie(
        key=settings.ACCESS_COOKIE_NAME,
        value=access_token,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        path="/",
        domain=settings.COOKIE_DOMAIN,
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
    )

    # Refresh cookie is path-restricted to /api/v1/auth/* so regular API calls never transmit it
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=auth_cookie_path,
        domain=settings.COOKIE_DOMAIN,
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
    )


def clear_auth_cookies(response: Response) -> None:
    """Explicitly expire and delete both auth cookies with matching security attributes."""
    settings = get_settings()
    auth_cookie_path = f"{settings.API_V1_PREFIX}/auth"

    response.delete_cookie(
        key=settings.ACCESS_COOKIE_NAME,
        path="/",
        domain=settings.COOKIE_DOMAIN,
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
    )
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=auth_cookie_path,
        domain=settings.COOKIE_DOMAIN,
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
    )


def get_access_token_from_cookie(request: Request) -> str | None:
    """Read the access JWT strictly from the HttpOnly cookie (never Authorization/localStorage)."""
    settings = get_settings()
    return request.cookies.get(settings.ACCESS_COOKIE_NAME)


def get_refresh_token_from_cookie(request: Request) -> str | None:
    """Read the refresh JWT strictly from the path-scoped HttpOnly cookie."""
    settings = get_settings()
    return request.cookies.get(settings.REFRESH_COOKIE_NAME)
