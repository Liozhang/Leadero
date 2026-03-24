# 🚀 zotero-claw 开发模式测试指南

## 📦 安装插件

### 方法 1：XPI 文件安装（推荐）

1. **构建插件**
   ```bash
   cd D:\github_code\zotero-claw
   npm run build
   ```

2. **安装插件**
   - 方式 A：拖拽 `.scaffold\build\zotero-claw.xpi` 到 Zotero 窗口
   - 方式 B：Zotero → Tools → Add-ons → 齿轮图标 → Install Add-on From File...
   - 选择 `D:\github_code\zotero-claw\.scaffold\build\zotero-claw.xpi`

3. **确认安装**
   - Zotero → Tools → Add-ons
   - 应该能看到 "Zotero Claw" 并显示为 Enabled

### 方法 2：快速安装脚本

```bash
D:\github_code\zotero-claw\install-and-launch.bat
```

---

## 🔄 热重载开发

### 快速重载脚本

修改代码后使用快速重载：

```bash
# 仅重新构建
npm run build

# 触发重载（需要手动在 Zotero 中 Disable → Enable）
D:\github_code\zotero-claw\quick-reload.bat
```

### 完整重载脚本

```bash
D:\github_code\zotero-claw\reload-plugin.bat
```

### 自动监控重载（可选）

如果安装了 `fswatch`：

```bash
# 安装 fswatch
choco install fswatch

# 启动热重载监控
D:\github_code\zotero-claw\hotreload.bat
```

**注意**：Zotero 8 不支持真正的热重载，每次修改代码后需要：
1. 运行 `npm run build`
2. 在 Zotero 中：Tools → Developer → Disable Extension → Enable Extension

---

## 🔍 调试工具

### 1. 查看调试日志

**Zotero → Help → Debug Output Logging → View Output**

搜索 `[ZoteroClaw]` 查看插件日志：
```
[ZoteroClaw] index.ts: Creating new Addon instance...
[ZoteroClaw] Addon.constructor: Creating Addon instance...
[ZoteroClaw] Step 1: Initializing MemoryManager...
[ZoteroClaw] Step 1: MemoryManager initialized ✓
```

### 2. 使用开发者控制台

按 `Ctrl+Shift+J` 打开 Browser Console：

```javascript
// 检查插件是否加载
Zotero.ZoteroClaw

// 查看当前 Soul
SoulManager.getActiveSoulId()

// 列出所有 Souls
SoulManager.listSouls()

// 手动触发功能
AgentEngine.execute({message: "测试消息"})
```

### 3. 测试脚本

运行完整状态测试：
```javascript
// 复制 test-plugin-status.js 内容到控制台执行
```

---

## 🧪 测试流程

### 第一步：验证插件加载

1. **检查插件列表**
   ```
   Zotero → Tools → Add-ons
   ```
   应该能看到 "Zotero Claw" 并显示为 Enabled

2. **查看调试输出**
   ```
   Help → Debug Output Logging → View Output
   ```
   搜索 "ZoteroClaw"，应该看到初始化日志

### 第二步：配置 AI Provider

1. **Zotero → Edit → Preferences**
2. **找到 "Claw" 标签页**（应该在最后）
3. **选择 AI Provider**（例如 OpenAI）
4. **输入 API Key**
5. **选择模型**
6. **点击 OK**

### 第三步：测试聊天面板

1. **在 Zotero 中选中任意文献条目**
2. **在右侧 ItemPane 中找到 "Claw Chat"**
3. **应该看到：**
   - Soul 选择器
   - 聊天消息区域
   - 输入框和发送按钮
   - 状态指示器
   - 欢迎消息："Claw is ready"

4. **发送测试消息**
   ```
   你好，请介绍一下你自己
   ```

### 第四步：测试右键菜单

1. **右键点击任意文献条目**
2. **应该看到 "Claw" 子菜单**
3. **测试功能：**
   - Ask Claw
   - Summarize this item
   - Generate notes
   - Find related items

---

## 🛠️ 开发工作流

### 修改 TypeScript 代码后

```bash
# 1. 重新构建
npm run build

# 2. 在 Zotero 中重新加载
# Tools → Developer → Disable Extension → Enable Extension
```

### 修改资源文件后（CSS、XHTML、MD）

```bash
# 只需重新构建（不需要重新加载）
npm run build

# 然后在 Zotero 中重新加载插件
```

---

## 🐛 常见问题

### Q: 插件没有加载？

**A:**
1. 通过 XPI 文件安装（拖拽到 Zotero）
2. 检查 Tools → Add-ons 中插件状态
3. 查看 Debug Output 中的错误日志

### Q: 修改代码后没有变化？

**A:**
1. 确保运行了 `npm run build`
2. 在 Zotero 中重新加载插件
3. 清除缓存：重启 Zotero 时加上 `-purgecaches` 参数

### Q: 如何查看错误信息？

**A:**
1. 查看 Debug Output（Help → Debug Output Logging → View Output）
2. 打开开发者控制台（Ctrl+Shift+J）
3. 搜索 `[ZoteroClaw ERROR]`

### Q: 聊天面板不显示？

**A:**
1. 确保已选中一个文献条目
2. 刷新 ItemPane（切换到其他条目再切换回来）
3. 检查插件是否已启用

### Q: AI 无响应？

**A:**
1. 检查 API Key 是否正确
2. 查看 Debug Log 中的错误信息
3. 检查网络连接
4. 验证 Base URL 设置

---

## 📊 快速测试命令

在 Browser Console（Ctrl+Shift+J）中执行：

```javascript
// 检查插件状态
console.log("Plugin:", Zotero.ZoteroClaw);
console.log("Active Soul:", SoulManager?.getActiveSoulId());
console.log("Providers:", AIProviderRegistry?.listProviders());

// 测试 AI Provider
AgentEngine?.execute({message: "测试"});

// 查看 Memory
MemoryManager?.getStats();

// 列出 Skills
SkillManager?.listSkills();
```

---

## 📝 开发脚本说明

| 脚本 | 功能 |
|------|------|
| `install-and-launch.bat` | 构建并启动 Zotero，提示安装 XPI |
| `reload-plugin.bat` | 重新构建并更新加载链接 |
| `quick-reload.bat` | 仅触发重载（不重新构建） |
| `hotreload.bat` | 监控文件变化自动重载（需 fswatch） |
| `dev-mode-launch.bat` | 开发模式启动 Zotero |
| `launch-with-logging.bat` | 启动并保存调试日志到文件 |

---

## 🎉 测试检查清单

### 基础功能
- [ ] 插件已加载
- [ ] 设置面板可打开
- [ ] 可以选择 AI Provider
- [ ] 可以保存 API Key

### 聊天功能
- [ ] 聊天面板显示
- [ ] 可以发送消息
- [ ] AI 返回响应
- [ ] Markdown 渲染正确
- [ ] 状态指示器工作

### Soul 系统
- [ ] Soul 选择器显示
- [ ] 可以切换 Soul
- [ ] 系统消息显示

### 右键菜单
- [ ] Claw 菜单显示
- [ ] 菜单项可用
- [ ] 功能正常工作

---

**祝测试顺利！如有问题，请查看 Debug Output 中的 `[ZoteroClaw ERROR]` 日志。**
