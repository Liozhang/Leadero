# 讨论室 × 工作区融合实施计划（2026-08-21）

> 前置：`docs/discussion-workspace-fusion-research-2026-08-21.md`（研究文档）。用户已认同方案 D（分阶段统一对话工作台），本文档将路线落到可执行粒度。
> 性质：实施计划。
>
> **进度**：Stage 1 已实施（4 commits，2026-08-21）；**Stage 2 已实施**（4 commits，同日：T2.1 hub.open 桥+seed 通道 / T2.3 chat.open 复用路径修复+单独继续 / T2.2 /discuss 升级命令 / T2.4 看板舞台）。两项补裁：T2.3 种子自动发送、T2.2 立即开局（AskUserQuestion）。T2.2 议题组装为确定性方案（无 LLM 前置提炼，RPC 秒回；LLM 提炼留作后续增强）。Stage 3 未启动，等触发条件。

---

## 0. 已锁定裁决（2026-08-21 用户认同）

| # | 裁决项 | 结论 |
|---|---|---|
| 1 | 总路线 | 方案 D：Stage 1 修身份+互联 → Stage 2 双向升级流 → Stage 3 条件触发的物理合体 |
| 2 | 终局方向 | 统一对话工作台：工作区看板价值嫁接给对话面，「工作区」导航项最终退役 |
| 3 | 工作区持久化矛盾 | **承认持久化**：workspace 会话是真实会话，出现在 Chat 历史列表中是特性而非缺陷（与终局「会话类型是会话属性」一致）；只修注释，不加内存旁路 |
| 4 | Home 入口 | 讨论室为 primary 入口 |
| 5 | Stage 2.3 看板默认态 | 议程优先，看板可选 |
| 6 | T1.3 锚定交互（2026-08-21 AskUserQuestion 补裁） | **自动识别 + 手动兜底**：hero 挂载时自动检测主窗口单选文献并显示锚定 chip；未选中时保留手动按钮（复用 setup 向导的 searchLibrary 搜索选择） |

---

## 1. 技术前提验证（2026-08-21 五路实证）

计划动笔前对五个关键技术前提做了代码级验证，两个修正了研究文档的假设：

| # | 问题 | 结论 | 对计划的影响 |
|---|---|---|---|
| Q1 | workspace 会话会出现在 Chat 窗口历史列表吗 | **会**。`SessionRepo.listSessionsPaged` 无任何 context/origin 过滤（`SessionRepo.ts:127-153`，仅可选 soulId WHERE）；`context` 列是 `ChatSessionContext` JSON，无 location/origin 字段 | 裁决 3 成立且零代码成本；空会话不落库（无消息不 persist），语义已合理 |
| Q2 | chat.open 能力边界 | 仅 `soulId` + `initialPrompt`（自动发送触发 AI 回复，非草稿）；底层 `openChat` 还支持 `sessionId`/`context` 但未暴露。**Gotcha：窗口已开时新 soulId/initialPrompt 被丢弃**（`ChatWindowManager.ts:103-114`） | T2.3 需扩展 chat.open 透传 context + 修丢弃 gotcha |
| Q3 | Hub iframe 能取当前选中条目吗 | **不能**。Hub 分发表仅路由 3 个 zotero.* 方法（`HubWindowBridge.ts:1257-1259`）；但 `zotero.getSelectedItems` 已存在于 chat 桥（`methodHandlers.ts:144-149`），返回 `{id,title,data}` | T1.3 只需在 Hub 分发表加一个 case，一行级改动 |
| Q4 | 讨论回合的 iteration 事件到 Hub iframe 吗 | **不能，且不是订阅问题**。进度事件走 `sendMessage` ctx 的 `onIteration` 回调（`sendMessage.ts:159-166`）而非总线；`DiscussionOrchestrator.runTurnLocked` 的 `engine.execute` **不传 onIteration**（`Orchestrator.ts:572-596` 仅 onToolApproval） | **修正研究文档假设**：T2.4 需先在 orchestrator 补回调、经 DISCUSSION_EVENTS 转发，前端才能消费 |
| Q5 | 能跨窗口打开/聚焦 Hub 吗 | 构建块齐全：`hubWindowManager.openHub()`（焦点保护，`HubWindowManager.ts:14-51`）+ `setActiveTab(tab, openPalette?, section?)` 带就绪重试（`HubWindowBridge.ts:242-260`）；ShortcutManager 已有 `openHub().then(setActiveTab('search'))` 先例（`ShortcutManager.ts:616-618`）。缺的只是通用桥方法（`config.openPreferences` 是最近原型，`methodHandlers.ts:104-107`） | T2.1 加一个 `hub.open` 方法即通 |

