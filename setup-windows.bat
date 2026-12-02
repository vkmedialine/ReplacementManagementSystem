@echo off
setlocal
cd /d "%~dp0"

echo ==============================================================================
echo       SERVICE CENTER MANAGEMENT SYSTEM - WINDOWS SETUP
echo ==============================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js v18+ is NOT installed or not in PATH.
    echo Please download and install Node.js LTS from: https://nodejs.org
    pause
    exit /b 1
)

where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] npm is NOT installed or not in PATH.
    pause
    exit /b 1
)

call node scripts\setup.mjs %*
set EXIT_CODE=%errorlevel%

echo.
if %EXIT_CODE% neq 0 (
    echo [ERROR] Setup exited with code %EXIT_CODE%. Review the output above.
)
pause
exit /b %EXIT_CODE%
