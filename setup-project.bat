@echo off
setlocal EnableExtensions
cd /d "%~dp0"

echo ==============================================
echo  LN Translator Public Edition - Cai dat lan dau
echo ==============================================
echo.

where npm >nul 2>nul
if errorlevel 1 (
  echo [LOI] Khong tim thay npm. Hay cai Node.js truoc.
  pause
  exit /b 1
)

set "PY_KIND="
set "PY_EXE="

rem 1) Uu tien Python Launcher neu no chay that.
py -3 -c "import sys; assert sys.version_info.major == 3" >nul 2>nul
if not errorlevel 1 (
  set "PY_KIND=launcher"
  goto :python_found
)

rem 2) Chi nhan lenh python neu khong phai Microsoft Store alias gia.
python -c "import sys; assert sys.version_info.major == 3" >nul 2>nul
if not errorlevel 1 (
  set "PY_KIND=command"
  goto :python_found
)

rem 3) Tim Anaconda/Miniconda o cac vi tri Windows pho bien.
for %%P in (
  "%USERPROFILE%\anaconda3\python.exe"
  "%USERPROFILE%\miniconda3\python.exe"
  "%LOCALAPPDATA%\anaconda3\python.exe"
  "%LOCALAPPDATA%\miniconda3\python.exe"
  "C:\ProgramData\anaconda3\python.exe"
  "C:\ProgramData\miniconda3\python.exe"
) do (
  if exist "%%~P" (
    "%%~P" -c "import sys; assert sys.version_info.major == 3" >nul 2>nul
    if not errorlevel 1 (
      set "PY_KIND=exe"
      set "PY_EXE=%%~P"
      goto :python_found
    )
  )
)

echo [LOI] Khong tim thay Python 3 that tren may.
echo.
echo Cach nhanh nhat neu ban da cai Anaconda:
echo 1. Mo Anaconda Prompt.
echo 2. cd /d "%~dp0"
echo 3. Chay setup-project.bat
echo.
echo Neu van loi, tat App execution aliases cua python.exe/python3.exe
set "ms-settings:appsfeatures-appaliases" >nul 2>nul
pause
exit /b 1

:python_found
if "%PY_KIND%"=="launcher" echo [OK] Tim thay Python qua py -3.
if "%PY_KIND%"=="command" echo [OK] Tim thay Python qua lenh python.
if "%PY_KIND%"=="exe" echo [OK] Tim thay Python tai: %PY_EXE%

if not exist "backend\.venv\Scripts\python.exe" (
  echo [1/4] Tao moi truong Python backend\.venv...
  if "%PY_KIND%"=="launcher" py -3 -m venv "backend\.venv"
  if "%PY_KIND%"=="command" python -m venv "backend\.venv"
  if "%PY_KIND%"=="exe" "%PY_EXE%" -m venv "backend\.venv"
  if errorlevel 1 goto :failed
) else (
  echo [1/4] Moi truong Python da ton tai.
)

echo [2/4] Cai dependency backend...
"backend\.venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto :failed
"backend\.venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
if errorlevel 1 goto :failed

echo [3/4] Cai dependency frontend...
pushd frontend
call npm ci
if errorlevel 1 (
  popd
  goto :failed
)
popd

if not exist "backend\.env" (
  echo [4/4] Tao backend\.env tu file mau...
  copy /Y "backend\.env.example" "backend\.env" >nul
  echo.
  echo [CAN LAM] Mo backend\.env va thay your_api_key_here bang Gemini API key cua ban.
) else (
  echo [4/4] Giu nguyen backend\.env hien co.
)

echo.
echo Cai dat xong. Chay start-all.bat de mo backend va frontend.
pause
exit /b 0

:failed
echo.
echo [LOI] Cai dat that bai. Xem dong loi ngay phia tren.
pause
exit /b 1
