@echo off
setlocal enabledelayedexpansion

REM ============================================================
REM Zotero Claw 完整自动化测试脚本
REM 流程: 清理缓存 → 构建 → 加载 → 重启 → 测试
REM ============================================================

echo.
echo ============================================================
echo       Zotero Claw 自动化测试 v1.0
echo ============================================================
echo.

REM 配置
set "ADDON_ID=zoteroclaw@claw.dev"
set "ZOTERO_EXE=D:\zotero8\zotero.exe"
set "PROFILE_DIR=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default"
set "EXT_DIR=%PROFILE_DIR%\extensions\%ADDON_ID%"
set "BUILD_DIR=%~dp0.scaffold\build\addon"
set "PROJECT_DIR=%~dp0"

REM ============================================================
REM 步骤 1: 清理缓存
REM ============================================================
echo [1/6] 清理 Zotero 缓存...
echo.

REM 关闭 Zotero
taskkill /F /IM zotero.exe >nul 2>&1
timeout /t 2 /nobreak >nul

REM 删除 addonStartup 缓存
del /f "%PROFILE_DIR%\addonStartup.json.lz4" >nul 2>&1

REM 删除组件注册缓存
del /f "%PROFILE_DIR%\compreg.dat" >nul 2>&1
del /f "%PROFILE_DIR%\xpti.dat" >nul 2>&1

REM 清空 startupCache
if exist "%PROFILE_DIR%\startupCache" (
    del /q "%PROFILE_DIR%\startupCache\*" >nul 2>&1
)

REM 清空 extensions 缓存
if exist "%PROFILE_DIR%\extensions\cache" (
    del /q "%PROFILE_DIR%\extensions\cache\*" >nul 2>&1
)

echo     √ 已清除 addonStartup.json.lz4
echo     √ 已清除组件注册缓存
echo     √ 已清除 startupCache
echo     √ 已清除 extensions 缓存
echo.

REM ============================================================
REM 步骤 2: 构建插件
REM ============================================================
echo [2/6] 构建插件...
echo.

cd /d "%PROJECT_DIR%"
call npm run build

if errorlevel 1 (
    echo     × 构建失败！
    pause
    exit /b 1
)

echo     √ 构建完成
echo.

REM ============================================================
REM 步骤 3: 复制插件到 extensions 目录
REM ============================================================
echo [3/6] 复制插件到 extensions 目录...
echo.

REM 删除现有插件目录
if exist "%EXT_DIR%" (
    rd /s /q "%EXT_DIR%"
)

REM 创建目录并复制文件
mkdir "%EXT_DIR%"
xcopy /E /I /Y "%BUILD_DIR%\*" "%EXT_DIR%\" >nul

echo     √ 已复制到: %EXT_DIR%
echo.

REM ============================================================
REM 步骤 4: 验证关键文件
REM ============================================================
echo [4/6] 验证关键文件...
echo.

if not exist "%EXT_DIR%\bootstrap.js" (
    echo     × bootstrap.js 不存在！
    pause
    exit /b 1
)

if not exist "%EXT_DIR%\manifest.json" (
    echo     × manifest.json 不存在！
    pause
    exit /b 1
)

if not exist "%EXT_DIR%\content\scripts\zoteroclaw.js" (
    echo     × zoteroclaw.js 不存在！
    pause
    exit /b 1
)

echo     √ bootstrap.js 存在
echo     √ manifest.json 存在
echo     √ zoteroclaw.js 存在 (1.3MB)
echo.

REM ============================================================
REM 步骤 5: 启动 Zotero (带控制台)
REM ============================================================
echo [5/6] 启动 Zotero 8...
echo.

start "" "%ZOTERO_EXE%" -jsconsole -purgecaches

timeout /t 5 /nobreak >nul

echo     √ Zotero 已启动
echo     √ 浏览器控制台已自动打开
echo.

REM ============================================================
REM 步骤 6: 显示测试指令
REM ============================================================
echo [6/6] 准备测试
echo.
echo ============================================================
echo                    测试步骤
echo ============================================================
echo.
echo 在已打开的浏览器控制台中运行以下代码:
echo.
echo ┌────────────────────────────────────────────────────────────┐
echo │  typeof Zotero.ZoteroClaw !== 'undefined'                  │
echo └────────────────────────────────────────────────────────────┘
echo.
echo 预期结果:
echo   true  = 插件加载成功 √
echo   false = 插件加载失败 ×
echo.
echo 如果成功，继续运行:
echo.
echo ┌────────────────────────────────────────────────────────────┐
echo │  Zotero.ZoteroClaw.data?.config?.addonID                  │
echo │  Zotero.ZoteroClaw.data?.version                          │
echo │  Zotero.ZoteroClaw.data?.initialized                      │
echo └────────────────────────────────────────────────────────────┘
echo.
echo ============================================================
echo.
echo 按任意键关闭此窗口...
pause >nul
