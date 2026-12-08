"""Penetration-style security tests verifying cookies, rate limits, CORS, XSS/SQLi, and RBAC."""

from fastapi.testclient import TestClient
import pytest

from app.core.rate_limit import limiter
from app.db.supabase import get_repository
from app.main import app


@pytest.fixture(autouse=True)
def reset_state():
    limiter.reset()
    repo = get_repository()
    repo.reset_demo_store()
    yield
    limiter.reset()


@pytest.fixture
def client():
    # Use https:// base_url so TestClient preserves Secure cookies across subsequent requests
    return TestClient(app, base_url="https://localhost")


def _extract_set_cookie_headers(response) -> list[str]:
    return response.headers.get_list("set-cookie")


def test_login_sets_strict_httponly_secure_samesite_cookies_without_body_tokens(client: TestClient):
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert "access_token" not in body
    assert "refresh_token" not in body
    assert "password_hash" not in body["user"]
    assert body["user"]["email"] == "prof.ananya@chitkara.edu.in"

    cookies_raw = _extract_set_cookie_headers(resp)
    assert len(cookies_raw) == 2

    joined = "\n".join(c.lower() for c in cookies_raw)
    assert "uhub_access_token=" in joined
    assert "uhub_refresh_token=" in joined
    for raw in cookies_raw:
        lower = raw.lower()
        assert "httponly" in lower
        assert "secure" in lower
        assert "samesite=strict" in lower

    refresh_header = next(c for c in cookies_raw if "uhub_refresh_token=" in c)
    assert "path=/api/v1/auth" in refresh_header.lower()
    assert resp.headers.get("cache-control") == "no-store, no-cache, must-revalidate"


def test_auth_rate_limiting_blocks_bruteforce(client: TestClient):
    for _ in range(5):
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "prof.ananya@chitkara.edu.in", "password": "WrongPassword!99"},
        )
        assert resp.status_code == 401

    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "WrongPassword!99"},
    )
    assert blocked.status_code == 429
    assert "retry-after" in {k.lower() for k in blocked.headers.keys()}


def test_refresh_token_rotation_and_reuse_detection(client: TestClient):
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert login_resp.status_code == 200
    initial_refresh_cookie = login_resp.cookies.get("uhub_refresh_token")
    assert initial_refresh_cookie

    # Valid refresh rotates token
    refresh_resp = client.post("/api/v1/auth/refresh")
    assert refresh_resp.status_code == 200
    rotated_refresh_cookie = refresh_resp.cookies.get("uhub_refresh_token")
    assert rotated_refresh_cookie and rotated_refresh_cookie != initial_refresh_cookie

    # Presenting stolen/replayed initial refresh token revokes entire session family
    replay_client = TestClient(app, base_url="https://localhost")
    replay_client.cookies.set("uhub_refresh_token", initial_refresh_cookie)
    replay_resp = replay_client.post("/api/v1/auth/refresh")
    assert replay_resp.status_code == 401

    # Even the previously valid rotated token is now invalidated because family was revoked
    client.cookies.set("uhub_refresh_token", rotated_refresh_cookie)
    post_compromise_resp = client.post("/api/v1/auth/refresh")
    assert post_compromise_resp.status_code == 401


