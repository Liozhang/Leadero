# UI/UX 改进方案

## 当前状态分析

### 现有问题
1. **原生 HTML/CSS** - 无 UI 框架，样式基础
2. **设计简单** - 缺乏现代感，视觉层次不够
3. **交互基础** - 只有简单的聊天输入/输出
4. **无组件复用** - 每个组件都是手写 HTML

### 现有优势
- ✅ 支持亮色/暗色主题（CSS 变量）
- ✅ 响应式消息布局
- ✅ 加载动画（思考状态）

---

## 推荐方案：使用现代 UI 库

### 方案 A：Preact + HTM（推荐）

**为什么选择 Preact？**
- 📦 **超轻量**：3KB gzipped，比 React 小 10 倍
- ⚡ **高性能**：虚拟 DOM，快速渲染
- 🎯 **兼容性**：与 React API 相同，学习成本低
- 🔧 **零构建**：配合 HTM 可直接使用 JSX 语法

**安装**
```bash
npm install preact htm
```

**使用示例**
```typescript
import { h } from 'preact';
import { render } from 'preact';
import html from 'htm';

const html = h.bind(h);

// 组件定义
function ChatMessage({ role, content }) {
  return html`
    <div className="chat-message ${role}">
      <div className="message-content">
        ${role === 'assistant' ? renderMarkdown(content) : content}
      </div>
    </div>
  `;
}

// 渲染到 Zotero 元素
render(html`<${ChatPanel} />`, containerElement);
```

### 方案 B：Web Components + Lit

**为什么选择 Lit？**
- 🌐 **原生标准**：基于 Web Components
- ⚡ **高效更新**：细粒度响应式
- 🎨 **作用域样式**：Shadow DOM 隔离
- 🔌 **框架无关**：可与任何框架共存

**安装**
```bash
npm install lit
```

**使用示例**
```typescript
import { LitElement, html, css } from 'lit';

@customElement('claw-chat-panel')
class ChatPanel extends LitElement {
  static styles = css`
    :host {
      display: block;
      padding: 16px;
    }
    .message {
      padding: 8px;
      border-radius: 8px;
    }
  `;

  render() {
    return html`
      <div class="chat-container">
        ${this.messages.map(msg => html`
          <div class="message ${msg.role}">
            ${msg.content}
          </div>
        `)}
      </div>
    `;
  }
}
```

### 方案 C：Vanilla JS + Tailwind CSS（最轻量）

**为什么选择 Tailwind CSS？**
- 🎨 **原子化 CSS**：快速构建现代 UI
- 📱 **响应式**：内置响应式工具
- 🌗 **暗色模式**：原生支持 dark: 前缀
- 🔧 **零 JavaScript**：纯 CSS，无运行时开销

**安装**
```bash
npm install -D tailwindcss
npx tailwindcss init
```

**使用示例**
```html
<!-- 直接在 HTML 中使用类名 -->
<div class="flex flex-col h-full p-4 bg-white dark:bg-gray-800 rounded-lg shadow">
  <div class="flex-1 overflow-y-auto space-y-2">
    <!-- 消息列表 -->
  </div>
  <div class="flex gap-2 mt-4">
    <input type="text" class="flex-1 px-4 py-2 border rounded-lg" />
    <button class="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600">
      发送
    </button>
  </div>
</div>
```

---

## 推荐的 UI 组件库

### 1. 通用组件：Shadcn UI（风格参考）

虽然 Shadcn UI 需要 React，但其设计理念值得借鉴：

**设计原则**
- 🎯 **简洁**：去除不必要的装饰
- 📐 **一致**：统一的设计令牌（颜色、间距、圆角）
- ♿ **可访问**：符合 WCAG 标准
- 🌓 **主题**：内置亮色/暗色模式

