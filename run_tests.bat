@echo off
REM Set PYTHONPATH to current directory for this session
cd /d "%~dp0"
set PYTHONPATH=.
python -c "import pytest" 2>nul
if errorlevel 1 (
    echo Installing dependencies the first time this runs...
    python -m pip install -r requirements.txt
)
REM Run pytest on tests folder with verbose output
python -m pytest -v tests
REM Pause to keep window open so you can read output
pause
