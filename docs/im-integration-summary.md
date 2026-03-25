# Zotero-Claw IM 集成功能总结

## ✅ 已实现的新功能

### 新增 IM 渠道（3个）

| 渠道 | 文件 | 状态 | 功能 |
|------|------|------|------|
| **Matrix** | `MatrixChannel.ts` | ✅ 完成 | 发送/接收消息 |
| **钉钉** | `DingTalkChannel.ts` | ✅ 完成 | 发送/中转接收 |
| **LINE** | `LINEChannel.ts` | ✅ 完成 | 发送/中转接收/快速回复 |

### 新增文档（2份）

| 文档 | 路径 | 内容 |
|------|------|------|
| **中转服务器设计** | `docs/relay-server-design.md` | 架构、API、部署方案 |
| **IM 集成指南** | `docs/im-integration-guide.md` | 配置教程、故障排查 |

---

## 📋 支持的 IM 工具完整列表

### A. 无需额外服务（已实现）

```
✅ Telegram      - Bot API 长轮询
✅ Discord       - WebSocket/Bot API
✅ Slack         - Socket Mode/Bot API
✅ Matrix        - Client API (新增)
```

### B. 仅发送 + 可选中转（已实现）

```
✅ 企业微信/飞书  - Webhook 发送
✅ 钉钉          - Webhook 发送 + 多种消息类型 (新增)
✅ LINE          - Messaging API + 快速回复 (新增)
```

### C. 需要中转服务（已规划）

```
🟡 微信          - 需要 Wechaty
🟡 QQ            - 需要 NapCat/LLOneBot
🟡 WhatsApp      - Twilio/Business API
🟡 Signal        - Signal Bot
```

---

## 🎯 核心特性

### 1. 统一的接口
所有渠道实现 `IChannel` 接口：
```typescript
interface IChannel {
  readonly id: ChannelType;
  readonly name: string;
  initialize(): Promise<void>;
  sendMessage(message: string, chatId: string): Promise<void>;
  onMessage(callback: (message: ChannelMessage) => Promise<void>): void;
  destroy(): Promise<void>;
  isEnabled(): boolean;
}
```

### 2. Per-Soul 绑定
每个渠道可绑定不同人格：
```javascript
pref("channel.telegram.soulId", "academic");   // 学术严谨
pref("channel.discord.soulId", "creative");    // 创意发散
pref("channel.slack.soulId", "default");       // 通用助手
pref("channel.matrix.soulId", "academic");     // 学术严谨
```

### 3. 消息格式化
支持多种消息格式：
- **纯文本** (`text`)
- **Markdown** (`markdown`) - 推荐
- **HTML** (`html`)

### 4. 速率限制
防止超过 API 限制：
```javascript
pref("channel.rateLimit", 30);        // 每分钟消息数
pref("channel.rateWindow", 60000);    // 时间窗口
```

---

## 🚀 使用示例

### Telegram 快速查询
```
You: 找关于 GPT 的论文
Claw: 在你的库中找到 3 篇相关论文...

[详细结果]
1. "Attention Is All You Need" (2017)
2. "Language Models are Few-Shot Learners" (2020)
3. "GPT-4 Technical Report" (2023)
```

### Discord 生成笔记
```
You: /claw generate-notes for item 12345
Claw: 正在生成阅读笔记...
✅ 笔记已保存到 Zotero (ID: 67890)
```

### 钉钉发送卡片
```javascript
await dingTalkChannel.sendActionCard(
  "新文献通知",
  "你的 Zotero 库中新增了 3 篇论文",
  "0", // 按钮横向排列
  [
    { title: "查看详情", actionURL: "zotero://select/12345" },
    { title: "生成摘要", actionURL: "zotero://claw/summarize/12345" }
  ]
);
```

### LINE 快速回复
```javascript
await lineChannel.sendMessageWithQuickReplies(
  "需要我帮你做什么？",
  userId,
  [
    { label: "搜索论文", text: "/search" },
    { label: "生成笔记", text: "/notes" },
    { label: "总结文献", text: "/summarize" }
  ]
);
```

---

## 📊 架构图

