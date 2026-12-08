"""Cryptographic primitives: Argon2id password hashing and strict JWT handling."""

from datetime import datetime, timedelta, timezone
import hashlib
from typing import Any, Literal
import uuid

import jwt
from jwt import InvalidTokenError
from pwdlib import PasswordHash

from app.core.config import get_settings

# Argon2id password hasher (OWASP recommended, memory-hard, immune to bcrypt 72-byte truncation)
_password_hasher = PasswordHash.recommended()

# Precomputed dummy hash to equalize response timing when an unknown email is queried
_DUMMY_PASSWORD_HASH = _password_hasher.hash("timing-attack-mitigation-placeholder-secret")


class TokenError(Exception):
    """Raised when a JWT fails signature, expiry, claim, or type validation."""


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, hashed_password: str | None) -> bool:
    """Verify password with constant-time dummy fallback to prevent user enumeration."""
    target_hash = hashed_password or _DUMMY_PASSWORD_HASH
    try:
        is_valid = _password_hasher.verify(plain_password, target_hash)
        return bool(hashed_password) and is_valid
    except Exception:
        return False


def hash_jti(jti: str) -> str:
    """Derive a non-reversible SHA-256 digest of a refresh token JTI for storage."""
    return hashlib.sha256(jti.encode("utf-8")).hexdigest()


def create_access_token(
    *,
    user_id: str,
    role: str,
    email: str,
) -> tuple[str, str, datetime]:
    """Mint a short-lived signed JWT access token."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    jti = str(uuid.uuid4())

    payload: dict[str, Any] = {
        "sub": user_id,
        "role": role,
        "email": email,
        "type": "access",
        "jti": jti,
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    encoded = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded, jti, expires_at


def create_refresh_token(
    *,
    user_id: str,
    family_id: str | None = None,
) -> tuple[str, str, str, datetime]:
    """Mint a signed refresh token bound to a rotation family."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    jti = str(uuid.uuid4())
    token_family = family_id or str(uuid.uuid4())

    payload: dict[str, Any] = {
        "sub": user_id,
        "type": "refresh",
        "jti": jti,
        "fam": token_family,
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    encoded = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded, jti, token_family, expires_at


def decode_token(token: str, expected_type: Literal["access", "refresh"]) -> dict[str, Any]:
    """Validate signature, pinned algorithm, issuer, audience, expiry, and token type."""
    settings = get_settings()
    if not token or len(token) > 4096:
        raise TokenError("Malformed or oversized token.")

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
            issuer=settings.JWT_ISSUER,
            audience=settings.JWT_AUDIENCE,
            options={
                "require": ["sub", "exp", "iat", "jti", "type", "iss", "aud"],
                "verify_signature": True,
                "verify_exp": True,
                "verify_iat": True,
                "verify_iss": True,
                "verify_aud": True,
            },
        )
    except InvalidTokenError as exc:
        raise TokenError("Invalid or expired authentication token.") from exc

    if payload.get("type") != expected_type:
        raise TokenError("Unexpected token type.")

    return payload
