@echo off
rem Local launcher for this PC: use the installed JDK 21 and IntelliJ-bundled Maven 3.9,
rem because Java 8 appears earlier on this PC's PATH.
setlocal
set "JAVA_HOME=E:\peixun\jdk"
set "PATH=E:\peixun\jdk\bin;E:\peixun\IntelliJ IDEA 2025.3.3\plugins\maven\lib\maven3\bin;%PATH%"
set "MYSQL_HOME=D:\Java\mysql"
call "%~dp0start.cmd" %*
