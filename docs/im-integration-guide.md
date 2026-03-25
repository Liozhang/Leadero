# Zotero-Claw IM 工具集成指南

## 支持的 IM 工具总览

### 已实现（可直接使用）

| 渠道 ID | 名称 | 接收 | 发送 | 配置难度 |
|---------|------|------|------|----------|
| `chat` | 内置聊天面板 | ✅ | ✅ | 无需配置 |
| `telegram` | Telegram | ✅ | ✅ | 🟢 简单 |
| `wecom` | 企业微信 | ⚠️ 需中转 | ✅ | 🟡 中等 |
| `discord` | Discord | ✅ | ✅ | 🟢 简单 |
| `slack` | Slack | ✅ | ✅ | 🟢 简单 |

### 新增实现（可立即使用）

| 渠道 ID | 名称 | 接收 | 发送 | 配置难度 |
|---------|------|------|------|----------|
| `matrix` | Matrix | ✅ | ✅ | 🟢 简单 |
| `dingtalk` | 钉钉 | ⚠️ 需中转 | ✅ | 🟡 中等 |
| `line` | LINE | ⚠️ 需中转 | ✅ | 🟡 中等 |

### 计划中（需中转服务）

| 渠道 ID | 名称 | 接收 | 发送 | 推荐方案 |
|---------|------|------|------|----------|
| `qq` | QQ | ⚠️ 需中转 | ⚠️ 需中转 | NapCat + 中转服务 |
| `wechat` | 微信 | ⚠️ 需中转 | ⚠️ 需中转 | Wechaty + 中转服务 |
| `whatsapp` | WhatsApp | ⚠️ 需中转 | ✅ | Twilio/Business API |
| `signal` | Signal | ⚠️ 需中转 | ⚠️ 需中转 | Signal Bot + 中转服务 |

---

## 快速配置指南

### 1. Telegram（推荐，最简单）

**配置 Zotero-Claw：**
```javascript
// 在 Zotero 偏好设置中或 prefs.js
pref("extensions.zoteroclay.channel.telegram.enabled", true);
pref("extensions.zoteroclay.channel.telegram.botToken", "YOUR_BOT_TOKEN");
```

**获取 Bot Token：**
1. 在 Telegram 中找到 @BotFather
2. 发送 `/newbot` 创建新机器人
3. 按提示设置名称和用户名
4. 获取 Bot Token（格式：`123456:ABC-DEF1234...`）
5. （可选）设置命令：`/setcommands`
6. 启动你的机器人并发送一条消息

**测试：**
```
在 Telegram 中给你的 Bot 发送消息，Zotero-Claw 应该能收到并回复
```

---

### 2. Discord

**配置 Zotero-Claw：**
```javascript
pref("extensions.zoteroclay.channel.discord.enabled", true);
pref("extensions.zoteroclay.channel.discord.botToken", "YOUR_BOT_TOKEN");
pref("extensions.zoteroclay.channel.discord.clientId", "YOUR_CLIENT_ID");
```

