@echo off
setlocal
chcp 65001 >nul 2>nul
cd /d "%~dp0"
set "WV2=third_party\webview2\Microsoft.Web.WebView2.1.0.2903.40\build\native"
if not exist "%WV2%\include\WebView2.h" (echo Missing %WV2%\include\WebView2.h - please re-extract the full zip. & pause & exit /b 1)
if not exist "%WV2%\x64\WebView2LoaderStatic.lib" (echo Missing %WV2%\x64\WebView2LoaderStatic.lib - please re-extract the full zip. & pause & exit /b 1)
if not exist "third_party\JUCE\CMakeLists.txt" (echo Missing third_party\JUCE - please re-extract the full zip. & pause & exit /b 1)
if exist build\CMakeCache.txt del /f /q build\CMakeCache.txt
cmake -S . -B build -A x64 && cmake --build build --config Release
if errorlevel 1 (echo Build failed. & pause & exit /b 1)
echo Output: %~dp0dist\XmosConsole.exe
pause
