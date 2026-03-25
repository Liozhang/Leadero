# ChatSidebar Component

聊天侧边栏组件，用于显示和管理聊天会话列表。

## 功能特性

- **会话列表展示**: 显示所有聊天会话，支持置顶
- **分组显示**: 支持按日期、Soul 或不分组的会话展示
- **搜索过滤**: 实时搜索会话标题和内容
- **会话管理**: 创建、删除、置顶会话
- **会话选择**: 点击选择会话，触发回调
- **实时更新**: 自动响应会话变化
- **无依赖**: 使用原生 JavaScript/HTML/CSS，无需框架

## 使用方法

### 基本用法

```typescript
import chatSidebar from "./ui/chat/ChatSidebar";

// 1. 准备容器元素
const container = document.querySelector("#sidebar-container");

// 2. 初始化侧边栏
await chatSidebar.initialize(container, {
  onSessionSelect: (sessionId) => {
    console.log("Selected session:", sessionId);
    // 加载选中的会话
  },
  onSessionCreate: (session) => {
    console.log("Created session:", session);
    // 切换到新会话
  },
  onSessionDelete: (sessionId) => {
    console.log("Deleted session:", sessionId);
    // 清理UI
  },
});
```

### API 方法

#### `selectSession(sessionId: string)`
选择指定的会话。

```typescript
chatSidebar.selectSession("session_1234567890_abc123");
```

#### `createNewSession()`
创建新的会话。

```typescript
chatSidebar.createNewSession();
```

#### `deleteSession(sessionId: string)`
删除指定的会话。

```typescript
chatSidebar.deleteSession("session_1234567890_abc123");
```

#### `pinSession(sessionId: string)`
置顶或取消置顶会话。

```typescript
chatSidebar.pinSession("session_1234567890_abc123");
```

#### `updateSessionTitle(sessionId: string, title: string)`
更新会话标题。

```typescript
chatSidebar.updateSessionTitle("session_1234567890_abc123", "新标题");
```

#### `filter(query: string)`
设置搜索过滤词。

```typescript
chatSidebar.filter("关键词");
```

#### `setGroupBy(groupBy: "date" | "soul" | "none")`
设置分组方式。

```typescript
chatSidebar.setGroupBy("date"); // 按日期分组
chatSidebar.setGroupBy("soul"); // 按 Soul 分组
chatSidebar.setGroupBy("none"); // 不分组
```

#### `refresh()`
刷新会话列表。

```typescript
await chatSidebar.refresh();
```

#### `getSelectedSessionId()`
获取当前选中的会话ID。

```typescript
const sessionId = chatSidebar.getSelectedSessionId();
```

#### `setSelectedSessionId(sessionId: string | null)`
设置选中的会话ID（不触发回调）。

```typescript
chatSidebar.setSelectedSessionId("session_1234567890_abc123");
```

#### `destroy()`
销毁组件，清理事件监听器。

```typescript
chatSidebar.destroy();
```

## 集成到聊天窗口

### HTML 结构

```html
<!DOCTYPE html>
<html>
<head>
  <link rel="stylesheet" href="chatWindow.css">
  <link rel="stylesheet" href="chatSidebar.css">
</head>
<body>
  <div id="zoteroclaw-chat-window">
    <div class="chat-main">
      <div class="chat-sidebar" id="sidebar-container">
        <!-- ChatSidebar 将在此处渲染 -->
      </div>
      <div class="chat-area">
        <!-- 聊天区域 -->
      </div>
    </div>
  </div>

  <script src="chatSidebar.js"></script>
  <script src="chatWindow.js"></script>
</body>
</html>
```

### TypeScript 集成示例

```typescript
// chatWindow.ts
import chatSidebar from "./ChatSidebar";

class ChatWindow {
  private sidebarInitialized = false;

  async initialize(): Promise<void> {
    const sidebarContainer = document.querySelector("#sidebar-container");
    if (!sidebarContainer) return;

    await chatSidebar.initialize(sidebarContainer, {
      onSessionSelect: (sessionId) => this.onSessionSelected(sessionId),
      onSessionCreate: (session) => this.onSessionCreated(session),
      onSessionDelete: (sessionId) => this.onSessionDeleted(sessionId),
    });

    this.sidebarInitialized = true;
  }

  private onSessionSelected(sessionId: string): void {
    // 加载会话消息
    this.loadSessionMessages(sessionId);
  }

  private onSessionCreated(session: ChatSession): void {
    // 自动切换到新会话
    this.loadSessionMessages(session.id);
  }

  private onSessionDeleted(sessionId: string): void {
    // 如果删除的是当前会话，清空聊天区域
    if (chatSidebar.getSelectedSessionId() === sessionId) {
      this.clearChatArea();
    }
  }

  async destroy(): Promise<void> {
    chatSidebar.destroy();
    this.sidebarInitialized = false;
  }
}
```

## 样式定制

### CSS 变量

组件使用 CSS 变量支持主题定制：

