@echo off
setlocal
cd /d "%~dp0"

echo ==============================================================================
echo       SERVICE CENTER MANAGEMENT SYSTEM - WINDOWS LAUNCHER
echo ==============================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js v18+ is NOT installed or not in PATH.
    echo Please download and install Node.js LTS from: https://nodejs.org
    pause
    exit /b 1
)

call node scripts\start.mjs %*
set EXIT_CODE=%errorlevel%

if %EXIT_CODE% neq 0 (
    echo.
    echo [ERROR] Application exited with code %EXIT_CODE%.
    pause
)
exit /b %EXIT_CODE%
