@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw 自动开发模式脚本
REM 构建插件并通过自动化方式安装
REM ========================================

set PLUGIN_DIR=D:\github_code\zotero-claw
set BUILD_DIR=%PLUGIN_DIR%\.scaffold\build\addon
set ZOTERO_EXE=D:\zotero8\zotero.exe
set INSTALL_SCRIPT=%PLUGIN_DIR%\install-from-console.js

echo ========================================
echo zotero-claw 自动开发模式
echo ========================================
echo.

REM 1. 检查 Zotero 是否正在运行
tasklist /FI "IMAGENAME eq zotero.exe" 2>NUL | find /I /N "zotero.exe">NUL
if "%ERRORLEVEL%"=="0" (
    echo [警告] Zotero 正在运行
    echo 请先关闭 Zotero 后再运行此脚本
    echo.
    pause
    exit /b 1
)

REM 2. 构建插件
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

REM 3. 复制到扩展目录
echo [2/3] 复制到扩展目录...
set EXT_DIR=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions\zoteroclaw@claw.dev
if exist "%EXT_DIR%" (
    rmdir /s /q "%EXT_DIR%"
)
mkdir "%EXT_DIR%"
xcopy /E /I /Y "%BUILD_DIR%" "%EXT_DIR%\" >nul
echo ✓ 已复制到: %EXT_DIR%
echo.

REM 4. 启动 Zotero
echo [3/3] 启动 Zotero...
echo.
echo ========================================
echo 首次安装说明
echo ========================================
echo.
echo 如果插件未自动加载，请在 Zotero 中：
echo.
echo 1. 按 Ctrl+Shift+J 打开 Browser Console
echo 2. 复制粘贴以下内容并回车：
echo.
echo    (async () => {
echo      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
echo      file.initWithPath("D:/github_code/zotero-claw/.scaffold/build/addon");
echo      await AddonManager.installTemporaryAddon(file);
echo    })()
echo.
echo 或直接运行: %INSTALL_SCRIPT%
echo.
echo ========================================
echo.

start "" "%ZOTERO_EXE%" -purgecaches -ZoteroDebugText -jsconsole

echo ✓ Zotero 已启动
echo.
echo 提示: 修改代码后，重新运行此脚本即可
echo.
