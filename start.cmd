@echo off
setlocal EnableExtensions
chcp 65001 >nul
pushd "%~dp0" || exit /b 1
title 温故错题本 - Spring Boot
where.exe node.exe >nul 2>&1
if errorlevel 1 goto missing
where.exe java.exe >nul 2>&1
if errorlevel 1 goto missing
if /i "%~1"=="--open" goto wait
call :health 1
if /i "%~1"=="--check" exit /b %errorlevel%
if errorlevel 2 goto occupied
if not errorlevel 1 goto open
if exist "backend\target\wengu.jar" goto database
echo 首次运行，正在构建 Vue 和 Spring Boot，请稍候。
call build.cmd
if errorlevel 1 goto failed
:database
node database\local-mysql.mjs
if errorlevel 1 goto failed
echo 正在启动温故错题本，准备好后会自动打开 Edge。
echo 请保持本窗口运行，可以最小化。按 Ctrl+C 停止网页服务。
echo 本机地址  http://localhost:3116/
start "" /b "%ComSpec%" /d /c ""%~f0" --open"
java -Dfile.encoding=UTF-8 -jar backend\target\wengu.jar
if errorlevel 1 goto failed
exit /b 0
:wait
call :health 70
if errorlevel 1 exit /b 1
:open
rem A fresh query key bypasses any HTML shell the browser cached before the cache headers changed.
start "" msedge.exe "http://localhost:3116/?v=%RANDOM%"
exit /b 0
:health
node database\health.mjs %1
exit /b %errorlevel%
:occupied
echo 3116 已被其他服务占用。请先关闭旧版启动窗口，再重试。
goto failed
:missing
echo 请先安装 Node.js 和 JDK 17，首次构建还需要 Maven 3.9。
:failed
echo 启动未完成，请检查上方提示及 README.md。
pause
exit /b 1
