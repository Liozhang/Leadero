# ============================================================
# Zotero Claw 完整自动化测试脚本 (PowerShell)
# 流程: 清理缓存 → 构建 → 加载 → 重启 → 测试
# ============================================================

param(
    [switch]$SkipBuild,
    [switch]$SkipCacheClear,
    [switch]$Verbose
)

function Write-Step {
    param([string]$Message, [int]$Step, [int]$Total)
    Write-Host "`n[$Step/$Total] $Message" -ForegroundColor Cyan
    Write-Host ("=" * 70) -ForegroundColor DarkGray
}

function Write-Success {
    param([string]$Message)
    Write-Host "    √ $Message" -ForegroundColor Green
}

function Write-Error {
    param([string]$Message)
    Write-Host "    × $Message" -ForegroundColor Red
}

function Write-Info {
    param([string]$Message)
    Write-Host "    → $Message" -ForegroundColor Gray
}

# ============================================================
# 配置
# ============================================================
$Config = @{
    AddonID = "zoteroclaw@claw.dev"
    ZoteroExe = "D:\zotero8\zotero.exe"
    ProfileDir = "$env:APPDATA\Zotero\Zotero\Profiles\lel4974k.default"
    ProjectDir = $PSScriptRoot
    BuildDir = "$PSScriptRoot\.scaffold\build\addon"
    ExtDir = "$env:APPDATA\Zotero\Zotero\Profiles\lel4974k.default\extensions\zoteroclaw@claw.dev"
}

Write-Host "`n" -NoNewline
Write-Host ("=" * 70) -ForegroundColor DarkCyan
Write-Host "       Zotero Claw 自动化测试 v2.0" -ForegroundColor Cyan
Write-Host ("=" * 70) -ForegroundColor DarkCyan
Write-Host ""

$TotalSteps = 6
$CurrentStep = 0

# ============================================================
# 步骤 1: 清理缓存
# ============================================================
$CurrentStep++
if (-not $SkipCacheClear) {
    Write-Step "清理 Zotero 缓存" $CurrentStep $TotalSteps

    # 关闭 Zotero
    Write-Info "关闭 Zotero..."
    $zotero = Get-Process zotero -ErrorAction SilentlyContinue
    if ($zotero) {
        Stop-Process -Name zotero -Force -ErrorAction SilentlyContinue
        Start-Sleep -Seconds 2
        Write-Success "Zotero 已关闭"
    } else {
        Write-Info "Zotero 未运行"
    }

    # 删除缓存文件
    $cacheFiles = @(
        "$($Config.ProfileDir)\addonStartup.json.lz4",
        "$($Config.ProfileDir)\compreg.dat",
        "$($Config.ProfileDir)\xpti.dat"
    )

    foreach ($file in $cacheFiles) {
        if (Test-Path $file) {
            Remove-Item $file -Force -ErrorAction SilentlyContinue
        }
    }

    # 清空目录
    $cacheDirs = @(
        "$($Config.ProfileDir)\startupCache",
        "$($Config.ProfileDir)\extensions\cache"
    )

    foreach ($dir in $cacheDirs) {
        if (Test-Path $dir) {
            Get-ChildItem $dir -File | Remove-Item -Force -ErrorAction SilentlyContinue
        }
    }

    Write-Success "addonStartup.json.lz4 已删除"
    Write-Success "组件注册缓存已删除"
    Write-Success "startupCache 已清空"
    Write-Success "extensions 缓存已清空"
} else {
    Write-Host "`n[1/6] 跳过缓存清理" -ForegroundColor Yellow
}

# ============================================================
# 步骤 2: 构建插件
# ============================================================
$CurrentStep++
if (-not $SkipBuild) {
    Write-Step "构建插件" $CurrentStep $TotalSteps

    Push-Location $Config.ProjectDir
    $buildResult = & npm run build 2>&1
    Pop-Location

    if ($LASTEXITCODE -ne 0) {
        Write-Error "构建失败！"
        Write-Host $buildResult
        Read-Host "按 Enter 退出"
        exit 1
    }

    Write-Success "构建完成"

    if ($Verbose) {
        Write-Host $buildResult
    }
} else {
    Write-Host "`n[2/6] 跳过构建（使用现有构建）" -ForegroundColor Yellow
}

# ============================================================
# 步骤 3: 复制插件
# ============================================================
$CurrentStep++
Write-Step "复制插件到 extensions 目录" $CurrentStep $TotalSteps

# 删除现有目录
if (Test-Path $Config.ExtDir) {
    Remove-Item $Config.ExtDir -Recurse -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
}

# 创建目录并复制
New-Item -ItemType Directory -Path $Config.ExtDir -Force | Out-Null
Copy-Item -Path "$($Config.BuildDir)\*" -Destination $Config.ExtDir -Recurse -Force

