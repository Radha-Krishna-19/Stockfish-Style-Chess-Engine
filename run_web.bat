@echo off
REM Starts the web version: API on http://localhost:8000 (serves the built page if web\frontend\dist exists)
cd /d "%~dp0"
python -m pip install -r requirements-web.txt
python -m uvicorn web.server:app --port 8000