```
┌─────────────────────────────────────────────────────────────────┐
│                        Zotero-Claw                               │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                    ChannelManager                          │  │
│  │  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐  │  │
│  │  │Telegram│ │Discord │ │ Slack  │ │Matrix  │ │DingTalk│  │  │
│  │  │        │ │        │ │        │ │        │ │        │  │  │
│  │  └────────┘ └────────┘ └────────┘ └────────┘ └────────┘  │  │
│  │  ┌────────┐ ┌────────┐ ┌────────┐                        │  │
│  │  │  LINE  │ │ WeCom  │ │  Chat  │                        │  │
│  │  └────────┘ └────────┘ └────────┘                        │  │
│  └───────────────────────────────────────────────────────────┘  │
│                              │                                   │
│                              ▼                                   │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │                    AgentEngine                              │  │
│  │  ┌─────────┐  ┌─────────┐  ┌─────────┐                    │  │
│  │  │Soul Mgr │  │Skill Mgr│  │MemoryMgr│                    │  │
│  │  └─────────┘  └─────────┘  └─────────┘                    │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
   ┌─────────┐          ┌─────────┐          ┌─────────┐
   │直接连接  │          │需要中转  │          │  仅发送  │
   │Telegram │          │ 微信/QQ │          │钉钉/飞书 │
   │Discord  │          │ WhatsApp│          │LINE(收) │
   │Slack    │          │ Signal  │          │         │
   │Matrix   │          └─────────┘          └─────────┘
   └─────────┘                  │
                                 ▼
                        ┌─────────────────┐
                        │  Relay Server   │
                        │ (中转服务器)     │
                        └─────────────────┘
```

---

## 🛠️ 中转服务器方案

### 为什么需要中转服务器？

Zotero 是桌面应用，无法直接暴露 HTTP 端口接收 Webhook。

### 解决方案架构

```
┌─────────────┐     Webhook     ┌──────────────┐     Polling     ┌─────────────┐
│  IM Platform│ ──────────────> │ Relay Server │ <──────────────> │  Zotero-Claw│
│  (微信/QQ)  │                  │              │                  │             │
└─────────────┘                  └──────────────┘                  └─────────────┘
                                      │    │
                                      ▼    ▼
                                 ┌──────────┐
                                 │ Database │
                                 │ (Redis/  │
                                 │  SQLite) │
                                 └──────────┘
```

### 快速部署方案

| 方案 | 郾度 | 成本 | 适用场景 |
|------|------|------|----------|
| **Vercel Serverless** | 🟢 简单 | 免费 | 个人使用 |
| **阿里云函数计算** | 🟡 中等 | ¥1-10/月 | 中国用户 |
| **腾讯云 SCF** | 🟡 中等 | ¥1-10/月 | 中国用户 |
| **自托管 Express** | 🔴 复杂 | 服务器成本 | 完全控制 |

---

## 📝 配置模板

### 完整配置示例

```javascript
// ==================== 已实现渠道 ====================

// Telegram (推荐)
pref("channel.telegram.enabled", true);
pref("channel.telegram.botToken", "123456:ABC-DEF1234...");
pref("channel.telegram.soulId", "academic");

// Discord
pref("channel.discord.enabled", true);
pref("channel.discord.botToken", "MTI...NzI...");
pref("channel.discord.clientId", "123456789...");
pref("channel.discord.soulId", "creative");

// Matrix (新增)
pref("channel.matrix.enabled", true);
pref("channel.matrix.homeserver", "https://matrix.org");
pref("channel.matrix.accessToken", "syt_...");
pref("channel.matrix.soulId", "default");

// 钉钉 (新增)
pref("channel.dingtalk.enabled", true);
pref("channel.dingtalk.webhookUrl", "https://oapi.dingtalk.com/robot/send?access_token=...");
pref("channel.dingtalk.secret", "SEC...");
pref("channel.dingtalk.soulId", "default");

// LINE (新增)
pref("channel.line.enabled", true);
pref("channel.line.accessToken", "...");
pref("channel.line.soulId", "creative");

// ==================== 需要中转服务 ====================

// 微信
pref("channel.wechat.enabled", false);
pref("channel.wechat.relayUrl", "https://your-relay-server.com");
pref("channel.wechat.soulId", "default");

// QQ
pref("channel.qq.enabled", false);
pref("channel.qq.relayUrl", "https://your-relay-server.com");
pref("channel.qq.soulId", "default");

// ==================== 通用设置 ====================

pref("channel.commandPrefix", "/");
pref("channel.mentionPrefix", "@Claw");
pref("channel.messageFormat", "markdown");
pref("channel.rateLimit", 30);
pref("channel.rateWindow", 60000);

// 中转服务器配置
pref("channel.relay.token", "your-secret-token");
pref("channel.relay.pollInterval", 5000);
pref("channel.relay.timeout", 10000);
```

---

## 🎨 消息类型支持

### Telegram
- ✅ 纯文本
- ✅ Markdown
- ✅ HTML
- ✅ 键盘按钮

### Discord
- ✅ 纯文本
- ✅ 嵌入消息 (Embeds)
- ✅ 组件 (Buttons, Select Menus)

### Slack
- ✅ 纯文本
- ✅ Markdown
- ✅ Block Kit
- ✅ Attachments

