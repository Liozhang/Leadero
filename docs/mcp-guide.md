# Zotero-Claw MCP (Model Context Protocol) 完整指南

## 什么是 MCP？

MCP (Model Context Protocol) 是一个开放协议，允许 AI 应用连接到外部数据源和工具。通过 MCP，Zotero-Claw 可以：

1. **作为 MCP Server** - 暴露 Zotero 数据给外部 AI 工具（如 Claude Desktop）
2. **作为 MCP Client** - 连接到外部 MCP 服务器获取额外能力（如文件系统、GitHub、数据库）

---

## 架构概览

```
┌─────────────────────────────────────────────────────────────────┐
│                        Zotero-Claw                               │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                    MCP Layer                               │  │
│  │  ┌─────────────────┐      ┌──────────────────────────┐  │  │
│  │  │   MCP Server    │      │     MCP Client          │  │  │
│  │  │  (Zotero → AI)   │      │   (External → Zotero)    │  │  │
│  │  └─────────────────┘      └──────────────────────────┘  │  │
│  │  ┌─────────────────────────────────────────────────────┐  │  │
│  │  │              MCP Installer                         │  │  │
│  │  │         (Install/Manage MCP Servers)                │  │  │
│  │  └─────────────────────────────────────────────────────┘  │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
       ┌──────────┐    ┌──────────┐    ┌──────────┐
       │Claude AI │    │ Cursor   │    │Cline     │
       │Desktop   │    │Editor    │    │(VS Code) │
       └──────────┘    └──────────┘    └──────────┘
              │               ▲               │
              └───────────────┼───────────────┘
                              │
                     ┌─────────────────────────┐
                     │   External MCP Servers  │
                     │  ├─ Filesystem           │
                     │  ├─ GitHub               │
                     │  ├─ PostgreSQL           │
                     │  ├─ Brave Search         │
                     │  └─ Memory               │
                     └─────────────────────────┘
```

---

## 一、MCP Server（Zotero → AI）

### 功能
将 Zotero 数据暴露给外部 AI 工具，让它们能够：
- 搜索你的 Zotero 图书馆
- 获取条目详情
- 读取笔记和标注
- 列出收藏夹
- 向 Claw 提问

### 暴露的工具

| 工具名 | 功能 | 参数 |
|--------|------|------|
| `search_items` | 搜索图书馆 | `query`, `max_results` |
| `get_item` | 获取条目详情 | `item_id` |
| `get_notes` | 获取笔记 | `item_id` (可选) |
| `get_annotations` | 获取标注 | `item_id` |
| `list_collections` | 列出收藏夹 | 无 |
| `ask_claw` | 向 Claw 提问 | `message`, `soul_id` |

### 配置步骤

#### 1. 启用 MCP Server

在 Zotero 偏好设置中或 `prefs.js`：
```javascript
pref("extensions.zoteroclay.mcp.enabled", true);
pref("extensions.zoteroclay.mcp.port", 45823);
```

#### 2. 配置 Claude Desktop

编辑 Claude Desktop 配置文件：

**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`
**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "zotero": {
      "command": "node",
      "args": ["-e", "require('http').createServer((req, res) => { let body = ''; req.on('data', d => body += d); req.on('end', () => { fetch('http://localhost:45823', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then(r => r.json()).then(j => res.end(JSON.stringify(j))).catch(e => res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: e.message } }))); }).listen(0, () => console.log(process.env.NODE_IP + ':' + this.server.address().port))) }).listen();"]
    }
  }
}
```

或使用简单的中转脚本：

