"""Supabase PostgreSQL data layer with parameterized queries, 200-student seed, and Teacher Registry."""

from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
import logging
from threading import Lock
from typing import Any, Callable
import uuid

from supabase import Client, create_client

from app.core.config import get_settings
from app.core.security import hash_password

logger = logging.getLogger(__name__)


_INDIAN_STUDENT_NAMES = [
    "Aarav Sharma",
    "Diya Nair",
    "Kabir Verma",
    "Meera Kulkarni",
    "Rohan Banerjee",
    "Ananya Iyer",
    "Vikramaditya Rao",
    "Ishaan Malhotra",
    "Sneha Deshpande",
    "Aditya Joshi",
    "Tanya Chatterjee",
    "Pranav Menon",
    "Ritika Agarwal",
    "Siddharth Krishnan",
    "Kavya Subramanian",
    "Devansh Patel",
    "Niharika Reddy",
    "Arjun Sengupta",
    "Pooja Bhatia",
    "Harshvardhan Tiwari",
    "Nandini Mishra",
    "Kunal Saxena",
    "Shreya Kapoor",
    "Varun Nambiar",
    "Aditi Gokhale",
    "Manav Choudhary",
    "Sakshi Srivastava",
    "Nikhil Bansal",
    "Tanvi Deshmukh",
    "Yashwant Chauhan",
    "Bhavna Pillai",
    "Rishabh Tripathi",
    "Kriti Sen",
    "Pranali Bhosale",
    "Omkar Joshi",
    "Deepika Rajagopal",
    "Tejaswi Rao",
    "Gaurav Mehta",
    "Lavanya Sundaram",
    "Parthasarathi Das",
    "Simran Kaur",
    "Akash Chaturvedi",
    "Vaishnavi Hegde",
    "Vivek Kulkarni",
    "Anjali Sinha",
    "Mayank Srivastava",
    "Divya Venkataraman",
    "Karthik Narayanan",
    "Pallavi Kulkarni",
    "Suryansh Verma",
]

_ACCOMMODATION_PROFILES = [
    (["Dyslexia Support", "+25% Extended Time"], "Prefers OpenDyslexic typography and chunked exam prompts."),
    (["High Contrast UI", "Screen Reader Tags"], "Uses NVDA screen reader and high-contrast keyboard navigation."),
    (["ADHD Focus Mode", "Flexible Deadlines"], "Responds well to milestone check-ins and reduced visual noise."),
    ([], "Standard academic profile; consistent workshop engagement."),
    (["Audio Transcripts", "Captioned Slides"], "Auditory processing support requested for timed quizzes."),
    (["Dyslexia Support"], "Prefers visual architecture diagrams paired with structured bullet notes."),
    (["+25% Extended Time"], "Requires extended window for multi-part coding assessments."),
    ([], "Standard academic profile; strong peer collaboration."),
]


def _fetch_all_rows(make_query: Callable[[], Any]) -> list[dict[str, Any]]:
    """Read a stable PostgREST result across response pages."""
    page_size = 500
    result: list[dict[str, Any]] = []
    while True:
        start = len(result)
        page = make_query().range(start, start + page_size - 1).execute().data or []
        result.extend(page)
        if len(page) < page_size:
            return result


_FIRST_NAMES_200 = [
    "Aarav", "Diya", "Kabir", "Meera", "Rohan", "Ananya", "Vikramaditya", "Ishaan", "Sneha", "Aditya",
    "Tanya", "Pranav", "Ritika", "Siddharth", "Kavya", "Devansh", "Niharika", "Arjun", "Pooja", "Harshvardhan",
    "Nandini", "Kunal", "Shreya", "Varun", "Aditi", "Manav", "Sakshi", "Nikhil", "Tanvi", "Yashwant",
    "Bhavna", "Rishabh", "Kriti", "Pranali", "Omkar", "Deepika", "Tejaswi", "Gaurav", "Lavanya", "Parth",
    "Simran", "Akash", "Vaishnavi", "Vivek", "Anjali", "Mayank", "Divya", "Karthik", "Pallavi", "Suryansh",
]

_SURNAMES_200 = [
    "Sharma", "Nair", "Verma", "Kulkarni", "Banerjee", "Iyer", "Rao", "Malhotra", "Deshpande", "Joshi",
    "Chatterjee", "Menon", "Agarwal", "Krishnan", "Subramanian", "Patel", "Reddy", "Sengupta", "Bhatia", "Tiwari",
    "Mishra", "Saxena", "Kapoor", "Nambiar", "Gokhale", "Choudhary", "Srivastava", "Bansal", "Deshmukh", "Chauhan",
    "Pillai", "Tripathi", "Sen", "Bhosale", "Rajagopal", "Mehta", "Sundaram", "Das", "Kaur", "Chaturvedi",
    "Hegde", "Sinha", "Venkataraman", "Narayanan", "Gill", "Sethi", "Bhardwaj", "Ahuja", "Khanna", "Mahajan",
]


