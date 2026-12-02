@echo off
setlocal enabledelayedexpansion
echo ============================================================
echo   Starting Assetra - AI Financial Analysis Platform
echo   LEARN - ANALYZE - SIMULATE - UNDERSTAND
echo ============================================================
echo.

cd /d "%~dp0backend"
if errorlevel 1 (
    echo [ERROR] Could not locate backend folder at "%~dp0backend"
    pause
    exit /b 1
)

REM Check if port 8000 is already listening
netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo Assetra server is ALREADY running on http://localhost:8000 !
    echo Opening http://localhost:8000 in your default browser...
    start "" http://localhost:8000
    echo.
    echo If you want to restart the server, close any running Python/uvicorn window first.
    pause
    exit /b 0
)

REM Resolve Python executable
set "PY_CMD=python"
where python >nul 2>&1
if errorlevel 1 (
    if exist "%LOCALAPPDATA%\Programs\Python\Python315\python.exe" (
        set "PY_CMD=%LOCALAPPDATA%\Programs\Python\Python315\python.exe"
    ) else (
        echo [ERROR] Python was not found in PATH. Please install Python 3.10+.
        pause
        exit /b 1
    )
)

echo Starting FastAPI application with embedded React frontend...
echo Open http://localhost:8000 in your browser.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:8000"
"%PY_CMD%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
if errorlevel 1 (
    echo.
    echo [ERROR] Assetra exited with an error. Check the message above.
    pause
)
