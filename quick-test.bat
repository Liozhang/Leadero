@echo off
REM zotero-claw 快速打包和测试脚本
echo ========================================
echo zotero-claw 打包和测试脚本
echo ========================================
echo.

REM 步骤 1: 构建插件
echo [1/5] 正在构建插件...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo 构建失败！
    pause
    exit /b 1
)
echo.
echo 构建成功！
echo.

REM 步骤 2: 显示插件包位置
echo [2/5] 插件包位置：
echo.
echo XPI 包: %CD%\.scaffold\build\zotero-claw.xpi
echo.
echo 文件大小:
for %%A in ("%CD%\.scaffold\build\zotero-claw.xpi") do (
    echo %%~zA 字节
)
echo.

REM 步骤 3: 检查插件内容
echo [3/5] 插件内容检查:
echo.
echo 内容目录:
dir /b "%CD%\.scaffold\build\addon\content\" 2>nul
echo.

REM 步骤 4: 询问是否打开文件夹
echo [4/5] 是否打开插件文件夹？
echo.
set /p OPEN_FOLDER="打开插件文件夹？(Y/N): "
if /i "%OPEN_FOLDER%"=="Y" (
    explorer "%CD%\.scaffold\build\addon\"
)

REM 步骤 5: 显示测试指南
echo [5/5] 测试指南:
echo.
echo ========================================
echo 下一步操作：
echo ========================================
echo.
echo 1. 在 Zotero 8 中安装插件：
echo    - 拖拽 XPI 文件到 Zotero 窗口
echo    - 或: Zotero - Tools - Add-ons - Install from File
echo.
echo 2. 配置 AI Provider：
echo    - Zotero - Edit - Preferences - Claw
echo    - 选择 Provider 并输入 API Key
echo.
echo 3. 测试聊天面板：
echo    - 选中任意条目
echo    - 在 ItemPane 中找到 "Claw Chat"
echo    - 发送测试消息
echo.
echo 4. 测试右键菜单：
echo    - 右键点击条目
echo    - 选择 Claw 子菜单中的功能
echo.
echo 详细测试指南请查看：TESTING_GUIDE.md
echo.
echo ========================================
pause
