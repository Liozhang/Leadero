# Zotero-Claw 设计与厂商支持 - 快速参考

## 📨 回答您的问题

### 1. 设计是否美观简洁、所见即所得、排版美观？

**当前状态**：❌ 基础水平
- 使用原生 HTML/CSS + Vanilla JS
- 样式简单，支持亮色/暗色主题
- 缺少现代 UI 组件和交互

**改进方案**：✅ 已设计（待实现）
- 📦 **Tailwind CSS** - 现代原子化样式
- 🎨 **Shadcn UI 设计令牌** - 统一视觉语言
- 🎯 **Lucide Icons** - 轻量图标库
- 🔄 **增强交互** - 消息操作、流式响应、代码高亮

**效果预览**：
```
当前:                              改进后:
┌──────────────────┐              ┌────────────────────────────┐
│ Claw Chat        │              │ 🤖 Claw Chat    [⚙️] [🔄] │
├──────────────────┤              ├────────────────────────────┤
│ [Select ▼]       │              │ 🎭 Soul: Academic ▼       │
│                  │              │                            │
│ User: 你好       │              │ 👤 You         10:30 AM   │
│ Assistant: 你好  │              │ 帮我总结这篇论文           │
│                  │              │                            │
│ [输入框] [发送]   │              │ 🤖 Claw        10:30 AM   │
└──────────────────┘              │ 这篇论文主要研究了...     │
                                   │ ## 核心观点              │
                                   │ - 深度学习应用           │
                                   │ [📋复制] [🔄重新生成]     │
                                   │                            │
                                   │ 📝 输入消息...             │
                                   │ [📎][🎤] [发送🚀]        │
                                   └────────────────────────────┘
```

### 2. 当前使用什么语言？有无现成包支持大部分 AI 模型？

**当前语言**：TypeScript ✅

**现成包推荐**：

#### 方案 A：Vercel AI SDK（推荐）
```bash
npm install @ai-sdk/openai @ai-sdk/anthropic @ai-sdk/google @ai-sdk/core
```

**优势**：
- 一套 API 支持 10+ 厂商
- 官方维护，持续更新
- 完整 TypeScript 类型
- 流式响应开箱即用

```typescript
import { openai } from '@ai-sdk/openai';
import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';
import { generateText } from '@ai-sdk/core';

// 统一调用方式
const result = await generateText({
  model: openai('gpt-4o'),         // 或 anthropic() / google()
  messages: [{ role: 'user', content: '你好' }]
});
```

**支持的厂商**：
| 厂商 | 包名 | 模型示例 |
|------|------|----------|
| OpenAI | `@ai-sdk/openai` | gpt-4o, gpt-4-turbo |
| Anthropic | `@ai-sdk/anthropic` | claude-3-5-sonnet |
| Google | `@ai-sdk/google` | gemini-1.5-pro |
| Mistral | `@ai-sdk/mistral` | mistral-large |
| Cohere | `@ai-sdk/cohere` | command-r |
| Groq | `@ai-sdk/groq` | llama-3-70b |
| DeepSeek | `@ai-sdk/deepseek` | deepseek-chat |
| 代理 | `@ai-sdk/openai` | 任意 OpenAI-compatible |

#### 方案 B：保持现有架构（轻量）
```typescript
// 使用 OpenAI-Compatible Provider
new OpenAICompatibleProvider(
  'deepseek',
  'DeepSeek',
  'https://api.deepseek.com',
  [models]
)
```

**可快速支持的厂商**（OpenAI 格式兼容）：
- ✅ DeepSeek
- ✅ Moonshot (月之暗面)
- ✅ 通义千问 (Alibaba)
- ✅ Groq
- ✅ Together AI
- ✅ Anyscale

**需要单独实现的厂商**（不同 API 格式）：
- 🔲 Google Gemini - 不同请求格式
- 🔲 百度文心 - OAuth 认证

---

## 🚀 快速实施建议

### UI 改进（3-5 天）

```bash
# 1. 安装 Tailwind CSS
npm install -D tailwindcss

# 2. 安装图标库
npm install lucide

# 3. 更新 CSS
# 将现有 chat.css 转换为 Tailwind 类名
```

### AI 厂商扩展（2-3 天）

```bash
# 选项 A：使用 Vercel AI SDK（推荐）
npm install @ai-sdk/openai @ai-sdk/anthropic @ai-sdk/google

# 选项 B：保持现有，扩展 OpenAI-Compatible Provider
# 创建新文件：src/core/ai/providers/OpenAICompatibleProvider.ts
```

---

## 📋 文档索引

| 文档 | 说明 |
|------|------|
| `docs/UI_IMPROVEMENT_PLAN.md` | UI/UX 详细改进方案 |
| `docs/AI_PROVIDER_EXTENSION.md` | AI 厂商扩展详细方案 |
| `docs/COMMAND_MODE_DESIGN.md` | 命令模式设计 |
| `docs/COMPLETION_STATUS.md` | 完成状态跟踪 |
| `QUICKSTART.md` | 快速开始指南 |
| `TESTING_GUIDE.md` | 测试指南 |

---

## ✅ 推荐行动

1. **UI 改进**
   - 使用 Tailwind CSS 重构样式
   - 参考 Shadcn UI 设计令牌
   - 添加 Lucide Icons

2. **AI 厂商扩展**
   - 创建 `OpenAICompatibleProvider`
   - 优先支持 DeepSeek、Moonshot、通义千问
   - 单独实现 Gemini Provider

3. **配置 UI 增强**
   - 添加模型选择下拉框
   - 支持 Base URL 自定义
   - 添加连接测试按钮