class AcademicRepository:
    """Unified repository supporting live Supabase PostgreSQL or in-memory 200-student store."""

    def __init__(self) -> None:
        self._settings = get_settings()
        self._client: Client | None = None
        self._demo_store: dict[str, list[dict[str, Any]]] | None = None
        self._lock = Lock()

        if self._settings.SUPABASE_URL and self._settings.SUPABASE_SERVICE_ROLE_KEY:
            self._client = create_client(
                self._settings.SUPABASE_URL,
                self._settings.SUPABASE_SERVICE_ROLE_KEY,
            )
            logger.info("Supabase client configured.")
        elif self._settings.USE_DEMO_FALLBACK and not self._settings.is_production:
            self._demo_store = self._build_demo_store()
            logger.warning(
                "SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY not set — running in-memory 200-student fallback (non-disk)."
            )
        else:
            raise RuntimeError("Supabase configuration is required when fallback is disabled.")

    @property
    def is_demo_mode(self) -> bool:
        return self._client is None

    @property
    def database_engine(self) -> str:
        return "supabase-postgresql" if self._client else "in-memory-fallback"

    def check_database_health(self) -> tuple[bool, str]:
        """Verify active database connectivity (live probe for Supabase PostgreSQL)."""
        if self._client:
            try:
                self._client.table("courses").select("id").limit(1).execute()
                return True, "connected"
            except Exception as exc:
                logger.error("Supabase health check failed: %s", type(exc).__name__)
                return False, f"Supabase connectivity error ({type(exc).__name__})"
        if self._settings.is_production:
            return False, "Production mode requires Supabase PostgreSQL"
        return True, "in-memory-dev-ready"

    def get_table_counts(self) -> dict[str, int]:
        tables = (
            "users",
            "authorized_teachers",
            "courses",
            "students",
            "attendance_records",
            "assessments",
            "assessment_submissions",
            "interventions",
            "audit_logs",
            "comms_messages",
            "university_mail_outbox",
        )
        if self._client:
            counts: dict[str, int] = {}
            for t in tables:
                res = self._client.table(t).select("*", count="exact").limit(1).execute()
                counts[t] = int(res.count or 0)
            return counts
        with self._lock:
            assert self._demo_store is not None
            return {t: len(self._demo_store.get(t, [])) for t in tables}

    def reset_demo_store(self) -> None:
        """Re-seed the in-memory store (intended strictly for testing)."""
        if self._client is not None:
            return
        with self._lock:
            self._demo_store = self._build_demo_store()

    # ------------------------------------------------------------------
    # Users, Authorized Teacher IDs, Email OTPs & Refresh Tokens
    # ------------------------------------------------------------------
    def get_authorized_teacher(self, teacher_id: str) -> dict[str, Any] | None:
        normalized = teacher_id.strip().upper()
        if self._client:
            res = (
                self._client.table("authorized_teachers")
                .select("*")
                .eq("teacher_id", normalized)
                .limit(1)
                .execute()
            )
            if res.data:
                return res.data[0]
        else:
            with self._lock:
                assert self._demo_store is not None
                found = next(
                    (deepcopy(t) for t in self._demo_store["authorized_teachers"] if t["teacher_id"] == normalized),
                    None,
                )
                if found:
                    return found
        if normalized in [tid.strip().upper() for tid in self._settings.AUTHORIZED_TEACHER_IDS]:
            return {
                "teacher_id": normalized,
                "department": "Computer Science & Engineering",
                "campus": "Rajpura Campus (Punjab)",
                "allowed_email": "",
                "is_active": True,
                "claimed_by_user_id": None,
            }
        return None

    def upsert_authorized_teacher(
        self,
        *,
        teacher_id: str,
        department: str = "Computer Science & Engineering",
        campus: str = "Rajpura Campus (Punjab)",
        allowed_email: str = "",
        is_active: bool = True,
    ) -> dict[str, Any]:
        normalized = teacher_id.strip().upper()
        record = {
            "teacher_id": normalized,
            "department": department,
            "campus": campus,
            "allowed_email": allowed_email.strip().lower(),
            "is_active": is_active,
            "claimed_by_user_id": None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            res = (
                self._client.table("authorized_teachers")
                .upsert(record, on_conflict="teacher_id")
                .execute()
            )
            return res.data[0]
        with self._lock:
            assert self._demo_store is not None
            existing = next(
                (t for t in self._demo_store["authorized_teachers"] if t["teacher_id"] == normalized),
                None,
            )
            if existing:
                existing.update(
                    {
                        "department": department,
                        "campus": campus,
                        "allowed_email": record["allowed_email"],
                        "is_active": is_active,
                    }
                )
                return deepcopy(existing)
            self._demo_store["authorized_teachers"].append(record)
            return deepcopy(record)

    def list_authorized_teachers(self) -> list[dict[str, Any]]:
        if self._client:
            return self._client.table("authorized_teachers").select("*").order("teacher_id").execute().data or []
        with self._lock:
            assert self._demo_store is not None
            return sorted(deepcopy(self._demo_store["authorized_teachers"]), key=lambda t: t["teacher_id"])

    def claim_teacher_id(self, teacher_id: str, user_id: str) -> None:
        normalized = teacher_id.strip().upper()
        if self._client:
            self._client.table("authorized_teachers").upsert(
                {
                    "teacher_id": normalized,
                    "is_active": True,
                    "claimed_by_user_id": user_id,
                },
                on_conflict="teacher_id",
            ).execute()
            return
        with self._lock:
            assert self._demo_store is not None
            existing = next(
                (t for t in self._demo_store["authorized_teachers"] if t["teacher_id"] == normalized),
                None,
            )
            if existing:
                existing["claimed_by_user_id"] = user_id
            else:
                self._demo_store["authorized_teachers"].append(
                    {
                        "teacher_id": normalized,
                        "department": "Computer Science & Engineering",
                        "campus": "Rajpura Campus (Punjab)",
                        "allowed_email": "",
                        "is_active": True,
                        "claimed_by_user_id": user_id,
                        "created_at": datetime.now(timezone.utc).isoformat(),
                    }
                )

    def get_user_by_email(self, email: str) -> dict[str, Any] | None:
        normalized = email.strip().lower()
        if self._client:
            res = self._client.table("users").select("*").eq("email", normalized).limit(1).execute()
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(u) for u in self._demo_store["users"] if u["email"] == normalized),
                None,
            )

    def get_user_by_teacher_id(self, teacher_id: str) -> dict[str, Any] | None:
        normalized = teacher_id.strip().upper()
        if self._client:
            res = self._client.table("users").select("*").eq("teacher_id", normalized).limit(1).execute()
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(u) for u in self._demo_store["users"] if (u.get("teacher_id") or "").upper() == normalized),
                None,
            )

    def get_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        if self._client:
            res = self._client.table("users").select("*").eq("id", user_id).limit(1).execute()
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(u) for u in self._demo_store["users"] if u["id"] == user_id),
                None,
            )

    def create_user(self, user_record: dict[str, Any]) -> dict[str, Any]:
        payload = {
            "id": user_record.get("id") or str(uuid.uuid4()),
            "teacher_id": (user_record.get("teacher_id") or "").strip().upper() or None,
            "email": user_record["email"].strip().lower(),
            "full_name": user_record["full_name"],
            "role": user_record["role"],
            "password_hash": user_record["password_hash"],
            "department": user_record.get("department", "Computer Science & Engineering"),
            "phone_number": user_record.get("phone_number", ""),
            "designation": user_record.get("designation", "Assistant Professor"),
            "campus": user_record.get("campus", "Rajpura Campus (Punjab)"),
            "subjects_taught": user_record.get("subjects_taught", ""),
            "email_verified": bool(user_record.get("email_verified", False)),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            res = self._client.table("users").insert(payload).execute()
            return res.data[0]
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["users"].append(payload)
            return deepcopy(payload)

    def create_email_otp(
        self,
        *,
        user_id: str,
        email: str,
        otp_hash: str,
        expires_at: datetime,
    ) -> dict[str, Any]:
        record = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "email": email.strip().lower(),
            "otp_hash": otp_hash,
            "attempts": 0,
            "verified": False,
            "expires_at": expires_at.isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            res = self._client.table("email_verifications").insert(record).execute()
            return res.data[0]
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["email_verifications"].append(record)
            return deepcopy(record)

    def get_latest_email_otp(self, email: str) -> dict[str, Any] | None:
        normalized = email.strip().lower()
        if self._client:
            res = (
                self._client.table("email_verifications")
                .select("*")
                .eq("email", normalized)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            matches = [
                deepcopy(item)
                for item in self._demo_store["email_verifications"]
                if item["email"] == normalized
            ]
            matches.sort(key=lambda item: item["created_at"], reverse=True)
            return matches[0] if matches else None

    def increment_otp_attempts(self, otp_id: str) -> None:
        if self._client:
            res = (
                self._client.table("email_verifications")
                .select("attempts")
                .eq("id", otp_id)
                .limit(1)
                .execute()
            )
            current = int(res.data[0]["attempts"]) if res.data else 0
            self._client.table("email_verifications").update({"attempts": current + 1}).eq(
                "id", otp_id
            ).execute()
            return
        with self._lock:
            assert self._demo_store is not None
            for item in self._demo_store["email_verifications"]:
                if item["id"] == otp_id:
                    item["attempts"] = int(item.get("attempts", 0)) + 1

    def mark_email_verified(self, *, user_id: str, otp_id: str) -> dict[str, Any] | None:
        if self._client:
            self._client.table("email_verifications").update({"verified": True}).eq("id", otp_id).execute()
            res = self._client.table("users").update({"email_verified": True}).eq("id", user_id).execute()
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            for item in self._demo_store["email_verifications"]:
                if item["id"] == otp_id:
                    item["verified"] = True
            for user in self._demo_store["users"]:
                if user["id"] == user_id:
                    user["email_verified"] = True
                    return deepcopy(user)
            return None

    def provision_courses_for_new_teacher(
        self,
        *,
        user_id: str,
        teacher_id: str,
        subjects_taught: str,
    ) -> None:
        """Provision a live course + enrolled cohort batch for a newly verified teacher."""
        existing = self.list_courses_for_teacher(user_id, "teacher")
        if existing:
            return
        suffix = teacher_id.replace("-", "")[-4:]
        code = f"TP-{suffix}"
        title = subjects_taught.strip() or "Chitkara TestPad Programming & Assessment"
        course_id = str(uuid.uuid4())
        new_course = {
            "id": course_id,
            "code": code,
            "title": title[:120],
            "semester": "Even 2026",
            "schedule": "Mon / Wed / Fri • 09:30 AM",
            "teacher_id": user_id,
        }
        if self._client:
            self._client.table("courses").insert(new_course).execute()
            students = self._client.table("students").select("id").order("roll_number").limit(50).execute().data or []
            if students:
                self._client.table("course_enrollments").upsert(
                    [{"course_id": course_id, "student_id": s["id"]} for s in students],
                    on_conflict="course_id,student_id",
                ).execute()
            return
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["courses"].append(new_course)
            for st in self._demo_store["students"][:50]:
                st.setdefault("enrolled_course_ids", [st["course_id"]]).append(course_id)

    def store_refresh_token(
        self,
        *,
        jti_hash: str,
        user_id: str,
        family_id: str,
        expires_at: datetime,
    ) -> None:
        record = {
            "jti_hash": jti_hash,
            "user_id": user_id,
            "family_id": family_id,
            "revoked": False,
            "expires_at": expires_at.isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            self._client.table("refresh_tokens").insert(record).execute()
            return
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["refresh_tokens"].append(record)

    def get_refresh_token(self, jti_hash: str) -> dict[str, Any] | None:
        if self._client:
            res = (
                self._client.table("refresh_tokens")
                .select("*")
                .eq("jti_hash", jti_hash)
                .limit(1)
                .execute()
            )
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(t) for t in self._demo_store["refresh_tokens"] if t["jti_hash"] == jti_hash),
                None,
            )

    def revoke_refresh_token(self, jti_hash: str) -> None:
        if self._client:
            self._client.table("refresh_tokens").update({"revoked": True}).eq(
                "jti_hash", jti_hash
            ).execute()
            return
        with self._lock:
            assert self._demo_store is not None
            for token in self._demo_store["refresh_tokens"]:
                if token["jti_hash"] == jti_hash:
                    token["revoked"] = True

    def revoke_token_family(self, family_id: str) -> None:
        if self._client:
            self._client.table("refresh_tokens").update({"revoked": True}).eq(
                "family_id", family_id
            ).execute()
            return
        with self._lock:
            assert self._demo_store is not None
            for token in self._demo_store["refresh_tokens"]:
                if token["family_id"] == family_id:
                    token["revoked"] = True

    # ------------------------------------------------------------------
    # Courses & Students
    # ------------------------------------------------------------------
    def list_courses_for_teacher(self, teacher_id: str, role: str) -> list[dict[str, Any]]:
        if self._client:
            query = self._client.table("courses").select("*")
            if role != "admin":
                query = query.eq("teacher_id", teacher_id)
            return query.order("code").execute().data or []
        with self._lock:
            assert self._demo_store is not None
            courses = [
                deepcopy(c)
                for c in self._demo_store["courses"]
                if role == "admin" or c["teacher_id"] == teacher_id
            ]
            return sorted(courses, key=lambda c: c["code"])

    def get_course(self, course_id: str) -> dict[str, Any] | None:
        if self._client:
            res = self._client.table("courses").select("*").eq("id", course_id).limit(1).execute()
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(c) for c in self._demo_store["courses"] if c["id"] == course_id),
                None,
            )

    def list_students_by_course(self, course_id: str) -> list[dict[str, Any]]:
        if self._client:
            enrollments = (
                self._client.table("course_enrollments")
                .select("student_id")
                .eq("course_id", course_id)
                .execute()
                .data
                or []
            )
            if enrollments:
                ids = [e["student_id"] for e in enrollments]
                return (
                    self._client.table("students")
                    .select("*")
                    .in_("id", ids)
                    .order("roll_number")
                    .execute()
                    .data
                    or []
                )
            return (
                self._client.table("students")
                .select("*")
                .eq("course_id", course_id)
                .order("roll_number")
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            students = [
                deepcopy(s)
                for s in self._demo_store["students"]
                if course_id in s.get("enrolled_course_ids", [s["course_id"]])
            ]
            return sorted(students, key=lambda s: s["roll_number"])

    def get_student(self, student_id: str) -> dict[str, Any] | None:
        if self._client:
            res = self._client.table("students").select("*").eq("id", student_id).limit(1).execute()
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(s) for s in self._demo_store["students"] if s["id"] == student_id),
                None,
            )

    def is_student_enrolled(self, student_id: str, course_id: str) -> bool:
        if self._client:
            res = (
                self._client.table("course_enrollments")
                .select("student_id")
                .eq("course_id", course_id)
                .eq("student_id", student_id)
                .limit(1)
                .execute()
            )
            if res.data:
                return True
            st = self.get_student(student_id)
            return bool(st and st["course_id"] == course_id)
        st = self.get_student(student_id)
        if not st:
            return False
        return course_id in st.get("enrolled_course_ids", [st["course_id"]])

    def create_student_and_enroll(self, data: dict[str, Any], course_id: str) -> dict[str, Any]:
        student = {
            "id": str(uuid.uuid4()),
            "roll_number": data["roll_number"],
            "full_name": data["full_name"],
            "email": data["email"].strip().lower(),
            "course_id": course_id,
            "accommodations": data.get("accommodations") or [],
            "learning_profile_notes": data.get("learning_profile_notes", ""),
            "guardian_contact": data.get("guardian_contact", ""),
        }
        if self._client:
            created = self._client.table("students").insert(student).execute().data[0]
            self._client.table("course_enrollments").insert(
                {"course_id": course_id, "student_id": created["id"]}
            ).execute()
            return created
        with self._lock:
            assert self._demo_store is not None
            student_copy = {**student, "enrolled_course_ids": [course_id]}
            self._demo_store["students"].append(student_copy)
            return deepcopy(student_copy)

    # ------------------------------------------------------------------
    # Attendance
    # ------------------------------------------------------------------
    def list_attendance_by_course(self, course_id: str) -> list[dict[str, Any]]:
        if self._client:
            return _fetch_all_rows(
                lambda: self._client.table("attendance_records")
                .select("*")
                .eq("course_id", course_id)
                .order("id")
            )
        with self._lock:
            assert self._demo_store is not None
            return [
                deepcopy(r)
                for r in self._demo_store["attendance_records"]
                if r["course_id"] == course_id
            ]

    def upsert_attendance_batch(
        self,
        *,
        course_id: str,
        session_date: str,
        records: list[dict[str, str]],
        marked_by: str,
    ) -> list[dict[str, Any]]:
        now_iso = datetime.now(timezone.utc).isoformat()
        payloads = [
            {
                "id": str(uuid.uuid4()),
                "course_id": course_id,
                "student_id": item["student_id"],
                "session_date": session_date,
                "status": item["status"],
                "marked_by": marked_by,
                "updated_at": now_iso,
            }
            for item in records
        ]
        if self._client:
            res = (
                self._client.table("attendance_records")
                .upsert(payloads, on_conflict="course_id,student_id,session_date")
                .execute()
            )
            return res.data or []
        with self._lock:
            assert self._demo_store is not None
            saved: list[dict[str, Any]] = []
            for p in payloads:
                existing = next(
                    (
                        r
                        for r in self._demo_store["attendance_records"]
                        if r["course_id"] == course_id
                        and r["student_id"] == p["student_id"]
                        and r["session_date"] == session_date
                    ),
                    None,
                )
                if existing:
                    existing["status"] = p["status"]
                    existing["marked_by"] = marked_by
                    existing["updated_at"] = now_iso
                    saved.append(deepcopy(existing))
                else:
                    self._demo_store["attendance_records"].append(p)
                    saved.append(deepcopy(p))
            return saved

    # ------------------------------------------------------------------
    # Assessments & Evaluations
    # ------------------------------------------------------------------
    def list_assessments_by_course(self, course_id: str) -> list[dict[str, Any]]:
        if self._client:
            return (
                self._client.table("assessments")
                .select("*")
                .eq("course_id", course_id)
                .order("due_date", desc=True)
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            items = [
                deepcopy(a) for a in self._demo_store["assessments"] if a["course_id"] == course_id
            ]
            return sorted(items, key=lambda a: a["due_date"], reverse=True)

    def get_assessment(self, assessment_id: str) -> dict[str, Any] | None:
        if self._client:
            res = (
                self._client.table("assessments")
                .select("*")
                .eq("id", assessment_id)
                .limit(1)
                .execute()
            )
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (deepcopy(a) for a in self._demo_store["assessments"] if a["id"] == assessment_id),
                None,
            )

    def create_assessment(self, data: dict[str, Any]) -> dict[str, Any]:
        assessment_id = str(uuid.uuid4())
        normalized_questions = []
        for idx, q in enumerate(data["questions"], start=1):
            q_copy = dict(q)
            q_copy.setdefault("id", f"{assessment_id}-q{idx}")
            normalized_questions.append(q_copy)

        record = {
            "id": assessment_id,
            "course_id": data["course_id"],
            "title": data["title"],
            "description": data["description"],
            "assessment_type": data["assessment_type"],
            "max_score": float(data["max_score"]),
            "due_date": data["due_date"],
            "inclusive_options": data["inclusive_options"],
            "questions": normalized_questions,
            "created_by": data["created_by"],
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        students = self.list_students_by_course(data["course_id"])
        submissions = [
            {
                "id": str(uuid.uuid4()),
                "assessment_id": assessment_id,
                "student_id": st["id"],
                "status": "pending",
                "score": None,
                "feedback": "",
                "submitted_text": "",
                "code_artifact": "",
                "deliverables": [],
                "rubric_scores": {},
                "quiz_answers": [],
                "similarity_score": None,
                "submitted_at": None,
                "evaluated_at": None,
            }
            for st in students
        ]

        if self._client:
            res = self._client.table("assessments").insert(record).execute()
            if submissions:
                self._client.table("assessment_submissions").insert(submissions).execute()
            return res.data[0]

        with self._lock:
            assert self._demo_store is not None
            self._demo_store["assessments"].append(record)
            self._demo_store["assessment_submissions"].extend(submissions)
            return deepcopy(record)

    def delete_assessment(self, assessment_id: str) -> bool:
        if self._client:
            res = self._client.table("assessments").delete().eq("id", assessment_id).execute()
            return bool(res.data)
        with self._lock:
            assert self._demo_store is not None
            before = len(self._demo_store["assessments"])
            self._demo_store["assessments"] = [
                a for a in self._demo_store["assessments"] if a["id"] != assessment_id
            ]
            self._demo_store["assessment_submissions"] = [
                s for s in self._demo_store["assessment_submissions"] if s["assessment_id"] != assessment_id
            ]
            return len(self._demo_store["assessments"]) < before

    def list_submissions_for_course(self, course_id: str) -> list[dict[str, Any]]:
        assessments = self.list_assessments_by_course(course_id)
        assessment_ids = [a["id"] for a in assessments]
        if not assessment_ids:
            return []
        if self._client:
            return _fetch_all_rows(
                lambda: self._client.table("assessment_submissions")
                .select("*")
                .in_("assessment_id", assessment_ids)
                .order("id")
            )
        with self._lock:
            assert self._demo_store is not None
            id_set = set(assessment_ids)
            return [
                deepcopy(sub)
                for sub in self._demo_store["assessment_submissions"]
                if sub["assessment_id"] in id_set
            ]

    def list_submissions_for_assessment(self, assessment_id: str) -> list[dict[str, Any]]:
        if self._client:
            return (
                self._client.table("assessment_submissions")
                .select("*")
                .eq("assessment_id", assessment_id)
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            return [
                deepcopy(sub)
                for sub in self._demo_store["assessment_submissions"]
                if sub["assessment_id"] == assessment_id
            ]

    def get_submission(self, assessment_id: str, student_id: str) -> dict[str, Any] | None:
        if self._client:
            res = (
                self._client.table("assessment_submissions")
                .select("*")
                .eq("assessment_id", assessment_id)
                .eq("student_id", student_id)
                .limit(1)
                .execute()
            )
            return res.data[0] if res.data else None
        with self._lock:
            assert self._demo_store is not None
            return next(
                (
                    deepcopy(sub)
                    for sub in self._demo_store["assessment_submissions"]
                    if sub["assessment_id"] == assessment_id and sub["student_id"] == student_id
                ),
                None,
            )

    def record_assignment_submission(
        self, assessment_id: str, student_id: str, submitted_text: str
    ) -> dict[str, Any] | None:
        updates = {
            "status": "submitted",
            "submitted_text": submitted_text,
            "submitted_at": datetime.now(timezone.utc).isoformat(),
        }
        new_row = {
            "id": str(uuid.uuid4()),
            "assessment_id": assessment_id,
            "student_id": student_id,
            **updates,
        }
        if self._client:
            table = self._client.table("assessment_submissions")
            rows = (
                table.update(updates)
                .eq("assessment_id", assessment_id)
                .eq("student_id", student_id)
                .eq("status", "pending")
                .execute().data
            )
            if not rows:
                rows = table.upsert(
                    new_row, on_conflict="assessment_id,student_id", ignore_duplicates=True
                ).execute().data
            current = rows[0] if rows else self.get_submission(assessment_id, student_id)
        else:
            with self._lock:
                assert self._demo_store is not None
                submissions = self._demo_store["assessment_submissions"]
                current = next((
                    row for row in submissions
                    if row["assessment_id"] == assessment_id and row["student_id"] == student_id
                ), None)
                if current is None:
                    current = new_row
                    submissions.append(current)
                elif current["status"] == "pending":
                    current.update(updates)
                current = deepcopy(current)

        if current and current["status"] == "submitted" and current["submitted_text"] == submitted_text:
            return current
        return None

    def evaluate_submission(
        self,
        *,
        assessment_id: str,
        student_id: str,
        score: float,
        feedback: str,
        rubric_scores: dict[str, float] | None = None,
    ) -> dict[str, Any] | None:
        now_iso = datetime.now(timezone.utc).isoformat()
        clean_rubric = rubric_scores or {}
        if self._client:
            existing = (
                self._client.table("assessment_submissions")
                .select("*")
                .eq("assessment_id", assessment_id)
                .eq("student_id", student_id)
                .limit(1)
                .execute()
            )
            if existing.data:
                update_payload: dict[str, Any] = {
                    "score": score,
                    "feedback": feedback,
                    "status": "evaluated",
                    "evaluated_at": now_iso,
                }
                if clean_rubric:
                    update_payload["rubric_scores"] = clean_rubric
                res = (
                    self._client.table("assessment_submissions")
                    .update(update_payload)
                    .eq("assessment_id", assessment_id)
                    .eq("student_id", student_id)
                    .execute()
                )
                return res.data[0]
            new_row = {
                "id": str(uuid.uuid4()),
                "assessment_id": assessment_id,
                "student_id": student_id,
                "status": "evaluated",
                "score": score,
                "feedback": feedback,
                "submitted_text": "",
                "code_artifact": "",
                "deliverables": [],
                "rubric_scores": clean_rubric,
                "quiz_answers": [],
                "similarity_score": None,
                "submitted_at": now_iso,
                "evaluated_at": now_iso,
            }
            return self._client.table("assessment_submissions").insert(new_row).execute().data[0]

        with self._lock:
            assert self._demo_store is not None
            target = next(
                (
                    sub
                    for sub in self._demo_store["assessment_submissions"]
                    if sub["assessment_id"] == assessment_id and sub["student_id"] == student_id
                ),
                None,
            )
            if target:
                target["score"] = score
                target["feedback"] = feedback
                target["status"] = "evaluated"
                target["evaluated_at"] = now_iso
                if clean_rubric:
                    target["rubric_scores"] = clean_rubric
                return deepcopy(target)
            created = {
                "id": str(uuid.uuid4()),
                "assessment_id": assessment_id,
                "student_id": student_id,
                "status": "evaluated",
                "score": score,
                "feedback": feedback,
                "submitted_text": "",
                "code_artifact": "",
                "deliverables": [],
                "rubric_scores": clean_rubric,
                "quiz_answers": [],
                "similarity_score": None,
                "submitted_at": now_iso,
                "evaluated_at": now_iso,
            }
            self._demo_store["assessment_submissions"].append(created)
            return deepcopy(created)

    # ------------------------------------------------------------------
    # Holistic Interventions & Audit Logs
    # ------------------------------------------------------------------
    def list_interventions_by_course(self, course_id: str) -> list[dict[str, Any]]:
        if self._client:
            return (
                self._client.table("interventions")
                .select("*")
                .eq("course_id", course_id)
                .order("created_at", desc=True)
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            items = [
                deepcopy(i) for i in self._demo_store["interventions"] if i["course_id"] == course_id
            ]
            return sorted(items, key=lambda i: i["created_at"], reverse=True)

    def create_intervention(self, data: dict[str, Any]) -> dict[str, Any]:
        record = {
            "id": str(uuid.uuid4()),
            "course_id": data["course_id"],
            "student_id": data["student_id"],
            "action_type": data["action_type"],
            "note": data["note"],
            "created_by": data["created_by"],
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            return self._client.table("interventions").insert(record).execute().data[0]
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["interventions"].append(record)
            return deepcopy(record)

    def add_audit_log(
        self,
        *,
        event_type: str,
        severity: str,
        actor_email: str,
        resource: str,
        details: str,
        ip_address: str = "127.0.0.1",
    ) -> dict[str, Any]:
        record = {
            "id": str(uuid.uuid4()),
            "event_type": event_type,
            "severity": severity,
            "actor_email": actor_email,
            "resource": resource,
            "details": details,
            "ip_address": ip_address,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            try:
                res = self._client.table("audit_logs").insert(record).execute()
                return res.data[0] if res.data else record
            except Exception:
                logger.warning("Failed writing audit_log row to Supabase.")
                return record
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["audit_logs"].append(record)
            return deepcopy(record)

    def list_audit_logs(self, limit: int = 100) -> list[dict[str, Any]]:
        if self._client:
            return (
                self._client.table("audit_logs")
                .select("*")
                .order("created_at", desc=True)
                .limit(limit)
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            logs = sorted(
                self._demo_store["audit_logs"],
                key=lambda item: item["created_at"],
                reverse=True,
            )
            return deepcopy(logs[:limit])

    # ------------------------------------------------------------------
    # Unified Student Chat & University Mail Outbox
    # ------------------------------------------------------------------
    def list_comms_messages(self, course_id: str) -> list[dict[str, Any]]:
        if self._client:
            return (
                self._client.table("comms_messages")
                .select("*")
                .eq("course_id", course_id)
                .order("created_at")
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            items = [
                deepcopy(m) for m in self._demo_store["comms_messages"] if m["course_id"] == course_id
            ]
            return sorted(items, key=lambda m: m["created_at"])

    def add_comms_message(self, data: dict[str, Any]) -> dict[str, Any]:
        record = {
            "id": str(uuid.uuid4()),
            "course_id": data["course_id"],
            "thread_type": data["thread_type"],
            "student_id": data.get("student_id"),
            "sender_role": data["sender_role"],
            "sender_name": data["sender_name"],
            "subject": data.get("subject", ""),
            "body": data["body"],
            "email_synced": bool(data.get("email_synced", False)),
            "delivery_status": data.get("delivery_status", "Delivered"),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            return self._client.table("comms_messages").insert(record).execute().data[0]
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["comms_messages"].append(record)
            return deepcopy(record)

    def list_mail_outbox(self, course_id: str, limit: int = 40) -> list[dict[str, Any]]:
        if self._client:
            return (
                self._client.table("university_mail_outbox")
                .select("*")
                .eq("course_id", course_id)
                .order("created_at", desc=True)
                .limit(limit)
                .execute()
                .data
                or []
            )
        with self._lock:
            assert self._demo_store is not None
            items = [
                deepcopy(m)
                for m in self._demo_store["university_mail_outbox"]
                if m["course_id"] == course_id
            ]
            items.sort(key=lambda m: m["created_at"], reverse=True)
            return items[:limit]

    def add_mail_outbox_entry(self, data: dict[str, Any]) -> dict[str, Any]:
        record = {
            "id": str(uuid.uuid4()),
            "course_id": data["course_id"],
            "sender_email": data["sender_email"],
            "recipient_summary": data["recipient_summary"],
            "recipient_count": int(data.get("recipient_count", 1)),
            "subject": data["subject"],
            "body_preview": data["body_preview"][:240],
            "delivery_status": data.get("delivery_status", "Email Synced"),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if self._client:
            return self._client.table("university_mail_outbox").insert(record).execute().data[0]
        with self._lock:
            assert self._demo_store is not None
            self._demo_store["university_mail_outbox"].append(record)
            return deepcopy(record)

    # ------------------------------------------------------------------
    # Deterministic 50-Student Enterprise Demo Dataset
    # ------------------------------------------------------------------
    def _build_demo_store(self, seed_date: date | None = None) -> dict[str, list[dict[str, Any]]]:
        teacher_id = "11111111-1111-4111-8111-111111111111"
        course1_id = "22222222-2222-4222-8222-222222222201"  # CS201
        course2_id = "22222222-2222-4222-8222-222222222202"  # CS304
        course3_id = "22222222-2222-4222-8222-222222222203"  # AI202

        now = datetime.now(timezone.utc)
        today = seed_date or date.today()
        recent_dates = [
            (today - timedelta(days=offset)).isoformat()
            for offset in (15, 13, 11, 9, 7, 5, 3, 1)
        ]

        students: list[dict[str, Any]] = []
        for idx in range(200):
            num = idx + 1
            roll = f"{240100 + num}"
            if idx < len(_INDIAN_STUDENT_NAMES):
                full_name = _INDIAN_STUDENT_NAMES[idx]
            else:
                first = _FIRST_NAMES_200[idx % len(_FIRST_NAMES_200)]
                last = _SURNAMES_200[(idx * 7 + idx // len(_FIRST_NAMES_200)) % len(_SURNAMES_200)]
                full_name = f"{first} {last}"
            slug = full_name.lower().replace(" ", ".")
            accommodations, profile_note = _ACCOMMODATION_PROFILES[idx % len(_ACCOMMODATION_PROFILES)]

            # All 200 students take core CS201; students 1..110 also take CS304; students 91..200 take AI202
            enrolled_courses = [course1_id]
            if num <= 110:
                enrolled_courses.append(course2_id)
            if num >= 91:
                enrolled_courses.append(course3_id)

            students.append(
                {
                    "id": f"33333333-3333-4333-8333-33333333{3300 + num:04d}",
                    "roll_number": roll,
                    "full_name": full_name,
                    "email": f"{slug}.{roll}@chitkara.edu.in",
                    "course_id": course1_id,
                    "enrolled_course_ids": enrolled_courses,
                    "accommodations": list(accommodations),
                    "learning_profile_notes": profile_note,
                    "guardian_contact": f"advisor.{roll}@chitkara.edu.in" if accommodations else "",
                }
            )

        # Deterministic attendance generator producing realistic Critical, Watch, and On-Track tiers across 200 students
        attendance_records: list[dict[str, Any]] = []
        for idx, st in enumerate(students):
            for cid in st["enrolled_course_ids"]:
                for day_idx, dt_str in enumerate(recent_dates):
                    if idx % 17 in (0, 2) or idx in (0, 2, 11, 19, 28, 37, 45):
                        # ~37.5% to 50% attendance -> triggers Critical holistic alerts
                        status = "present" if (day_idx + idx) % 3 == 0 else "absent"
                    elif idx % 13 in (4, 6) or idx in (4, 6, 9, 14, 21, 26, 33, 41, 48):
                        # ~62.5% to 75% attendance -> Watch tier
                        status = "absent" if (day_idx + idx) % 3 == 1 else ("late" if day_idx == 2 else "present")
                    else:
                        # 87.5% - 100% On-Track
                        if (idx + day_idx) % 13 == 0:
                            status = "absent"
                        elif (idx + day_idx) % 9 == 0:
                            status = "late"
                        else:
                            status = "present"

                    attendance_records.append(
                        {
                            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"uhub.att.{cid}.{st['id']}.{dt_str}")),
                            "course_id": cid,
                            "student_id": st["id"],
                            "session_date": dt_str,
                            "status": status,
                            "marked_by": teacher_id,
                            "updated_at": now.isoformat(),
                        }
                    )

        # Assessments across all 3 courses
        a_cs201_quiz1 = "44444444-4444-4444-8444-444444444401"
        a_cs201_quiz2 = "44444444-4444-4444-8444-444444444402"
        a_cs201_assign1 = "44444444-4444-4444-8444-444444444403"
        a_cs201_assign2 = "44444444-4444-4444-8444-444444444404"
        a_cs304_quiz1 = "44444444-4444-4444-8444-444444444405"
        a_cs304_assign1 = "44444444-4444-4444-8444-444444444406"
        a_ai202_quiz1 = "44444444-4444-4444-8444-444444444407"
        a_ai202_assign1 = "44444444-4444-4444-8444-444444444408"

        cs201_quiz1_questions = [
            {
                "id": "cs201-q1-1",
                "prompt": "Why must JWT access tokens NEVER be stored in browser localStorage?",
                "points": 5.0,
                "question_type": "mcq",
                "options": [
                    "localStorage triggers automatic CORS rejection on POST requests",
                    "Any injected XSS script can read localStorage directly via JavaScript",
                    "localStorage clears every 5 minutes in Chromium browsers",
                    "JWT signatures cannot be verified when retrieved from localStorage",
                ],
                "correct_option_index": 1,
                "explanation": "HttpOnly cookies block document.cookie / JS access, mitigating token exfiltration via XSS.",
            },
            {
                "id": "cs201-q1-2",
                "prompt": "Which cookie attribute combination prevents cross-site request forgery AND JS theft?",
                "points": 5.0,
                "question_type": "mcq",
                "options": [
                    "HttpOnly=False; SameSite=None; Secure=True",
                    "HttpOnly=True; SameSite=Lax; Secure=False",
                    "HttpOnly=True; SameSite=Strict; Secure=True",
                    "Domain=*; Path=/; Max-Age=999999",
                ],
                "correct_option_index": 2,
                "explanation": "HttpOnly blocks JS access, Secure enforces TLS, and SameSite=Strict blocks cross-origin cookie transmission.",
            },
            {
                "id": "cs201-q1-3",
                "prompt": "What minimum luminance contrast ratio does WCAG 2.2 Level AAA require for normal body text?",
                "points": 5.0,
                "question_type": "mcq",
                "options": ["3.0 : 1", "4.5 : 1", "7.0 : 1", "12.0 : 1"],
                "correct_option_index": 2,
                "explanation": "WCAG AAA requires at least 7:1 contrast for standard body copy to support low-vision learners.",
            },
            {
                "id": "cs201-q1-4",
                "prompt": "Why does Argon2id outperform legacy bcrypt for institutional credential storage?",
                "points": 5.0,
                "question_type": "mcq",
                "options": [
                    "It is memory-hard against GPU/ASIC cracking and avoids the 72-byte truncation limit",
                    "It allows reversible decryption for administrative password recovery",
                    "It disables salt generation to keep login latencies sub-millisecond",
                    "It stores hashes inside JWT payloads automatically",
                ],
                "correct_option_index": 0,
                "explanation": "Argon2id resists GPU parallelization via configurable memory hardness and handles arbitrary password lengths.",
            },
            {
                "id": "cs201-q1-5",
                "prompt": "How does OpenDyslexic typography reduce reading fatigue for neurodiverse students?",
                "points": 5.0,
                "question_type": "mcq",
                "options": [
                    "By stripping all punctuation from technical documentation",
                    "By adding heavier bottom-weighted letterforms and wider glyph spacing to prevent mirroring",
                    "By rendering every heading in uppercase italics",
                    "By compressing line height below 1.0",
                ],
                "correct_option_index": 1,
                "explanation": "Heavier letter bottoms anchor glyphs visually and help prevent b/d and p/q letter flipping.",
            },
        ]

        cs201_quiz2_questions = [
            {
                "id": "cs201-q2-1",
                "prompt": "What happens when a rotated refresh token JTI is replayed by an attacker?",
                "points": 10.0,
                "question_type": "mcq",
                "options": [
                    "The server issues a read-only guest session",
                    "Reuse detection immediately revokes the entire token family",
                    "The access token TTL increases to 30 days",
                    "slowapi returns 200 OK with an empty body",
                ],
                "correct_option_index": 1,
                "explanation": "Family-wide revocation ensures neither attacker nor compromised session can mint new access tokens.",
            },
            {
                "id": "cs201-q2-2",
                "prompt": "Which defense neutralizes CSV Formula Injection when exporting student reports?",
                "points": 10.0,
                "question_type": "mcq",
                "options": [
                    "Prefixing cells starting with =, +, -, or @ with a safe single quote/escape",
                    "Converting all scores to floating point strings",
                    "Setting Content-Type: text/html on the download",
                    "Allowing unvalidated HTML inside student notes",
                ],
                "correct_option_index": 0,
                "explanation": "Escaping leading formula triggers prevents spreadsheet engines from executing injected commands.",
            },
        ]

        cs304_quiz1_questions = [
            {
                "id": "cs304-q1-1",
                "prompt": "In Raft consensus, when does a follower increment its currentTerm?",
                "points": 10.0,
                "question_type": "mcq",
                "options": [
                    "Whenever a client issues a read query",
                    "Upon election timeout before transitioning to Candidate and requesting votes",
                    "After every AppendEntries heartbeat",
                    "Only when disk snapshots exceed 1 GB",
                ],
                "correct_option_index": 1,
                "explanation": "An election timeout starts a new term and transitions the follower into Candidate state.",
            },
            {
                "id": "cs304-q1-2",
                "prompt": "Under CAP theorem during a network partition, a CP datastore prioritizes:",
                "points": 10.0,
                "question_type": "mcq",
                "options": [
                    "Stale reads over linearizability",
                    "Linearizable consistency by rejecting writes/reads on the minority side",
                    "Eventual convergence with zero quorum",
                    "Unbounded clock skew",
                ],
                "correct_option_index": 1,
                "explanation": "CP systems sacrifice availability on partitioned nodes to preserve strict consistency guarantees.",
            },
        ]

        ai202_quiz1_questions = [
            {
                "id": "ai202-q1-1",
                "prompt": "Which evaluation metric is most informative when predicting rare student dropout risk?",
                "points": 10.0,
                "question_type": "mcq",
                "options": [
                    "Raw accuracy on an imbalanced dataset",
                    "Precision-Recall AUC and F1-Score for the positive risk class",
                    "Mean squared error on raw roll numbers",
                    "Training loss at epoch 1",
                ],
                "correct_option_index": 1,
                "explanation": "PR-AUC and F1 accurately capture minority-class recall and false-alarm precision.",
            },
            {
                "id": "ai202-q1-2",
                "prompt": "Why do we normalize layer activations or apply LayerNorm in Transformers?",
                "points": 10.0,
                "question_type": "mcq",
                "options": [
                    "To stabilize gradient magnitudes across sequence steps regardless of batch size",
                    "To delete positional encodings",
                    "To remove the softmax denominator",
                    "To force zero sparsity across attention heads",
                ],
                "correct_option_index": 0,
                "explanation": "LayerNorm normalizes across feature dimensions per token, stabilizing training even on small batches.",
            },
        ]

        assessments = [
            {
                "id": a_cs201_quiz1,
                "course_id": course1_id,
                "title": "Quiz 1: WCAG AAA & Cookie Session Architecture",
                "description": "5-question diagnostic covering HttpOnly/SameSite=Strict cookies, Argon2id, and inclusive WCAG AAA design.",
                "assessment_type": "quiz",
                "max_score": 25.0,
                "due_date": (today - timedelta(days=4)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": True,
                    "dyslexia_friendly_layout": True,
                },
                "questions": cs201_quiz1_questions,
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=7)).isoformat(),
            },
            {
                "id": a_cs201_quiz2,
                "course_id": course1_id,
                "title": "Quiz 2: Threat Modeling, XSS & Rate Limiting",
                "description": "Evaluates refresh token rotation reuse-detection and CSV/XSS sanitization controls.",
                "assessment_type": "quiz",
                "max_score": 20.0,
                "due_date": (today - timedelta(days=1)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": True,
                    "dyslexia_friendly_layout": True,
                },
                "questions": cs201_quiz2_questions,
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=3)).isoformat(),
            },
            {
                "id": a_cs201_assign1,
                "course_id": course1_id,
                "title": "Assignment 1: Secure Multi-Tenant EdTech Architecture",
                "description": "Design and implement cookie-isolated FastAPI endpoints with Pydantic nh3 sanitization and inclusive tracking.",
                "assessment_type": "assignment",
                "max_score": 50.0,
                "due_date": (today + timedelta(days=2)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": False,
                    "dyslexia_friendly_layout": True,
                },
                "questions": [
                    {
                        "id": "cs201-a1-1",
                        "prompt": "Submit architectural write-up, Python cookie/sanitizer module, and STRIDE checklist.",
                        "points": 50.0,
                        "question_type": "short_answer",
                        "options": [],
                        "correct_option_index": None,
                        "explanation": "Graded across Architecture (20), Security Controls (15), and Inclusive UX/Code Quality (15).",
                    }
                ],
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=5)).isoformat(),
            },
            {
                "id": a_cs201_assign2,
                "course_id": course1_id,
                "title": "Assignment 2: WCAG AAA & CSRF Hardening Lab",
                "description": "Deliver high-contrast React state management paired with strict Origin/SameSite CSRF middleware.",
                "assessment_type": "assignment",
                "max_score": 40.0,
                "due_date": (today + timedelta(days=6)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": True,
                    "dyslexia_friendly_layout": True,
                },
                "questions": [
                    {
                        "id": "cs201-a2-1",
                        "prompt": "Provide accessible CSS variable architecture and automated FastAPI TestClient verification.",
                        "points": 40.0,
                        "question_type": "short_answer",
                        "options": [],
                        "correct_option_index": None,
                        "explanation": "Evaluated on WCAG compliance, Origin guard tests, and clean code structure.",
                    }
                ],
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=2)).isoformat(),
            },
            {
                "id": a_cs304_quiz1,
                "course_id": course2_id,
                "title": "Quiz 1: Raft Consensus & Partition Tolerance",
                "description": "Core distributed consensus diagnostics covering leader elections and CP guarantees.",
                "assessment_type": "quiz",
                "max_score": 20.0,
                "due_date": (today - timedelta(days=2)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": True,
                    "dyslexia_friendly_layout": True,
                },
                "questions": cs304_quiz1_questions,
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=5)).isoformat(),
            },
            {
                "id": a_cs304_assign1,
                "course_id": course2_id,
                "title": "Assignment 1: Idempotent Partitioned Event Log",
                "description": "Implement deterministic replication state machine with leader lease validation.",
                "assessment_type": "assignment",
                "max_score": 50.0,
                "due_date": (today + timedelta(days=4)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": False,
                    "dyslexia_friendly_layout": True,
                },
                "questions": [
                    {
                        "id": "cs304-a1-1",
                        "prompt": "Submit replication log design, lease verification code, and failure injection notes.",
                        "points": 50.0,
                        "question_type": "short_answer",
                        "options": [],
                        "correct_option_index": None,
                        "explanation": "",
                    }
                ],
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=4)).isoformat(),
            },
            {
                "id": a_ai202_quiz1,
                "course_id": course3_id,
                "title": "Quiz 1: Imbalanced Risk Modeling & Transformers",
                "description": "Evaluates precision-recall metrics and LayerNorm stability in academic early-warning models.",
                "assessment_type": "quiz",
                "max_score": 20.0,
                "due_date": (today - timedelta(days=1)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": True,
                    "dyslexia_friendly_layout": True,
                },
                "questions": ai202_quiz1_questions,
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=3)).isoformat(),
            },
            {
                "id": a_ai202_assign1,
                "course_id": course3_id,
                "title": "Assignment 1: Explainable Dropout Early-Warning Pipeline",
                "description": "Build a calibrated risk scoring pipeline with subgroup fairness checks for neurodiverse cohorts.",
                "assessment_type": "assignment",
                "max_score": 50.0,
                "due_date": (today + timedelta(days=5)).isoformat(),
                "inclusive_options": {
                    "extra_time_percent": 25,
                    "audio_prompts": True,
                    "dyslexia_friendly_layout": True,
                },
                "questions": [
                    {
                        "id": "ai202-a1-1",
                        "prompt": "Document calibration methodology, feature attributions, and fairness audit code.",
                        "points": 50.0,
                        "question_type": "short_answer",
                        "options": [],
                        "correct_option_index": None,
                        "explanation": "",
                    }
                ],
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=3)).isoformat(),
            },
        ]

        submissions: list[dict[str, Any]] = []
        for assessment in assessments:
            aid = assessment["id"]
            cid = assessment["course_id"]
            enrolled_students = [s for s in students if cid in s["enrolled_course_ids"]]
            is_quiz = assessment["assessment_type"] == "quiz"
            questions = assessment["questions"]
            max_score = float(assessment["max_score"])

            for s_idx, st in enumerate(enrolled_students):
                roll_num = int(st["roll_number"]) - 240100

                if is_quiz:
                    # Leave a few students missing/pending for realistic risk analytics
                    if (roll_num in (3, 20, 38) and aid == a_cs201_quiz1) or (
                        roll_num in (3, 12, 29, 46) and aid == a_cs201_quiz2
                    ):
                        submissions.append(
                            {
                                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"uhub.sub.{aid}.{st['id']}")),
                                "assessment_id": aid,
                                "student_id": st["id"],
                                "status": "pending",
                                "score": None,
                                "feedback": "",
                                "submitted_text": "",
                                "code_artifact": "",
                                "deliverables": [],
                                "rubric_scores": {},
                                "quiz_answers": [],
                                "similarity_score": None,
                                "submitted_at": None,
                                "evaluated_at": None,
                            }
                        )
                        continue

                    quiz_answers: list[dict[str, Any]] = []
                    total_pts = 0.0
                    for q_idx, q in enumerate(questions):
                        correct_idx = q["correct_option_index"]
                        # Deliberately lower accuracy on flagged students (1, 12, 20, 29, 38, 46)
                        if roll_num in (1, 12, 20, 29, 38, 46):
                            is_right = (q_idx + roll_num) % 3 == 0
                        elif roll_num in (5, 7, 10, 15, 22, 27, 34, 42, 49):
                            is_right = (q_idx + roll_num) % 4 != 0
                        else:
                            is_right = (q_idx + roll_num) % 7 != 0

                        selected_idx = (
                            correct_idx
                            if is_right
                            else (correct_idx + 1 + q_idx) % len(q["options"])
                        )
                        awarded = float(q["points"]) if is_right else 0.0
                        total_pts += awarded
                        quiz_answers.append(
                            {
                                "question_id": q["id"],
                                "selected_option_index": selected_idx,
                                "answer_text": q["options"][selected_idx],
                                "is_correct": is_right,
                                "points_awarded": awarded,
                            }
                        )

                    # Keep a few recently submitted quizzes awaiting teacher verification
                    sub_status = (
                        "submitted"
                        if (aid == a_cs201_quiz2 and roll_num % 5 == 0)
                        else "evaluated"
                    )
                    sub_time = (now - timedelta(hours=6 + s_idx)).isoformat()
                    submissions.append(
                        {
                            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"uhub.sub.{aid}.{st['id']}")),
                            "assessment_id": aid,
                            "student_id": st["id"],
                            "status": sub_status,
                            "score": total_pts if sub_status == "evaluated" else None,
                            "feedback": (
                                "Auto-graded quiz key verified. Review highlighted questions in office hours."
                                if sub_status == "evaluated" and total_pts < max_score * 0.6
                                else (
                                    "Strong security reasoning across MCQ items."
                                    if sub_status == "evaluated"
                                    else ""
                                )
                            ),
                            "submitted_text": f"Completed {len(questions)}/{len(questions)} diagnostic items.",
                            "code_artifact": "",
                            "deliverables": [],
                            "rubric_scores": {},
                            "quiz_answers": quiz_answers,
                            "similarity_score": None,
                            "submitted_at": sub_time,
                            "evaluated_at": (now - timedelta(hours=2)).isoformat()
                            if sub_status == "evaluated"
                            else None,
                        }
                    )
                else:
                    # Rich Assignment Submissions (Mix of Evaluated, Needs Review, and Missing)
                    if roll_num in (3, 20, 38, 46):
                        sub_status = "pending"
                    elif roll_num % 3 == 0 or roll_num in (1, 2, 4, 5):
                        sub_status = "submitted"
                    else:
                        sub_status = "evaluated"

                    if sub_status == "pending":
                        submissions.append(
                            {
                                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"uhub.sub.{aid}.{st['id']}")),
                                "assessment_id": aid,
                                "student_id": st["id"],
                                "status": "pending",
                                "score": None,
                                "feedback": "",
                                "submitted_text": "",
                                "code_artifact": "",
                                "deliverables": [],
                                "rubric_scores": {},
                                "quiz_answers": [],
                                "similarity_score": None,
                                "submitted_at": None,
                                "evaluated_at": None,
                            }
                        )
                        continue

                    writeup, code_snippet, deliverables = self._build_assignment_content(
                        course_code="CS201" if cid == course1_id else ("CS304" if cid == course2_id else "AI202"),
                        student_name=st["full_name"],
                        roll=st["roll_number"],
                        accommodations=st["accommodations"],
                    )
                    sim_score = round(3.8 + ((roll_num * 7) % 16) + ((s_idx % 5) * 0.3), 1)
                    sub_time = (now - timedelta(hours=3 + (roll_num % 36))).isoformat()

                    if sub_status == "evaluated":
                        if max_score == 50.0:
                            arch = 11.0 if roll_num in (1, 12, 29) else 17.5
                            sec = 8.0 if roll_num in (1, 12, 29) else 13.5
                            qual = 7.0 if roll_num in (1, 12, 29) else 13.0
                            rubric = {"architecture": arch, "security": sec, "code_quality": qual}
                        else:
                            arch = 9.0 if roll_num in (1, 12, 29) else 14.5
                            sec = 7.0 if roll_num in (1, 12, 29) else 11.5
                            qual = 6.0 if roll_num in (1, 12, 29) else 10.5
                            rubric = {"architecture": arch, "security": sec, "code_quality": qual}
                        eval_score = round(sum(rubric.values()), 1)
                        eval_feedback = (
                            "Solid threat model and clean Pydantic boundary validation; expand edge-case tests."
                            if eval_score >= max_score * 0.7
                            else "Missing CSRF Origin validation on mutating route—please revise during lab review."
                        )
                    else:
                        rubric = {}
                        eval_score = None
                        eval_feedback = ""

                    submissions.append(
                        {
                            "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, f"uhub.sub.{aid}.{st['id']}")),
                            "assessment_id": aid,
                            "student_id": st["id"],
                            "status": sub_status,
                            "score": eval_score,
                            "feedback": eval_feedback,
                            "submitted_text": writeup,
                            "code_artifact": code_snippet,
                            "deliverables": deliverables,
                            "rubric_scores": rubric,
                            "quiz_answers": [],
                            "similarity_score": sim_score,
                            "submitted_at": sub_time,
                            "evaluated_at": (now - timedelta(hours=1)).isoformat()
                            if sub_status == "evaluated"
                            else None,
                        }
                    )

        interventions = [
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.int.1")),
                "course_id": course1_id,
                "student_id": students[0]["id"],
                "action_type": "Accommodation Check-in",
                "note": "Shared OpenDyslexic study pack and verified +25% extended quiz timer.",
                "created_by": teacher_id,
                "created_at": (now - timedelta(days=1)).isoformat(),
            },
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.int.2")),
                "course_id": course1_id,
                "student_id": students[2]["id"],
                "action_type": "1-on-1 Check-in",
                "note": "Reached out regarding consecutive absences and milestone support plan.",
                "created_by": teacher_id,
                "created_at": (now - timedelta(hours=12)).isoformat(),
            },
        ]

        audit_logs = [
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.audit.1")),
                "event_type": "SECURITY_POLICY_BOOT",
                "severity": "info",
                "actor_email": "system@chitkara.edu.in",
                "resource": "app.main",
                "details": "Initialized strict CORS allowlist, CSP headers, Argon2id hasher, and slowapi limiter.",
                "ip_address": "127.0.0.1",
                "created_at": (now - timedelta(hours=5)).isoformat(),
            },
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.audit.2")),
                "event_type": "RATE_LIMIT_TRIGGERED",
                "severity": "warning",
                "actor_email": "probe-scanner@external.test",
                "resource": "POST /api/v1/auth/login",
                "details": "Blocked credential brute-force burst after 5 requests/minute (HTTP 429).",
                "ip_address": "198.51.100.42",
                "created_at": (now - timedelta(hours=3, minutes=20)).isoformat(),
            },
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.audit.3")),
                "event_type": "INPUT_SANITIZATION_BLOCK",
                "severity": "warning",
                "actor_email": "pentest-audit@chitkara.edu.in",
                "resource": "POST /api/v1/assessments",
                "details": "Blocked XSS payload (<script> tag) via Pydantic nh3 validator (HTTP 422).",
                "ip_address": "10.24.8.15",
                "created_at": (now - timedelta(hours=2, minutes=10)).isoformat(),
            },
            {
                "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.audit.4")),
                "event_type": "GRADE_EVALUATION_COMMIT",
                "severity": "info",
                "actor_email": "prof.ananya@chitkara.edu.in",
                "resource": "POST /api/v1/assessments/evaluate",
                "details": "Committed rubric evaluation for batch 2401xx with holistic risk recalculation.",
                "ip_address": "127.0.0.1",
                "created_at": (now - timedelta(minutes=45)).isoformat(),
            },
        ]

        authorized_teachers = [
            {
                "teacher_id": tid,
                "department": "Computer Science & Engineering",
                "campus": "Rajpura Campus (Punjab)",
                "allowed_email": "prof.ananya@chitkara.edu.in" if tid == "CU-FAC-1001" else "",
                "is_active": True,
                "claimed_by_user_id": teacher_id if tid == "CU-FAC-1001" else None,
                "created_at": now.isoformat(),
            }
            for tid in self._settings.AUTHORIZED_TEACHER_IDS
        ]

        return {
            "users": [
                {
                    "id": teacher_id,
                    "teacher_id": "CU-FAC-1001",
                    "email": "prof.ananya@chitkara.edu.in",
                    "full_name": "Prof. Ananya Deshmukh",
                    "role": "teacher",
                    "password_hash": hash_password("SecureHub#2026!"),
                    "department": "Computer Science & Engineering",
                    "phone_number": "+91-9876543210",
                    "designation": "Associate Professor",
                    "campus": "Rajpura Campus (Punjab)",
                    "subjects_taught": "CS201, CS304, AI202",
                    "email_verified": True,
                    "created_at": now.isoformat(),
                }
            ],
            "authorized_teachers": authorized_teachers,
            "email_verifications": [],
            "refresh_tokens": [],
            "courses": [
                {
                    "id": course1_id,
                    "code": "CS201",
                    "title": "Inclusive Software Engineering & Security",
                    "semester": "Even 2026",
                    "schedule": "Mon / Wed / Fri • 10:00 AM",
                    "teacher_id": teacher_id,
                },
                {
                    "id": course2_id,
                    "code": "CS304",
                    "title": "Distributed Systems & Cloud",
                    "semester": "Even 2026",
                    "schedule": "Tue / Thu • 11:30 AM",
                    "teacher_id": teacher_id,
                },
                {
                    "id": course3_id,
                    "code": "AI202",
                    "title": "Applied Machine Learning",
                    "semester": "Even 2026",
                    "schedule": "Tue / Thu • 03:00 PM",
                    "teacher_id": teacher_id,
                },
            ],
            "students": students,
            "attendance_records": attendance_records,
            "assessments": assessments,
            "assessment_submissions": submissions,
            "interventions": interventions,
            "audit_logs": audit_logs,
            "comms_messages": [
                {
                    "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.msg.1")),
                    "course_id": course1_id,
                    "thread_type": "batch",
                    "student_id": None,
                    "sender_role": "teacher",
                    "sender_name": "Prof. Ananya Deshmukh",
                    "subject": "Welcome to CS201 • Accessible Resources Live",
                    "body": "All lecture notes, OpenDyslexic PDFs, and Quiz 1 extended-time accommodations are active inside the hub.",
                    "email_synced": True,
                    "delivery_status": "Email Synced",
                    "created_at": (now - timedelta(days=2)).isoformat(),
                },
                {
                    "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.msg.2")),
                    "course_id": course1_id,
                    "thread_type": "direct",
                    "student_id": students[0]["id"],
                    "sender_role": "student",
                    "sender_name": students[0]["full_name"],
                    "subject": "Extended time verification",
                    "body": "Thank you Ma'am, the OpenDyslexic mode and +25% quiz window worked smoothly during Quiz 1.",
                    "email_synced": False,
                    "delivery_status": "Delivered",
                    "created_at": (now - timedelta(hours=18)).isoformat(),
                },
                {
                    "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.msg.3")),
                    "course_id": course1_id,
                    "thread_type": "direct",
                    "student_id": students[2]["id"],
                    "sender_role": "teacher",
                    "sender_name": "Prof. Ananya Deshmukh",
                    "subject": "Attendance & Milestone Check-in",
                    "body": "Hi Kabir, noticed missed lectures this week—let's connect during tomorrow's office hours to plan Assignment 1.",
                    "email_synced": True,
                    "delivery_status": "Email Synced",
                    "created_at": (now - timedelta(hours=9)).isoformat(),
                },
            ],
            "university_mail_outbox": [
                {
                    "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.mail.1")),
                    "course_id": course1_id,
                    "sender_email": "prof.ananya@chitkara.edu.in",
                    "recipient_summary": "CS201 Entire Batch (200 Students)",
                    "recipient_count": 200,
                    "subject": "Welcome to CS201 • Accessible Resources Live",
                    "body_preview": "All lecture notes, OpenDyslexic PDFs, and Quiz 1 extended-time accommodations are active inside the hub.",
                    "delivery_status": "Email Synced",
                    "created_at": (now - timedelta(days=2)).isoformat(),
                },
                {
                    "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "uhub.mail.2")),
                    "course_id": course1_id,
                    "sender_email": "prof.ananya@chitkara.edu.in",
                    "recipient_summary": "Kabir Verma (240103)",
                    "recipient_count": 1,
                    "subject": "Attendance & Milestone Check-in",
                    "body_preview": "Hi Kabir, noticed missed lectures this week—let's connect during tomorrow's office hours...",
                    "delivery_status": "Email Synced",
                    "created_at": (now - timedelta(hours=9)).isoformat(),
                },
            ],
        }

    def _build_assignment_content(
        self,
        *,
        course_code: str,
        student_name: str,
        roll: str,
        accommodations: list[str],
    ) -> tuple[str, str, list[str]]:
        acc_text = ", ".join(accommodations) if accommodations else "Standard UI profile"
        if course_code == "CS201":
            writeup = (
                f"Architectural Report by {student_name} (Roll {roll}):\n\n"
                "1. Session Threat Model: Replaced browser localStorage token persistence with strict "
                "HttpOnly, Secure, SameSite=Strict cookie pairs. Access tokens expire after 15 minutes while "
                "refresh cookies are path-scoped to /api/v1/auth and rotated via SHA-256 JTI tracking.\n\n"
                "2. Sanitization & Inclusive UX: All incoming text payloads pass through Rust-backed nh3 HTML "
                f"stripping and strict Pydantic bounds before PostgreSQL persistence. UI verified under {acc_text}."
            )
            code = (
                "def set_hardened_cookies(response: Response, access_jwt: str, refresh_jwt: str) -> None:\n"
                "    response.set_cookie(\n"
                "        key='uhub_access_token',\n"
                "        value=access_jwt,\n"
                "        httponly=True,\n"
                "        secure=True,\n"
                "        samesite='strict',\n"
                "        max_age=900,\n"
                "    )\n"
                "    response.set_cookie(\n"
                "        key='uhub_refresh_token',\n"
                "        value=refresh_jwt,\n"
                "        path='/api/v1/auth',\n"
                "        httponly=True,\n"
                "        secure=True,\n"
                "        samesite='strict',\n"
                "    )"
            )
            deliverables = [
                "Architecture Write-up (PDF/Markdown)",
                "Cookie & CSRF Guard Module",
                "Pytest Penetration Verification Log",
            ]
            return writeup, code, deliverables

        if course_code == "CS304":
            writeup = (
                f"Distributed Log Design by {student_name} (Roll {roll}):\n\n"
                "Implemented idempotent AppendEntries batching with monotonic term checks and quorum ack "
                "tracking across 3 availability zones. Partition tests confirm zero split-brain writes when "
                f"minority leaders lose lease quorum. Reviewed under {acc_text}."
            )
            code = (
                "async def append_entries(term: int, prev_idx: int, entries: list[LogEntry]) -> bool:\n"
                "    if term < state.current_term:\n"
                "        return False\n"
                "    if not log.matches(prev_idx, prev_term):\n"
                "        return False\n"
                "    await wal.fsync_entries(entries)\n"
                "    return True"
            )
            deliverables = [
                "Consensus Sequence Diagram",
                "WAL Fsync Implementation",
                "Chaos Partition Benchmark",
            ]
            return writeup, code, deliverables

        writeup = (
            f"Fairness & Calibration Audit by {student_name} (Roll {roll}):\n\n"
            "Trained a gradient-boosted early-warning classifier on attendance slope and formative quiz "
            "trajectories, applying Platt scaling and evaluating false-negative disparity across students "
            f"with active learning accommodations ({acc_text})."
        )
        code = (
            "def calibrate_risk_probabilities(logits: np.ndarray, temp: float = 1.18) -> np.ndarray:\n"
            "    scaled = logits / temp\n"
            "    probs = 1.0 / (1.0 + np.exp(-scaled))\n"
            "    return np.clip(probs, 1e-6, 1.0 - 1e-6)"
        )
        deliverables = [
            "Calibration Reliability Curve",
            "Subgroup Fairness Audit",
            "Feature Attribution Report",
        ]
        return writeup, code, deliverables


@lru_cache
def get_repository() -> AcademicRepository:
    """Return singleton repository instance."""
    return AcademicRepository()
