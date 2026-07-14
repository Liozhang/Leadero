# 子 agent 目的显示与轨迹回看 — 设计文档

> 日期:2026-07-14
> 状态:已设计,待实现(经 ui-ux-pro-max 审核,整合审核意见)
> 方案:A(事后查看完整轨迹)

## 背景与问题

Leadero 的主 agent 可通过 `agent` 工具派发子 agent 处理独立子任务(`src/core/tool/builtin/definitions/agent.ts`)。该工具入参含 `description` 字段,其定义明确写着 *"Short human-readable summary of the subtask (shown in task UI)"* —— 设计意图就是给 UI 显示用。

但当前 UI 完全没有消费这个字段:

- 主 agent 调用 `agent` 工具时,前端把它当**普通工具**处理(`src/react/hooks/useProgressEvents.ts:122-149`),塞进 `progressStepsAtom` 一条 `{type:'tool', name:'agent', args:{description, prompt, ...}}`。
- 渲染靠 `LiveToolCard`(`src/react/components/Agent/LiveProgress.tsx:69-121`):**收起状态只显示工具名**。而 `getToolInfo('agent')` 在 `ToolIconMap.tsx` 中既无本地化 label(label 直接用工具名 `'agent'`,中文用户看到裸英文 id)也无专属图标(`detectCategory('agent')` 无匹配 → fallback `read` → `FileTextIcon`,语义错误)。
- 结果:用户在对话窗只看到一个光秃秃的 "agent" 词加文件图标加 spinner,**完全不知道这个子 agent 要干什么**。展开后 `ArgumentDisplay` 才把 `description`/`prompt` 当普通参数行平铺。
- 此外,子 agent 内部的工具调用轨迹也完全不可见:`AgentOrchestrator.runSubAgent` 只取 `output.content`,丢弃了 `output.actions`/`output.thinkingSteps`(`src/core/agent/AgentOrchestrator.ts:174`);子 agent 是临时会话(`agentEngineFactory.destroy(childSessionId)`),不持久化逐条消息,轨迹丢弃后无法找回。

## 目标

1. **收起状态显示目的**:子 agent 调用运行中和完成后,工具卡片头部都显示 `description`(一句话目的),无需展开即可见。
2. **展开回看子 agent 轨迹**:完成后展开 agent 工具卡片,可查看子 agent 内部的完整工具调用时间线 + 子 agent 最终返回文本。
3. **历史消息可回看**:重开对话后,已完成消息里的 agent 工具卡片仍能展开看子轨迹(持久化)。
4. **不污染主 agent LLM 上下文**:子轨迹仅 UI 可见,主 agent LLM 仍只看到子 agent 的文本返回。
5. **agent 工具具备本地化 label 与语义图标**:不再裸显示 `'agent'` + 文件图标。

## 非目标(范围边界)

- **不做运行中实时透出子 agent 内部工具调用**(方案 B/C 的实时性)。子 agent 是阻塞调用,运行中主对话停在 agent 工具这一步,显示"目的 + spinner"已足够。
- 不改 `agent` 工具的入参 schema(`description`/`prompt` 等不变)。
- 不改子 agent 的并发/取消/失败处理逻辑(仅复用其已有的 `output.actions`)。
- 不新增 bridge handler 或新的事件通道。
- 不为 50 步子时间线引入虚拟列表或分组摘要(过度工程;先用 max-height 滚动,实测密度过高再考虑)。

## 现状分析(关键发现)

### 数据流:主 agent → 前端
```
主 agent LLM 决定调 agent 工具
  → AgentEngine 执行工具(executeAgentTool 返回 ToolExecutionResult)
  → 工具结果记为 AgentAction,累积进 actions[]
  → engine.execute 返回 { content, actions, thinkingSteps, ... }
  → sendMessage.ts:430 buildTimeline(result.actions, result.thinkingSteps) → timeline
  → sendMessage.ts:431-439 timeline → progressSteps(ProgressStep[])
  → sendMessage.ts:440-452 存进 message metadata { timeline, progressSteps }(持久化到 ChatHistoryStore)
  → 前端 LiveProgress 渲染
```

