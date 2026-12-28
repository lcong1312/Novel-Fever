@echo off
setlocal
cd /d "%~dp0"
if errorlevel 1 exit /b 1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\deploy\start-local.ps1"
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