**mcp-zotero-bridge.js**:
```javascript
const http = require('http');
const ZOTERO_PORT = 45823;
const BRIDGE_PORT = 45824;

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    // Forward to Zotero MCP Server
    http.request({
      hostname: 'localhost',
      port: ZOTERO_PORT,
      path: '/',
      method: req.method,
      headers: { 'Content-Type': 'application/json' }
    }, (proxyRes) => {
      let data = '';
      proxyRes.on('data', chunk => data += chunk);
      proxyRes.on('end', () => {
        res.writeHead(proxyRes.statusCode, { 'Content-Type': 'application/json' });
        res.end(data);
      });
    }).on('error', (e) => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: e.message } }));
    }).end(body);
  });
});

server.listen(BRIDGE_PORT, () => {
  console.log(`MCP bridge running on port ${BRIDGE_PORT}`);
});
```

**Claude Desktop 配置**:
```json
{
  "mcpServers": {
    "zotero": {
      "command": "node",
      "args": ["/path/to/mcp-zotero-bridge.js"]
    }
  }
}
```

#### 3. 使用 Claude Desktop 与 Zotero 对话

```
You: 搜索我 Zotero 中关于机器学习的论文
Claude: [调用 search_items 工具]

Your Zotero library contains 3 papers related to machine learning:

1. "Attention Is All You Need" (2017)
   Authors: Vaswani et al.
   Item ID: 12345

2. "Language Models are Few-Shot Learners" (2020)
   Authors: Brown et al.
   Item ID: 12346

3. "GPT-4 Technical Report" (2023)
   Authors: OpenAI
   Item ID: 12347

Would you like me to get more details about any of these papers?
```

---

## 二、MCP Client（外部工具 → Zotero）

### 功能
连接到外部 MCP 服务器，为 Zotero-Claw 添加额外能力：
- 文件系统读写
- GitHub 仓库操作
- 数据库查询
- 网络搜索
- 浏览器自动化

### 支持的 MCP 服务器

| 服务器 | 功能 | 需要 API Key |
|--------|------|--------------|
| **filesystem** | 文件读写 | ❌ |
| **github** | GitHub 操作 | ✅ GITHUB_TOKEN |
| **postgres** | PostgreSQL 查询 | ❌ |
| **sqlite** | SQLite 查询 | ❌ |
| **brave-search** | 网络搜索 | ✅ BRAVE_API_KEY |
| **fetch** | 网页抓取 | ❌ |
| **memory** | 持久化记忆 | ❌ |
| **puppeteer** | 浏览器自动化 | ❌ |
| **exa** | AI 搜索 | ✅ EXA_API_KEY |
| **google-maps** | 地图搜索 | ✅ GOOGLE_MAPS_API_KEY |
| **slack** | Slack 集成 | ✅ SLACK_TOKEN |
| **azure** | Azure OpenAI | ✅ AZURE_API_KEY |

### 配置步骤

#### 1. 启用 MCP Client

```javascript
pref("extensions.zoteroclay.mcp.client.enabled", true);
```

#### 2. 安装 MCP 服务器

在 Zotero-Claw 聊天面板中执行：
```
/claw mcp install filesystem
```

或在代码中：
```javascript
await mcpInstaller.installServer("filesystem", {
  allowedPaths: ["/path/to/documents", "/path/to/downloads"]
});
```

#### 3. 配置环境变量

对于需要 API Key 的服务器：
```javascript
await mcpInstaller.installServer("github", {
  env: {
    GITHUB_TOKEN: "your-github-token-here"
  }
});
```

#### 4. 启用服务器

```javascript
await mcpInstaller.enableServer("filesystem");
```

#### 5. 使用外部工具

在聊天面板中：
```
You: 读取 /path/to/file.txt 的内容
Claw: [使用 filesystem MCP 服务器读取文件]

文件内容如下：
[显示文件内容]
```

---

## 三、MCP 管理器 API

### 搜索可用服务器

```javascript
const servers = await mcpInstaller.searchServers("database");
// 返回：postgres, sqlite 等
```

### 获取服务器信息

```javascript
const server = await mcpInstaller.getServer("filesystem");
console.log(server);
// {
//   id: "filesystem",
//   name: "Filesystem",
//   description: "Read and write files...",
//   npmPackage: "@modelcontextprotocol/server-filesystem",
//   ...
// }
```

