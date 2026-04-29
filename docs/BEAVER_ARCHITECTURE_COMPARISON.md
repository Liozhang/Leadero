# Beaver-Zotero vs Leadero: 架构深度对比与优化路线图

## 一、Beaver 多视图 UI 架构分析

### 1.1 Beaver 的三视图模型

Beaver 实现了 **3 个独立 React 挂载点**，共享同一个 Jotai store：

```
┌─────────────────────────────────────────────────┐
│ Zotero Main Window                               │
│                                                  │
│  ┌──────────────┐    ┌──────────────┐            │
│  │ Item Pane     │    │ Context Pane │            │
│  │ ┌──────────┐  │    │ ┌──────────┐ │            │
│  │ │ Library   │  │    │ │ Reader   │ │            │
│  │ │ Sidebar   │  │    │ │ Sidebar  │ │            │
│  │ │ (React)   │  │    │ │ (React)  │ │            │
│  │ └──────────┘  │    │ └──────────┘ │            │
│  └──────────────┘    └──────────────┘            │
│                                                  │
│  ┌──────────────────────────────────────┐        │
│  │ Floating Popup (独立 React root)      │        │
│  └──────────────────────────────────────┘        │
└─────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────┐
│ Separate Window (Ctrl+Shift+J)                   │
│  ┌──────────────────────────────────────┐        │
│  │ Window Sidebar (独立 React root)      │        │
│  └──────────────────────────────────────┘        │
└─────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────┐
│ Preferences Window (独立 XUL dialog)             │
│  ┌──────────────────────────────────────┐        │
│  │ PreferencesWindow (独立 React root)   │        │
│  │  7 个 tab: General|Sync|Permissions   │        │
│  │  |Billing|API Keys|Actions|Advanced   │        │
│  └──────────────────────────────────────┘        │
└─────────────────────────────────────────────────┘
```

### 1.2 Beaver 的关键设计模式

**统一 Sidebar 组件**：`Sidebar.tsx` 是核心，接收 `location: 'library' | 'reader'` 参数，
根据位置切换行为。`LibrarySidebar` 和 `ReaderSidebar` 只是薄包装。

**全局初始化器**：`GlobalContextInitializer` 渲染到隐藏 DOM，运行所有全局 hooks：
- `useAuth` — 认证
- `useZoteroSync` — 数据同步
- `useEmbeddingIndex` — 嵌入索引
- `useZoteroContext` — 追踪选中项、集合、标签
- `useToggleSidebar` — 侧边栏可见性
- `useHttpEndpoints` — 本地 HTTP 端点
- `useMcpServer` — MCP Server
- `useThreadProtocolHandler` — 深度链接
- 等 15+ 个 hooks

**UMD Bundle 导出**：webpack 打包为 UMD 格式，全局变量 `BeaverReact` 导出：
- `renderGlobalInitializer(el)`
- `renderAiSidebar(el, location)`
- `renderWindowSidebar(el)`
- `renderFloatingPopup(el)`
- `renderPreferencesWindow(el, tab)`
- `unmountFromElement(el)`

---

## 二、Leadero 当前 UI 架构

### 2.1 现状

Leadero 目前使用 **XUL Window + 内嵌 HTML** 的方式：

```
┌─────────────────────────────────────────────────┐
│ Zotero Main Window                               │
│                                                  │
│  ┌──────────────┐                                │
│  │ Item Pane     │  ← registerItemPaneSection()  │
│  │ Section       │    简单 HTML 按钮              │
│  └──────────────┘                                │
│                                                  │
│  ┌──────────────┐                                │
│  │ Context Pane  │  ← registerContextPane()      │
│  │               │    简单 HTML 按钮              │
│  └──────────────┘                                │
│                                                  │
│  ┌──────────────┐                                │
│  │ Toolbar Btn   │  ← 打开独立聊天窗口            │
│  └──────────────┘                                │
└─────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────┐
│ Chat Window (独立 XUL Window)                    │
│  chatWindow.xhtml → chatWindow.html              │
│  ┌──────────────────────────────────────┐        │
│  │ ChatWindow (TypeScript class)         │        │
│  │  - VirtualList 消息列表               │        │
│  │  - InputController 输入               │        │
│  │  - SidebarController 会话历史         │        │
│  │  - MessageRenderer 消息渲染           │        │
│  │  - AgentExecutor Agent 执行           │        │
│  └──────────────────────────────────────┘        │
└─────────────────────────────────────────────────┘
```

### 2.2 核心差异

| 维度 | Beaver | Leadero |
|------|--------|---------|
| UI 框架 | **React SPA** (全 React) | **混合** (XUL + 少量 React) |
| 侧边栏 | 嵌入 Zotero 面板的 React 组件 | 独立 XUL Window |
| 侧边栏位置 | Item Pane / Context Pane 内 | 独立窗口 |
| 设置页 | 独立 XUL Window + React | Zotero 内置 preferences.xhtml |
| 浮动通知 | 独立 React root | 无 |
| 共享状态 | Jotai store 全局共享 | 分散在各类中 |

---

## 三、Leadero 需要添加/优化的功能清单

### 3.1 🔴 架构级（高优先级）

#### A. React 侧边栏嵌入 Zotero 面板
**现状**：Leadero 的聊天功能只能通过独立窗口访问，需要额外点击工具栏按钮。
**Beaver 做法**：直接在 Item Pane 和 Context Pane 嵌入 React 侧边栏，用户无需离开当前视图。
**优化方案**：
- 在 `react/index.tsx` 中导出 `renderLibrarySidebar(el)` 和 `renderReaderSidebar(el)`
- 在 `registerItemPaneSection` 和 `registerContextPane` 中创建 React 挂载点
- 使用 Jotai store 共享状态，确保侧边栏和独立窗口状态同步

