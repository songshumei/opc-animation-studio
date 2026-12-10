@echo off
rem Update to the latest version (runs install.ps1 again; your workspace is not touched)
chcp 65001 >nul
rem this file is in studio\tools: go to the install folder
cd /d "%~dp0..\.."
set "CSS_DIR=%CD%"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
echo.
pause