**设计令牌（可直接复制到 CSS）**
```css
:root {
  /* 颜色系统 */
  --background: 0 0% 100%;
  --foreground: 222.2 84% 4.9%;
  --card: 0 0% 100%;
  --card-foreground: 222.2 84% 4.9%;
  --popover: 0 0% 100%;
  --popover-foreground: 222.2 84% 4.9%;
  --primary: 221.2 83.2% 53.3%;
  --primary-foreground: 210 40% 98%;
  --secondary: 210 40% 96.1%;
  --secondary-foreground: 222.2 47.4% 11.2%;
  --muted: 210 40% 96.1%;
  --muted-foreground: 215.4 16.3% 46.9%;
  --accent: 210 40% 96.1%;
  --accent-foreground: 222.2 47.4% 11.2%;
  --destructive: 0 84.2% 60.2%;
  --destructive-foreground: 210 40% 98%;
  --border: 214.3 31.8% 91.4%;
  --input: 214.3 31.8% 91.4%;
  --ring: 221.2 83.2% 53.3%;
  --radius: 0.5rem;
}

/* 暗色模式 */
.dark {
  --background: 222.2 84% 4.9%;
  --foreground: 210 40% 98%;
  --card: 222.2 84% 4.9%;
  --card-foreground: 210 40% 98%;
  --primary: 217.2 91.2% 59.8%;
  --primary-foreground: 222.2 47.4% 11.2%;
}
```

### 2. 图标库：Lucide Icons

**推荐理由**
- 🎨 **统一风格**：圆角线条风格
- 📦 **轻量**：每个图标 ~1KB
- 🌈 **可定制**：支持 CSS 自定义颜色和大小

**安装**
```bash
npm install lucide
```

**使用示例**
```typescript
import { sendMessage, user, bot, settings } from 'lucide';

// 获取 SVG 字符串
const iconHtml = sendMessage.toSVG({
  class: 'w-5 h-5',
  color: 'currentColor'
});
```

---

## 具体 UI 改进设计

### 1. 聊天面板改进

**当前问题**
- 消息气泡样式简单
- 无头像显示
- 无时间戳
- 无操作按钮

**改进后设计**
```
┌─────────────────────────────────────────┐
│ 🤖 Claw Chat              [⚙️] [🔄]    │
├─────────────────────────────────────────┤
│ ┌─────────────────────────────────────┐ │
│ │ 🎭 Soul: Academic ▼                │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ 👤 You                    10:30 AM  │ │
│ │ 帮我总结这篇论文                    │ │
│ │ └──────────────────────────────────┘ │ │
│ │ [📋 复制] [🔄 重新生成]              │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ 🤖 Claw                   10:30 AM  │ │
│ │ 这篇论文主要研究了...               │ │
│ │                                    │ │
│ │ ## 核心观点                        │ │
│ │ - 深度学习在 NLP 领域的应用        │ │
│ │ - Transformer 架构的优势            │ │
│ │                                    │ │
│ │ └──────────────────────────────────┘ │ │
│ │ [📋 复制] [👍 有帮助] [🔄 重新生成]  │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ ⚙️ 思考中...                        │ │
│ │ ▓▓▓▓▓▓▓▓▓░░ 60%                    │ │
│ └─────────────────────────────────────┘ │
│                                         │
├─────────────────────────────────────────┤
│ 📝 输入消息...                          │
│ ┌─────────────────────────────────────┐ │
│ │ [📎] [🎤]      [发送 🚀]           │ │
│ └─────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

**CSS 实现**
```css
/* 消息容器 */
.chat-message {
  display: flex;
  gap: 12px;
  padding: 16px;
  margin: 8px 0;
  border-radius: 12px;
  background: hsl(var(--card));
  border: 1px solid hsl(var(--border));
  transition: all 0.2s ease;
}

.chat-message:hover {
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
}

/* 消息头部 */
.message-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: hsl(var(--muted-foreground));
  margin-bottom: 8px;
}

.message-avatar {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
}

.message-avatar.user {
  background: hsl(var(--primary));
  color: hsl(var(--primary-foreground));
}

.message-avatar.assistant {
  background: hsl(var(--secondary));
  color: hsl(var(--secondary-foreground));
}

/* 操作按钮 */
.message-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  opacity: 0;
  transition: opacity 0.2s;
}

.chat-message:hover .message-actions {
  opacity: 1;
}

