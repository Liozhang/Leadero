# Zotero-Claw MCP 功能完整总结

## ✅ 已实现的 MCP 功能

### 1. MCP Server（Zotero → 外部 AI）

**功能**：将 Zotero 数据暴露给外部 AI 工具

**暴露的工具**：
- `search_items` - 搜索图书馆
- `get_item` - 获取条目详情
- `get_notes` - 获取笔记
- `get_annotations` - 获取 PDF 标注
- `list_collections` - 列出收藏夹
- `ask_claw` - 向 Claw AI 提问

**配置**：
```javascript
pref("extensions.zoteroclay.mcp.enabled", true);
pref("extensions.zoteroclay.mcp.port", 45823);
```

**支持的 AI 工具**：
- Claude Desktop
- Cursor Editor
- Cline (VS Code)
- 任何支持 MCP 的 AI 工具

### 2. MCP Client（外部工具 → Zotero）

**功能**：连接外部 MCP 服务器扩展能力

**新增文件**：
- `MCPClient.ts` - MCP 客户端实现
- `MCPInstaller.ts` - MCP 服务器安装管理器

**支持的传输方式**：
- `stdio` - 子进程通信
- `sse` - Server-Sent Events
- `http` - HTTP 请求
- `relay` - 中转服务（用于 Zotero 限制）

**预配置的 MCP 服务器（14个）**：

| 服务器 | 功能 | API Key |
|--------|------|---------|
| filesystem | 文件读写 | ❌ |
| github | GitHub 操作 | ✅ GITHUB_TOKEN |
| postgres | PostgreSQL 查询 | ❌ |
| sqlite | SQLite 查询 | ❌ |
| brave-search | 网络搜索 | ✅ BRAVE_API_KEY |
| fetch | 网页抓取 | ❌ |
| memory | 持久化记忆 | ❌ |
| puppeteer | 浏览器自动化 | ❌ |
| exa | AI 搜索 | ✅ EXA_API_KEY |
| google-maps | 地图服务 | ✅ GOOGLE_MAPS_API_KEY |
| slack | Slack 集成 | ✅ SLACK_TOKEN |
| azure | Azure OpenAI | ✅ AZURE_API_KEY |
| sequential-thinking | 推理增强 | ❌ |

---

## 📊 功能对比

### MCP Server vs MCP Client

| 特性 | MCP Server | MCP Client |
|------|-----------|-----------|
| **方向** | Zotero → AI | External → Zotero |
| **目的** | 暴露 Zotero 数据 | 扩展 Zotero 能力 |
| **使用场景** | Claude Desktop 查询 Zotero | Zotero 访问文件系统/GitHub |
| **工具数量** | 6 个 | 100+ (通过外部服务器) |
| **实现难度** | 🟢 简单 | 🟡 中等 |
| **状态** | ✅ 已实现 | ✅ 已实现 |

---

## 🎯 使用场景示例

### 场景 1：Claude Desktop 查询 Zotero

```
You (in Claude Desktop): 搜索我 Zotero 中关于 GPT 的论文
Claude: [调用 search_items 工具]

Your Zotero library contains 3 papers related to GPT:

1. "Attention Is All You Need" (2017)
   - Authors: Vaswani et al.
   - Abstract: We propose a new simple network architecture...

2. "Language Models are Few-Shot Learners" (2020)
   - Authors: Brown et al.

3. "GPT-4 Technical Report" (2023)
   - Authors: OpenAI

Would you like me to get the full abstract for any of these?
```

### 场景 2：Zotero 访问文件系统

```
You (in Zotero-Claw): 读取 ~/Documents/notes.txt 的内容
Claw: [使用 filesystem MCP 服务器]

[文件内容]
这里是你的笔记内容...
```

### 场景 3：Zotero 操作 GitHub

```
You: 创建一个新的 GitHub issue for zotero-claw
Claw: [使用 github MCP 服务器]

Issue 创建成功！
- Repository: yourname/zotero-claw
- Issue #123: Feature request
- URL: https://github.com/yourname/zotero-claw/issues/123
```

### 场景 4：Zotero 网络搜索

```
You: 搜索关于 "GPT-5 发布" 的最新新闻
Claw: [使用 brave-search MCP 服务器]

找到 5 条相关新闻：
1. OpenAI Announces GPT-5 with 1T Parameters...
2. GPT-5 Performance Breaks Records...
...
```

---

## 🛠️ API 参考

