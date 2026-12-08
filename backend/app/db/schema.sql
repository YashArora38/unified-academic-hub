-- Unified Academic Hub — Supabase (PostgreSQL) Schema with Strict RLS Lockdown
-- Run in Supabase SQL Editor. All client access goes through FastAPI using service_role.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id TEXT UNIQUE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('teacher', 'admin', 'student')),
    password_hash TEXT NOT NULL,
    department TEXT NOT NULL DEFAULT 'Computer Science & Engineering',
    phone_number TEXT NOT NULL DEFAULT '',
    designation TEXT NOT NULL DEFAULT 'Assistant Professor',
    campus TEXT NOT NULL DEFAULT 'Rajpura Campus (Punjab)',
    subjects_taught TEXT NOT NULL DEFAULT '',
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.authorized_teachers (
    teacher_id TEXT PRIMARY KEY,
    department TEXT NOT NULL DEFAULT 'Computer Science & Engineering',
    campus TEXT NOT NULL DEFAULT 'Rajpura Campus (Punjab)',
    allowed_email TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    claimed_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.email_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    otp_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_verifications_email
    ON public.email_verifications (email, created_at DESC);

CREATE TABLE IF NOT EXISTS public.refresh_tokens (
    jti_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    family_id TEXT NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_family
    ON public.refresh_tokens (user_id, family_id);

CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    semester TEXT NOT NULL,
    schedule TEXT NOT NULL,
    teacher_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    roll_number TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    accommodations JSONB NOT NULL DEFAULT '[]'::JSONB,
    learning_profile_notes TEXT NOT NULL DEFAULT '',
    guardian_contact TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_course
    ON public.students (course_id);

CREATE TABLE IF NOT EXISTS public.course_enrollments (
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (course_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    session_date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late')),
    marked_by UUID NOT NULL REFERENCES public.users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (course_id, student_id, session_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_course_date
    ON public.attendance_records (course_id, session_date);

CREATE TABLE IF NOT EXISTS public.assessments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    assessment_type TEXT NOT NULL CHECK (assessment_type IN ('quiz', 'assignment', 'exam')),
    max_score NUMERIC(6, 2) NOT NULL CHECK (max_score > 0 AND max_score <= 1000),
    due_date DATE NOT NULL,
    inclusive_options JSONB NOT NULL DEFAULT '{}'::JSONB,
    questions JSONB NOT NULL DEFAULT '[]'::JSONB,
    created_by UUID NOT NULL REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.assessment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assessment_id UUID NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'submitted', 'evaluated')),
    score NUMERIC(6, 2),
    feedback TEXT NOT NULL DEFAULT '',
    submitted_text TEXT NOT NULL DEFAULT '',
    code_artifact TEXT NOT NULL DEFAULT '',
    deliverables JSONB NOT NULL DEFAULT '[]'::JSONB,
    rubric_scores JSONB NOT NULL DEFAULT '{}'::JSONB,
    quiz_answers JSONB NOT NULL DEFAULT '[]'::JSONB,
    similarity_score NUMERIC(5, 2),
    submitted_at TIMESTAMPTZ,
    evaluated_at TIMESTAMPTZ,
    UNIQUE (assessment_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.interventions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    action_type TEXT NOT NULL,
    note TEXT NOT NULL,
    created_by UUID NOT NULL REFERENCES public.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
    actor_email TEXT NOT NULL,
    resource TEXT NOT NULL,
    details TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
    ON public.audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.comms_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    thread_type TEXT NOT NULL CHECK (thread_type IN ('direct', 'batch', 'defaulters')),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('teacher', 'student')),
    sender_name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    email_synced BOOLEAN NOT NULL DEFAULT FALSE,
    delivery_status TEXT NOT NULL DEFAULT 'Delivered',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.university_mail_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    sender_email TEXT NOT NULL,
    recipient_summary TEXT NOT NULL,
    recipient_count INTEGER NOT NULL DEFAULT 1,
    subject TEXT NOT NULL,
    body_preview TEXT NOT NULL,
    delivery_status TEXT NOT NULL DEFAULT 'Email Synced',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security across all tables (zero anon access)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authorized_teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interventions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comms_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.university_mail_outbox ENABLE ROW LEVEL SECURITY;

-- Explicit access for the backend on Supabase projects with default table grants disabled.
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.users, public.authorized_teachers, public.email_verifications,
    public.refresh_tokens, public.courses, public.students, public.course_enrollments,
    public.attendance_records, public.assessments, public.assessment_submissions,
    public.interventions, public.audit_logs, public.comms_messages,
    public.university_mail_outbox TO service_role;
