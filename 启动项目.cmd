@echo off
rem Double-click this file to start Wengu. Keep the window open while the app runs.
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 18 or newer is required. Install it from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
node "%~dp0start.mjs" %*
if errorlevel 1 pause
