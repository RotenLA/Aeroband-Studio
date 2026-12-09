@echo off
cd /d "%~dp0..\web-source"
call bun run electron:build
if errorlevel 1 exit /b 1
xcopy /E /I /Y dist-electron ..\ui
