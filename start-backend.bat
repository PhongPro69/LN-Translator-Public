@echo off
setlocal
cd /d "%~dp0backend"

if not exist ".env" (
  echo [LOI] Chua co backend\.env.
  echo Hay chay setup-project.bat, sau do dien GEMINI_API_KEY.
  pause
  exit /b 1
)

if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  goto :end
)

where conda >nul 2>nul
if not errorlevel 1 (
  call conda activate ln-translator
  if not errorlevel 1 (
    python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
    goto :end
  )
)

echo [LOI] Chua co moi truong Python san sang.
echo Chay setup-project.bat truoc.

:end
pause
