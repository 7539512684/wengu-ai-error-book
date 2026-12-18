@echo off
setlocal EnableExtensions
chcp 65001 >nul
rem Building replaces backend\target\wengu.jar, which the running service keeps locked.
node "%~dp0database\health.mjs" 1
if not errorlevel 1 (
  echo.
  echo 温故错题本正在运行。请先在启动窗口按 Ctrl+C 停止服务，再重新运行 build.cmd。
  echo.
  exit /b 1
)
pushd "%~dp0frontend" || exit /b 1
call npm.cmd ci --no-audit --no-fund --registry=https://registry.npmjs.org
if errorlevel 1 exit /b 1
call npm.cmd run build
if errorlevel 1 exit /b 1
popd
pushd "%~dp0backend" || exit /b 1
call mvn.cmd -B -ntp clean package
if errorlevel 1 exit /b 1
popd
exit /b 0
