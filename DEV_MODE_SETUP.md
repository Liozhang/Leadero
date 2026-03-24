# Zotero-Claw 开发模式配置完成

## ✅ 已成功配置！

### 最终配置

**`.env` 文件**:
```env
ZOTERO_PLUGIN_ZOTERO_BIN_PATH=D:/zotero8/zotero.exe
ZOTERO_PLUGIN_PROFILE_PATH=C:/Users/ZHHlo/AppData/Roaming/Zotero/Zotero/Profiles/lel4974k.default
ZOTERO_PLUGIN_DATA_DIR=C:/Users/ZHHlo/Zotero
GITHUB_TOKEN=
# Zotero 启动参数 - 关键！需要启用远程调试服务器
ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server
```

**关键配置**：`ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server`

这个参数告诉 Zotero 启用远程调试服务器，让 `npm start` 可以连接并自动安装/重载插件。

## 🚀 使用方法

### 启动开发模式（自动热重载）

```bash
cd D:\github_code\zotero-claw
npm start
```

**这会自动**：
1. ✅ 构建插件（开发模式）
2. ✅ 启动 Zotero（带远程调试）
3. ✅ 安装插件为临时扩展
4. ✅ 监控文件变化，自动重新构建和重载

**输出**：
```
✔ Build finished in 0.219 s.
✔ Installed D:\github_code\zotero-claw\.scaffold\build\addon as a temporary add-on
✔ Server Ready!
```

### 停止开发模式

在 `npm start` 运行的终端中按 `Ctrl+C`

## 📋 验证插件加载

### 在 Zotero 中

- **Tools → Add-ons** → 应该能看到 "Zotero Claw" 并显示为 Enabled
- **Tools → Developer → Run JavaScript** → 运行 `Zotero.ZoteroClaw` → 应该返回插件对象

### 在 Browser Console 中 (Ctrl+Shift+J)

```javascript
// 检查插件是否加载
Zotero.ZoteroClaw

// 查看插件配置
console.log(Zotero.ZoteroClaw.data.config)

// 检查核心系统
SoulManager.listSouls()
AgentEngine
MemoryManager
```

### 测试聊天面板

1. 在 Zotero 中选中任意文献条目
2. 在右侧 ItemPane 应该能看到 **"Claw Chat"** 面板
3. 应该能看到 Soul 选择器和聊天界面

## 🔧 开发工作流

### 自动热重载（推荐）

`npm start` 启动后会监控文件变化：

1. 修改 `src/` 或 `addon/` 中的文件
2. 自动重新构建
3. 自动重新加载插件（Zotero 中无需手动操作）

### 手动重新加载

如果自动重载没有生效：

**方式 1**：在 Zotero 中
- Tools → Developer → Disable Extension → Enable Extension

**方式 2**：重启
- 停止 npm start (Ctrl+C)
- 再次运行 `npm start`

## 📁 配置文件说明

| 文件 | 用途 |
|------|------|
| `.env` | 开发环境配置（Zotero 路径、启动参数） |
| `zotero-plugin.config.ts` | 构建配置 |
| `package.json` | 项目配置、依赖、脚本 |

## 🐛 故障排查

### 问题：npm start 无法连接到 Zotero

**错误**：`Error: connect ECONNREFUSED 127.0.0.1:xxxxx`

**解决**：
1. 确保 `.env` 文件中有 `ZOTERO_PLUGIN_ZOTERO_ARGS=-purgecaches -jsconsole -start-debugger-server`
2. 关闭所有 Zotero 进程后重新运行 `npm start`
3. 检查 Zotero 可执行文件路径是否正确

### 问题：插件没有加载

**检查**：
1. 在 Zotero 中：Tools → Add-ons → 检查插件列表
2. 在 Browser Console 中：运行 `Zotero.ZoteroClaw`
3. 查看 npm start 的输出是否有错误信息

### 问题：修改代码后没有自动重载

**解决**：
1. 确保 npm start 仍在运行
2. 检查修改的文件是否在 `src/` 或 `addon/` 目录
3. 尝试在 Zotero 中手动重载插件

## 📚 相关资源

- [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template)
- [Zotero Plugin Scaffold](https://github.com/zotero-plugin-dev/zotero-plugin-scaffold)
- [Zotero 8 for Developers](https://www.zotero.org/support/dev/zotero_8_for_developers)

---

**开发模式已配置完成！现在可以开始愉快地开发了！** 🎉

## 🎯 快速开始

```bash
# 1. 启动开发模式
cd D:\github_code\zotero-claw
npm start

# 2. 等待 "Server Ready!" 消息

# 3. 在 Zotero 中：
#    - Tools → Add-ons → 检查 "Zotero Claw"
#    - 选中文献条目 → 查看右侧 "Claw Chat" 面板

# 4. 修改代码，自动重载！

# 5. 完成后按 Ctrl+C 停止
```

## 💡 提示

- 首次使用需要配置 AI Provider：Zotero → Edit → Preferences → Claw
- 开发过程中按 `Ctrl+Shift+J` 打开 Browser Console 查看调试信息
- 按 `Ctrl+Shift+K` 打开 Scratchpad 测试代码片段