### 已有的 UI-only meta 透传通道(`_preState`)
`ToolExecutionResult._preState`(`src/types/tool.ts:63-64`,注释 *"not sent to AI context"*)已经走通完整链路:
```
ToolExecutionResult._preState
  → r._preState           (toolManager.executeToolCall 结果,AgentEngine.ts:677 使用)
  → AgentAction._preState (types/agent.ts:112)
  → timeline item._preState (buildTimeline,sendMessage.ts:40 透传)
  → ProgressStep           (progressSteps.map)
  → metadata               (持久化)
```
本设计的 `_subTimeline` 照搬这条通道,每环只是"多复制一个字段",零架构改动。

### 前端渲染单点
实时路径(useProgressEvents → progressStepsAtom)和历史路径(`ModelResponse.tsx:87,100-104` 经 `normalizeSteps(metadata)` → `<LiveProgress>`)都汇聚到同一个 `LiveProgress` 组件。改 `LiveProgress.tsx` 一处全覆盖。

### 现有可复用 design tokens(`addon/content/chat/react/leadero-tokens.css`)
- `--indent-tool-icon: 28px`(已用于 `.inline-tool-call-body` 图标对齐缩进)
- `--stroke-secondary`(= `--fill-quarternary`,边框色)
- `--timeline-tool-border`(= `--fill-quinary`)、`--timeline-tool-bg`(= `--fill-senary`,工具卡片背景)
- 间距 `--space-0-5` … `--space-8`;字号 `--text-xs`/`--text-2xs`;圆角 `--radius-sm`
- `.inline-tool-call-result` 已有 `max-height:250px; overflow-y:auto` 模式可借鉴

## 设计

### 架构与数据流

```
子 agent 执行 (AgentOrchestrator.runSubAgent)
  ├─ 现状:const result = (output.content ?? '').slice(0, MAX)  ← 丢弃 actions
  └─ 改:保留 output.actions + output.thinkingSteps
       subTimeline = buildTimeline(output.actions ?? [], output.thinkingSteps ?? [])
       放进 DispatchResult.subTimeline

agent 工具返回 (executeAgentTool)
  ├─ data = queueNotice + result.content          ← LLM 只看这个(文本,不变)
  └─ _subTimeline = result.subTimeline            ← UI-only,不进 LLM(照搬 _preState 约定)

主 agent 工具执行链路 (复用 _preState 同款通道)
  ToolExecutionResult._subTimeline
    → r._subTimeline              (toolManager.executeToolCall,照搬 r._preState 映射)
    → AgentAction._subTimeline    (types/agent.ts,新增字段)
    → timeline item._subTimeline  (buildTimeline,sendMessage.ts:40 旁新增透传)
    → ProgressStep.subTimeline    (sendMessage.ts progressSteps.map 新增)
    → metadata.progressSteps      (持久化,自动)
    → normalizeSteps 透传         (ModelResponse.tsx,timeline 与 progressSteps 两路径)

前端 (LiveProgress.tsx 单点 + ToolIconMap.tsx)
  运行中:iteration 事件 → ProgressStep(step.args 含 description,前端 parseArgs 取)
  历史消息:normalizeSteps(metadata) → ProgressStep(subTimeline 透传)
    → LiveToolCard:两行 header(工具名 + 目的);展开渲染嵌套 subTimeline
```

### 前端渲染

#### (a) LiveToolCard header 改两行结构(运行中/完成态共用)

现状:`.inline-tool-call-header` 是单行 flex `[图标] [工具名 flex:1 nowrap ellipsis] [状态] [箭头]`。若把 description 塞进同一 flex 行,会与工具名抢 `flex:1` 且视觉层级坍塌(分不清工具类型与目的)。

改为 header 内部**两行结构**:
- **第一行(工具名行)**:保持原样 — `[图标] [本地化 label] [状态图标] [折叠箭头]`(`flex` row)
- **第二行(description 行)**:`parseArgs(step.args).description`,字号 `--text-2xs`、颜色 `--fill-tertiary`、`padding-left: var(--indent-tool-icon)`(与工具名文字起齐)、单行 `ellipsis`

```
┌─────────────────────────────────────────────┐
│ 🧠 子任务                    ✓        ▾      │  ← 工具名行 (--text-xs, fill-secondary)
│ 检索 2024 年以来关于 X 的文献                │  ← description 行 (--text-2xs, fill-tertiary)
└─────────────────────────────────────────────┘
```