---

## 2. Stage 1 — 身份修缮与互联（1 会话，4 个原子 commit）

### T1.1 补 discuss 折叠侧栏 tooltip

- `HubShellV2.tsx:34-42` `FUNC_DESC_KEY` 增加 `discuss: "ux3-misc-tab-desc-discuss"`（该表现有 workspace 无 discuss，是一致性缺口）
- 三语 `addon.ftl` 增加 `ux3-misc-tab-desc-discuss`（建议文案：en "Structured multi-role debate on a paper or topic" / zh-CN「围绕论文或主题的多角色结构化讨论」）
- 验收：折叠侧栏 hover 讨论室项显示描述，与其余 8 项行为一致

### T1.2 工作区持久化语义对齐（裁决 3 落地）

- 修 `Workspace.tsx:1-15` 与 `hubTypes.ts` 头注释：删「不持久化对话历史（仅内存）」，改述为「会话按需落库并出现在 Chat 历史中——对话跨窗口连续是特性；空会话不落库」
- 不改任何行为代码；origin/context 标记**不做**（留 Stage 3 会话类型化时统一立法，避免二次返工）
- 验收：注释与现实一致；workspace 发一条消息后 Chat 窗口历史可见该会话（Q1 已证实无过滤）

### T1.3 quickStart 论文锚定接线（裁决 6：自动 + 手动兜底）

- `HubWindowBridge` 分发表增加 `case "zotero.getSelectedItems"`（镜像现有三个 zotero.* case 的实现模式 `:1776-1787`，底层走已存在的 `api.zotero.getSelectedItems`）
- `DiscussPane.tsx` QuickStartHero（`:45`）：
  - **自动**：挂载时取选中条目，若为单选且是文献型 itemType（排除 attachment/note）→ 显示锚定 chip（标题 + 可移除 ×）
  - **手动兜底**：未锚定时提供「锚定文献」按钮，点击展开搜索选择（复用 setup 向导的 `zotero.searchLibrary` 防抖搜索模式）
- quickStart 调用（`DiscussPane.tsx:278-291`）带 `topicItemId`——后端已全程支持（`types/discussion.ts:68`，Orchestrator 用它设 AgentExecutionLoop 的 itemId 工具上下文）
- locale：锚定 chip / 手动按钮 / 搜索相关 key ×3 语
- 验收：主窗口选中一篇文献 → hero 自动显示锚定；未选中 → 手动搜索锚定；开局后回合带 item 上下文（工具可引用该论文）

### T1.4 Home 讨论入口卡

- `HomePane.tsx`：复用现有 focus rows 的 `onSwitchFunc` 模式（已有 following/research/brain 先例）加「开启一场讨论」入口 → `onSwitchFunc("discuss")`
- 排版遵循 HomePane 现有卡片语言，不引入新范式；§22 合规（无页头、Home 为唯一有 h1 先例的落地页维持现状）
- locale key ×3 语
- 验收：Home 一键进讨论室

**Stage 1 提交策略**：T1.1–T1.4 各一个原子 commit；i18n 变更走 locale regen 流程（`locale-keys.generated.ts` 同步）；完成后跑全量验证协议（§5）。

---

## 3. Stage 2 — 双向升级流（3 会话）

### T2.1 通用 `hub.open` 桥方法（前置基础设施，~0.5 会话内完成）

