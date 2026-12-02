@echo off
echo ============================================================
echo   Starting Assetra - AI Financial Analysis Platform
echo   LEARN - ANALYZE - SIMULATE - UNDERSTAND
echo ============================================================
echo.

cd backend
echo Starting FastAPI application with embedded React frontend...
echo Open http://localhost:8000 in your browser.
echo.

python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
