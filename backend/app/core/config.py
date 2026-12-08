"""Application configuration with strict security defaults."""

from functools import lru_cache
import secrets
from typing import Literal

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated runtime settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    APP_NAME: str = "Unified Academic Hub API"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: Literal["development", "testing", "production"] = "development"

    # Cryptographic JWT settings (HS256 pinned; ephemeral random key in dev if omitted)
    JWT_SECRET_KEY: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    JWT_ALGORITHM: Literal["HS256"] = "HS256"
    JWT_ISSUER: str = "unified-academic-hub"
    JWT_AUDIENCE: str = "unified-academic-hub-api"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=15, ge=5, le=60)
    REFRESH_TOKEN_EXPIRE_DAYS: int = Field(default=7, ge=1, le=30)

    # Strict CORS allowlist — wildcard "*" is explicitly forbidden
    ALLOWED_ORIGINS: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    # Strict HttpOnly, Secure, SameSite=Strict cookie defaults
    COOKIE_SECURE: bool = True
    COOKIE_SAMESITE: Literal["strict", "lax", "none"] = "strict"
    COOKIE_DOMAIN: str | None = None
    ACCESS_COOKIE_NAME: str = "uhub_access_token"
    REFRESH_COOKIE_NAME: str = "uhub_refresh_token"

    # Supabase PostgreSQL connection (service role key stays server-side only)
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    USE_DEMO_FALLBACK: bool = True

    # Chitkara TestPad Faculty Registry & Email Authentication (SMTP / Resend)
    AUTHORIZED_TEACHER_IDS: list[str] = Field(
        default_factory=lambda: [
            "CU-FAC-1001",
            "CU-FAC-1002",
            "CU-FAC-1003",
            "CU-FAC-1004",
            "CU-FAC-1005",
            "CU-FAC-2026",
        ]
    )
    REQUIRE_EMAIL_VERIFICATION: bool = True
    SMTP_HOST: str = ""
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@chitkara.edu.in"
    RESEND_API_KEY: str = ""

    # Server-side Groq AI configuration (never exposed to frontend)
    groq_api_key: str = Field(
        default="",
        validation_alias=AliasChoices("GROQ_API_KEY", "groq_api_key"),
    )
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    UNIVERSITY_MAIL_ADDRESS: str = "prof.ananya@chitkara.edu.in"
    FACULTY_INVITE_CODE: str = ""
    TRUSTED_PROXY_COUNT: int = Field(default=0, ge=0, le=5)
    MAX_REQUEST_BODY_BYTES: int = Field(default=262144, ge=1024, le=5242880)

    @field_validator("ALLOWED_ORIGINS")
    @classmethod
    def validate_allowed_origins(cls, origins: list[str]) -> list[str]:
        cleaned: list[str] = []
        for origin in origins:
            stripped = origin.strip().rstrip("/")
            if stripped == "*" or "*" in stripped:
                raise ValueError("Wildcard origins are forbidden by security policy.")
            if not (stripped.startswith("https://") or stripped.startswith("http://localhost") or stripped.startswith("http://127.0.0.1")):
                raise ValueError(f"Insecure or malformed CORS origin rejected: {origin}")
            cleaned.append(stripped)
        if not cleaned:
            raise ValueError("At least one explicit origin must be configured.")
        return cleaned

    @model_validator(mode="after")
    def enforce_production_hardening(self) -> "Settings":
        if len(self.JWT_SECRET_KEY) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters.")
        if self.ENVIRONMENT == "production":
            if "replace-with" in self.JWT_SECRET_KEY.lower():
                raise ValueError("Production requires an explicit cryptographically strong JWT_SECRET_KEY.")
            if not self.COOKIE_SECURE:
                raise ValueError("COOKIE_SECURE must be True in production.")
            if self.COOKIE_SAMESITE != "strict":
                raise ValueError("COOKIE_SAMESITE must be 'strict' in production.")
            if not self.SUPABASE_URL or not self.SUPABASE_SERVICE_ROLE_KEY:
                raise ValueError("Supabase credentials are mandatory in production.")
            self.USE_DEMO_FALLBACK = False
        return self

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT == "production"


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
