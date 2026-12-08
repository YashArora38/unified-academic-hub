"""Holistic student risk & timely intervention analytics service."""

from typing import Any


def compute_holistic_student_metrics(
    *,
    students: list[dict[str, Any]],
    attendance_records: list[dict[str, Any]],
    assessments: list[dict[str, Any]],
    submissions: list[dict[str, Any]],
    target_date: str,
) -> list[dict[str, Any]]:
    """Aggregate attendance, assessment performance, and learning needs per student."""
    assessment_max_map = {a["id"]: float(a["max_score"]) for a in assessments}

    enriched: list[dict[str, Any]] = []
    for student in students:
        sid = student["id"]
        st_attendance = [r for r in attendance_records if r["student_id"] == sid]

        total_sessions = len(st_attendance)
        attended_count = sum(1 for r in st_attendance if r["status"] in ("present", "late"))
        attendance_rate = (
            round((attended_count / total_sessions) * 100, 1) if total_sessions > 0 else 100.0
        )

        today_record = next(
            (r for r in st_attendance if r["session_date"] == target_date),
            None,
        )
        latest_status = today_record["status"] if today_record else "unmarked"

        st_subs = [s for s in submissions if s["student_id"] == sid]
        evaluated_pcts: list[float] = []
        pending_eval_count = 0
        missing_count = 0

        for sub in st_subs:
            if sub["status"] == "evaluated" and sub["score"] is not None:
                max_pts = assessment_max_map.get(sub["assessment_id"], 100.0)
                if max_pts > 0:
                    evaluated_pcts.append((float(sub["score"]) / max_pts) * 100.0)
            elif sub["status"] == "submitted":
                pending_eval_count += 1
            elif sub["status"] == "pending":
                missing_count += 1

        avg_score_pct = (
            round(sum(evaluated_pcts) / len(evaluated_pcts), 1) if evaluated_pcts else None
        )

        risk_reasons: list[str] = []
        risk_points = 0

        if total_sessions > 0 and attendance_rate < 65.0:
            risk_reasons.append(f"Low attendance ({attendance_rate}%)")
            risk_points += 2
        elif total_sessions > 0 and attendance_rate < 78.0:
            risk_reasons.append(f"Attendance dip ({attendance_rate}%)")
            risk_points += 1

        if avg_score_pct is not None and avg_score_pct < 50.0:
            risk_reasons.append(f"Low assessment avg ({avg_score_pct}%)")
            risk_points += 2
        elif avg_score_pct is not None and avg_score_pct < 68.0:
            risk_reasons.append(f"Score below target ({avg_score_pct}%)")
            risk_points += 1

        if missing_count > 0:
            risk_reasons.append(f"{missing_count} unsubmitted assessment(s)")
            risk_points += 1

        accommodations = student.get("accommodations") or []
        if accommodations and risk_points > 0:
            risk_reasons.append(f"Active accommodations: {', '.join(accommodations)}")

        if risk_points >= 3:
            risk_level = "critical"
        elif risk_points >= 1:
            risk_level = "watch"
        else:
            risk_level = "on_track"

        enriched.append(
            {
                "id": sid,
                "roll_number": student["roll_number"],
                "full_name": student["full_name"],
                "email": student["email"],
                "accommodations": accommodations,
                "learning_profile_notes": student.get("learning_profile_notes", ""),
                "attendance_rate": attendance_rate,
                "sessions_attended": attended_count,
                "total_sessions": total_sessions,
                "latest_attendance_status": latest_status,
                "average_score_pct": avg_score_pct,
                "pending_evaluations": pending_eval_count,
                "risk_level": risk_level,
                "risk_reasons": risk_reasons,
            }
        )

    # Sort critical students first for immediate teacher visibility, then by roll number
    tier_order = {"critical": 0, "watch": 1, "on_track": 2}
    enriched.sort(key=lambda item: (tier_order[item["risk_level"]], item["roll_number"]))
    return enriched