- `methodHandlers.ts` 增加 `"hub.open": { tab?, section?, openPalette? }`：`hubWindowManager.openHub().then(() => hubWindowManager.getBridge()?.setActiveTab(tab, openPalette, section))`——逐字镜像 `config.openPreferences`（`:104-107`）模式，全部构建块已存在（Q5）
- 验收：从 Chat 窗口调用可打开/聚焦 Hub 并落到指定 tab

### T2.2 chat → discussion 升级流（1 会话）

- 入口：ChatPane 消息溢出菜单 + SlashMenu 命令「变成一场讨论」（两入口共用一个 action）
- 新 RPC `discussion.createFromChat { chatSessionId }`：
  - 取聊天记录（SessionRepo/MessageRepo 已有查询）
  - 复用 `facilitatorOneShot`（`Orchestrator.ts:632`）+ 新 locale prompt（`discussion-from-chat-prompt`）提炼议题；锚定条目取自聊天会话 `context.itemId`（若存在）
  - `createSession(topicText, topicItemId)` → 复用 `finishQuickStart` 召集管道 → `routeNextTurn` 开第一轮
- 跨窗口跳转：调 T2.1 的 `hub.open { tab: "discuss" }` + 打开指定会话。深链种子：`hub.setActiveTab` payload 扩展可选 `discussSessionId`（`HubRoot.tsx:107-123` 消费；`handleSwitchFunc(next, seed)` 的 seed 参数已有 research 先例 `HubRoot.tsx` — 扩展到 discuss）
- 验收：1:1 聊天中一键 → Hub 打开讨论室、议题来自聊天、自动召集开局
- 测试：议题提炼纯函数（prompt 输出解析）进 `discussion-pure.spec.ts` 模式

### T2.3 discussion → chat 单独继续（与 T2.1 同会话）

- 入口：`DiscussionPanel` 参与者行 hover 动作「与 TA 单独继续」
- 种子组装：纪要 + 最近 transcript 摘要 → `initialPrompt`（或 `context` 透传，见下）+ `soulId`
- `chat.open` 扩展（Q2 结论落地）：
  - payload 透传 `context`（底层 `openChat` 已支持，`types/chat.ts:284-296`，只是未暴露）
  - 修已开窗丢弃 gotcha：窗口已开时若带新 soulId/initialPrompt，应切新会话而非静默丢弃（`ChatWindowManager.ts:103-114` 语义修正）
- 验收：讨论中/结束后点参与者 → Chat 窗口以该 soul 开场、首条消息含讨论种子上下文

### T2.4 讨论室看板舞台（1 会话，Q4 修正版方案）

分四步，顺序不可倒置：

1. **Orchestrator 补回调**：`runTurnLocked`（`Orchestrator.ts:572-596`）的 `engine.execute` 增加 `onIteration` 回调，将 iteration 信息以新事件 `DISCUSSION_EVENTS.TURN_PROGRESS`（带 sessionId/turnIndex/info）经 `agentEvents.emit` 发出
2. **桥转发免费获得**：`subscribeDiscussionEventsToBridge`（`HubDiscussionHandler.ts:297-323`）按 `DISCUSSION_EVENTS` 枚举转发，新事件加入枚举即通
3. **前端消费**：DiscussPane 订阅 `turn_progress` → 复用 `mapToolToFocus(tool.name, tool.result)`（`dashboardAtom.ts:50-131`）→ 讨论作用域的 focus 状态
4. **右栏舞台切换**：320px 控制列加视图切换（议程 | 看板，**默认议程**——裁决 5）；看板视图复用 `DashboardPanel`（需处理 `forceExpanded` prop 语义——Workspace 传 true，讨论场景传 false 或包装）；§22.3 单滚动容器合规对齐现有 DiscussionPanel 的滚动处理

- 验收：soul 回合中调 search/graph/summarize 工具时看板点亮对应可视化；切回议程再切回不丢看板状态；自动流动 12 回合连跑时看板无渲染抖动
- 明确不做：讨论流不打字机流式（既有裁决，整消息替换维持）

