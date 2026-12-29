@echo off
REM Double-click to let Zero play itself and learn for an hour. Ctrl+C stops it safely.
cd /d "%~dp0"
python -c "import numpy" 2>nul || python -m pip install numpy
python -m zero.train --minutes 60
pause
