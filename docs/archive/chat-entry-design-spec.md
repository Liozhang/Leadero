# Chat 入口设计方案

> 范围：基于 [`chat-entry-purpose-spec.md`](./chat-entry-purpose-spec.md) 锁定的目的分工，给出 5 个待改进项的**具体设计方案**。
> 性质：设计规范，非实现。每项含：现状问题、设计目标、方案草图、技术约束、改动范围。
> 日期：2026-07-31

---

## 设计总原则

两个入口的改进遵循同一句指导：

> **侧边栏的改进是"缩短路径"，独立窗口的改进是"暴露能力"。**

侧边栏已有能力（reader-copilot、选区、标注），缺的是让最高频动作（选中→提问）零摩擦；独立窗口已有能力（242 工具、8 角色、审批护栏），缺的是让用户看得见、够得着。

---

## D1. 侧边栏：选区浮层（缩短最高频路径）

### 现状问题

当前 PDF 选区→提问的路径过长：

```
PDF 选中文字 → 右键标注菜单 → explain/summarize
  → routeToReaderSidebar（建 session + 自动发送）
```

或更糟的复制粘贴路径：

```
PDF 选中 → 复制 → 切到 chat 输入框 → 粘贴/引用 → 打字提问 → 发送
```

**核心痛点**：阅读是线性的，"选中→提问"这个最高频动作不该需要 3+ 步、不该离开 PDF 视野。

### 设计目标

让"选中→提问"成为**一个连续动作**：选完文字，浮层就地出现，一点即送。

### 方案草图

```
PDF 阅读区
┌──────────────────────────────────────┐
│  ...论文正文...                       │
│                                      │
│  ┌─ 选中: "the diversity of gut ──┐  │
│  │  microbiome..."                │  │
│  └────────────────────────────────┘  │
│      ┌──────────────────────────┐    │  ← 选区结束位置浮层
│      │ 💬 问AI  📝 记笔记  🌐 翻译 │    │
│      └──────────────────────────┘    │
│  ...继续正文...                       │
└──────────────────────────────────────┘
        ↓ 点"问AI"
  选区自动作为引用送入右侧 chat →
  用户只需补一句话（或直接发送）
```

### 技术约束与改动

- **已有基础**：`ReaderIntegration.ts:48-114` 已实现标注右键菜单（explain/summarize/find-related）+ `routeToReaderSidebar`。本方案是**把右键菜单升级为选区结束的即时浮层**，复用现有路由逻辑。
- **选区监听**：`useReaderTextSelection.ts` 已能拿到选区文本/page/itemId，把它从"自动塞进输入框"改为"触发浮层显示"。
- **浮层位置**：定位到选区结束坐标（reader 暴露 selection rect 的话直接用，否则定位到选区文字末尾）。
- **三个动作复用现有链路**：问AI→`routeToReaderSidebar('ask')`、记笔记→带选区跳笔记编辑、翻译→`routeToReaderSidebar` 触发 `translate-text`。
- **不在本次做**：浮层内联编辑（保持"点一下就送"的极简，编辑留给 chat 输入框）。

### 改动范围

- `src/ui/ReaderIntegration.ts`（浮层注入逻辑，或新增 selection float 组件）
- `src/react/hooks/useReaderTextSelection.ts`（触发浮层而非直接塞输入框）
- 新增选区浮层 React 组件

---

## D2. 侧边栏：笔记就地沉淀（修复 saveAsNote） [已实现]

### 现状问题

`chat-entry-purpose-spec.md §7` 曾记录：saveAsNote 三套实现，**全部不传 parentId**，笔记存成文库顶层孤儿，与当前文献脱钩。当前已修复：`useSessionManager.ts:808` 的 `handleSaveAsNote` 已从会话 context 取 `itemId` 作为 `parentId` 传入 bridge。

### 设计目标

"存为笔记"必须挂到当前文献下，让阅读产出可检索、可回溯。

### 方案

**统一到单一链路 + 传 parentId**：

```
MessageList → onAction('saveAsNote')
  → ChatPane.handleSaveAsNote(messageId)
     → 取 session.context.itemId（侧边栏有，独立窗口无）
     → sendToBackend('saveAsNote', { messageId, parentId })
        → sharedActions.handleSaveAsNote
           → api.zotero.saveNote(content, parentId)  ← 挂到文献
           → 写系统消息确认
```

### 技术约束

- **侧边栏能取 itemId**：会话 context 在 `loadSessionContext`（`sendMessage.ts:252-265`）已注入 `sessionContext.itemId`。saveAsNote 时从会话 context 取即可。
- **独立窗口无 itemId**：符合定位——独立窗口存成顶层笔记是合理的（它本就不绑文献）。所以 parentId **可选**：侧边栏传、独立窗口不传。
- **删冗余实现**：移除 `useSessionManager.ts:775-791` 的直连链路和 `MessageList.tsx:141` ReviewCard 的假实现（`onSendMessage`），全部走 bridge handler。

