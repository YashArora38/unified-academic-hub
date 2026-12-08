"""Rate limiting configuration via slowapi to mitigate brute-force and abuse."""

from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address


from app.core.config import get_settings


def get_client_identifier(request: Request) -> str:
    """Extract client IP safely, accounting for trusted reverse proxies without trusting spoofed headers."""
    settings = get_settings()
    if settings.TRUSTED_PROXY_COUNT > 0:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            if parts:
                idx = max(0, len(parts) - settings.TRUSTED_PROXY_COUNT)
                return parts[idx]
        real_ip = request.headers.get("x-real-ip")
        if real_ip:
            return real_ip.strip()
    return get_remote_address(request) or "127.0.0.1"


limiter = Limiter(
    key_func=get_client_identifier,
    headers_enabled=True,
)


async def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Return a standardized 429 response without leaking internal stack details."""
    from app.db.supabase import get_repository

    client_ip = get_client_identifier(request)
    try:
        get_repository().add_audit_log(
            event_type="RATE_LIMIT_TRIGGERED",
            severity="warning",
            actor_email="rate-limited-client@chitkara.edu.in",
            resource=f"{request.method} {request.url.path}",
            details="slowapi throttled request burst (HTTP 429).",
            ip_address=client_ip,
        )
    except Exception:
        pass

    retry_after = getattr(exc, "retry_after", None)
    headers = {"Retry-After": str(retry_after or 60)}
    return JSONResponse(
        status_code=429,
        content={
            "detail": "Rate limit exceeded. Too many requests from this client; please retry later."
        },
        headers=headers,
    )
