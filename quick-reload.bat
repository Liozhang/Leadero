@echo off
REM 快速重载插件（不重新构建）

set AUTOLOAD_FILE=%APPDATA%\Zotero\Zotero\Profiles\lel4974k.default\extensions\zoteroclaw@claw.dev

echo 正在触发插件重载...

REM 方法 1: 触摸文件时间戳
powershell -Command "(Get-Item 'D:/github_code/zotero-claw/.scaffold/build/addon/bootstrap.js').LastWriteTime = Get-Date"

echo ✓ 已触发重载
echo.
echo 请在 Zotero 中:
echo   方法 A: 按 Ctrl+Shift+R (如果支持)
echo   方法 B: Tools → Developer → Disable Extension → Enable Extension
echo.
