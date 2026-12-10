@echo off
rem Stop Animation Studio (studio\tools\studio.py stop)
chcp 65001 >nul
cd /d "%~dp0"
set "PY="
if exist ".venv\Scripts\python.exe" set "PY=".venv\Scripts\python.exe""
if not defined PY if exist ".tools\pixi-home\bin\python.exe" set "PY=".tools\pixi-home\bin\python.exe""
if not defined PY where py >nul 2>nul && set "PY=py -3"
if not defined PY set "PY=python"
%PY% studio\tools\studio.py stop
set "RC=%errorlevel%"
rem keep the window up a moment (ping, not timeout: timeout fails without a console)
ping -n 3 127.0.0.1 >nul
exit /b %RC%