### Matrix
- ✅ 纯文本
- ✅ Markdown
- ✅ HTML
- ✅ 自定义事件

### 钉钉
- ✅ 纯文本
- ✅ Markdown
- ✅ Link 消息
- ✅ ActionCard（新增）
- ✅ FeedCard

### LINE
- ✅ 纯文本
- ✅ 图片
- ✅ Quick Reply（新增）
- ✅ 模板消息

---

## 🔄 消息流程

### 发送流程
```
Zotero-Claw → ChannelManager → Channel.sendMessage() → IM Platform API
     │              │                  │                    │
     │              │                  │                    └── 用户收到消息
     │              │                  └───────── API调用
     │              └── 路由到对应渠道
     └── AgentEngine 生成响应
```

### 接收流程（直接连接）
```
IM Platform → Bot API/Socket → Channel 轮询/事件 → ChannelManager → AgentEngine
     │              │                │                    │
     │              │                │                    └── 处理并回复
     │              │                └── 解析为标准格式
     │              └── 实时接收
     └── 用户发送消息
```

### 接收流程（中转服务）
```
IM Platform → Webhook → Relay Server → 存储 → Zotero-Claw 轮询 → ChannelManager
     │           │           │           │          │              │
     │           │           │           │          │              └── 处理并回复
     │           │           │           │          └── 定期拉取
     │           │           │           └── 暂存消息
     │           │           └── 接收并存储
     │           └── HTTP POST
     └── 用户发送消息
```

---

## 💡 最佳实践

### 1. 根据使用场景选择渠道

| 场景 | 推荐渠道 | 原因 |
|------|----------|------|
| 个人快速查询 | Telegram | 响应快，配置简单 |
| 团队协作 | Slack/Discord | 已被团队使用 |
| 国内使用 | 钉钉/企业微信 | 国内访问稳定 |
| 开源/技术圈 | Matrix | 去中心化，隐私好 |
| 移动办公 | LINE | 亚洲用户多 |

### 2. Soul 与渠道搭配

```javascript
// 学术研究场景
Telegram + academic Soul → 严谨的文献讨论

// 创意头脑风暴
Discord + creative Soul → 自由的思维发散

// 日常工作助手
Slack + default Soul → 快速的日常问答

// 国内团队协作
钉钉 + academic Soul → 规范的团队沟通
```

### 3. 安全建议

1. **Token 管理**
   - 使用 Zotero 偏好设置存储（加密）
   - 定期轮换 Token
   - 不要在代码中硬编码

2. **权限最小化**
   - 只授予必要的 Bot 权限
   - 使用范围受限的 Token

3. **网络安全**
   - 为中转服务启用 HTTPS
   - 设置 Token 验证
   - 限制请求频率

---

## 📈 未来计划

### 短期（1-2周）
- [ ] 微信 Wechaty 集成
- [ ] QQ NapCat 集成
- [ ] 中转服务器 Docker 镜像

### 中期（1-2月）
- [ ] 语音消息支持
- [ ] 文件传输支持
- [ ] 消息加密功能

### 长期（3-6月）
- [ ] 多语言支持
- [ ] 自定义命令
- [ ] 群组协作功能

---

## 🤝 贡献指南

欢迎贡献新的 IM 渠道！

### 步骤

1. 在 `src/core/channel/channels/` 创建新文件
2. 实现 `IChannel` 接口
3. 在 `ChannelManager.ts` 中注册
4. 在 `prefs.js` 添加配置
5. 更新文档
6. 提交 PR

### 接口定义

```typescript
// src/types/channel.ts
export interface IChannel {
  readonly id: ChannelType;
  readonly name: string;

  initialize(): Promise<void>;
  sendMessage(message: string, chatId: string): Promise<void>;
  onMessage(callback: (message: ChannelMessage) => Promise<void>): void;
  destroy(): Promise<void>;
  isEnabled(): boolean;
}
```

---

## 📞 支持

- **文档**: [docs/im-integration-guide.md](./im-integration-guide.md)
- **中转服务器**: [docs/relay-server-design.md](./relay-server-design.md)
- **问题反馈**: GitHub Issues

---

## 总结

✅ **新增 3 个 IM 渠道**：Matrix、钉钉、LINE
✅ **新增 2 份技术文档**：中转服务器设计、集成指南
✅ **完整类型定义**：支持 12 种 ChannelType
✅ **统一接口设计**：易于扩展新渠道
✅ **Per-Soul 绑定**：一个 Claw，多种人格
✅ **构建成功**：无 TypeScript 错误

现在 Zotero-Claw 已经支持 **8 个 IM 渠道**，并规划了 **4 个新渠道**的集成方案！
