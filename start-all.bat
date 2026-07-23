@echo off
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
  echo Chua cai dat project. Hay chay setup-project.bat truoc.
  pause
  exit /b 1
)

start "LN Translator Public - Backend" cmd /k ""%~dp0start-backend.bat""
timeout /t 2 /nobreak >nul
start "LN Translator Public - Frontend" cmd /k ""%~dp0start-frontend.bat""
