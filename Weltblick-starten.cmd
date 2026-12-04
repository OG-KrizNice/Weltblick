@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Weltblick braucht Node.js ab Version 22.
  pause
  exit /b 1
)
node server.mjs
pause