### 查看已安装服务器

```javascript
const installed = mcpInstaller.getInstalledServers();
for (const [id, status] of installed) {
  console.log(`${id}: installed=${status.installed}, enabled=${status.enabled}`);
}
```

### 更新服务器配置

```javascript
await mcpInstaller.updateServerConfig("github", {
  env: {
    GITHUB_TOKEN: "new-token"
  }
});
```

### 禁用/卸载服务器

```javascript
// 禁用
await mcpInstaller.disableServer("filesystem");

// 卸载
await mcpInstaller.uninstallServer("filesystem");
```

---

## 四、MCP Client 使用示例

### 示例 1：文件系统操作

```
You: 读取 ~/Documents/paper.pdf 的文本内容
Claw: [调用 filesystem MCP 服务器读取 PDF]

我无法直接读取 PDF 文件的文本内容。需要先将 PDF 转换为文本。您可以使用 Zotero 的 PDF 提取功能：

[使用 Zotero 的 get-pdf-text 工具]
```

### 示例 2：GitHub 集成

```
You: 搜索 zotero-claw 仓库的 open issues
Claw: [调用 github MCP 服务器]

找到 5 个 open issues：
1. #123 - Support for MCP Client
2. #124 - Add new export format
...
```

### 示例 3：数据库查询

```
You: 查询 PostgreSQL 数据库中的用户表
Claw: [调用 postgres MCP 服务器]

请提供数据库连接信息：
- Host: localhost
- Port: 5432
- Database: mydb
- Table: users
```

### 示例 4：网络搜索

```
You: 搜索关于 "GPT-5" 的最新新闻
Claw: [调用 brave-search MCP 服务器]

[搜索结果]
1. OpenAI Announces GPT-5...
2. GPT-5 Performance Benchmarks...
...
```

---

## 五、高级功能

### 1. 中转服务模式

对于需要 stdio 传输的 MCP 服务器，Zotero 无法直接创建子进程。需要使用中转服务：

```javascript
pref("extensions.zoteroclay.mcp.client.relayUrl", "https://your-relay-server.com");
pref("extensions.zoteroclay.mcp.client.relayToken", "your-secret-token");
```

### 2. Per-Soul MCP 绑定

不同 Soul 可以访问不同的 MCP 工具：

```javascript
// academic Soul 可以访问 GitHub
pref("extensions.zoteroclay.soul.academic.mcpServers", "github,filesystem");

// creative Soul 可以访问 Puppeteer
pref("extensions.zoteroclay.soul.creative.mcpServers", "puppeteer,fetch");
```

### 3. MCP 工具链

将多个 MCP 服务器的工具组合使用：

```
You: 从 GitHub 下载 zotero-claw 代码，分析 README，创建笔记
Claw:
1. [github] 克隆仓库到临时目录
2. [filesystem] 读取 README.md
3. [claw] 分析内容
4. [claw] 生成 Zotero 笔记
```

---

## 六、故障排查

### 问题 1：MCP Server 无法启动

**错误**: `Failed to start MCP Server on port 45823`

**解决方案**:
1. 检查端口是否被占用：`netstat -an | grep 45823`
2. 更换端口：`pref("extensions.zoteroclay.mcp.port", 45824)`
3. 检查防火墙设置

### 问题 2：Claude Desktop 无法连接

**错误**: `Failed to connect to MCP server`

**解决方案**:
1. 确认 Zotero-Claw MCP Server 已启动
2. 检查中转脚本是否运行
3. 查看 Claude Desktop 日志：`Help > Open Debug Log`

### 问题 3：MCP Client 连接失败

**错误**: `Failed to connect to MCP server: filesystem`

**解决方案**:
1. 确认服务器已安装：`mcpInstaller.getServerStatus("filesystem")`
2. 启用服务器：`mcpInstaller.enableServer("filesystem")`
3. 检查 npm 是否可用：`npm --version`

### 问题 4：stdio 传输不支持

