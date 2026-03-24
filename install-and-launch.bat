@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw 安装并启动脚本
REM 通过 XPI 文件安装插件
REM ========================================

set ZOTERO_EXE=D:\zotero8\zotero.exe
set PLUGIN_DIR=D:\github_code\zotero-claw
set XPI_FILE=%PLUGIN_DIR%\.scaffold\build\zotero-claw.xpi

echo ========================================
echo zotero-claw 安装脚本
echo ========================================
echo.

REM 1. 构建插件
echo [1/3] 构建插件...
cd /d "%PLUGIN_DIR%"
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo 构建失败！
    pause
    exit /b 1
)
echo ✓ 构建完成
echo.

REM 2. 显示 XPI 文件信息
echo [2/3] XPI 文件信息:
echo   位置: %XPI_FILE%
for %%A in ("%XPI_FILE%") do (
    echo   大小: %%~zA 字节
)
echo.

REM 3. 启动 Zotero（用户需要手动拖拽 XPI）
echo [3/3] 启动 Zotero 8...
echo.
echo ========================================
echo 安装说明:
echo ========================================
echo.
echo 方法 A (推荐):
echo   1. Zotero 启动后，将 XPI 文件拖拽到 Zotero 窗口
echo   2. 点击 "安装" 按钮
echo.
echo 方法 B:
echo   1. Zotero → Tools → Add-ons
echo   2. 点击齿轮图标 → Install Add-on From File...
echo   3. 选择: %XPI_FILE%
echo.
echo 正在启动 Zotero...
echo.

start "" "%ZOTERO_EXE%" -purgecaches -ZoteroDebugText -jsconsole

REM 可选：自动打开包含 XPI 的目录
echo.
echo 按任意键打开 XPI 文件所在目录...
pause >nul
explorer /select,"%XPI_FILE%"
