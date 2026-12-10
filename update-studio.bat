@echo off
rem Update to the latest version (runs install.ps1 again; your workspace is not touched)
chcp 65001 >nul
cd /d "%~dp0"
set "CSS_DIR=%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
echo.
pause