### 改动范围

- `src/react/hooks/useSessionManager.ts`（handleSaveAsNote 改走 bridge + 传 parentId）
- `src/react/components/MessageList/MessageList.tsx`（ReviewCard.onSaveAsNote 改真链路）
- `src/bridge/handlers/sharedActions.ts`（saveNote 接收 parentId）

---

## D3. 独立窗口：角色列表（暴露可切换 soul 角色）

### 现状问题

`chat-entry-purpose-spec.md §6.1` 已记录：peer-reviewer / writing-coach / rebuttal-strategist / translation-bridge / lab-senior / devils-advocate / design-advisor / datasource-manager / interrogator **无自动路由，用户无法发现**。这 9 个 soul 各自绑定专门工具集，是独立窗口能力的核心入口，但当前 UI 完全不暴露。侧边栏默认锁定 reader-copilot（唯一带自动路由的 soul）。

### 设计目标

让角色成为"能力的可见入口"——用户点一个角色，即知 agent 会用什么视角/工具工作。

### 方案草图

```
独立窗口
┌─────────┬─────────────────────────────────┐
│ 角色列表 │         任务对话区               │
│         │                                 │
│ 📚 文库管家│  （当前角色：⚖️ 审稿人）        │
│ 🔬 综合分析│                                 │
│ ⚖️ 审稿人 │  用户: 评估这篇的方法学严谨性     │ ← 角色决定 agent 视角
│ 📝 写作教练│                                 │
│ 💬 返修策略│  🤖 [Soundness] 实验组对照设计... │
│ 🌐 翻译桥  │     [Originality] ...            │
│ 🧪 实验师兄│     [Clarity] ...                │
│ 😈 魔鬼代言│                                 │
│ 📐 设计顾问│                                 │
│ 🔍 严格审问│                                 │
│ ─────── │                                 │
│ 🗄 数据管理│                                 │
│ 🤖 默认   │                                 │
├─────────┴─────────────────────────────────┤
│  ▌输入  /命令  @文献              [发送]   │
└───────────────────────────────────────────┘
```

### 技术约束

- **角色数据源**：`soulsAtom`（`src/react/atoms/sidebar.ts`）已持有所有 agent，`SessionPane` 的 soul selector 已能渲染。独立窗口需复用这个数据，但**组织方式不同**——不是"agent 下拉"，而是"角色列表常驻左栏"。
- **ChatPane 共用问题**：当前 `ChatPane` 同时服务侧边栏和独立窗口。角色列表只该在 `isWindow=true` 时出现。方案：在 `ChatPane` 内按 `isWindow` 条件渲染左栏，或抽出 `WindowChatPane` 子组件。
- **切换角色**：复用现有 `handleAgentSelect`（`useSessionActions.ts`），它已能切 `activeSoulId` 并同步 bridge。
- **角色标签**：`soulTags.ts` 已有中英标签（如 reader-copilot → "阅读·标注·PDF"），直接复用。

### 改动范围

- `src/react/components/Sidebar/ChatPane.tsx`（isWindow 分叉 + 角色列表区）
- 复用 `soulsAtom` / `soulTags` / `handleAgentSelect`

---

## D4. 独立窗口：操作面板（让写操作审批可视化）

### 现状问题

- 审批卡片（ApprovalCard）散落在消息流里，滚走就看不见。
- `argsSummary` 只是一行文字摘要，**datasource-manager 的 dry-run diff 无处展示**。
- organization-master 的 merge/delete 操作没有"改了什么"的可视化。

### 设计目标

把所有"待确认/进行中的写操作"集中到右侧面板，每项可展开 diff。

### 方案草图

```
任务对话区                    操作面板（右侧）
┌──────────────────┐    ┌─────────────────────┐
│ 用户: 查重并合并  │    │ ⏳ 待确认 (2)        │
│      重复文献    │    │ ┌─────────────────┐ │
│                  │    │ │ merge 5 条重复   │ │
│ 🤖 发现 5 组...  │    │ │ [展开 diff ▼]   │ │
│                  │    │ │  Smith2023      │ │
│                  │    │ │  ├ title 匹配98%│ │
│                  │    │ │  └ 合并到 →     │ │
│                  │    │ │     Lee2023     │ │
│                  │    │ │ [批准] [拒绝]   │ │
│                  │    │ └─────────────────┘ │
│                  │    │ ┌─────────────────┐ │
│                  │    │ │ create-note     │ │
│                  │    │ │ [批准] [拒绝]   │ │
│                  │    │ └─────────────────┘ │
│                  │    │                     │
│                  │    │ 📊 本轮统计          │
│                  │    │ 改动: 23 条目        │
│                  │    │ 笔记: 4 篇           │
└──────────────────┘    └─────────────────────┘
```