.action-btn {
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid hsl(var(--border));
  background: transparent;
  color: hsl(var(--muted-foreground));
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}

.action-btn:hover {
  background: hsl(var(--accent));
  color: hsl(var(--accent-foreground));
}
```

### 2. 设置面板改进

**当前问题**
- 简单的下拉框和输入框
- 无分类组织
- 无验证提示

**改进后设计**
```
┌─────────────────────────────────────────┐
│ ⚙️ Claw Settings                        │
├─────────────────────────────────────────┤
│                                         │
│ 🤖 AI Provider                    ──────│
│ ┌─────────────────────────────────────┐ │
│ │ Provider                             │ │
│ │ ┌─────────────────────────────────┐ │ │
│ │ │ OpenAI                   ▼      │ │ │
│ │ │ OpenAI                           │ │ │
│ │ │ Claude (Anthropic)              │ │ │
│ │ │ Google Gemini                   │ │ │
│ │ │ DeepSeek                        │ │ │
│ │ │ 智谱 GLM                        │ │ │
│ │ │ Moonshot                        │ │ │
│ │ │ 本地模型 (Ollama)               │ │ │
│ │ └─────────────────────────────────┘ │ │
│ │                                     │ │
│ │ API Key                             │ │
│ │ ┌─────────────────────────────────┐ │ │
│ │ │ sk-...************************ │ │ │
│ │ │              [👁️ 显示]         │ │ │
│ │ └─────────────────────────────────┘ │ │
│ │ ✅ 格式验证通过                     │ │
│ │                                     │ │
│ │ Base URL (可选)                     │ │
│ │ ┌─────────────────────────────────┐ │ │
│ │ │ https://api.openai.com/v1       │ │ │
│ │ └─────────────────────────────────┘ │ │
│ │                                     │ │
│ │ Model                               │ │
│ │ ┌─────────────────────────────────┐ │ │
│ │ │ gpt-4o                   ▼      │ │ │
│ │ │ gpt-4o                          │ │ │
│ │ │ gpt-4o-mini                     │ │ │
│ │ │ gpt-4-turbo                     │ │ │
│ │ └─────────────────────────────────┘ │ │
│ │                                     │ │
│ │ [🧪 测试连接]                       │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ 🎭 Soul 配置                    ────────│
│ ┌─────────────────────────────────────┐ │
│ │ 当前 Soul: Academic                 │ │
│ │ ┌─────────────────────────────────┐ │ │
│ │ │ [➕ 新建 Soul] [📁 导入]         │ │ │
│ │ └─────────────────────────────────┘ │ │
│ │                                     │ │
│ │ Academic                            │ │
│ │ 学术严谨的研究助手人格              │ │
│ │ [✏️ 编辑] [🗑️ 删除]                │ │
│ │                                     │ │
│ │ Default                             │ │
│ │ 通用助手人格                        │ │
│ │ [✏️ 编辑] [🗑️ 删除]                │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ 💾 保存设置                             │
└─────────────────────────────────────────┘
```

### 3. 命令模式 UI 设计

**计划展示组件**
```
┌─────────────────────────────────────────┐
│ 📋 执行计划                              │
├─────────────────────────────────────────┤
│                                         │
│ 标题: 整理最近 50 篇文献                 │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ 预计时间: ~2 分钟                    │ │
│ │ 风险等级: 🟢 低 (不会修改现有内容)    │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ 执行步骤:                               │
│ ┌─────────────────────────────────────┐ │
│ │ 1️⃣  搜索最近 50 篇文献              │ │
│ │    search-items                     │ │
│ │    预计: 3 秒                        │ │
│ └─────────────────────────────────────┘ │
│                    ↓                    │
│ ┌─────────────────────────────────────┐ │
│ │ 2️⃣  分析每篇文献的主题              │ │
│ │    analyze-items-topics             │ │
│ │    预计: 60 秒                       │ │
│ │    依赖: 步骤 1                      │ │
│ └─────────────────────────────────────┘ │
│                    ↓                    │
│ ┌─────────────────────────────────────┐ │
│ │ 3️⃣  自动添加主题标签                │ │
│ │    batch-add-tags                   │ │
│ │    预计: 10 秒                       │ │
│ └─────────────────────────────────────┘ │
│                    ↓                    │
│ ┌─────────────────────────────────────┐ │
│ │ 4️⃣  创建主题收藏夹                  │ │
│ │    create-collections               │ │
│ │    预计: 5 秒                        │ │
│ └─────────────────────────────────────┘ │
│                    ↓                    │
│ ┌─────────────────────────────────────┐ │
│ │ 5️⃣  将文献分类到对应收藏夹          │ │
│ │    organize-to-collections          │ │
│ │    预计: 10 秒                       │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ [✓ 开始执行]  [✏️ 修改]  [✕ 取消]    │ │
│ └─────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

