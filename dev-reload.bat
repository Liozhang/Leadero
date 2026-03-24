@echo off
REM 快速开发重载 - 构建并提示重启

cd /d D:\github_code\zotero-claw
echo [1/2] 构建插件...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo 构建失败！
    pause
    exit /b 1
)
echo [2/2] 请重启 Zotero 或在 Zotero 中按 Ctrl+R
echo.
start "" "D:/zotero8/zotero.exe" -purgecaches
