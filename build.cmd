@echo off
setlocal EnableExtensions
chcp 65001 >nul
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
