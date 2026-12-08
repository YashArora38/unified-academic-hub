"""End-to-end functional tests for Unified Teacher Dashboard & Holistic Tracking APIs."""

from types import SimpleNamespace

from fastapi.testclient import TestClient
import httpx
from postgrest import SyncPostgrestClient
import pytest

from app.core.rate_limit import limiter
from app.db.supabase import AcademicRepository, get_repository
from app.main import app


@pytest.fixture(autouse=True)
def reset_state():
    limiter.reset()
    get_repository().reset_demo_store()
    yield
    limiter.reset()


@pytest.fixture
def authed_client():
    client = TestClient(app, base_url="https://localhost")
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "prof.ananya@chitkara.edu.in", "password": "SecureHub#2026!"},
    )
    assert resp.status_code == 200
    return client


def test_supabase_paginates_course_attendance_and_submissions():
    def return_page(request: httpx.Request) -> httpx.Response:
        params = request.url.params
        assert params.get_list("order") == ["id.asc"]
        assert len(params.get_list("offset")) == len(params.get_list("limit")) == 1
        offset, limit = int(params["offset"]), int(params["limit"])
        size = 1600 if request.url.path.endswith("/attendance_records") else 1240
        return httpx.Response(200, json=[{"id": i} for i in range(offset, min(size, offset + limit))])

    with httpx.Client(transport=httpx.MockTransport(return_page)) as http:
        postgrest = SyncPostgrestClient("http://postgrest-test.invalid", http_client=http)
        repo = object.__new__(AcademicRepository)
        repo._client = SimpleNamespace(table=postgrest.from_)
        repo.list_assessments_by_course = lambda _: [{"id": "assessment-id"}]
        assert repo.list_attendance_by_course("course-id") == [{"id": i} for i in range(1600)]
        assert repo.list_submissions_for_course("course-id") == [{"id": i} for i in range(1240)]


def test_record_and_grade_assignment_for_late_enrollee(authed_client: TestClient):
    client = authed_client
    course_id = next(course["id"] for course in client.get("/api/v1/classes").json() if course["code"] == "CS201")
    created = client.post("/api/v1/assessments", json={
        "course_id": course_id, "title": "Assignment submission regression",
        "assessment_type": "assignment", "max_score": 20, "due_date": "2026-12-15",
    })
    assert created.status_code == 201
    assignment_id = created.json()["id"]
    enrolled = client.post(f"/api/v1/classes/{course_id}/students", json={
        "roll_number": "240399", "full_name": "Late Enrollment", "email": "late.enrollment@example.com",
    })
    assert enrolled.status_code == 201
    student_id = enrolled.json()["id"]
    assignment_path = f"/api/v1/assessments/{assignment_id}"
    submission_path = f"{assignment_path}/submissions/{student_id}"
    rows = client.get(assignment_path).json()["submissions"]
    assert next(row for row in rows if row["student_id"] == student_id)["status"] == "pending"
    assert client.get(submission_path).json()["status"] == "pending"
    payload = {"submitted_text": "A stack follows last in, first out."}
    first = client.put(submission_path, json=payload)
    assert first.status_code == 200
    assert first.json()["status"] == "submitted"
    assert client.put(submission_path, json=payload).json()["id"] == first.json()["id"]
    assert client.put(submission_path, json={"submitted_text": "A replacement"}).status_code == 409

    graded = client.post(f"{assignment_path}/evaluate", json={"student_id": student_id, "score": 19})
    assert graded.status_code == 200
    assert graded.json()["submitted_text"] == payload["submitted_text"]
    assert client.put(submission_path, json=payload).status_code == 409
    assert client.get(submission_path).json()["score"] == 19


def test_unified_overview_attendance_assessment_and_interventions(authed_client: TestClient):
    courses = authed_client.get("/api/v1/classes").json()
    assert len(courses) >= 1
    course_id = courses[0]["id"]

    overview = authed_client.get(f"/api/v1/classes/{course_id}/overview").json()
    students = overview["students"]
    assert len(students) >= 3
    assert any(st["risk_level"] in ("critical", "watch") for st in students)

    target_student = students[0]

    # 1-click attendance mark
    mark_resp = authed_client.post(
        f"/api/v1/attendance/{course_id}/mark",
        json={
            "session_date": "2026-12-03",
            "marks": [{"student_id": target_student["id"], "status": "present"}],
        },
    )
    assert mark_resp.status_code == 200
    assert mark_resp.json()["updated_count"] == 1

    # Create inclusive assessment
    create_resp = authed_client.post(
        "/api/v1/assessments",
        json={
            "course_id": course_id,
            "title": "Quiz 2: Inclusive Auth",
            "description": "Short security comprehension check",
            "assessment_type": "quiz",
            "max_score": 20,
            "due_date": "2026-12-15",
            "inclusive_options": {
                "extra_time_percent": 25,
                "audio_prompts": True,
                "dyslexia_friendly_layout": True,
            },
            "questions": [{"prompt": "Why use SameSite=Strict?", "points": 20}],
        },
    )
    assert create_resp.status_code == 201
    created_assessment = create_resp.json()
    assert created_assessment["title"] == "Quiz 2: Inclusive Auth"

    # Evaluate submission
    eval_resp = authed_client.post(
        f"/api/v1/assessments/{created_assessment['id']}/evaluate",
        json={
            "student_id": target_student["id"],
            "score": 18,
            "feedback": "Clear explanation of CSRF protection.",
        },
    )
    assert eval_resp.status_code == 200
    assert eval_resp.json()["status"] == "evaluated"
    assert eval_resp.json()["score"] == 18

    # Score above max_score must be rejected
    bad_eval = authed_client.post(
        f"/api/v1/assessments/{created_assessment['id']}/evaluate",
        json={
            "student_id": target_student["id"],
            "score": 999,
            "feedback": "Invalid score",
        },
    )
    assert bad_eval.status_code == 422

    # Log timely intervention
    int_resp = authed_client.post(
        f"/api/v1/classes/{course_id}/interventions",
        json={
            "student_id": target_student["id"],
            "action_type": "1-on-1 Check-in",
            "note": "Scheduled accessible study plan review.",
        },
    )
    assert int_resp.status_code == 201
    assert int_resp.json()["student_id"] == target_student["id"]


