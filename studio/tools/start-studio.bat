@echo off
rem Start Animation Studio and open it in the browser (studio\tools\studio.py start)
chcp 65001 >nul
rem this file is in studio\tools: go to the install folder
cd /d "%~dp0..\.."
call :findpy
%PY% studio\tools\studio.py start
if errorlevel 1 goto fail
%PY% studio\tools\studio.py open
exit /b 0
:fail
echo.
pause
exit /b 1
:findpy
set "PY="
if exist ".venv\Scripts\python.exe" set "PY=".venv\Scripts\python.exe""
if not defined PY if exist ".tools\pixi-home\bin\python.exe" set "PY=".tools\pixi-home\bin\python.exe""
if not defined PY where py >nul 2>nul && set "PY=py -3"
if not defined PY set "PY=python"
exit /b 0
