@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw 开发模式启动脚本
REM ========================================

set ZOTERO_EXE=D:\zotero8\zotero.exe
set PLUGIN_ID=zoteroclaw@claw.dev
set PLUGIN_SOURCE=D:\github_code\zotero-claw

echo ========================================
echo zotero-claw 开发模式启动脚本
echo ========================================
echo.

REM 检查 Zotero 是否存在
if not exist "%ZOTERO_EXE%" (
    echo 错误: Zotero 8 未找到于 %ZOTERO_EXE%
    echo.
    echo 请确认 Zotero 8 安装路径正确
    pause
    exit /b 1
)

REM 检查插件源码是否存在
if not exist "%PLUGIN_SOURCE%" (
    echo 错误: 插件源码未找到于 %PLUGIN_SOURCE%
    echo.
    echo 请确认项目路径正确
    pause
    exit /b 1
)

echo [1/4] 找到 Zotero 8: %ZOTERO_EXE%
echo [2/4] 找到插件源码: %PLUGIN_SOURCE%
echo [3/4] 找到 Profile 目录: %APPDATA%\Zotero\Zotero\Profiles\lel4974k.default
echo.

REM 配置插件自动加载
set EXTENSIONS_DIR=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions
echo [4/4] 配置插件自动加载...
echo.

REM 创建 extensions 目录（如果不存在）
if not exist "%EXTENSIONS_DIR%" (
    mkdir "%EXTENSIONS_DIR%"
)

REM 创建插件加载文件（指向构建目录）
set PLUGIN_BUILD=%PLUGIN_SOURCE%\.scaffold\build\addon
echo %PLUGIN_BUILD%> "%EXTENSIONS_DIR%\%PLUGIN_ID%"
echo 插件加载文件已创建: %EXTENSIONS_DIR%\%PLUGIN_ID%
echo 加载路径: %PLUGIN_BUILD%
echo.

REM 清除 prefs.js 中的版本记录（强制重载）
set PREFS_FILE=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\prefs.js
if exist "%PREFS_FILE%" (
    echo 正在清除版本记录...
    powershell -Command "(Get-Content '%PREFS_FILE%' | Select-String -Pattern 'extensions.lastAppBuildId|extensions.lastAppVersion' -NotMatch | Set-Content '%PREFS_FILE%')" 2>nul
)

echo ========================================
echo 准备启动 Zotero 8 开发模式...
echo ========================================
echo.
echo 启动参数:
echo   -purgecaches    清除缓存
echo   -ZoteroDebugText 启用调试日志
echo   -jsconsole      打开开发者控制台
echo.

REM 启动 Zotero 8 开发模式
start "" "%ZOTERO_EXE%" -purgecaches -ZoteroDebugText -jsconsole

echo.
echo ========================================
echo Zotero 8 已在开发模式下启动！
echo ========================================
echo.
echo 开发者工具:
echo   - Debug Output: Help -^> Debug Output Logging -^> View Output
echo   - Error Console: Ctrl+Shift+J (已自动打开)
echo   - 插件已自动加载
echo.
echo 按任意键关闭此窗口...
pause >nul