```css
:root {
  --chat-bg-primary: #ffffff;
  --chat-bg-secondary: #f5f5f5;
  --chat-fg-primary: #1a1a1a;
  --chat-fg-secondary: #666666;
  --chat-fg-muted: #999999;
  --chat-border: #e0e0e0;
  --chat-hover-bg: #e8e8e8;
  --chat-active-bg: #e6f2ff;
  --chat-primary: #0066cc;
  --chat-primary-hover: #0052a3;
  --chat-pinned-bg: #fff9e6;
  --chat-highlight-bg: rgba(0, 102, 204, 0.1);
}
```

### 暗色模式

组件自动支持系统暗色模式，也可以手动定制：

```css
@media (prefers-color-scheme: dark) {
  :root {
    --chat-bg-primary: #1e1e1e;
    --chat-bg-secondary: #2d2d2d;
    --chat-fg-primary: #e0e0e0;
    --chat-fg-secondary: #a0a0a0;
    --chat-fg-muted: #707070;
    --chat-border: #404040;
    --chat-hover-bg: #3a3a3a;
    --chat-active-bg: #1a3a52;
    --chat-primary: #4da6ff;
    --chat-primary-hover: #3399ff;
    --chat-pinned-bg: #3a3a2a;
  }
}
```

## 数据持久化

### 首选项

组件使用 Zotero 首选项存储设置：

- `extensions.zotero.zoteroclaw.chat.sidebar.groupBy`: 分组方式（"date" | "soul" | "none"）

### 会话数据

会话数据通过 `ChatHistoryStore` 存储在 Zotero 数据库中：

- `zotero_claw_chat_sessions`: 会话表
- `zotero_claw_chat_messages`: 消息表

## 事件处理

### 会话选择

点击会话项触发 `onSessionSelect` 回调：

```typescript
onSessionSelect: (sessionId: string) => {
  // 处理会话选择
}
```

### 会话创建

点击"新对话"按钮触发 `onSessionCreate` 回调：

```typescript
onSessionCreate: (session: ChatSession) => {
  // 处理新会话创建
}
```

### 会话删除

点击删除按钮并确认后触发 `onSessionDelete` 回调：

```typescript
onSessionDelete: (sessionId: string) => {
  // 处理会话删除
}
```

## 键盘快捷键

未来可扩展支持键盘快捷键：

- `Ctrl/Cmd + N`: 新建会话
- `Ctrl/Cmd + F`: 搜索会话
- `↑/↓`: 在会话列表中导航
- `Enter`: 选择当前会话
- `Delete`: 删除当前会话

## 注意事项

1. **初始化顺序**: 确保在使用前先调用 `initialize()`
2. **清理资源**: 组件销毁时记得调用 `destroy()` 清理事件监听
3. **异步操作**: `initialize()` 和 `refresh()` 是异步方法，需要 await
4. **数据库依赖**: 组件依赖 `ChatHistoryStore`，确保其已初始化
5. **Soul 集成**: 创建会话时使用 `SoulManager.getActiveSoulId()`

## 示例：完整集成

```typescript
import chatSidebar from "./ui/chat/ChatSidebar";
import chatHistoryStore from "./core/memory/ChatHistoryStore";

class ChatWindow {
  async initialize(): Promise<void> {
    // 初始化历史存储
    await chatHistoryStore.initialize();

    // 初始化侧边栏
    const sidebarContainer = document.querySelector("#sidebar-container");
    await chatSidebar.initialize(sidebarContainer, {
      onSessionSelect: async (sessionId) => {
        // 加载会话消息
        const messages = await chatHistoryStore.getMessages(sessionId);
        this.displayMessages(messages);
      },
      onSessionCreate: (session) => {
        // 自动切换到新会话
        this.loadSession(session.id);
      },
      onSessionDelete: (sessionId) => {
        // 清空聊天区域
        if (chatSidebar.getSelectedSessionId() === sessionId) {
          this.clearChatArea();
        }
      },
    });

    // 如果有选中的会话，加载它
    const selectedId = chatSidebar.getSelectedSessionId();
    if (selectedId) {
      this.loadSession(selectedId);
    }
  }

  private async loadSession(sessionId: string): Promise<void> {
    const session = await chatHistoryStore.getSession(sessionId);
    if (!session) return;

    const messages = await chatHistoryStore.getMessages(sessionId);
    this.displayMessages(messages);
  }

  private displayMessages(messages: ChatMessage[]): void {
    // 显示消息
  }

  private clearChatArea(): void {
    // 清空聊天区域
  }

  async destroy(): Promise<void> {
    chatSidebar.destroy();
  }
}
```

## 故障排除

### 会话列表不显示

1. 检查 `ChatHistoryStore` 是否已初始化
2. 检查数据库中是否有会话数据
3. 检查容器元素是否存在

### 事件不触发

1. 确认在 `initialize()` 时传入了回调函数
2. 检查是否有 JavaScript 错误
3. 验证事件监听器是否正确绑定

### 样式问题

1. 确认 CSS 文件已正确加载
2. 检查 CSS 变量是否定义
3. 验证类名是否匹配

## 相关文件

- `/src/ui/chat/ChatSidebar.ts`: 组件实现
- `/addon/content/chat/chatSidebar.css`: 样式定义
- `/src/core/memory/ChatHistoryStore.ts`: 数据存储
- `/src/types/chat.ts`: 类型定义
- `/src/core/soul/SoulManager.ts`: Soul 管理
