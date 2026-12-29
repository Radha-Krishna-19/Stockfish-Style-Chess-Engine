@echo off
REM Double-click to play: starts the engine and opens the page.
cd /d "%~dp0"
python -c "import fastapi, uvicorn, prometheus_client, numpy" 2>nul || python -m pip install -r requirements-web.txt
if not exist web\frontend\dist\index.html (
    echo Building the page the first time this runs...
    pushd web\frontend
    call npm ci
    call npm run build
    popd
)
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:8000"
python -m uvicorn web.server:app --port 8000
pause