**获取 Bot Token：**
1. 前往 [Discord Developer Portal](https://discord.com/developers/applications)
2. 创建应用程序
3. 创建 Bot 并获取 Token
4. 启用以下权限：
   - `bot`
   - `messages.read`
   - `messages.write`
5. 生成 OAuth2 URL 邀请 Bot 到服务器

**邀请链接生成：**
```
https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&permissions=27712&scope=bot
```

---

### 3. Slack

**配置 Zotero-Claw：**
```javascript
pref("extensions.zoteroclay.channel.slack.enabled", true);
pref("extensions.zoteroclay.channel.slack.botToken", "xoxb-YOUR-TOKEN");
pref("extensions.zoteroclay.channel.slack.appToken", "xapp-YOUR-TOKEN");
```

**获取 Bot Token：**
1. 前往 [Slack API](https://api.slack.com/apps)
2. 创建新应用
3. 启用 Socket Mode（推荐）或配置 Event Request URL
4. 添加以下 OAuth Scopes：
   - `chat:write`
   - `channels:history`
   - `groups:history`
   - `im:history`
   - `mpim:history`
5. 安装应用到工作区
6. 获取 Bot Token 和 App-Level Token

---

### 4. Matrix（新增）

**配置 Zotero-Claw：**
```javascript
pref("extensions.zoteroclay.channel.matrix.enabled", true);
pref("extensions.zoteroclay.channel.matrix.homeserver", "https://matrix.org");
pref("extensions.zoteroclay.channel.matrix.accessToken", "YOUR_ACCESS_TOKEN");
```

**获取 Access Token：**
1. 下载 [Element](https://element.io/) 客户端
2. 注册 Matrix 账号
3. 在 Element 设置中查找 Access Token
4. （高级）使用 `curl` 获取：
```bash
curl -X POST https://matrix.org/_matrix/client/r0/login \
  -H "Content-Type: application/json" \
  -d '{
    "type": "m.login.password",
    "user": "your_username",
    "password": "your_password"
  }'
```

---

### 5. 钉钉（新增）

**配置 Zotero-Claw：**
```javascript
pref("extensions.zoteroclay.channel.dingtalk.enabled", true);
pref("extensions.zoteroclay.channel.dingtalk.webhookUrl", "https://oapi.dingtalk.com/robot/send?access_token=YOUR_TOKEN");
pref("extensions.zoteroclay.channel.dingtalk.secret", "YOUR_SECRET");
// 如果需要接收消息，配置中转服务
pref("extensions.zoteroclay.channel.dingtalk.relayUrl", "https://your-relay-server.com");
```

**创建钉钉机器人：**
1. 在钉钉群中添加自定义机器人
2. 安全设置：
   - 方式一：加签（获取 Secret）
   - 方式二：关键词
   - 方式三：IP 地址（不推荐）
3. 获取 Webhook URL
4. （可选）配置加密密钥

**测试发送：**
```javascript
// 在 Zotero-Claw 聊天面板执行
await dingTalkChannel.sendMessage("测试消息", "chat_id");
```

---

### 6. LINE（新增）

**配置 Zotero-Claw：**
```javascript
pref("extensions.zoteroclay.channel.line.enabled", true);
pref("extensions.zoteroclay.channel.line.accessToken", "YOUR_CHANNEL_ACCESS_TOKEN");
// 如果需要接收消息，配置中转服务
pref("extensions.zoteroclay.channel.line.relayUrl", "https://your-relay-server.com");
```

**LINE Developers 设置：**
1. 前往 [LINE Developers Console](https://developers.line.biz/)
2. 创建 Provider 和 Channel（Messaging API）
3. 获取 Channel Access Token
4. 设置 Webhook URL（需要中转服务）：
```
https://your-relay-server.com/webhook/line
```
5. 启用 Use webhook
6. 添加好友：扫描 LINE Official Account 的 QR Code

---

## 中转服务部署指南

对于需要 Webhook 的渠道（微信、QQ 等），请参考 [relay-server-design.md](./relay-server-design.md) 部署中转服务。

### 最简部署（Vercel）

1. Fork 这个仓库：[zotero-claw-relay](https://github.com/your-repo/zotero-claw-relay)
2. 在 Vercel 中导入
3. 环境变量：
```
VALID_TOKENS=your-secret-token-here
DATABASE_URL=your-database-url
```
4. 获取你的 Vercel URL：`https://your-project.vercel.app`

---

## Soul 与渠道绑定

你可以为不同渠道绑定不同的 Soul，实现"一个 Claw，多种人格"：

```javascript
// 配置示例
pref("extensions.zoteroclay.channel.telegram.soulId", "academic");
pref("extensions.zoteroclay.channel.discord.soulId", "creative");
pref("extensions.zoteroclay.channel.slack.soulId", "default");
pref("extensions.zoteroclay.channel.matrix.soulId", "academic");
pref("extensions.zoteroclay.channel.dingtalk.soulId", "default");
pref("extensions.zoteroclay.channel.line.soulId", "creative");
```

---

## 使用场景示例

### 场景 1：在 Telegram 中快速查询

```
You: 找一下我关于 GPT 的论文
Claw: 在你的库中找到 3 篇相关论文...
[显示结果列表]
```

### 场景 2：在 Discord 中生成笔记

```
You: /claw generate-notes for item 12345
Claw: 正在生成阅读笔记...
[笔记已保存到 Zotero]
```

### 场景 3：企业微信通知

```
当 Zotero 同步完成时
Claw: ✅ Zotero 同步完成，同步了 3 个新条目
```

### 场景 4：跨渠道对话

```
[Telegram] You: 昨天那篇论文的结论是什么？
[Telegram] Claw: [回复 Telegram]

切换到 Discord 继续
[Discord] You: 那它的方法论呢？
[Discord] Claw: [继续对话，记忆同步]
```

---

## 故障排查

### 问题：Telegram 没有收到消息
- 检查 Bot Token 是否正确
- 确认已给 Bot 发送过 `/start` 命令
- 检查网络连接

### 问题：Discord Bot 无响应
- 确认 Bot 已被邀请到服务器
- 检查 Bot 权限是否足够
- 查看 Gateway 日志

### 问题：Slack Socket Mode 连接失败
- 确认 App-Level Token 正确
- 检查防火墙设置

### 问题：中转服务无法连接
- 确认中转服务 URL 正确
- 检查 VALID_TOKENS 配置
- 查看中转服务日志

---

## 安全建议

1. **永远不要**在代码中硬编码 Token
2. 使用 Zotero 偏好设置或环境变量存储敏感信息
3. 为不同渠道使用不同的 Token
4. 定期轮换 Token
5. 限制 Bot 的权限范围

---

## 进阶配置

### 自定义命令前缀
```javascript
pref("extensions.zoteroclay.channel.commandPrefix", "/");
pref("extensions.zoteroclay.channel.mentionPrefix", "@Claw");
```

### 消息格式化
```javascript
pref("extensions.zoteroclay.channel.messageFormat", "markdown");
// 可选: "text", "markdown", "html"
```

### 速率限制
```javascript
pref("extensions.zoteroclay.channel.rateLimit", 10); // 每分钟消息数
pref("extensions.zoteroclay.channel.rateWindow", 60000); // 时间窗口（毫秒）
```

---

## 贡献新渠道

欢迎贡献新的 IM 渠道支持！只需：

1. 实现 `IChannel` 接口
2. 在 `src/core/channel/channels/` 创建新文件
3. 在 `ChannelManager.ts` 中注册
4. 添加配置选项到 `prefs.js`
5. 更新文档

接口定义见 `src/types/channel.ts`
