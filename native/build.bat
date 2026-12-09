@echo off
setlocal
cd /d "%~dp0"
cmake -S . -B build -A x64 && cmake --build build --config Release
if errorlevel 1 (echo Build failed. & pause & exit /b 1)
echo Output: %~dp0dist\XmosConsole.exe
pause
