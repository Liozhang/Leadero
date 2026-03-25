# Vercel Chat SDK 研究报告

**日期**: 2026-03-25
**研究目的**: 评估 Vercel Chat SDK 用于 zotero-claw 的多渠道通讯功能

---

## 📋 SDK 概述

**Vercel Chat SDK** 是一个统一的 TypeScript 库，用于构建跨多个聊天平台的机器人：

- **Slack**
- **Microsoft Teams**
- **Google Chat**
- **Discord**
- **Telegram**
- **GitHub**
- **Linear**
- **WhatsApp** (新增)

### 核心理念

> "Write once, deploy everywhere" - 一次编写，随处部署

就像 AI SDK 统一了模型提供商 API 一样，Chat SDK 将消息 API 的差异抽象为一个简单的框架。

---

## 🎯 与 zotero-claw 的关联

### 当前 Channel 系统架构

zotero-claw 目前使用自定义的 Channel 系统：

```
ChannelManager
  ├── ChatChannel (内置)
  ├── TelegramChannel (长轮询)
  ├── WeComChannel (Webhook)
  ├── DiscordChannel (WebSocket)
  ├── SlackChannel (Socket Mode)
  ├── MatrixChannel
  ├── DingTalkChannel
  └── LINEChannel
```

### Vercel Chat SDK 架构

```typescript
import { Chat } from "chat";
import { createSlackAdapter } from "@chat-adapter/slack";
import { createDiscordAdapter } from "@chat-adapter/discord";
import { createRedisState } from "@chat-adapter/state-redis";

const bot = new Chat({
  userName: "zoteroclaw",
  adapters: {
    slack: createSlackAdapter(),
    discord: createDiscordAdapter(),
    telegram: createTelegramAdapter(),
  },
  state: createRedisState(),
});

// 统一的消息处理
bot.onNewMention(async (thread) => {
  await thread.subscribe();
  await thread.post("Hello! I'm Claw from Zotero.");
});

bot.onSubscribedMessage(async (thread, message) => {
  // 处理消息并调用 Zotero API
  const response = await zoteroAPI.search(message.text);
  await thread.post(response);
});
```

---

## ✅ Chat SDK 的优势

### 1. 自动凭据检测

每个适配器自动从环境变量检测凭据，无需额外配置：

```bash
# Slack
SLACK_BOT_TOKEN=xoxb-...
SLACK_SIGNING_SECRET=...

# Discord
DISCORD_BOT_TOKEN=Mz...

# Telegram
TELEGRAM_BOT_TOKEN=123456:ABC-DEF1234...
```

### 2. 平台差异自动处理

| 功能 | Slack | Discord | Telegram | Chat SDK |
|------|-------|---------|----------|----------|
| 流式响应 | Block Kit 流式 | Markdown | Fallback | ✅ 自动适配 |
| Markdown | 不原生支持 | GFM | 代码块 | ✅ 自动转换 |
| 表格 | Block Kit | GMD 表格 | 代码块 | ✅ `<Table>` 组件 |
| 卡片/按钮 | Block Kit | Components | Inline Keyboards | ✅ JSX 统一 API |
| @提及 | `<@U123>` | `<@123>` | `@username` | ✅ 自动双向转换 |

### 3. AI 流式响应直接集成

```typescript
import { streamText } from "ai";

bot.onNewMention(async (thread) => {
  await thread.subscribe();

  // 直接使用 AI SDK 的 textStream
  const result = await streamText({
    model: "anthropic/claude-sonnet-4",
    prompt: "Summarize what's happening in this thread.",
  });

  await thread.post(result.textStream);
});
```

适配器层自动处理平台特定的流式渲染，包括实时格式化。

### 4. 统一的组件系统

```typescript
import { Table, Card, Button } from "chat";

// 跨平台表格渲染
await thread.post(
  <Table
    headers={["Name", "Status", "Region"]}
    rows={[
      ["api-prod", "healthy", "iad1"],
      ["api-staging", "degraded", "sfo1"],
    ]}
  />
);

// 跨平台卡片和按钮
await thread.post(
  <Card title="Search Results">
    <Button action="open">Open in Zotero</Button>
    <Button action="cite">Copy Citation</Button>
  </Card>
);
```

### 5. 状态管理

支持多种状态存储后端：

```typescript
import { createPostgresState } from "@chat-adapter/state-postgres";
import { createRedisState } from "@chat-adapter/state-redis";

// 使用 Zotero 的 SQLite 作为状态存储
const bot = new Chat({
  adapters: { slack: createSlackAdapter() },
  state: createZoteroState(), // 自定义适配器
});
```

---

## 🔧 集成方案

### 方案 A: 完全迁移到 Chat SDK (推荐)

**优点**:
- 减少维护负担
- 自动支持新平台
- 与 Vercel AI SDK 无缝集成
- 统一的流式响应处理

**缺点**:
- 需要重写现有 Channel 代码
- 新依赖 (~200 KB)
- 学习曲线

**工作量**: ~16 小时

**实现步骤**:
1. 安装依赖: `npm install chat @chat-adapter/slack @chat-adapter/discord @chat-adapter/telegram`
2. 创建 `ChatBot.ts` 替换 `ChannelManager.ts`
3. 为每个平台创建适配器配置
4. 迁移消息处理逻辑
5. 实现 Zotero 状态存储适配器

### 方案 B: 混合模式

