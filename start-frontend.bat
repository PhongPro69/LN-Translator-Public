@echo off
setlocal
cd /d "%~dp0frontend"

where npm >nul 2>nul
if errorlevel 1 (
  echo [LOI] Khong tim thay npm. Hay cai Node.js truoc.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Chua co node_modules, dang chay npm ci...
  call npm ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

call npm run dev
pause