**进度显示组件**
```
┌─────────────────────────────────────────┐
│ ⚙️ 执行中...                            │
├─────────────────────────────────────────┤
│                                         │
│ 步骤 2 / 5                              │
│ ▓▓▓▓▓▓░░░░░░░░░░░░ 40%                  │
│                                         │
│ 🔄 当前步骤:                             │
│ 分析每篇文献的主题...                    │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ ✅ 步骤 1: 搜索最近 50 篇文献        │ │
│ │    找到 50 篇文献 ✓                  │ │
│ │    耗时: 2.3 秒                      │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ 🔄 步骤 2: 分析主题中...             │ │
│ │    进度: 23 / 50 篇                 │ │
│ │    当前: Deep Learning in NLP       │ │
│ │    ▓▓▓▓▓▓▓▓▓░░░░░░░░░░ 46%          │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ ┌─────────────────────────────────────┐ │
│ │ ⏸️ 步骤 3: 自动添加主题标签          │ │
│ │    等待中...                         │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ [⏸️ 暂停]  [✕ 取消]                    │
└─────────────────────────────────────────┘
```

---

## 实现建议

### 阶段 1：CSS 升级（1-2 天）

**使用 Tailwind CSS**
```bash
npm install -D tailwindcss
npx tailwindcss init
```

**tailwind.config.js**
```javascript
module.exports = {
  content: [
    './src/**/*.ts',
    './addon/content/**/*.{html,css,js}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
    },
  },
  plugins: [],
}
```

### 阶段 2：组件重构（3-5 天）

**重构 ChatPanel.ts**
```typescript
// src/ui/components/ChatMessage.ts
export function renderChatMessage(message: ChatMessage): string {
  const time = new Date(message.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  });

  return `
    <div class="chat-message group ${message.role}">
      <div class="message-header">
        <div class="message-avatar ${message.role}">
          ${message.role === 'user' ? '👤' : '🤖'}
        </div>
        <span class="message-role">${message.role === 'user' ? 'You' : 'Claw'}</span>
        <span class="message-time">${time}</span>
      </div>
      <div class="message-content">
        ${message.role === 'assistant'
          ? markdownToHtml(message.content)
          : escapeHtml(message.content)}
      </div>
      <div class="message-actions">
        <button class="action-btn" data-action="copy" title="复制">
          📋 复制
        </button>
        <button class="action-btn" data-action="regenerate" title="重新生成">
          🔄 重新生成
        </button>
      </div>
    </div>
  `;
}
```

### 阶段 3：交互增强（2-3 天）

- 添加消息操作（复制、重新生成）
- 添加流式响应显示
- 添加代码高亮
- 添加 Latex 公式渲染

---

## 总结

| 方面 | 当前状态 | 改进方案 |
|------|----------|----------|
| **样式系统** | 原生 CSS | Tailwind CSS + 设计令牌 |
| **组件架构** | Vanilla JS | 保持 Vanilla + 增强组件化 |
| **视觉设计** | 基础 | 参考 Shadcn UI 设计 |
| **图标系统** | 无 | Lucide Icons |
| **交互体验** | 简单 | 增加操作按钮、流式响应 |
| **主题支持** | CSS 变量 | 保持 + 增强 |

**推荐路径**：保持 Vanilla JS，使用 Tailwind CSS + Lucide Icons，参考 Shadcn UI 设计风格。
