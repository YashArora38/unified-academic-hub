# Unified Academic Hub deployment guide

Updated December 9, 2026

## Launch locally

From PowerShell in `D:\unified-academic-hub`, install dependencies if needed. The current workspace already has the Python environment and frontend dependencies.

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci
```

Run `.\run.bat`, or start the two services in separate terminals.

```powershell
Set-Location D:\unified-academic-hub\backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
Set-Location D:\unified-academic-hub
npm.cmd --prefix frontend run dev
```

Open [http://localhost:5173](http://localhost:5173). Choose **Autofill Verified Faculty**, then sign in. The local demo credentials are Teacher ID `CU-FAC-1001`, email `prof.ananya@chitkara.edu.in`, and password `SecureHub#2026!`. CS201 starts with 200 students. Without Supabase credentials, local changes last until the backend process stops. For local registration, use an unused ID such as `CU-FAC-1002` and retrieve the six-digit code from the backend terminal while the provider is unconfigured. University Mail in the dashboard records demo outbox copies.

To serve the production bundle locally, build it and use Vite preview on the origin already allowed by the backend. Keep the backend running.

```powershell
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run preview -- --host localhost --port 5173 --strictPort
```

## Deploy to Supabase, Render, and Vercel

Complete these steps in order using a dedicated prototype project and a repository that you control.

1. **Provision Supabase.** Run [backend/app/db/schema.sql](backend/app/db/schema.sql) in the SQL Editor. It creates 14 tables, enables RLS, and grants the backend role the access needed by the Data API. In `backend/.env`, set `SUPABASE_URL` to the project URL and `SUPABASE_SERVICE_ROLE_KEY` to the server-side project key. Use a Supabase secret key (`sb_secret_…`) when available. Supabase's legacy `service_role` JWT also fits the existing variable. Keep the key in the backend and Render only. [Supabase Data API keys](https://supabase.com/docs/guides/api/creating-routes)
2. **Seed the demo.** From the project root, run `.\backend\.venv\Scripts\python.exe .\backend\scripts\seed_supabase.py`. Choose a private cloud demo password when prompted. For unattended initial seeding, supply `SEED_FACULTY_PASSWORD` in the shell environment. The seeder adds 200 students (`240101` through `240300`), three courses, the verified demo faculty account, and the configured Teacher IDs. It preserves existing rows on repeat runs and anchors its fixture dates to the original faculty account creation date. The cloud demo account uses the same Teacher ID and email as the local demo with the private password you chose.
3. **Connect source control.** Create a GitHub repository for this workspace. From the project root, review `git status --short`, then run `git add .`, `git diff --cached --stat`, `git commit -m "Prepare Unified Academic Hub prototype"`, `git branch -M main`, `git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPO.git`, and `git push -u origin main`. The current workspace has no Git commits or remote. Keep `backend/.env` and provider secrets out of Git.
4. **Deploy Render.** Create a Blueprint from that repository using [render.yaml](render.yaml). Supply `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, a private `FACULTY_INVITE_CODE` for registration, and `ALLOWED_ORIGINS` as a JSON array containing the intended Vercel HTTPS origin. The Blueprint enables production mode, secure cookies, and email verification, generates `JWT_SECRET_KEY`, and uses `openai/gpt-oss-120b` for Groq. Choose an email provider as described below. Open the Render URL's `/health` endpoint and check for HTTP 200 with `status: ok`, `database_engine: supabase-postgresql`, and `database_status: connected`. [Render Blueprint reference](https://render.com/docs/blueprint-spec)
5. **Deploy Vercel.** In [frontend/vercel.json](frontend/vercel.json), replace `replace-with-render-host.invalid` with the actual Render hostname, preserving the HTTPS scheme and `/api/:path*` rewrite. Commit and push the change. Import the GitHub repository in Vercel with Root Directory `frontend`. Set `VITE_ENABLE_DEMO_LOGIN=false` in Vercel to hide the local credential autofill. Use the default relative `/api/v1` client path. Once Vercel assigns a production domain, set Render's `ALLOWED_ORIGINS` to the exact URL, for example `["https://your-project.vercel.app"]`. Vercel forwards `/api/*` to Render, so cookies and requests use the frontend origin. [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)
6. **Verify the live workflow.** Open the frontend URL, sign in using the cloud demo password, and confirm that CS201 has 200 students. For the OTP check, use an unused authorized Teacher ID with an inbox you control and the faculty invite code. Retrieve the actual email, verify the code, record an academic change, sign out, and sign back in. After a backend restart, check that the change is still present. Open Astra and confirm the returned engine is `groq:openai/gpt-oss-120b` for a cohort question.

### Configure email OTP on Render

- **Resend over HTTPS.** Set `RESEND_API_KEY` and `SMTP_FROM_EMAIL` to a sender on a verified domain. Use a verified domain for faculty inboxes. The `resend.dev` test sender is restricted to the Resend account email. Leave SMTP credentials blank when using Resend alone. [Resend domain setup](https://resend.com/docs/dashboard/domains/introduction) · [Resend testing restrictions](https://resend.com/docs/api-reference/errors)
- **SMTP with STARTTLS.** Use a Render plan that permits outbound SMTP and set `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL`. Leave `RESEND_API_KEY` blank when using SMTP alone. Render's Free web service blocks outbound SMTP on port 587, so use Resend with the supplied Free Blueprint. [Render SMTP rules](https://render.com/articles/can-i-send-email-over-smtp-from-render)

Current status is local verification only. This workspace has no authorized GitHub remote, Render or Vercel project access, Supabase server credentials, or email provider credentials. The existing local Groq key did work with the model listed above.
