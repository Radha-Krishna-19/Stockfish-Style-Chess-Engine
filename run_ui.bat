@echo off
REM Launch the pygame GUI (menu lets you pick Vs Engine / Two Player / Engine vs Engine)
cd /d "%~dp0"
set PYTHONPATH=.
python -c "import pygame" 2>nul
if errorlevel 1 (
    echo Installing dependencies the first time this runs...
    python -m pip install -r requirements.txt
)
python ui\app.py
pause
