"""Shared FastAPI dependencies for cookie-authenticated user extraction & RBAC."""

from typing import Any

from fastapi import Depends, HTTPException, Request, status

from app.core.cookies import get_access_token_from_cookie
from app.core.security import TokenError, decode_token
from app.db.supabase import AcademicRepository, get_repository
from app.services.auth_service import to_user_profile


def get_current_user(
    request: Request,
    repo: AcademicRepository = Depends(get_repository),
) -> dict[str, Any]:
    """Authenticate caller strictly from the HttpOnly access cookie."""
    token = get_access_token_from_cookie(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    try:
        payload = decode_token(token, expected_type="access")
    except TokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session cookie.",
        ) from exc

    user = repo.get_user_by_id(payload["sub"])
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user no longer exists.",
        )

    return to_user_profile(user)


def require_teacher_or_admin(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Enforce faculty/admin role-based access control."""
    if current_user["role"] not in ("teacher", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions for faculty operations.",
        )
    return current_user


def verify_course_ownership(
    repo: AcademicRepository,
    course_id: str,
    current_user: dict[str, Any],
) -> dict[str, Any]:
    """Prevent IDOR by confirming the course exists and belongs to the signed-in teacher."""
    course = repo.get_course(course_id)
    if not course:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found.",
        )
    if current_user["role"] != "admin" and course["teacher_id"] != current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this course.",
        )
    return course
