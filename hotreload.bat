@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw 热重载脚本
REM 监控文件变化并自动重新加载插件
REM ========================================

set ZOTERO_EXE=D:\zotero8\zotero.exe
set PLUGIN_DIR=D:\github_code\zotero-claw
set BUILD_DIR=%PLUGIN_DIR%\.scaffold\build\addon
set AUTOLOAD_FILE=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions\zoteroclaw@claw.dev

echo ========================================
echo zotero-claw 热重载脚本
echo ========================================
echo.
echo 监控目录: %PLUGIN_DIR%\src
echo 构建目录: %BUILD_DIR%
echo.
echo 按 Ctrl+C 停止
echo ========================================
echo.

REM 检查是否安装了 fswatch (用于监控文件变化)
where fswatch >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo 使用 fswatch 监控文件变化...
    echo.

    fswatch -o "%PLUGIN_DIR%\src" -r -e "___jb_temp___$" | while read -r; do
        echo [%DATE% %TIME%] 检测到文件变化，重新构建...
        call :rebuild_and_reload
    )

) else (
    echo 未安装 fswatch，使用轮询模式（每 5 秒检查一次）
    echo 提示: 安装 fswatch 可获得更好的性能: choco install fswatch
    echo.

    set LAST_HASH=
    :loop
       REM 计算当前文件哈希
        for /f "tokens=*" %%H in ('dir /s /b "%PLUGIN_DIR%\src\*.ts" "%PLUGIN_DIR%\addon\*.xhtml" 2^>nul ^| certutil -hashfile SHA1 2^>nul ^| findstr /v ":"') do (
            set CURRENT_HASH=!CURRENT_HASH!%%H
        )

        REM 如果哈希变化，重新构建
        if not "!CURRENT_HASH!"=="!LAST_HASH!" (
            echo [%DATE% %TIME%] 检测到文件变化，重新构建...
            call :rebuild_and_reload
            set LAST_HASH=!CURRENT_HASH!
        )

        timeout /t 5 /nobreak >nul
        goto loop
)

exit /b

:rebuild_and_reload
    echo.
    echo [1/3] 正在构建...
    cd /d "%PLUGIN_DIR%"
    call npm run build >nul 2>&1
    if %ERRORLEVEL% NEQ 0 (
        echo [错误] 构建失败！
        goto :eof
    )
    echo [完成] 构建成功

    echo [2/3] 触发插件重新加载...
    REM 通过修改文件时间戳触发 Zotero 检测
    powershell -Command "(Get-Item '%BUILD_DIR%\bootstrap.js').LastWriteTime = Get-Date"
    echo [完成] 已触发重新加载

    echo [3/3] 等待 Zotero 重新加载...
    echo 提示: 如果没有自动生效，请在 Zotero 中按 Ctrl+Shift+R 重新加载
    echo        或: Tools -^> Developer -^> Disable Extension -^> Enable Extension
    echo.

    REM 可选：自动重启 Zotero（取消注释以下行启用）
    REM taskkill /F /IM zotero.exe >nul 2>&1
    REM start "" "%ZOTERO_EXE%" -purgecaches

    goto :eof
