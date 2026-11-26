@echo off
rem DictationDesk launcher — double-click this (not run.py).
rem Pins Python 3.12 (where django/waitress/whitenoise/requests are installed),
rem installs requirements on first run, and keeps the window open on error.
cd /d "%~dp0"

where py >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python launcher 'py' not found. Install Python 3.12 from python.org.
  pause
  exit /b 1
)

py -3.12 -c "import django, waitress, whitenoise, requests" >nul 2>nul
if errorlevel 1 (
  echo [INFO] Installing requirements into Python 3.12...
  py -3.12 -m pip install -r requirements.txt
  if errorlevel 1 (
    echo [ERROR] pip install failed.
    pause
    exit /b 1
  )
)

echo [INFO] Starting DictationDesk (close this window to stop)...
py -3.12 -u run.py
echo.
echo [INFO] Server stopped (exit code %errorlevel%).
pause
