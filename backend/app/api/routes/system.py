"""Live backend architecture, database row-count metrics, and security layer telemetry."""

import time
from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.api.deps import require_teacher_or_admin
from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.db.supabase import AcademicRepository, get_repository
from app.schemas.academic import SystemMetricsResponse

router = APIRouter(prefix="/system", tags=["System Architecture & Metrics"])

_APP_START_TIME = time.monotonic()


def get_uptime_seconds() -> float:
    return round(time.monotonic() - _APP_START_TIME, 2)


@router.get("/metrics", response_model=SystemMetricsResponse)
@limiter.limit("30/minute")
def get_system_metrics(
    request: Request,
    response: Response,
    current_user: dict[str, Any] = Depends(require_teacher_or_admin),
    repo: AcademicRepository = Depends(get_repository),
) -> SystemMetricsResponse:
    """Return live relational database counts, engine details, and active security controls."""
    settings = get_settings()
    return SystemMetricsResponse(
        status="ok",
        environment=settings.ENVIRONMENT,
        database_engine=repo.database_engine,
        ai_engine=f"groq:{settings.GROQ_MODEL}" if settings.groq_api_key else "deterministic-fallback",
        uptime_seconds=get_uptime_seconds(),
        table_counts=repo.get_table_counts(),
        security_layers=[
            "Argon2id Memory-Hard Password Hashing",
            "HS256 JWT + Refresh Token Family Reuse Detection",
            "HttpOnly + Secure + SameSite=Strict Cookies",
            "Origin / Referer / Sec-Fetch-Site CSRF Guard",
            "SlowAPI Trusted-Proxy Rate Limiting",
            "Pydantic v2 + Rust nh3 XSS/SQLi Sanitization",
            "LLM Prompt-Injection Isolation (<untrusted_*>)",
            "SSRF-Safe Live Wikipedia & OpenAlex Grounding",
        ],
    )