**优点**:
- 保留现有 ChatChannel (内置 Zotero 聊天)
- 外部渠道使用 Chat SDK
- 渐进式迁移

**缺点**:
- 两套系统并存
- 配置更复杂

**工作量**: ~12 小时

**架构**:
```
ChatWindow (内置)
  ├── ChatChannel (原有)
  └── ExternalChannelManager (新增)
        └── Chat SDK (Slack, Discord, Telegram...)
```

### 方案 C: 保持现状 + 参考实现

**优点**:
- 无需重构
- 保持现有代码

**缺点**:
- 继续维护平台特定代码
- 错过 Chat SDK 的自动更新

**工作量**: ~0 小时 (继续现有方式)

---

## 📊 功能对比

| 功能 | 当前实现 | Vercel Chat SDK |
|------|---------|-----------------|
| Slack | ✅ Socket Mode | ✅ WebSocket + RTM |
| Discord | ✅ WebSocket | ✅ WebSocket |
| Telegram | ✅ 长轮询 | ✅ 长轮询 + Webhook |
| 企业微信 | ✅ Webhook | ❌ 需自定义适配器 |
| 飞书 | ✅ Webhook | ❌ 需自定义适配器 |
| 钉钉 | ✅ Webhook | ❌ 需自定义适配器 |
| Matrix | ✅ WebSocket | ❌ 需自定义适配器 |
| LINE | ✅ Messaging API | ❌ 需自定义适配器 |
| WhatsApp | ❌ | ✅ 支持 |
| MS Teams | ❌ | ✅ 支持 |
| Google Chat | ❌ | ✅ 支持 |
| GitHub | ❌ | ✅ 支持 |
| Linear | ❌ | ✅ 支持 |

---

## 🎯 推荐决策

### 建议: 采用方案 A (完全迁移)

**理由**:
1. **zotero-claw 已经使用 Vercel AI SDK**，Chat SDK 是天然搭配
2. **减少代码量**: 8 个 Channel 类 (~2000 行) → 1 个统一接口 (~200 行)
3. **自动获得新平台支持**: WhatsApp, MS Teams, GitHub 等
4. **更好的流式响应**: 与 AI SDK 的 `streamText()` 完美配合
5. **统一的状态管理**: 不需要为每个渠道单独处理

**中国特色平台处理**:
对于 Chat SDK 不支持的企业微信、飞书、钉钉等：
1. 参考官方适配器模式实现自定义适配器
2. 或者保留现有实现作为补充

---

## 📦 依赖安装

```bash
# 核心包
npm install chat

# 适配器 (按需安装)
npm install @chat-adapter/slack
npm install @chat-adapter/discord
npm install @chat-adapter/telegram
npm install @chat-adapter/whatsapp

# 状态管理 (选择一个)
npm install @chat-adapter/state-redis
# 或
npm install @chat-adapter/state-postgres
```

---

## 🔗 参考资源

- **官方文档**: https://chat-sdk.dev/docs
- **GitHub**: https://github.com/vercel/chat
- **Vercel 博客**: https://vercel.com/blog/chat-sdk-brings-agents-to-your-users
- **AI SDK**: https://sdk.vercel.ai/docs

---

## 📝 代码示例: 完整的 Zotero Claw Bot

```typescript
// src/chat/ZoteroClawBot.ts
import { Chat } from "chat";
import { createSlackAdapter } from "@chat-adapter/slack";
import { createDiscordAdapter } from "@chat-adapter/discord";
import { createTelegramAdapter } from "@chat-adapter/telegram";
import { streamText } from "ai";
import AIProviderRegistry from "../core/ai/AIProviderRegistry";

// 自定义 Zotero 状态适配器
import { createZoteroState } from "./adapters/ZoteroState";

const bot = new Chat({
  userName: "zoteroclaw",
  adapters: {
    slack: createSlackAdapter(),
    discord: createDiscordAdapter(),
    telegram: createTelegramAdapter(),
  },
  state: createZoteroState(),
});

// 新的提及
bot.onNewMention(async (thread) => {
  await thread.subscribe();
  await thread.post("👋 Hello! I'm Zotero Claw. How can I help?");
});

// 订阅的消息
bot.onSubscribedMessage(async (thread, message) => {
  try {
    // 使用 AI SDK 生成响应
    const result = await streamText({
      model: AIProviderRegistry.getActive().model,
      messages: [
        { role: "system", content: "You are Zotero Claw, a research assistant." },
        { role: "user", content: message.text },
      ],
    });

    // Chat SDK 自动处理流式响应
    await thread.post(result.textStream);
  } catch (error) {
    await thread.post(`Sorry, I encountered an error: ${error.message}`);
  }
});

// 搜索 Zotero 条目
bot.onCommand("search", async (thread, args) => {
  const query = args.join(" ");
  const results = await Zotero.Items.search(query);

  const formatted = results.map(item => ({
    title: item.getDisplayTitle(),
    creators: item.getCreators().map(c => c.lastName).join(", "),
    year: item.getField("date"),
  }));

  await thread.post(
    <Card title={`Found ${results.length} items`}>
      {formatted.map(item => (
        <div key={item.title}>
          <strong>{item.title}</strong><br/>
          {item.creators} ({item.year})
        </div>
      ))}
    </Card>
  );
});

export default bot;
```

---

**报告生成时间**: 2026-03-25
**结论**: 推荐使用 Vercel Chat SDK 替代现有 Channel 系统
**预计收益**: 减少 ~80% 的渠道相关代码，自动支持更多平台
