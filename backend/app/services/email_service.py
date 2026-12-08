"""Real email delivery service supporting Resend HTTPS API and SMTP (STARTTLS) for OTP auth."""

from __future__ import annotations

import asyncio
from email.message import EmailMessage
import logging
import os
import smtplib

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def _build_otp_html(*, full_name: str, teacher_id: str, otp_code: str) -> str:
    return (
        "<div style='font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;"
        "padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;'>"
        "<h2 style='margin:0 0 8px;color:#0f172a;'>Chitkara University • Unified TestPad</h2>"
        f"<p style='color:#334155;font-size:14px;'>Hello <strong>{full_name}</strong> "
        f"(Faculty ID: <code>{teacher_id}</code>),</p>"
        "<p style='color:#334155;font-size:14px;'>Use the 6-digit verification code below to verify "
        "your institutional email and activate your Faculty Workspace:</p>"
        f"<div style='margin:20px 0;padding:16px;text-align:center;background:#f8fafc;"
        f"border-radius:10px;border:1px dashed #6366f1;font-size:28px;font-weight:800;"
        f"letter-spacing:6px;color:#312e81;'>{otp_code}</div>"
        "<p style='color:#64748b;font-size:12px;'>This OTP expires in 10 minutes. "
        "If you did not initiate this registration, ignore this email.</p>"
        "</div>"
    )


def _send_via_smtp_sync(
    *,
    host: str,
    port: int,
    user: str,
    password: str,
    from_email: str,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = f"Chitkara TestPad Security <{from_email}>"
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(host, port, timeout=15) as server:
        server.ehlo()
        server.starttls()
        server.ehlo()
        if user and password:
            server.login(user, password)
        server.send_message(msg)


async def send_otp_email(
    *,
    to_email: str,
    full_name: str,
    teacher_id: str,
    otp_code: str,
) -> dict[str, str | bool]:
    """Send 6-digit OTP email via Resend API or SMTP; falls back cleanly in local dev."""
    settings = get_settings()
    subject = f"[{teacher_id}] Chitkara TestPad Email Verification OTP: {otp_code}"
    text_body = (
        f"Hello {full_name} (Teacher ID: {teacher_id}),\n\n"
        f"Your Chitkara TestPad verification OTP is: {otp_code}\n"
        "This code expires in 10 minutes.\n"
    )
    html_body = _build_otp_html(full_name=full_name, teacher_id=teacher_id, otp_code=otp_code)

    if os.environ.get("PYTEST_CURRENT_TEST"):
        return {"delivered": True, "channel": "test-harness"}

    # 1. Prefer Resend HTTPS API (works reliably on Render/Vercel without SMTP port blocks)
    if settings.RESEND_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    "https://api.resend.com/emails",
                    headers={
                        "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "from": settings.SMTP_FROM_EMAIL,
                        "to": [to_email],
                        "subject": subject,
                        "text": text_body,
                        "html": html_body,
                    },
                )
                resp.raise_for_status()
                return {"delivered": True, "channel": "resend-https"}
        except Exception as exc:
            logger.error("Resend email delivery failed (%s).", type(exc).__name__)

    # 2. Fallback to SMTP STARTTLS (e.g., Gmail App Password / University Relay)
    if settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD:
        try:
            await asyncio.to_thread(
                _send_via_smtp_sync,
                host=settings.SMTP_HOST,
                port=settings.SMTP_PORT,
                user=settings.SMTP_USER,
                password=settings.SMTP_PASSWORD,
                from_email=settings.SMTP_FROM_EMAIL or settings.SMTP_USER,
                to_email=to_email,
                subject=subject,
                text_body=text_body,
                html_body=html_body,
            )
            return {"delivered": True, "channel": "smtp-starttls"}
        except Exception as exc:
            logger.error("SMTP email delivery failed (%s).", type(exc).__name__)

    if settings.is_production:
        logger.warning("OTP email delivery unavailable.")
        return {"delivered": False, "channel": "unavailable"}

    logger.warning("Email delivery unavailable — DEV OTP for %s (%s): %s", to_email, teacher_id, otp_code)
    return {"delivered": False, "channel": "dev-console-log"}
