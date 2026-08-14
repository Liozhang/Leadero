# MCP Server

Leadero 可以将内置工具池（约 200 个研究工具）通过 **MCP（Model Context Protocol）streamable HTTP** 暴露给外部 AI 代理（Claude Code、Codex、Cursor、Cherry Studio 等），让它们直接检索和操作你的 Zotero 文献库。

默认**关闭**，且默认**只读**。

## 工作原理

- 传输：`nsIServerSocket` 仅绑定 `127.0.0.1`（本机回环，不对外网开放），默认端口 `23124`（避开 zotero-mcp 惯例的 23120 与 Zotero 连接器的 23119）。
- 协议：MCP streamable HTTP —— `POST /` 携带 JSON-RPC 2.0 消息；`initialize` 响应回显客户端协议版本并签发 `Mcp-Session-Id`（Claude Code 兼容）；通知类消息返回 `202`。每请求一响应后关闭连接（`Connection: close`），不支持 chunked 请求体。
- 认证：Bearer PSK。首次启动自动生成随机 token（`mcp.server.token` 偏好），所有 `POST` 请求必须携带 `Authorization: Bearer <token>`。`GET /health` 免认证，仅返回存活状态。
- 执行：**串行**。所有 `tools/call` 在单条 promise 链上依次执行（工具执行会临时切换全局 AI provider，并发会污染状态）。这也顺带避免了只读工具的缓存击穿。

## 安全模型

| 层 | 规则 |
|---|---|
| 网络 | 仅 127.0.0.1；不监听外网 |
| 认证 | Bearer PSK，常量时间比较 |
| 请求体 | 上限 1 MiB；chunked 直接 501 |
| 工具门 | 确定性判定，**绝不**弹审批对话框 |
| 写工具 | 默认拒绝（诚实拒绝，非模拟预览）；需显式开启 `mcp.server.allowWrite` |
| 永久拒绝 | `execute-code`、`reset-data` 无论何种配置都不经 MCP 执行 |
| 结果 | 经 agent 层同款截断（12–20 KB），防止全文工具外泄超大 payload |
| 关停 | destroy 时先拒绝新请求、等待在途调用（上限 2s）、再关闭 socket |

注意：MCP 调用中省略的 `itemId` 参数会回填为 Zotero 界面当前选中的条目（与内部 agent 行为一致）。

## 启用与配置

1. 在 Zotero 配置编辑器（Config Editor）中设置 `extensions.zotero.leadero.mcp.server.enabled` 为 `true`，重启 Zotero。
2. 读取 `extensions.zotero.leadero.mcp.server.token` 的值（首次启动时自动生成）。

可用偏好：

| 偏好 | 默认 | 说明 |
|---|---|---|
| `mcp.server.enabled` | `false` | 服务开关 |
| `mcp.server.port` | `23124` | 监听端口 |
| `mcp.server.token` | 自动生成 | Bearer PSK |
| `mcp.server.allowWrite` | `false` | 允许写工具执行（危险，见上表） |

## 客户端接入

### Claude Code

```powershell
$env:LEADERO_MCP_TOKEN = "<你的token>"
claude mcp add --transport http leadero http://127.0.0.1:23124/ `
  --header "Authorization: Bearer $env:LEADERO_MCP_TOKEN" `
  --header "Content-Type: application/json"
```

### Codex CLI（`~/.codex/config.toml`）

```toml
[mcpservers.leadero]
enabled = true
url = "http://127.0.0.1:23124/"
httpheaders = { Authorization = "Bearer <你的token>", "Content-Type" = "application/json" }
```

### 其他 MCP 客户端

- URL：`http://127.0.0.1:23124/`（transport 选 Streamable HTTP）
- 请求头：`Authorization: Bearer <token>`、`Content-Type: application/json`
- 存活检查：`GET http://127.0.0.1:23124/health`

## 故障排查

| 现象 | 处理 |
|---|---|
| 启动报端口占用 | 快速禁用/启用插件可能触发 TIME_WAIT；`MCPServer.start()` 已内置 3 次退避重试，仍失败则改端口 |
| 客户端 401 | token 不匹配——用配置编辑器核对 `mcp.server.token` |
| `tools/list` 为空 | ToolManager 未初始化（服务不会启动）；查看 Zotero Debug Output 中 `[Leadero]` 日志 |
| 写工具被拒 | 默认只读；确认已开启 `mcp.server.allowWrite` 且工具不在永久拒绝名单 |