def test_50_students_quiz_assignment_audit_and_csv_export(authed_client: TestClient):
    courses = authed_client.get("/api/v1/classes").json()
    assert len(courses) == 3
    assert [c["code"] for c in courses] == ["AI202", "CS201", "CS304"]

    cs201 = next(c for c in courses if c["code"] == "CS201")
    assert cs201["student_count"] == 200

    overview = authed_client.get(f"/api/v1/classes/{cs201['id']}/overview").json()
    rolls = sorted(s["roll_number"] for s in overview["students"])
    assert len(rolls) == 200
    assert rolls[0] == "240101"
    assert rolls[-1] == "240300"

    # Quiz & Assignment inspection endpoints
    assessments = authed_client.get(f"/api/v1/assessments/course/{cs201['id']}").json()
    quiz = next(a for a in assessments if a["assessment_type"] == "quiz")
    assert len(quiz["questions"]) >= 2
    assert len(quiz["questions"][0]["options"]) == 4

    quiz_detail = authed_client.get(f"/api/v1/assessments/{quiz['id']}").json()
    assert len(quiz_detail["submissions"]) == 200

    assignment = next(
        a for a in assessments if a["assessment_type"] == "assignment" and a["max_score"] == 50.0
    )
    submitted_item = next(s for s in assignment["submissions"] if s["status"] == "submitted")
    sub_detail = authed_client.get(
        f"/api/v1/assessments/{assignment['id']}/submissions/{submitted_item['student_id']}"
    ).json()
    assert len(sub_detail["code_artifact"]) > 20
    assert len(sub_detail["deliverables"]) >= 1

    # Rubric evaluation
    rubric_eval = authed_client.post(
        f"/api/v1/assessments/{assignment['id']}/evaluate",
        json={
            "student_id": submitted_item["student_id"],
            "score": 44.5,
            "feedback": "Strong cookie isolation and Pydantic nh3 validation.",
            "rubric_scores": {"architecture": 18.0, "security": 14.0, "code_quality": 12.5},
        },
    )
    assert rubric_eval.status_code == 200
    assert rubric_eval.json()["rubric_scores"]["security"] == 14.0

    # Audit telemetry endpoint
    audit_resp = authed_client.get("/api/v1/classes/audit-logs")
    assert audit_resp.status_code == 200
    audit_data = audit_resp.json()
    assert "HttpOnly=True" in audit_data["posture"]["cookie_policy"]
    assert any(ev["event_type"] == "GRADE_EVALUATION_COMMIT" for ev in audit_data["events"])

    # Safe CSV export
    csv_resp = authed_client.get(f"/api/v1/classes/{cs201['id']}/export-csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    lines = csv_resp.text.strip().splitlines()
    assert len(lines) == 201


def test_student_enrollment_assessment_delete_and_metrics(authed_client: TestClient):
    # Health & System Metrics endpoints
    health = authed_client.get("/health")
    assert health.status_code == 200
    assert health.json()["database_engine"] in ("in-memory-fallback", "supabase-postgresql")

    metrics = authed_client.get("/api/v1/system/metrics")
    assert metrics.status_code == 200
    assert metrics.json()["table_counts"]["students"] == 200
    assert len(metrics.json()["security_layers"]) >= 6

    # Enroll new student into CS201
    courses = authed_client.get("/api/v1/classes").json()
    cs201 = next(c for c in courses if c["code"] == "CS201")
    enroll_resp = authed_client.post(
        f"/api/v1/classes/{cs201['id']}/students",
        json={
            "roll_number": "240399",
            "full_name": "Karanveer Singh",
            "email": "karanveer.240399@chitkara.edu.in",
            "accommodations": ["Dyslexia Support"],
            "learning_profile_notes": "Prefers structured bullets and audio summaries.",
        },
    )
    assert enroll_resp.status_code == 201
    assert enroll_resp.json()["roll_number"] == "240399"

    # Duplicate roll number rejected with 409
    dup_resp = authed_client.post(
        f"/api/v1/classes/{cs201['id']}/students",
        json={
            "roll_number": "240399",
            "full_name": "Duplicate Student",
            "email": "dup@chitkara.edu.in",
        },
    )
    assert dup_resp.status_code == 409

    # Create then delete an assessment
    created_a = authed_client.post(
        "/api/v1/assessments",
        json={
            "course_id": cs201["id"],
            "title": "Temp Diagnostic Quiz",
            "description": "Will be deleted",
            "assessment_type": "quiz",
            "max_score": 10,
            "due_date": "2026-12-22",
            "questions": [{"prompt": "What is RLS?", "points": 10}],
        },
    ).json()
    del_resp = authed_client.delete(f"/api/v1/assessments/{created_a['id']}")
    assert del_resp.status_code == 204
    assert authed_client.get(f"/api/v1/assessments/{created_a['id']}").status_code == 404


def test_full_faculty_lifecycle_registration_otp_to_relogin_persistence(monkeypatch):
    captured = {}

    async def fake_send_otp(**kwargs):
        captured["otp"] = kwargs["otp_code"]
        return {"delivered": True, "channel": "test-capture"}

    monkeypatch.setattr("app.api.routes.auth.send_otp_email", fake_send_otp)

    client = TestClient(app, base_url="https://localhost")

    # 1. Authorized Teacher Registration
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "teacher_id": "CU-FAC-1004",
            "email": "e2efaculty@chitkara.edu.in",
            "full_name": "Prof. E2E Faculty",
            "phone_number": "+919876540001",
            "department": "Cybersecurity & Cloud Systems",
            "designation": "Assistant Professor",
            "campus": "Rajpura Campus (Punjab)",
            "subjects_taught": "Cloud Security Lab",
            "password": "FacultySecure#Pass2026",
            "confirm_password": "FacultySecure#Pass2026",
            "role": "teacher",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["requires_email_verification"] is True

    # Immediate resend should hit 30s cooldown (429)
    early_resend = client.post("/api/v1/auth/resend-otp", json={"email": "e2efaculty@chitkara.edu.in"})
    assert early_resend.status_code == 429

    # Wrong OTP rejected (401)
    bad_otp = client.post(
        "/api/v1/auth/verify-email",
        json={"email": "e2efaculty@chitkara.edu.in", "otp": "000000"},
    )
    assert bad_otp.status_code == 401

    # 2. Verify Real Email OTP
    good_otp = client.post(
        "/api/v1/auth/verify-email",
        json={"email": "e2efaculty@chitkara.edu.in", "otp": captured["otp"]},
    )
    assert good_otp.status_code == 200
    assert good_otp.json()["user"]["email_verified"] is True

    # 3. Dashboard -> Starter course + 50 provisioned students
    courses = client.get("/api/v1/classes").json()
    assert len(courses) >= 1
    cid = courses[0]["id"]

    # 4. Student Enrollment
    st = client.post(
        f"/api/v1/classes/{cid}/students",
        json={
            "roll_number": "240901",
            "full_name": "E2E Enrolled Learner",
            "email": "e2e.240901@chitkara.edu.in",
            "accommodations": ["Dyslexia Support"],
        },
    )
    assert st.status_code == 201
    enrolled_id = st.json()["id"]

    # 5. Attendance Marking
    att = client.post(
        f"/api/v1/attendance/{cid}/mark",
        json={
            "session_date": "2026-12-09",
            "marks": [{"student_id": enrolled_id, "status": "present"}],
        },
    )
    assert att.status_code == 200

    # 6. Assessment Creation & Grading
    assess = client.post(
        "/api/v1/assessments",
        json={
            "course_id": cid,
            "title": "E2E Cloud Lab Quiz",
            "description": "Verification quiz",
            "assessment_type": "quiz",
            "max_score": 20,
            "due_date": "2026-12-28",
            "questions": [{"prompt": "Explain RLS.", "points": 20}],
        },
    )
    assert assess.status_code == 201
    aid = assess.json()["id"]

    grade = client.post(
        f"/api/v1/assessments/{aid}/evaluate",
        json={"student_id": enrolled_id, "score": 19, "feedback": "Well explained."},
    )
    assert grade.status_code == 200

    # 7. Logout -> Login Again -> Verify Persistence
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    relogin = client.post(
        "/api/v1/auth/login",
        json={
            "teacher_id": "CU-FAC-1004",
            "email": "e2efaculty@chitkara.edu.in",
            "password": "FacultySecure#Pass2026",
        },
    )
    assert relogin.status_code == 200

    overview = client.get(f"/api/v1/classes/{cid}/overview", params={"session_date": "2026-12-09"}).json()
    matched = next(s for s in overview["students"] if s["id"] == enrolled_id)
    assert matched["latest_attendance_status"] == "present"
    assert matched["average_score_pct"] == 95.0