- **运行中分支**(`LiveProgress.tsx:174-187`,`success === undefined`)用**同一个两行结构**,仅状态位换成 spinner。这样运行中→完成时不发生布局重排(避免 CLS)。
- description 缺失(老数据)时回退,不渲染第二行。
- 运行中不显示 subTimeline(子 agent 未完成,方案 A 预期)。

#### (b) LiveToolCard 展开体(`LiveProgress.tsx:105-118`)

- 若 `step.subTimeline` 存在且非空:在 `ArgumentDisplay` **之前**插入嵌套 `<LiveProgress steps={subTimeline} showHeader={false} />`。
- `ArgumentDisplay`(prompt 等参数)与 `ResultDisplay`(子 agent 最终返回)保留,排在 subTimeline 之后。
- 嵌套区样式(见下节"嵌套视觉层级")。
- subTimeline 步数软上限:保留最近 50 步,超出加"... 还有 N 步未显示"。

#### (c) 嵌套视觉层级(design tokens)

- **缩进**:`padding-left: var(--indent-tool-icon)`(复用,子时间线与父卡片 body 左缘对齐)
- **左边框**:`border-left: 2px solid var(--stroke-secondary)`(让嵌套边界可见但不抢眼)
- **背景**:嵌套区**不加独立背景**(父卡片已是 `--timeline-tool-bg`,再套色块会浑浊;用纯左边框 + 缩进,符合学术/纸张感克制风格)
- **圆角**:不加独立圆角(保持纸张感)
- 新增语义 token(tokens 文件 Layer 3,引用现有 primitive,不硬编码值):
  ```css
  --nested-timeline-indent: var(--indent-tool-icon);
  --nested-timeline-border: var(--stroke-secondary);
  --nested-timeline-padding-block: var(--space-1);
  --nested-timeline-max-height: 300px;   /* 限制 50 步不撑爆外层卡片 */
  ```
- 嵌套区 `max-height: var(--nested-timeline-max-height); overflow-y: auto`(借鉴 `.inline-tool-call-result` 的 250px 滚动模式)。