#### B. 统一 React 入口与 UMD 导出
**现状**：React 打包为 `reactBundle.js`，但只导出有限的渲染函数。
**优化方案**：
- 统一导出：`renderGlobalInitializer`, `renderLibrarySidebar`, `renderReaderSidebar`, `renderFloatingPopup`, `renderPreferencesWindow`, `renderChatWindow`
- 所有渲染函数共享同一个 Jotai store

#### C. 全局上下文初始化器
**现状**：各模块独立初始化，没有统一的全局状态管理。
**Beaver 做法**：`GlobalContextInitializer` 组件运行所有全局 hooks。
**优化方案**：
- 创建 `GlobalContextInitializer` 组件
- 迁移 hooks.ts 中的初始化逻辑到 React hooks
- 包括：MCP Client、Cron Scheduler、Sync Monitor、Reader State 等

#### D. 浮动通知系统
**现状**：只有 `ToastManager`（XUL 原生通知）。
**Beaver 做法**：`FloatingPopupRoot` 渲染在窗口右下角，支持富通知。
**优化方案**：
- 创建 `FloatingPopupRoot` React 组件
- 替代/增强现有 ToastManager
- 支持进度条、嵌入索引状态、Agent 执行进度等

### 3.2 🟡 功能级（中优先级）

#### E. Thread 系统（对话线程管理）
**现状**：`ChatHistoryStore` 存储会话历史，但没有线程概念。
**Beaver 做法**：完整的 Thread 系统，支持创建、切换、命名、删除线程。
**优化方案**：
- 在 `ChatHistoryStore` 基础上添加 Thread 概念
- `ThreadListView` 组件展示历史线程
- 支持线程命名（AI 自动生成）
- 支持线程搜索

#### F. 设置页面现代化
**现状**：使用 Zotero 原生 `preferences.xhtml`，功能有限。
**Beaver 做法**：独立 Preferences Window，7 个 tab，全部 React 实现。
**优化方案**：
- 创建 `PreferencesWindow` React 组件
- 迁移现有偏好设置到 React
- 添加新 tab：API Keys 管理、技能管理、Agent 行为配置
- 支持从侧边栏直接打开

#### G. 拖放支持
**现状**：无拖放功能。
**Beaver 做法**：`DragDropWrapper` 支持拖放 Zotero 条目到聊天。
**优化方案**：
- 创建 `DragDropWrapper` 组件
- 支持拖放条目、PDF、笔记到聊天输入框
- 自动添加为上下文

#### H. 源引用系统
**现状**：消息中引用文献时没有可点击的源链接。
**Beaver 做法**：`CitedSourcesList`、`ZoteroCitation` 组件，支持点击跳转。
**优化方案**：
- 解析 AI 回复中的文献引用
- 渲染为可点击的源卡片
- 点击跳转到 Zotero 中的对应条目

#### I. Agent Actions 审批工作流
**现状**：`PermissionManager` 控制权限，但 UI 简单（approve/reject 按钮）。
**Beaver 做法**：完整的 deferred approval 工作流，支持预览变更、用户附加指令。
**优化方案**：
- 增强 `ApprovalCard` 组件
- 支持 before/after 预览
- 支持用户附加修改指令
- 支持 "always apply" / "always ask" 偏好

### 3.3 🟢 体验级（低优先级）

#### J. 文本选择操作
**现状**：Reader 中有 "发送选中文本" 功能，但体验粗糙。
**Beaver 做法**：选中文本后浮动 "Explain / Ask" 按钮。
**优化方案**：
- 监听 Reader 文本选择事件
- 显示浮动操作按钮
- 一键发送到聊天

#### K. 首次使用引导
**现状**：无引导流程。
**Beaver 做法**：`OnboardingRouter` 多步引导。
**优化方案**：
- API Key 配置引导
- 技能系统介绍
- 示例提示词展示

#### L. 嵌入索引进度展示
**现状**：`EmbeddingStore` 后台运行，无 UI 反馈。
**Beaver 做法**：`EmbeddingIndexProgress` 浮动进度条。
**优化方案**：
- 在 Header 显示索引状态图标
- 浮动进度条展示索引进度
- 完成后显示通知

#### M. 预览系统
**现状**：消息中的文献引用无预览。
**Beaver 做法**：`PreviewContainer` 悬浮预览条目详情。
**优化方案**：
- 悬停文献引用时显示预览卡片
- 展示标题、作者、摘要、PDF 状态
- 支持点击跳转

---

## 四、架构优化路线图

### Phase 1: React 侧边栏嵌入（核心架构改造）
```
1. 重构 react/index.tsx，导出多视图渲染函数
2. 创建 GlobalContextInitializer
3. 创建 LibrarySidebar / ReaderSidebar 组件
4. 修改 modules/ui.ts 挂载 React 侧边栏
5. 共享 Jotai store 状态
```

### Phase 2: UI 组件增强
```
1. 创建 FloatingPopupRoot
2. 增强 Header 组件
3. 添加 DragDropWrapper
4. 创建源引用系统
```

### Phase 3: Thread 系统与设置
```
1. Thread 管理（创建/切换/命名/搜索）
2. PreferencesWindow React 化
3. Agent Actions 审批增强
```

### Phase 4: 体验打磨
```
1. 文本选择浮动操作
2. 首次使用引导
3. 嵌入索引进度
4. 预览系统
```
