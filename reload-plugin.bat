@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw 快速重新加载脚本
REM 用于开发过程中重新加载插件
REM ========================================

echo.
echo ========================================
echo zotero-claw 插件重新加载脚本
echo ========================================
echo.

REM 1. 重新构建插件
echo [1/3] 重新构建插件...
cd /d D:\github_code\zotero-claw
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo 构建失败！
    pause
    exit /b 1
)
echo 构建完成！
echo.

REM 2. 创建加载链接（指向构建目录）
echo [2/3] 更新插件加载链接...
set EXTENSIONS_DIR=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions
if exist "%EXTENSIONS_DIR%\zoteroclaw@claw.dev" (
    del "%EXTENSIONS_DIR%\zoteroclaw@claw.dev"
)
echo D:\github_code\zotero-claw\.scaffold\build\addon> "%EXTENSIONS_DIR%\zoteroclaw@claw.dev"
echo 加载链接已更新: D:\github_code\zotero-claw\.scaffold\build\addon
echo.

REM 3. 清除缓存并提示用户
echo [3/3] 清除插件缓存...
echo.
REM 删除编译缓存
if exist ".scaffold\build" (
    rmdir /s /q ".scaffold\build" 2>nul
)

REM 在 Zotero profile 中清除扩展缓存
if exist "%EXTENSIONS_DIR%\cache" (
    rmdir /s /q "%EXTENSIONS_DIR%\cache" 2>nul
)

echo ========================================
echo 重新加载准备完成！
echo ========================================
echo.
echo 现在请在 Zotero 中:
echo   1. Tools -^> Developer -^> Disable Extension
echo   2. Tools -^> Developer -^> Enable Extension
echo
echo 或直接重启 Zotero
echo.
echo 按任意键打开插件目录...
pause >nul
explorer ".scaffold\build"