def test_strict_cors_and_origin_enforcement(client: TestClient):
    # Disallowed origin preflight must not return Access-Control-Allow-Origin
    preflight = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": "https://evil-attacker.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in {k.lower() for k in preflight.headers.keys()}

    # Mutating POST from disallowed origin must be blocked with 403
    evil_post = client.post(
        "/api/v1/auth/login",
        headers={"Origin": "https://evil-attacker.example"},
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert evil_post.status_code == 403

    # Allowed origin succeeds with exact reflected origin header
    good_post = client.post(
        "/api/v1/auth/login",
        headers={"Origin": "http://localhost:5173"},
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert good_post.status_code == 200
    assert good_post.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert good_post.headers.get("access-control-allow-credentials") == "true"


def test_xss_and_sqli_payloads_rejected_by_pydantic_validators(client: TestClient):
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert login_resp.status_code == 200

    courses = client.get("/api/v1/classes").json()
    course_id = courses[0]["id"]

    # XSS attempt in assessment creation
    xss_resp = client.post(
        "/api/v1/assessments",
        json={
            "course_id": course_id,
            "title": "<script>alert('xss')</script>",
            "description": "Quiz",
            "assessment_type": "quiz",
            "max_score": 20,
            "due_date": "2026-12-20",
        },
    )
    assert xss_resp.status_code == 422

    # SQL injection payload in identifier & note fields
    sqli_resp = client.post(
        f"/api/v1/classes/{course_id}/interventions",
        json={
            "student_id": "33333333-3333-4333-8333-333333333301'; DROP TABLE students; --",
            "action_type": "Check-in",
            "note": "Normal note",
        },
    )
    assert sqli_resp.status_code == 422

    sqli_note_resp = client.post(
        f"/api/v1/classes/{course_id}/interventions",
        json={
            "student_id": "33333333-3333-4333-8333-333333333301",
            "action_type": "Check-in",
            "note": "Check-in; DROP TABLE users; --",
        },
    )
    assert sqli_note_resp.status_code == 422


def test_unauthenticated_requests_denied_and_security_headers_present(client: TestClient):
    unauth = client.get("/api/v1/classes")
    assert unauth.status_code == 401
    assert unauth.headers.get("x-content-type-options") == "nosniff"
    assert unauth.headers.get("x-frame-options") == "DENY"
    assert "frame-ancestors 'none'" in unauth.headers.get("content-security-policy", "")


def test_tampered_or_unsigned_jwt_cookie_rejected(client: TestClient):
    # Crafted unsigned alg=none JWT must be rejected
    alg_none_token = "eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiIxMTExMTExMS0xMTExLTQxMTEtODExMS0xMTExMTExMTExMTEiLCJ0eXBlIjoiYWNjZXNzIn0."
    client.cookies.set("uhub_access_token", alg_none_token)
    resp = client.get("/api/v1/auth/me")
    assert resp.status_code == 401


def test_register_logout_and_me_cookie_lifecycle(client: TestClient, monkeypatch):
    # Unauthorized Teacher ID must be blocked with 403
    bad_tid = client.post(
        "/api/v1/auth/register",
        json={
            "teacher_id": "FAKE-9999",
            "email": "fake@chitkara.edu.in",
            "full_name": "Fake Teacher",
            "phone_number": "+919876543210",
            "department": "CSE",
            "designation": "Assistant Professor",
            "campus": "Rajpura Campus (Punjab)",
            "subjects_taught": "CS201",
            "password": "StrongFaculty#Password99",
            "confirm_password": "StrongFaculty#Password99",
            "role": "teacher",
        },
    )
    assert bad_tid.status_code == 403

    # Capture generated OTP via monkeypatch for automated verification
    captured = {}

    async def fake_send_otp(**kwargs):
        captured["otp"] = kwargs["otp_code"]
        return {"delivered": True, "channel": "test-capture"}

    monkeypatch.setattr("app.api.routes.auth.send_otp_email", fake_send_otp)

    reg_resp = client.post(
        "/api/v1/auth/register",
        json={
            "teacher_id": "CU-FAC-1002",
            "email": "newprof@chitkara.edu.in",
            "full_name": "Prof. Vikram Sethi",
            "phone_number": "+919811223344",
            "department": "Design & Accessibility",
            "designation": "Associate Professor",
            "campus": "Rajpura Campus (Punjab)",
            "subjects_taught": "Inclusive UX Engineering",
            "password": "StrongFaculty#Password99",
            "confirm_password": "StrongFaculty#Password99",
            "role": "teacher",
        },
    )
    assert reg_resp.status_code == 201
    assert reg_resp.json()["requires_email_verification"] is True
    assert reg_resp.json()["teacher_id"] == "CU-FAC-1002"
    assert len(captured["otp"]) == 6

    # Login before verifying email OTP must be rejected (403)
    unverified_login = client.post(
        "/api/v1/auth/login",
        json={"email": "newprof@chitkara.edu.in", "password": "StrongFaculty#Password99"},
    )
    assert unverified_login.status_code == 403

    # Verify email OTP -> sets HttpOnly session cookies and provisions course
    verify_resp = client.post(
        "/api/v1/auth/verify-email",
        json={"email": "newprof@chitkara.edu.in", "otp": captured["otp"]},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["user"]["email_verified"] is True
    assert verify_resp.json()["user"]["teacher_id"] == "CU-FAC-1002"

    me_resp = client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["full_name"] == "Prof. Vikram Sethi"

    # Newly verified teacher should have an auto-provisioned course ready
    courses_resp = client.get("/api/v1/classes")
    assert courses_resp.status_code == 200
    assert len(courses_resp.json()) >= 1

    logout_resp = client.post("/api/v1/auth/logout")
    assert logout_resp.status_code == 200

    after_logout = client.get("/api/v1/auth/me")
    assert after_logout.status_code == 401


def test_xss_blocked_and_rate_limited_on_comms_and_ai_routes(client: TestClient):
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert login_resp.status_code == 200

    courses = client.get("/api/v1/classes").json()
    course_id = courses[0]["id"]

    # Stored XSS payload rejected by nh3/Pydantic validator on /comms/message
    xss_msg = client.post(
        "/api/v1/comms/message",
        json={
            "course_id": course_id,
            "student_id": "33333333-3333-4333-8333-333333333301",
            "subject": "Notice",
            "body": "<script>alert(1)</script>",
            "send_email": True,
        },
    )
    assert xss_msg.status_code == 422

    # Stored XSS payload rejected on /ai/generate-quiz
    xss_ai = client.post(
        "/api/v1/ai/generate-quiz",
        json={
            "course_id": course_id,
            "syllabus_text": "Security unit <script>alert(1)</script>",
            "num_questions": 3,
            "difficulty": "beginner",
            "include_inclusive_variant": True,
        },
    )
    assert xss_ai.status_code == 422

    # Verify AI route works cleanly and enforces rate limit (10/minute)
    for _ in range(10):
        ok_ai = client.post(
            "/api/v1/ai/generate-quiz",
            json={
                "course_id": course_id,
                "syllabus_text": "HttpOnly cookies, Argon2id hashing, and WCAG AAA accessibility.",
                "num_questions": 3,
                "difficulty": "intermediate",
                "include_inclusive_variant": True,
            },
        )
        assert ok_ai.status_code == 200
        assert len(ok_ai.json()["questions"]) == 3

    rate_limited = client.post(
        "/api/v1/ai/generate-quiz",
        json={
            "course_id": course_id,
            "syllabus_text": "HttpOnly cookies, Argon2id hashing, and WCAG AAA accessibility.",
            "num_questions": 3,
            "difficulty": "intermediate",
            "include_inclusive_variant": True,
        },
    )
    assert rate_limited.status_code == 429


def test_comms_broadcast_notes_simplifier_and_ai_copilot(client: TestClient):
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert login_resp.status_code == 200

    courses = client.get("/api/v1/classes").json()
    cs201 = next(c for c in courses if c["code"] == "CS201")

    # Direct message + University Mail outbox sync
    dm = client.post(
        "/api/v1/comms/message",
        json={
            "course_id": cs201["id"],
            "student_id": "33333333-3333-4333-8333-333333333301",
            "subject": "Office Hours Slot",
            "body": "Please meet at 4 PM for inclusive study pack review.",
            "send_email": True,
        },
    )
    assert dm.status_code == 201
    assert dm.json()["email_synced"] is True

    # Batch broadcast to entire 200-student batch
    bc = client.post(
        "/api/v1/comms/broadcast",
        json={
            "course_id": cs201["id"],
            "audience": "all_batch",
            "subject": "Quiz 2 Extended Time Active",
            "body": "All accommodations are enabled for tomorrow's quiz.",
            "send_email": True,
        },
    )
    assert bc.status_code == 201
    assert bc.json()["recipient_count"] == 200
    assert bc.json()["outbox_entry"]["delivery_status"] == "In demo outbox"

    # Notes simplifier
    simp = client.post(
        "/api/v1/ai/simplify-notes",
        json={
            "course_id": cs201["id"],
            "raw_notes": "HttpOnly cookies block script reads. SameSite=Strict stops CSRF.",
            "reading_level": "dyslexia_friendly",
        },
    )
    assert simp.status_code == 200
    assert len(simp.json()["summary_bullets"]) >= 1

    # AI Grading Co-Pilot on assignment
    assessments = client.get(f"/api/v1/assessments/course/{cs201['id']}").json()
    assignment = next(a for a in assessments if a["assessment_type"] == "assignment")
    copilot = client.post(
        f"/api/v1/assessments/{assignment['id']}/ai-evaluate",
        json={"student_id": "33333333-3333-4333-8333-333333333301"},
    )
    assert copilot.status_code == 200
    assert copilot.json()["suggested_score"] > 0
    assert "architecture" in copilot.json()["rubric_scores"]

    # AI Draft Mail / Announcement (XSS blocked + valid draft succeeds)
    bad_draft = client.post(
        "/api/v1/ai/draft-announcement",
        json={
            "course_id": cs201["id"],
            "audience": "all_batch",
            "topic_hint": "Notice <script>alert(1)</script>",
        },
    )
    assert bad_draft.status_code == 422

    ok_draft = client.post(
        "/api/v1/ai/draft-announcement",
        json={
            "course_id": cs201["id"],
            "audience": "attendance_defaulters",
            "topic_hint": "Office hours and inclusive quiz accommodations reminder",
        },
    )
    assert ok_draft.status_code == 200
    assert len(ok_draft.json()["body"]) > 20


def test_sec_fetch_site_cross_site_and_oversized_payload_blocked(client: TestClient):
    blocked_fetch = client.post(
        "/api/v1/auth/login",
        headers={"Sec-Fetch-Site": "cross-site"},
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert blocked_fetch.status_code == 403

    oversized = client.post(
        "/api/v1/auth/login",
        headers={"Content-Length": "9999999"},
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert oversized.status_code == 413


def test_audit_log_isolation_and_astra_live_endpoints(client: TestClient, monkeypatch):
    captured = {}

    async def fake_send_otp(**kwargs):
        captured["otp"] = kwargs["otp_code"]
        return {"delivered": True, "channel": "test-capture"}

    monkeypatch.setattr("app.api.routes.auth.send_otp_email", fake_send_otp)

    # New teacher should not see prof.ananya's audit events
    client.post(
        "/api/v1/auth/register",
        json={
            "teacher_id": "CU-FAC-1003",
            "email": "otherprof@chitkara.edu.in",
            "full_name": "Prof. Other",
            "phone_number": "+919876500001",
            "department": "CSE",
            "designation": "Assistant Professor",
            "campus": "Rajpura Campus (Punjab)",
            "subjects_taught": "Algorithms",
            "password": "StrongFaculty#Password99",
            "confirm_password": "StrongFaculty#Password99",
            "role": "teacher",
        },
    )
    client.post(
        "/api/v1/auth/verify-email",
        json={"email": "otherprof@chitkara.edu.in", "otp": captured["otp"]},
    )
    logs_resp = client.get("/api/v1/classes/audit-logs")
    assert logs_resp.status_code == 200
    actor_emails = {ev["actor_email"] for ev in logs_resp.json()["events"]}
    assert "prof.ananya@chitkara.edu.in" not in actor_emails

    # Sign in as prof.ananya and test live topic fetcher + Astra Co-Pilot
    client.post("/api/v1/auth/logout")
    client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    courses = client.get("/api/v1/classes").json()
    cs201_id = next(c["id"] for c in courses if c["code"] == "CS201")

    live_resp = client.post(
        "/api/v1/ai/fetch-live-topic",
        json={"course_id": cs201_id, "topic": "Zero Trust Architecture"},
    )
    assert live_resp.status_code == 200
    assert len(live_resp.json()["summary_text"]) > 20

    xss_astra = client.post(
        "/api/v1/ai/astra-chat",
        json={"course_id": cs201_id, "question": "<script>alert(1)</script>", "include_live_web": False},
    )
    assert xss_astra.status_code == 422

    ok_astra = client.post(
        "/api/v1/ai/astra-chat",
        json={
            "course_id": cs201_id,
            "question": "How should I support at-risk students this week?",
            "include_live_web": True,
        },
    )
    assert ok_astra.status_code == 200
    assert len(ok_astra.json()["answer"]) > 20


