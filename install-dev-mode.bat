@echo off
setlocal enabledelayedexpansion

REM ========================================
REM zotero-claw 开发模式安装脚本
REM 使用临时扩展加载（用于开发）
REM ========================================

set ZOTERO_EXE=D:\zotero8\zotero.exe
set PLUGIN_DIR=D:\github_code\zotero-claw
set BUILD_DIR=%PLUGIN_DIR%\.scaffold\build\addon

echo ========================================
echo zotero-claw 开发模式安装
echo ========================================
echo.

REM 1. 构建插件
echo [1/4] 构建插件...
cd /d "%PLUGIN_DIR%"
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo 构建失败！
    pause
    exit /b 1
)
echo ✓ 构建完成
echo.

REM 2. 确保构建目录存在所有必需文件
echo [2/4] 检查构建文件...
if not exist "%BUILD_DIR%\bootstrap.js" (
    echo 错误: bootstrap.js 不存在
    pause
    exit /b 1
)
if not exist "%BUILD_DIR%\manifest.json" (
    echo 错误: manifest.json 不存在
    pause
    exit /b 1
)
echo ✓ 构建文件完整
echo.

REM 3. 创建开发模式配置
echo [3/4] 配置开发模式...
set EXTENSIONS_DIR=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions

REM 方法 A: 创建路径文件（Zotero 6/7 方式，可能不适用于 Z8)
echo 尝试路径文件方式...
printf 'D:/github_code/zotero-claw/.scaffold/build/addon\n' > "%EXTENSIONS_DIR%\zoteroclaw@claw.dev"

REM 方法 B: 复制文件到扩展目录
echo 同时复制文件到扩展目录...
if exist "%EXTENSIONS_DIR%\zoteroclaw@claw.dev.dir" (
    rmdir /s /q "%EXTENSIONS_DIR%\zoteroclaw@claw.dev.dir"
)
xcopy /E /I /Y "%BUILD_DIR%" "%EXTENSIONS_DIR%\zoteroclaw@claw.dev.dir\" >nul

echo ✓ 配置完成
echo.

REM 4. 启动 Zotero
echo [4/4] 启动 Zotero 8...
echo.
echo ========================================
echo 安装方式说明
echo ========================================
echo.
echo 方式 A: 在 Zotero 中安装 XPI（推荐）
echo   1. 在打开的 Zotero 中，按 Ctrl+Shift+J 打开控制台
echo   2. 运行以下命令安装临时扩展：
echo.
echo   let file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
echo   file.initWithPath("D:/github_code/zotero-claw/.scaffold/build/addon");
echo   AddonManager.installTemporaryAddon(file);
echo.
echo 方式 B: 手动拖拽 XPI
echo   拖拽 %BUILD_DIR%\..\zotero-claw.xpi 到 Zotero 窗口
echo.
echo ========================================
echo.

start "" "%ZOTERO_EXE%" -purgecaches -ZoteroDebugText -jsconsole

echo Zotero 已启动
echo.
echo 提示: 首次安装需要通过 XPI 或控制台命令
echo       之后修改代码后只需重新构建并重启 Zotero
echo.
pause
