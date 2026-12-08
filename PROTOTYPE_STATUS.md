# Unified Academic Hub prototype checkpoint

Updated December 9, 2026

## Recovered implementation

The workspace had no Git commits or configured remote. The previous implementation and build artifacts were present. Independent baseline checks reproduced the prior production build and passed all 16 recovered backend tests before changes. The earlier browser QA summary covered selected workspaces and a mobile layout pass. The current report records the fresh, broader verification.

## Completed

- Connected the existing Calendar workspace and event links to the correct assessments. Corrected local date handling for attendance and assessment scheduling.
- Fixed mobile support notification placement and assessment selector overflow. Alert entries open the corresponding student drawer.
- Completed faculty recording of assignment text and grading, including for late enrollees. Removed example rubric defaults and marked simulated similarity results as demo data.
- Preserved direct messaging and broadcasts as demo records. The University Mail interface identifies its outbox and uses the real cohort count.
- Exposed the optional faculty invite code in registration, preserved the incorrect-OTP message, and removed OTP codes from production failure logs.
- Migrated Groq to `openai/gpt-oss-120b` and verified live responses. Routed Vercel API requests to a configurable Render destination.
- Added Supabase Data API grants and pagination, preserved seeded records on retry, and required a private password for the cloud demo faculty account.

## Passed checks

- **Backend regression** — 18 tests passed.
- **Frontend production build** — 2,114 modules built successfully.
- **API integration** — 37 HTTP status assertions plus payload checks.
- **Desktop and mobile browser QA** — full passing local scenarios at 1440 × 900 and 390 × 844, including the browser faculty registration and re-login workflow.
- **Database and deployment preparation** — PostgreSQL schema and fixture reseed verified locally. Render and Vercel configuration structure checked. The production configuration requires Supabase settings.

## Remaining work

There are no known failing local acceptance checks. Cloud deployment and live persistence and email verification are pending a Git remote, authorized Render and Vercel project access, a Supabase project key, and a configured OTP sender. The existing Groq key worked from this workspace.

The next cloud step is to run [backend/app/db/schema.sql](backend/app/db/schema.sql) in the dedicated Supabase project's SQL Editor and set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `backend/.env`. Then, from the project root, run `.\backend\.venv\Scripts\python.exe .\backend\scripts\seed_supabase.py`. [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) contains the complete setup and local launch commands. [TEST_REPORT.md](TEST_REPORT.md) records the evidence and test boundaries.

## Files changed on resume

- **Backend:** Settings, Supabase repository and schema, assessment models and routes, authentication and communications routes, email and AI services, Supabase seeder, and backend regression tests.
- **Frontend:** API client, login and dashboard pages, Calendar, roster, quiz creator and inspector, assignments, Astra tools, communications, sidebar, notifications, and local date formatting.
- **Setup:** `.gitignore`, `backend/.env.example`, `run.bat`, `render.yaml`, `frontend/vercel.json`, and these three prototype documents.