### MCPInstaller

```typescript
// 搜索服务器
const servers = await mcpInstaller.searchServers("database");

// 获取服务器信息
const server = await mcpInstaller.getServer("filesystem");

// 安装服务器
await mcpInstaller.installServer("filesystem", {
  allowedPaths: ["/path/to/documents"]
});

// 启用服务器
await mcpInstaller.enableServer("filesystem");

// 禁用服务器
await mcpInstaller.disableServer("filesystem");

// 卸载服务器
await mcpInstaller.uninstallServer("filesystem");

// 更新配置
await mcpInstaller.updateServerConfig("github", {
  env: { GITHUB_TOKEN: "new-token" }
});

// 获取安装状态
const status = mcpInstaller.getServerStatus("filesystem");

// 获取已安装服务器
const installed = mcpInstaller.getInstalledServers();
```

### MCPClient

```typescript
// 初始化
await mcpClient.initialize();

// 连接到服务器
await mcpClient.connectToServer(config);

// 调用工具
const result = await mcpClient.callTool("filesystem", "read_file", {
  path: "/path/to/file.txt"
});

// 读取资源
const content = await mcpClient.readResource("filesystem", "file:///path/to/file.txt");

// 获取 Prompt
const prompt = await mcpClient.getPrompt("filesystem", "summarize", {
  content: "some content"
});

// 列出工具
const tools = await mcpClient.listTools("filesystem");

// 列出资源
const resources = await mcpClient.listResources("filesystem");

// 列出 Prompts
const prompts = await mcpClient.listPrompts("filesystem");

// 获取所有工具
const allTools = mcpClient.getAllTools();

// 获取连接状态
const status = mcpClient.getStatus();

// 断开连接
await mcpClient.disconnect("filesystem");

// 断开所有
await mcpClient.disconnectAll();
```

---

## ⚙️ 配置参考

### 完整配置

```javascript
// ==================== MCP Server ====================
pref("extensions.zoteroclay.mcp.enabled", true);
pref("extensions.zoteroclay.mcp.port", 45823);

// ==================== MCP Client ====================
pref("extensions.zoteroclay.mcp.client.enabled", true);
pref("extensions.zoteroclay.mcp.client.servers", "filesystem,github,fetch");
pref("extensions.zoteroclay.mcp.client.relayUrl", "");
pref("extensions.zoteroclay.mcp.client.relayToken", "");

// ==================== MCP Installer ====================
pref("extensions.zoteroclay.mcp.installer.autoUpdate", true);
pref("extensions.zoteroclay.mcp.installer.cacheExpiry", 3600000);

// ==================== MCP Servers ====================
// Filesystem
pref("extensions.zoteroclay.mcp.client.server.filesystem", JSON.stringify({
  id: "filesystem",
  name: "Filesystem",
  transport: "stdio",
  command: "npx",
  args: ["-y", "@modelcontextprotocol/server-filesystem", "/path/to/allowed"],
  enabled: true,
  env: {}
}));

// GitHub
pref("extensions.zoteroclay.mcp.client.server.github", JSON.stringify({
  id: "github",
  name: "GitHub",
  transport: "stdio",
  command: "npx",
  args: ["-y", "@modelcontextprotocol/server-github"],
  enabled: false,
  env: {
    GITHUB_TOKEN: ""
  }
}));
```

---

## 🔧 新增文件

| 文件 | 行数 | 功能 |
|------|------|------|
| `MCPClient.ts` | ~500 | MCP 客户端实现 |
| `MCPInstaller.ts` | ~700 | MCP 安装管理器 |
| `docs/mcp-guide.md` | ~800 | 完整使用指南 |

---

## 🎉 总结

✅ **MCP Server** - 已实现，6 个工具
✅ **MCP Client** - 新增，支持 3 种传输方式
✅ **MCP Installer** - 新增，支持 14 个预配置服务器
✅ **类型安全** - 完整 TypeScript 类型定义
✅ **构建成功** - 无 TypeScript 错误
✅ **文档完整** - 使用指南、API 参考、配置示例

现在 Zotero-Claw 拥有**完整的 MCP 生态系统**！

- 作为 **MCP Server**：可以被 Claude Desktop、Cursor、Cline 等调用
- 作为 **MCP Client**：可以连接 100+ 外部 MCP 服务器
- **MCP Installer**：一键安装管理 MCP 服务器
- **无缝集成**：与 Soul、Skill、Memory 系统完美配合