```
┌─ agent 工具卡片 (bg --timeline-tool-bg, border --timeline-tool-border) ─┐
│ 🧠 子任务                                              ✓        ▾    │
│ 检索 2024 年以来关于 X 的文献                                        │
│ ┌─ 展开体 (padding-left --indent-tool-icon) ──────────────────────┐ │
│ │ ┃ 子 agent 工具时间线 (border-left --nested-timeline-border,     │ │
│ │ ┃   max-height --nested-timeline-max-height, overflow auto)      │ │
│ │ ┃  ├ 🔍 检索文献库          ✓                                    │ │
│ │ ┃  ├ 📄 获取条目详情        ✓                                    │ │
│ │ ┃  └ 💡 总结论文            ✓                                    │ │
│ │ ┃ ... 还有 12 步未显示                                            │ │
│ │ ─ ArgumentDisplay (prompt 等参数)                                │ │
│ │ ─ ResultDisplay (子 agent 最终返回)                              │ │
│ └──────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

#### (d) autoExpand 与折叠交互

`LiveToolCard` 现有逻辑:最新完成的工具 `autoExpand=true`(`LiveProgress.tsx:80-81,194`)。若 agent 工具是最新完成工具,会自动展开 → 50 步子卡片瞬间铺开,信息爆炸。

- **agent 工具卡片强制 `autoExpand={false}`**:在 `LiveProgress.tsx:194` 处,对 `step.name === 'agent'`(或 `step.subTimeline` 存在)的卡片跳过 autoExpand。子 agent 完成后用户先看到"目的+✓",需要时手动展开(契合"事后查看"定位)。
- **子时间线内工具卡片默认全收起**:嵌套 `<LiveProgress>` 传新 prop(如 `defaultAutoExpand={false}`),子工具卡片全部收起,用户按需展开单个。
- 交互层级(渐进式披露):**点开 agent 卡片 → 看到 N 个子工具的收起概览(图标+名+状态) → 点开某个子工具看其参数/结果**。三层但每层都轻。

### agent 工具本地化 label 与图标(ToolIconMap.tsx)

`ToolIconMap.tsx` 改动:
1. `TOOL_LABEL_KEYS` 加 `'agent': 'tool-label-subtask'`(中文"子任务"/英文"Subtask"/其他语种同步)。
2. `CATEGORY_ICONS` 加 `agent` category,用 `BrainIcon`(子 agent 派发的"分支思考"语义,优于错误的 `FileTextIcon`)。
3. `detectCategory` 加 `/^agent$/` → `'agent'` 分支,避免 fallback `read`。

### 类型变更(均为新增可选字段)

| 文件 | 接口 | 新增字段 |
|------|------|---------|
| `src/types/tool.ts` | `ToolExecutionResult` | `_subTimeline?: any`(注释:UI-only,不进 AI 上下文,照搬 `_preState`) |
| `src/types/agent.ts` | `AgentAction` | `_subTimeline?: any` |
| `src/types/chat.ts` | `ProgressStep` | `subTimeline?: any[]` |
| `src/core/agent/AgentOrchestrator.ts` | `DispatchResult` | `subTimeline?: any[]` |
| `src/bridge/handlers/sendMessage.ts` | `buildTimeline` timeline item | 透传 `_subTimeline: a._subTimeline`(第 40 行 `_preState` 旁) |
| `src/bridge/handlers/sendMessage.ts` | `progressSteps.map` | `subTimeline: t._subTimeline` |
| `src/react/components/AgentRun/ModelResponse.tsx` | `normalizeSteps` | progressSteps 路径直接有;timeline 路径(第 40-48 行)补 `subTimeline: t._subTimeline` |

### i18n 决策(拆分为两件独立的事)

**决策 A — description 前不加"目的:"固定前缀**:直接显示 LLM 生成的 `description` 文本。理由:`description` 是自然语言完整短句,加前缀啰嗦且占行宽;thinking 步骤也是直接渲染内容不加前缀,保持一致。

**决策 B — agent 工具需补本地化 label(必须)**:agent 工具卡片头部显示的是**工具类型名**(其他工具都已在 `TOOL_LABEL_KEYS` 本地化),agent 工具却裸显示 `'agent'`,违反 CLAUDE.md「不让用户看到裸 id」精神。这不是"加前缀",是"给工具一个和其他工具一样的本地化名"。需同步三层 i18n:
- FTL 三语文件加 `tool-label-subtask` 值
- `i10n.d.ts` 加类型
- Bridge LOCALE_KEYS 加 key
- `TOOL_LABEL_KEYS` 加 `'agent': 'tool-label-subtask'`

> 注:此处新增的固定 UI 文案是工具类型名 label,不是 description 前缀。设计的"免 i18n"结论仅适用于决策 A,不适用于决策 B。

### 错误处理与边界

- **子 agent 失败/取消**:`AgentEngine` 失败路径也返回累积到失败点的 `actions`(`AgentEngine.ts:460-464, 516-519, 532-535` 已确认),故 subTimeline 仍能展示失败前的工具调用;卡片整体显示 failed 样式(`LiveToolCard` 的 `failed` class)。
- **subTimeline 为空**(子 agent 直接回复未调工具):不渲染嵌套区,只显示 description + result。
- **subTimeline 过大**:嵌套区 `max-height` + 滚动;步数软上限 50 + "... 还有 N 步" 提示。
- **老数据兼容**:`description`/`subTimeline` 均为可选,缺失时回退现状(不渲染第二行/嵌套区),不破坏历史消息渲染。
- **LLM 上下文**:`_subTimeline` 走下划线 UI-only 约定,`data` 仍是纯文本 → 主 agent LLM 看不到子轨迹。

## 决策记录

| 决策点 | 选择 | 理由 |
|--------|------|------|
| 运行中是否实时透出子 agent 内部 | 否(方案 A) | 子 agent 阻塞,运行中目的+spinner 足够;实时需打通 task 事件,成本高 |
| description 前是否加"目的:"前缀 | 不加 | 自然语言短句,加前缀啰嗦占行宽;同 thinking 步骤 |
| agent 工具是否补本地化 label | **必须加** | 其他工具都本地化,agent 裸显示违反 i18n 规范;三层同步 |
| agent 工具图标 | `BrainIcon` + `agent` category | 优于语义错误的 `FileTextIcon` fallback |
| 嵌套渲染组件 | 复用 `LiveProgress`(`showHeader=false`) | 最小代码、视觉一致;缩进+左边框区分层级 |
| 收起态 description 布局 | header 两行结构(工具名行 + description 行) | 同行会挤掉工具名且层级坍塌;两行清晰 |
| agent 卡片是否 autoExpand | 否 | 避免最新完成的 agent 卡片自动展开导致 50 步铺开 |
| 子时间线密度控制 | max-height 滚动 + 50 步软上限 | 不引入虚拟列表/分组摘要(过度工程) |

## 验证策略

- 项目**无 vitest 单测**,只有 Mocha 集成(`test/*.spec.js`,主会话跑真实 Zotero,subagent 文件锁跑不了)。
- `npx tsc --noEmit` 类型检查通过。
- 主会话构建后(`npm run rebuild`),在真实 Zotero 触发一个会派发子 agent 的主 agent 任务,观察:
  1. 运行中:agent 工具卡片显示本地化 label("子任务")+ description + spinner(两行结构)。
  2. 完成后:卡片头部仍显示 label + description;展开可见子 agent 工具时间线(默认收起概览)+ 最终返回。
  3. agent 卡片完成后**不自动展开**(需手动点开)。
  4. 重开对话:历史消息的 agent 卡片展开仍可见子轨迹(持久化生效)。
  5. 子 agent 失败场景:卡片显示 failed,展开可见失败前的工具调用。
  6. 50 步场景:嵌套区出现滚动条,不撑爆外层卡片。
- TDD skill 受项目无单测框架约束,以手动验证 + 类型检查为准(见记忆 `leadero-no-vitest`)。

## 改动清单(预估)

**后端(4 文件,各加几行)**
- `src/core/agent/AgentOrchestrator.ts` — 保留 `output.actions`/`thinkingSteps`,buildTimeline 构建 subTimeline,放进 `DispatchResult`
- `src/core/tool/builtin/handlers/agent.ts` — 把 `result.subTimeline` 放进 `ToolExecutionResult._subTimeline`
- `src/types/tool.ts` / `src/types/agent.ts` / `src/types/chat.ts` — 新增可选字段
- `src/bridge/handlers/sendMessage.ts` — `buildTimeline` 与 `progressSteps.map` 透传 `_subTimeline`
- (可能)`src/core/tool/ToolManager.ts` 或 executeToolCall 映射处 — 确认 `_subTimeline` 从 `ToolExecutionResult` 传到 `r`(照搬 `_preState` 映射,writing-plans 阶段确认具体位置)

**前端(2 文件 + CSS + i18n)**
- `src/react/components/Agent/LiveProgress.tsx` — header 两行结构(running + completed);展开体加嵌套 `LiveProgress`;agent 卡片 `autoExpand={false}`;子时间线 `defaultAutoExpand={false}`
- `src/react/components/AgentRun/ToolCallDisplay/ToolIconMap.tsx` — `'agent'` label key + `agent` category(BrainIcon)+ `detectCategory` 分支
- `src/react/components/AgentRun/ModelResponse.tsx` — `normalizeSteps` timeline 路径透传 `subTimeline`
- CSS(`addon/content/chat/react/leadero-agent.css` 的 `.inline-tool-call*`)— header 两行样式、description 行样式、嵌套区样式(用新语义 token)
- design tokens(`addon/content/chat/react/leadero-tokens.css`)— 新增 `--nested-timeline-*` 语义 token
- i18n 三层同步 — FTL 三语加 `tool-label-subtask`、`i10n.d.ts`、Bridge LOCALE_KEYS

## 待 writing-plans 阶段确认的实现细节

- `toolManager.executeToolCall` 如何把 `ToolExecutionResult` 字段映射到返回的 `r`(确认 `_subTimeline` 能否照搬 `_preState` 的映射路径,或在映射处补一行)。
- `ProgressStep` 在 `src/types/chat.ts` 的完整结构(确认加字段位置)。
- 嵌套 `LiveProgress` 的 `defaultAutoExpand` prop 如何最小化注入(避免改动 `LiveProgress` 对外签名过多)。
- `BrainIcon` 是否已在 `utils/icons` 导出(若无可选其他"分支/派发"语义图标)。
- agent 工具 label 文案最终定稿(中文"子任务" vs "派发子 agent"等)。