**Stage 2 顺序依赖**：T2.1 → T2.2；T2.3 依赖 T2.1 的 chat.open 扩展部分（可同 commit 批）；T2.4 独立，可与 T2.2 并行排期。

---

## 4. Stage 3 — 物理合体（3-5 会话，触发后启动并出细化计划）

**触发条件（满足其二启动）**：a) 用户实际混淆两 tab；b) Stage 2 升级流使用率高；c) 工作区无差异化路线；d) 导航臃颈成显性痛点。

工作包分解（启动时再细化为独立计划文档）：

| # | 工作包 | 内容 |
|---|---|---|
| W1 | 会话类型化 | ChatSession 增加 session type 维度（chat/discussion 视图投影），workspace 起源标记在此统一立法 |
| W2 | 单页双模式 shell | 「对话」单页，模式 = 会话类型的视图投影；升级流降为页内切换 |
| W3 | 右栏舞台插件化 | dashboardFocusAtom ↔ 议程面板统一为可插拔舞台注册表 |
| W4 | 导航 9→8 | 工作区退役、图标/文案重定名、FUNC_DESC_KEY 更新、⌘K 命令同步 |
| W5 | keep-alive 语义 | 模式切换不丢聊天草稿（复用 useKeepAlive 模式扩展） |
| W6 | spec 修订 | hub-design-spec §6 IA 更新；component-spec §13.5 页清单补 discuss + §22 复核；locale 收编（防跨文件 duplicate FTL key） |

**减压因素**（研究文档结论维持）：合体发生在 shell 层，orchestrator/store/RPC/chat pipeline 全部原样保留。

---

## 5. 横切验证规程（每个 Stage 收尾必跑）

1. tsc 双树冷检（增量缓存会掩盖错误——已知 gotcha）
2. 六道守卫全绿（z-conventions / 间距契约 / dark tokens 等，改配方三处同 commit）
3. vitest 全量（新纯函数随做随测；discussion-pure.spec.ts 为模式模板）
4. i18n regen（`locale-keys.generated.ts` 同步，三语 key 同 commit）
5. rebuild + 手工冒烟：Stage 1 验 tooltip/锚定/Home 卡；Stage 2 验两条升级流 + 看板点亮
6. 提交纪律：每 task 原子 commit，Stage 边界出验证记录；不与视觉批/其他大改动并行会话

---

## 6. 范围控制（明确不做）

- 不给工作区加写作/编辑器功能（方向 C 已否）
- 不做讨论流式打字机、不做讨论会话 FTS/全局搜索收编（决策 9 维持）
- Stage 1/2 不动导航结构（9 页不变、工作区不退役）
- 不重构 chat.open 全参数面（只加 context 透传 + 修丢弃语义）
- 不给 workspace 会话加 origin 徽标（留 W1 统一立法）

---

## 7. 排期建议

| 阶段 | 会话数 | 建议时机 |
|---|---|---|
| Stage 1 | 1 | 随时可启动（四项互相独立，可拆可合） |
| Stage 2 | 3 | T2.1+T2.3 → T2.2 → T2.4（T2.4 可与前两者并行排期） |
| Stage 3 | 3-5 + 细化计划 | 仅在触发条件满足其二后 |

## 8. 证据锚点索引

见研究文档 §8；本文档新增锚点：会话列表查询 `SessionRepo.ts:127-153`；chat.open 链 `HubWindowBridge.ts:1166-1187` + `ChatWindowManager.ts:79-181`（丢弃 gotcha `:103-114`）；Hub zotero 分发 `HubWindowBridge.ts:1257-1259, 1776-1787`；进度回调链 `sendMessage.ts:159-166`（讨论不传回调 `Orchestrator.ts:572-596`）；openHub/setActiveTab `HubWindowManager.ts:14-51` + `HubWindowBridge.ts:242-260` + 先例 `ShortcutManager.ts:616-618`。
