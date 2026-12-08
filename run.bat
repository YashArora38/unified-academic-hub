@echo off
start "Backend (FastAPI)" /D "%~dp0backend" cmd /k ".venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000"
start "Frontend (React)" /D "%~dp0frontend" cmd /k "npm.cmd run dev"
timeout /t 3 /nobreak >nul
start "" http://localhost:5173
