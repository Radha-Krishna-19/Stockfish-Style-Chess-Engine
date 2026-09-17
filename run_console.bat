@echo off
REM Play the engine in a plain terminal (no pygame needed)
cd /d "%~dp0"
set PYTHONPATH=.
python play_console.py
pause
