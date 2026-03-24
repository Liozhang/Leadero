@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw Launch with Debug Logging
REM ========================================

set ZOTERO_EXE=D:\zotero8\zotero.exe
set PLUGIN_ID=zoteroclaw@claw.dev
set PLUGIN_SOURCE=D:\github_code\zotero-claw
set LOG_FILE=D:\github_code\zotero-claw\zotero-debug.log

echo ========================================
echo Zotero 8 Launch with Debug Logging
echo ========================================
echo.

REM Kill existing Zotero instances
taskkill /F /IM zotero.exe 2>nul
timeout /t 2 /nobreak >nul

REM Configure plugin auto-load
set EXTENSIONS_DIR=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions
if not exist "%EXTENSIONS_DIR%" mkdir "%EXTENSIONS_DIR%"
echo %PLUGIN_SOURCE%> "%EXTENSIONS_DIR%\%PLUGIN_ID%"
echo Plugin auto-load configured
echo.

REM Enable debug logging in prefs
set PREFS_FILE=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\prefs.js
if exist "%PREFS_FILE%" (
    echo Enabling debug logging in prefs.js...
    echo user_pref("extensions.zotero.zoteroclaw.advanced.debugLog", true);>> "%PREFS_FILE%"
)

echo ========================================
echo Starting Zotero 8 with debug logging...
echo ========================================
echo.
echo Debug log will be saved to: %LOG_FILE%
echo.
echo Press Ctrl+C to stop logging and close Zotero
echo.

REM Start Zotero with debug output to file
"%ZOTERO_EXE%" -purgecaches -ZoteroDebugText -jsconsole 2> "%LOG_FILE%"

echo.
echo Zotero closed. Debug log saved to: %LOG_FILE%
echo.
pause