**错误**: `Cannot connect via stdio: unsupported transport`

**解决方案**:
1. 使用中转服务模式
2. 或使用支持 SSE/HTTP 的 MCP 服务器

---

## 七、配置参考

### 完整配置示例

```javascript
// ==================== MCP Server ====================
pref("extensions.zoteroclay.mcp.enabled", true);
pref("extensions.zoteroclay.mcp.port", 45823);

// ==================== MCP Client ====================
pref("extensions.zoteroclay.mcp.client.enabled", true);
pref("extensions.zoteroclay.mcp.client.servers", "filesystem,github,fetch");
pref("extensions.zoteroclay.mcp.client.relayUrl", "");
pref("extensions.zoteroclay.mcp.client.relayToken", "");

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

// Brave Search
pref("extensions.zoteroclay.mcp.client.server.brave-search", JSON.stringify({
  id: "brave-search",
  name: "Brave Search",
  transport: "stdio",
  command: "npx",
  args: ["-y", "@modelcontextprotocol/server-brave-search"],
  enabled: false,
  env: {
    BRAVE_API_KEY: ""
  }
}));

// ==================== MCP Installer ====================
pref("extensions.zoteroclay.mcp.installer.autoUpdate", true);
pref("extensions.zoteroclay.mcp.installer.cacheExpiry", 3600000);
```

---

## 八、API 参考

### MCPInstaller

```typescript
// 获取可用服务器
async getAvailableServers(): Promise<MCPServerInfo[]>

// 搜索服务器
async searchServers(query: string): Promise<MCPServerInfo[]>

// 获取服务器信息
async getServer(serverId: string): Promise<MCPServerInfo | undefined>

// 安装服务器
async installServer(serverId: string, config?: InstallConfig): Promise<boolean>

// 卸载服务器
async uninstallServer(serverId: string): Promise<boolean>

// 启用服务器
async enableServer(serverId: string): Promise<boolean>

// 禁用服务器
async disableServer(serverId: string): Promise<boolean>

// 更新配置
async updateServerConfig(serverId: string, config: ServerConfig): Promise<boolean>

// 获取安装状态
getServerStatus(serverId: string): MCPServerStatus

// 获取已安装服务器
getInstalledServers(): Map<string, MCPServerStatus>
```

### MCPClient

```typescript
// 初始化
async initialize(): Promise<void>

// 连接到服务器
async connectToServer(config: MCPClientConfig): Promise<void>

// 断开连接
async disconnect(serverId: string): Promise<void>

// 调用工具
async callTool(serverId: string, toolName: string, args?: any): Promise<MCPToolCallResult>

// 读取资源
async readResource(serverId: string, uri: string): Promise<string>

// 获取 Prompt
async getPrompt(serverId: string, promptName: string, args?: any): Promise<string>

// 列出工具
async listTools(serverId: string): Promise<MCPToolDefinition[]>

// 列出资源
async listResources(serverId: string): Promise<MCPResource[]>

// 列出 Prompts
async listPrompts(serverId: string): Promise<MCPPrompt[]>

// 获取所有工具
getAllTools(): Map<string, MCPToolDefinition[]>

// 获取状态
getStatus(): Array<ServerStatus>
```

---

## 总结

Zotero-Claw 现在拥有完整的 MCP 支持：

✅ **MCP Server** - 暴露 Zotero 数据给外部 AI 工具
✅ **MCP Client** - 连接外部 MCP 服务器扩展能力
✅ **MCP Installer** - 安装和管理 MCP 服务器
✅ **13+ 官方 MCP 服务器** - 预配置支持
✅ **统一管理界面** - 聊天面板命令集成
✅ **Per-Soul 绑定** - 不同人格不同工具集

通过 MCP，Zotero-Claw 可以：
- 被 Claude Desktop、Cursor 等 AI 工具调用
- 访问文件系统、GitHub、数据库等外部资源
- 无限扩展其能力边界