Write-Success "已复制到: $($Config.ExtDir)"

# ============================================================
# 步骤 4: 验证文件
# ============================================================
$CurrentStep++
Write-Step "验证关键文件" $CurrentStep $TotalSteps

$filesToCheck = @{
    "bootstrap.js" = "$($Config.ExtDir)\bootstrap.js"
    "manifest.json" = "$($Config.ExtDir)\manifest.json"
    "zoteroclaw.js" = "$($Config.ExtDir)\content\scripts\zoteroclaw.js"
}

$allValid = $true
foreach ($entry in $filesToCheck.GetEnumerator()) {
    if (Test-Path $entry.Value) {
        $size = (Get-Item $entry.Value).Length
        if ($entry.Key -eq "zoteroclaw.js") {
            Write-Success "$($entry.Key) 存在 ($([math]::Round($size/1MB, 2)) MB)"
        } else {
            Write-Success "$($entry.Key) 存在 ($size bytes)"
        }
    } else {
        Write-Error "$($entry.Key) 不存在！"
        $allValid = $false
    }
}

if (-not $allValid) {
    Read-Host "文件验证失败，按 Enter 退出"
    exit 1
}

# ============================================================
# 步骤 5: 启动 Zotero
# ============================================================
$CurrentStep++
Write-Step "启动 Zotero 8" $CurrentStep $TotalSteps

Start-Process $Config.ZoteroExe -ArgumentList "-jsconsole", "-purgecaches"
Start-Sleep -Seconds 5

Write-Success "Zotero 已启动"
Write-Success "浏览器控制台已自动打开"

# ============================================================
# 步骤 6: 准备测试
# ============================================================
$CurrentStep++
Write-Step "准备测试" $CurrentStep $TotalSteps

# 复制测试代码到剪贴板
$testCode = @'
// 快速测试
typeof Zotero.ZoteroClaw !== 'undefined'
'@

$fullTestCode = @'
// 完整测试
const loaded = typeof Zotero.ZoteroClaw !== 'undefined';
console.log('插件:', loaded ? '✓ 成功' : '✗ 失败');
if (loaded) {
  console.log('ID:', Zotero.ZoteroClaw.data?.config?.addonID);
  console.log('版本:', Zotero.ZoteroClaw.data?.version);
  console.log('初始化:', Zotero.ZoteroClaw.data?.initialized);
} else {
  console.log('错误: Zotero.ZoteroClaw 未定义');
  console.log('请检查控制台是否有 [ZoteroClaw] 开头的日志');
}
'@

Set-Clipboard -Value $testCode

Write-Host "`n" -NoNewline
Write-Host ("=" * 70) -ForegroundColor DarkCyan
Write-Host "                    测试步骤" -ForegroundColor Cyan
Write-Host ("=" * 70) -ForegroundColor DarkCyan
Write-Host ""
Write-Host "快速测试代码已复制到剪贴板！" -ForegroundColor Green
Write-Host ""
Write-Host "在已打开的浏览器控制台中按 Ctrl+V 粘贴并运行:" -ForegroundColor Cyan
Write-Host ""
Write-Host "`n  typeof Zotero.ZoteroClaw !== 'undefined'`n" -ForegroundColor White
Write-Host ""
Write-Host "预期结果:" -ForegroundColor Cyan
Write-Host "  true  = 插件加载成功 " -NoNewline; Write-Host "√" -ForegroundColor Green
Write-Host "  false = 插件加载失败 " -NoNewline; Write-Host "×" -ForegroundColor Red
Write-Host ""
Write-Host "如果成功，完整测试代码:" -ForegroundColor Cyan
Write-Host "`n  const loaded = typeof Zotero.ZoteroClaw !== 'undefined';`n  console.log('插件:', loaded ? '✓' : '✗');`n  // ...`n" -ForegroundColor Gray
Write-Host ""
Write-Host ("=" * 70) -ForegroundColor DarkCyan
Write-Host ""
Write-Host "参数选项:" -ForegroundColor Gray
Write-Host "  -SkipBuild      跳过构建步骤" -ForegroundColor Gray
Write-Host "  -SkipCacheClear 跳过缓存清理" -ForegroundColor Gray
Write-Host "  -Verbose        显示详细输出" -ForegroundColor Gray
Write-Host ""
Write-Host "示例:" -ForegroundColor Gray
Write-Host "  .\test-plugin.ps1           # 完整流程" -ForegroundColor Gray
Write-Host "  .\test-plugin.ps1 -SkipBuild # 跳过构建" -ForegroundColor Gray
Write-Host ""
Write-Host "按任意键退出..." -ForegroundColor Gray
$null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
