"""Centralized Pydantic input sanitization & injection-defense validators."""

import re
from typing import Annotated

import nh3
from pydantic import AfterValidator

_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_DANGEROUS_URI_RE = re.compile(r"(?i)(javascript|vbscript|data\s*:\s*text/html)\s*:")
_SQLI_HEURISTIC_RE = re.compile(
    r"(?i)(?:\bunion\b\s+\bselect\b|\bdrop\b\s+\btable\b|;\s*--|\bor\b\s+1\s*=\s*1\b)"
)
_TAG_HINT_RE = re.compile(r"<\s*/?\s*[a-zA-Z!/?]")


def sanitize_text(
    value: str,
    *,
    max_length: int = 1000,
    allow_empty: bool = False,
    reject_markup: bool = True,
) -> str:
    """Strip unsafe HTML/XSS payloads, control bytes, and oversized strings."""
    if not isinstance(value, str):
        raise ValueError("Input must be a string.")

    cleaned = _CONTROL_CHAR_RE.sub("", value).strip()

    if _DANGEROUS_URI_RE.search(cleaned):
        raise ValueError("Unsafe URI scheme detected and blocked.")

    if _SQLI_HEURISTIC_RE.search(cleaned):
        raise ValueError("Suspicious injection syntax detected and blocked.")

    if reject_markup and _TAG_HINT_RE.search(cleaned):
        raise ValueError("HTML or script tags are not permitted in this field.")

    # Run Rust-backed Ammonia sanitizer stripping all tags & attributes
    sanitized = nh3.clean(cleaned, tags=set(), attributes={}).strip()

    if not allow_empty and not sanitized:
        raise ValueError("Field cannot be empty after sanitization.")

    if len(sanitized) > max_length:
        raise ValueError(f"Input exceeds maximum allowed length of {max_length} characters.")

    return sanitized


def validate_safe_short_text(value: str) -> str:
    return sanitize_text(value, max_length=160, allow_empty=False, reject_markup=True)


def validate_safe_long_text(value: str) -> str:
    return sanitize_text(value, max_length=2000, allow_empty=True, reject_markup=True)


def validate_required_long_text(value: str) -> str:
    return sanitize_text(value, max_length=2000, allow_empty=False, reject_markup=True)


def validate_safe_identifier(value: str) -> str:
    cleaned = sanitize_text(value, max_length=64, allow_empty=False, reject_markup=True)
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9\-_]{1,63}", cleaned):
        raise ValueError("Identifier may only contain letters, numbers, hyphens, and underscores.")
    return cleaned


SafeShortText = Annotated[str, AfterValidator(validate_safe_short_text)]
SafeOptionalLongText = Annotated[str, AfterValidator(validate_safe_long_text)]
SafeRequiredLongText = Annotated[str, AfterValidator(validate_required_long_text)]
SafeIdentifier = Annotated[str, AfterValidator(validate_safe_identifier)]