### 技术约束

- **审批数据源**：`approvalStateAtom`（`src/react/atoms/agent.ts`）已持有当前审批。问题是它只存**单个** active 审批，不支持队列。需扩展为审批队列（或操作面板自行累积）。
- **ApprovalCard 已存在**：从 `MessageList.overlay-zone` 移到右侧面板，复用组件本身。
- **dry-run diff**：当前 ApprovalCard 只有 `argsSummary`。datasource-manager 的 dry-run 结果需通过新的事件（如 `dry_run_result`）或扩展 approval payload 传递。这涉及后端配合。
- **本轮统计**：需要 agent 工具调用后发出"变更计数"事件，或前端从 tool call 结果聚合。属增量功能。

### 改动范围

- 新增操作面板组件（右侧栏，isWindow 专属）
- `src/react/atoms/agent.ts`（approvalState 扩展为队列，或新增 operationQueueAtom）
- `src/react/components/Cards/ApprovalCard.tsx`（增加 diff 展示能力）
- 后端配合：dry-run 结果透传（需评估工作量）

---

## D5. 独立窗口：后台任务视图（让 tracking/cron/feeds 可见）

### 现状问题

`tracking.ts`(5工具) / `feeds.ts`(7工具) / `cron.ts`(5工具) 是"后台运行"能力，但独立窗口**完全没有 UI 入口**。用户无法看见：定时任务跑了没、RSS 有没有新文献、监控的条目变了没。

### 设计目标

让后台任务的状态可被一眼瞥见，无需进入消息流查询。

### 方案草图

```
操作面板下方 / 角色列表底部
┌─────────────────────┐
│ 🔄 运行中任务 (3)    │
│ ┌─────────────────┐ │
│ │ ⏰ 每日文献追踪   │ │  ← cron 任务
│ │   上次: 2h前 ✓   │ │
│ ├─────────────────┤ │
│ │ 📡 Nature RSS    │ │  ← feed
│ │   新: 12 篇      │ │
│ ├─────────────────┤ │
│ │ 👁 Smith2023 变更 │ │  ← tracking
│ │   有更新 ●       │ │
│ └─────────────────┘ │
└─────────────────────┘
```

### 技术约束

- **数据源已存在**：`TaskListPanel`（`src/react/components/Agent/TaskListPanel.tsx`）已能拉 `api.tasks.list()` 并订阅 `tasks_update`。cron/tracking 的状态后端已有。
- **RSS/tracking 状态**：需确认后端是否有"feed 新条目计数""tracked item 未读变更"的查询接口。若无，属增量后端工作。
- **位置**：挂在操作面板底部（D4）或角色列表底部，不单独占栏。

### 改动范围

- 扩展操作面板（D4 的延伸），新增后台任务区
- 复用 `TaskListPanel` 的数据订阅模式
- 后端：feed/tracking 状态查询接口（需评估）

---

## 实施优先级与依赖

| 项                     | 优先级 | 依赖              | 理由                                             |
| ---------------------- | ------ | ----------------- | ------------------------------------------------ |
| **D2 saveAsNote 修复** | P0     | 无                | 纯 bug 修复，改动小、风险低、收益确定            |
| **D1 选区浮层**        | P0     | 无                | 服务侧边栏最高频动作，复用现有 ReaderIntegration |
| **D3 角色列表**        | P1     | ChatPane 分叉     | 暴露 8 个隐藏角色，前端为主                      |
| **D4 操作面板**        | P1     | approval 队列扩展 | 集中审批，前端为主；dry-run diff 需后端配合      |
| **D5 后台任务视图**    | P2     | D4（同面板）      | 依赖后端状态查询接口                             |

### 建议实施顺序

1. **先 D2**：纯修复，立即可做，解决"笔记成孤儿"。
2. **再 D1**：侧边栏最高价值改进，复用现有右键菜单逻辑。
3. **D3 + D4 并行**：都涉及 ChatPane 独立窗口分叉，可一起规划。
4. **最后 D5**：依赖后端接口，且与 D4 同面板，等 D4 落地后扩展。

---

## 不在本次设计范围

以下已在其他文档覆盖或属独立议题，不在本文展开：

- **Hub 工作台**：见 [`hub-design-spec.md`](./hub-design-spec.md)。本文的"独立窗口"指 `leadero:chat` 独立窗口，非 Hub。
- **视觉层细节**（间距/字号/点击区）：见 [`chat-visual-audit.md`](./chat-visual-audit.md)。
- **数据流 bug**（会话 context 丢失、LIMIT 50 等）：见 [`chat-improvement-plan.md`](./chat-improvement-plan.md)。
- **目的分工本身**：见 [`chat-entry-purpose-spec.md`](./chat-entry-purpose-spec.md)，本文是其设计延伸。
