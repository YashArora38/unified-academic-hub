# Unified Academic Hub test report

Verification date is December 9, 2026. Browser and HTTP tests used synthetic data on the local FastAPI server. The browser tests served the actual Vite production bundle.

## Backend regression

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```

**18 passed in 7.56 seconds.** Coverage includes faculty registration, OTP validation and resend controls, login and logout, authorization, attendance, assessments, interventions, CSV, mail outbox, and the 200-student fixture. Added regressions cover late-enrolled assignment submissions, safe retry, rubric grading, and pagination through 1,600 attendance records and 1,240 submissions using a mocked PostgREST transport. The run emitted two dependency deprecation warnings.

## Frontend production build

```powershell
npm.cmd --prefix frontend run build
```

**Passed in 6.23 seconds.** Vite transformed 2,114 modules and wrote `frontend/dist/index.html` plus separate application and vendor assets. The main JavaScript asset is `index-LBaqkJ1f.js` at 458.42 kB. npm emitted a warning about the local `tmp` setting.

## HTTP API integration

**37 HTTP status checks passed**, with additional payload assertions over a separate local Uvicorn process. Verified authorized Teacher ID registration, denial of an unknown ID, resend cooldown, OTP verification, logout and relogin, and course isolation. Verified CS201 enrollment from 200 to 201, attendance, analytics, interventions, quiz creation, grading and deletion, assignment receipt and grading, direct messages, cohort broadcasts, demo outbox records, and CSV export.

Live Groq returned nonempty results from `openai/gpt-oss-120b` for Astra, handout generation, and a three-question quiz. An additional live academic topic lookup returned Wikipedia and OpenAlex results. The email-provider contract check simulated Resend acceptance and outage, and confirmed that the production failure logger omitted the verification code.

## Desktop Chromium

**Passed at 1440 × 900.** Checked login, live cohort analytics, student alerts, enrollment and updated student counts, attendance, assignment publication and receipt, rubric grading, calendar-to-assessment navigation, quiz publication and deletion, care and mail workspaces, CSV download, Astra, and logout. A separate faculty registration used the browser form with an invite code, confirmed incorrect-OTP feedback, verified the locally logged OTP, reached the 50-student starter course, and signed out and back in. No unexpected HTTP failures, console errors, or uncaught page errors were recorded in the passing run.

## Mobile Chromium

**Passed at 390 × 844** with touch and mobile emulation. Checked login, overview and roster, calendar navigation and filters, support notifications opening the matching student, the quiz dialog, and the assignment, quiz, care, mail, security and Astra workspaces. The checked views fit the viewport after fixes to the notification panel and assessment selectors. Logout returned to sign-in.

On the final bundle, the same support notification could open its student drawer twice in both desktop and mobile Chromium.

## Database and deployment checks

**Passed locally.** Applied the SQL schema twice in PostgreSQL via PGlite. Verified 14 RLS-enabled tables with backend-role grants, then applied the captured seeder rows through PostgreSQL twice. Verified 200 students, 420 enrollments, 3,360 attendance records, 1,240 submissions, and preservation of an edited grade after reseeding. The seeder also preserved the original fixture date when a starter account already existed. Render and Vercel configuration structure passed inspection, and production settings rejected missing Supabase credentials.

**Pending live verification.** Supabase connectivity and persistence across a cloud backend restart, actual email delivery, and deployed Vercel and Render URLs require the account setup in [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
