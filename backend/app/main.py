"""FastAPI application entry point with strict CORS, security headers, and rate limiting."""

import logging
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded

from app.api.routes import ai_tools, assessments, attendance, auth, classes, comms, system
from app.core.config import get_settings
from app.core.rate_limit import limiter, rate_limit_exceeded_handler
from app.db.supabase import get_repository

logger = logging.getLogger(__name__)


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
    )

    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)

    @app.middleware("http")
    async def security_guard_and_headers(request: Request, call_next):
        # Reject oversized payloads before body parsing to mitigate DoS
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit():
            if int(content_length) > settings.MAX_REQUEST_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request payload exceeds maximum allowed size."},
                )

        # Defense-in-depth Sec-Fetch-Site, Origin, and Referer enforcement on mutating requests
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            sec_fetch_site = (request.headers.get("sec-fetch-site") or "").lower()
            if sec_fetch_site == "cross-site":
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Cross-site fetch metadata rejected by security policy."},
                )

            origin = request.headers.get("origin")
            if origin:
                if origin.rstrip("/") not in settings.ALLOWED_ORIGINS:
                    return JSONResponse(
                        status_code=403,
                        content={"detail": "Cross-site origin rejected by security policy."},
                    )
            else:
                referer = request.headers.get("referer")
                if referer:
                    parsed = urlparse(referer)
                    referer_origin = f"{parsed.scheme}://{parsed.netloc}".rstrip("/")
                    if referer_origin not in settings.ALLOWED_ORIGINS:
                        return JSONResponse(
                            status_code=403,
                            content={"detail": "Referer origin rejected by security policy."},
                        )
                elif settings.is_production and request.headers.get("x-requested-with") != "XMLHttpRequest":
                    return JSONResponse(
                        status_code=403,
                        content={"detail": "Missing Origin/Referer on mutating production request."},
                    )

        response = await call_next(request)

        # Hardened HTTP response headers
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"

        if not request.url.path.startswith(("/docs", "/redoc", "/openapi.json")):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; frame-ancestors 'none'; base-uri 'self'"
            )

        if request.url.path.startswith(f"{settings.API_V1_PREFIX}/auth"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        if settings.is_production:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

        return response

    # Strict CORS policy — registered last so it executes outermost (handles preflights & errors)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept", "X-Requested-With"],
        max_age=600,
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error while serving %s", request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": "An internal error occurred while processing your request."},
        )

    @app.get("/health", tags=["Health"])
    def health_check():
        repo = get_repository()
        db_ok, db_msg = repo.check_database_health()
        payload = {
            "status": "ok" if db_ok else "error",
            "environment": settings.ENVIRONMENT,
            "database_engine": repo.database_engine,
            "database_status": db_msg,
            "ai_engine": settings.GROQ_MODEL if settings.groq_api_key else "fallback",
            "uptime_seconds": system.get_uptime_seconds(),
        }
        if not db_ok:
            return JSONResponse(status_code=503, content=payload)
        return payload

    app.include_router(auth.router, prefix=settings.API_V1_PREFIX)
    app.include_router(classes.router, prefix=settings.API_V1_PREFIX)
    app.include_router(attendance.router, prefix=settings.API_V1_PREFIX)
    app.include_router(assessments.router, prefix=settings.API_V1_PREFIX)
    app.include_router(ai_tools.router, prefix=settings.API_V1_PREFIX)
    app.include_router(comms.router, prefix=settings.API_V1_PREFIX)
    app.include_router(system.router, prefix=settings.API_V1_PREFIX)

    return app


app = create_app()
