"""One-command seeder to push 200 students, authorized Teacher IDs, courses, and assessments to Supabase PostgreSQL."""

from __future__ import annotations

from datetime import datetime, timezone
from getpass import getpass
import os
from pathlib import Path
import sys

# Ensure backend/ is on sys.path when executed directly
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from supabase import create_client

from app.core.config import Settings
from app.core.security import hash_password
from app.db.supabase import AcademicRepository


def _chunked(items: list[dict], size: int = 200):
    for i in range(0, len(items), size):
        yield items[i : i + size]


def main() -> None:
    settings = Settings(_env_file=BACKEND_DIR / ".env")
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        print("ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env before seeding Supabase.")
        sys.exit(1)

    client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)

    # Build deterministic 200-student seed payload without needing demo mode
    repo_dummy = object.__new__(AcademicRepository)
    repo_dummy._settings = settings
    existing = (
        client.table("users").select("id,created_at")
        .eq("email", "prof.ananya@chitkara.edu.in").execute().data
    )
    seed_date = datetime.fromisoformat(existing[0]["created_at"]).date() if existing else datetime.now(timezone.utc).date()
    seed = AcademicRepository._build_demo_store(repo_dummy, seed_date)
    starter = seed["users"][0]
    if not existing:
        password = os.getenv("SEED_FACULTY_PASSWORD") or getpass("Choose a private cloud demo faculty password: ")
        if not 12 <= len(password) <= 128 or password != password.strip() or password == "SecureHub#2026!":
            sys.exit("Use a private cloud demo password of 12 to 128 characters.")
        starter["password_hash"] = hash_password(password)
    elif existing[0]["id"] != starter["id"]:
        sys.exit("The starter email belongs to an existing account. Seed a dedicated demo project.")

    print(f"Seeding Supabase at {settings.SUPABASE_URL} ...")

    # 1. Users (Faculty) — preserve existing accounts without overwriting passwords/profiles
    client.table("users").upsert(seed["users"], on_conflict="email", ignore_duplicates=True).execute()
    print(f"  -> Seeded {len(seed['users'])} starter faculty user(s) (existing preserved).")

    # 2. Authorized Teacher IDs Registry — preserve claimed status
    client.table("authorized_teachers").upsert(
        seed["authorized_teachers"], on_conflict="teacher_id", ignore_duplicates=True
    ).execute()
    print(f"  -> Seeded {len(seed['authorized_teachers'])} authorized Teacher ID(s).")

    # 3. Courses
    client.table("courses").upsert(seed["courses"], on_conflict="code", ignore_duplicates=True).execute()
    print(f"  -> Seeded {len(seed['courses'])} course(s).")

    # 4. 200 Students + Course Enrollments
    student_rows = []
    enrollment_rows = []
    for st in seed["students"]:
        student_rows.append(
            {
                "id": st["id"],
                "roll_number": st["roll_number"],
                "full_name": st["full_name"],
                "email": st["email"],
                "course_id": st["course_id"],
                "accommodations": st["accommodations"],
                "learning_profile_notes": st["learning_profile_notes"],
                "guardian_contact": st["guardian_contact"],
            }
        )
        for cid in st["enrolled_course_ids"]:
            enrollment_rows.append({"course_id": cid, "student_id": st["id"]})

    for batch in _chunked(student_rows, 100):
        client.table("students").upsert(batch, on_conflict="roll_number", ignore_duplicates=True).execute()
    for batch in _chunked(enrollment_rows, 200):
        client.table("course_enrollments").upsert(
            batch, on_conflict="course_id,student_id", ignore_duplicates=True
        ).execute()
    print(f"  -> Upserted {len(student_rows)} students and {len(enrollment_rows)} enrollments.")

    # 5. Attendance Records
    for batch in _chunked(seed["attendance_records"], 250):
        client.table("attendance_records").upsert(
            batch, on_conflict="course_id,student_id,session_date", ignore_duplicates=True
        ).execute()
    print(f"  -> Upserted {len(seed['attendance_records'])} attendance records.")

    # 6. Assessments & Submissions
    client.table("assessments").upsert(seed["assessments"], on_conflict="id", ignore_duplicates=True).execute()
    for batch in _chunked(seed["assessment_submissions"], 250):
        client.table("assessment_submissions").upsert(
            batch, on_conflict="assessment_id,student_id", ignore_duplicates=True
        ).execute()
    print(
        f"  -> Upserted {len(seed['assessments'])} assessments and {len(seed['assessment_submissions'])} submissions."
    )

    # 7. Interventions, Audit Logs, Comms & Mail Outbox
    client.table("interventions").upsert(seed["interventions"], on_conflict="id", ignore_duplicates=True).execute()
    client.table("audit_logs").upsert(seed["audit_logs"], on_conflict="id", ignore_duplicates=True).execute()
    client.table("comms_messages").upsert(seed["comms_messages"], on_conflict="id", ignore_duplicates=True).execute()
    client.table("university_mail_outbox").upsert(
        seed["university_mail_outbox"], on_conflict="id", ignore_duplicates=True
    ).execute()
    print("  -> Upserted interventions, audit logs, comms, and mail outbox.")
    print("Supabase seed complete! 200 students + Teacher IDs are live.")


if __name__ == "__main__":
    main()
