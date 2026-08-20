# Deep Research 白盒化可行性评估

> **版本**: v1.0  
> **日期**: 2026-08-19  
> **基础文档**: [deep_research_whitebox_report.md](./deep_research_whitebox_report.md)  
> **评估对象**: leadero 当前 deep research 代码架构

---

## 目录

1. [整体判断](#1-整体判断)
2. [四层差距对照表](#2-四层差距对照表)
3. [核心架构决策：自研演进 vs LangGraph 迁移](#3-核心架构决策自研演进-vs-langgraph-迁移)
4. [各层具体落地方案](#4-各层具体落地方案)
5. [必须先确认的三个技术前提](#5-必须先确认的三个技术前提)
6. [Zotero 插件环境特有的约束](#6-zotero-插件环境特有的约束)
7. [容易被低估的 UX 细节](#7-容易被低估的-ux-细节)
8. [数据和成本维度的细节](#8-数据和成本维度的细节)
9. [落地优先级（修正后）](#9-落地优先级修正后)
10. [风险矩阵](#10-风险矩阵)

---

## 1. 整体判断

**白盒化在 leadero 上技术上完全可行，不需要推翻现有架构，但需要在事件总线、中断机制、前端展示三个层面做增量增强。**

leadero 的 deep research 已经拥有白盒化所需的大部分基础设施原语（这些是其他项目从零开始要做的）：

| 已有能力 | 所在模块 |
|---------|---------|
| `AgentEventBus`（`TOOL_START/END`、`TURN_START/END` 等生命周期事件） | `core/agent/AgentEventBus.ts` |
| `PipelinePhaseState` checkpoint/resume 机制（含 `actionLog` 回放） | `core/pipeline/PipelinePhaseState.ts` |
| `EvidenceChain`（claim-evidence 双向链接 + contradiction 检测） | `core/research/EvidenceChain.ts` |
| `ResearchGraphTracker`（研究动作依赖追踪） | `core/research/ResearchGraphTracker.ts` |
| `PipelineProgressManager`（语义进度 + 方向提示） | `core/pipeline/PipelineProgressManager.ts` |
| Bridge → Jotai atom → React 的实时推送管道 | `bridge/handlers/research.ts` + `react/hooks/useProgressEvents.ts` |
| `EvidenceStore` 自动归档工具结果到 Zotero 笔记 | `core/research/EvidenceStore.ts` |
| `PipelineEngine` + `PipelinePhaseRunner` 阶段编排 | `core/pipeline/PipelineEngine.ts` |
| `AgentExecutionLoop` 工具调用循环 | `core/agent/AgentExecutionLoop.ts` |

**最大优势**：PipelineEngine 与 LangGraph StateGraph 概念上同构（都是状态机驱动的节点编排），可以吸收 LangGraph 的 interrupt/checkpoint 设计模式而不必迁移框架。

---

## 2. 四层差距对照表

| 层级 | 目标 | 现有覆盖 | 关键缺口 |
|------|------|---------|---------|
| **L1 过程透明** | 用户看到 Agent 在做什么 | ~80% | TOOL_START/END、REASONING_DELTA 已推前端；需前端 UI 消费这些事件并展示 |
| **L2 决策透明** | 用户理解 Agent 为什么这样做 | ~10% | CoT 不可见；置信度评估完全缺失；无替代方案展示 |
| **L3 状态可控** | 用户能在任意时刻干预 | ~70% | AgentInterruptManager 已实现（Approve/Reject + 5分钟自动拒绝）；前端 atom + bridge 已接通；Edit/Respond 模式待实施 |
| **L4 结果可溯** | 用户能验证每个结论的来源 | ~50% | 溯源图谱未可视化；报告段落 ↔ 研究动作 ↔ 原始来源三向链接缺失；审计日志不完整（缺用户干预记录）；时间旅行 UI 未暴露 |

---

## 3. 核心架构决策：自研演进 vs LangGraph 迁移

白盒化报告推荐 LangGraph 的 `interrupt()` + `Checkpoint`，但 leadero 用的是自研 `PipelineEngine` + `AgentExecutionLoop`。两种路径都能实现白盒化，**推荐自研演进**。

### 对比矩阵

| 维度 | 自研演进 | 迁移到 LangGraph |
|------|---------|-----------------|
| L3 中断 | 需自建 `AgentInterruptManager` | LangGraph 原生 `interrupt()` + `Command` |
| L4 时间旅行 | 需自建回溯/分叉逻辑 | LangGraph 原生 checkpoint + fork |
| L1 流式 | 现有 EventBus 可扩展 | LangGraph 原生 `streamEvents` |
| 迁移成本 | 零架构迁移，逐个模块增强 | 需重写 `PipelineEngine` → `StateGraph` |
| 现有投资保护 | 全部保留 | `PipelinePhaseRunner`、`EvidenceStore` 等需适配层 |
| 生态对齐 | 偏离报告推荐栈 | 对齐 langchain-ai/open_deep_research 参考实现 |

### 推荐理由

1. **概念同构**：`PipelineEngine` 和 LangGraph `StateGraph` 都是状态机驱动的节点编排，迁移的主要收益只是现成的 interrupt API，代价是整个核心编排层重写
2. **耦合深度**：`EvidenceStore`、`ResearchGraphTracker`、MCP 集成等模块与自研架构深度耦合，迁移需要大量适配层
3. **可行路径**：可以在 `AgentExecutionLoop.executeInternal()` 的 `while(true)` 循环中插入 `shouldInterrupt()` 检查点，在 `toolExecutor` 调用前 emit `interrupt_request` 事件并通过 Bridge 等待用户响应——这个改动不破坏现有架构

---

## 4. 各层具体落地方案

### L1 — 过程透明（1-2 周，改动量最小、用户感知最强）

**目标**：让用户能看到 Agent 在做什么。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 工具调用日志展示 | 确认 `core/agent/toolExecutor.ts` 中 `TOOL_START` 事件是否携带工具名称和参数；在 `bridge/handlers/research.ts` 中增加 `TOOL_START` → `research_progress` 转发；前端 `ActiveResearchView` 新增工具调用日志区 | 用户能看到当前调用的工具名称、参数摘要、结果摘要 |
| LLM 推理文本展示 | 在 `AgentExecutionLoop` 的 `wrappedOnStream` 中，将 `thinking_delta` 通过新的事件类型（如 `reasoning_delta`）推送到前端，在 `StageCard` 或新增的 `ReasoningPanel` 中展示 | 用户能看到 Agent 的实时推理文本（如果 provider 支持 reasoning tokens） |
| 检查清单具象化 | 现有 `PhaseProgress` + `SemanticProgressBar` 增加"预计剩余步骤"和"当前步耗时" | 用户知道当前在第几步、每步花了多久 |

### L2 — 决策透明（2-3 周，瓶颈在 LLM provider）

**目标**：让用户理解 Agent 为什么这样做。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| CoT 展示 | 先确认当前 LLM provider 是否支持 reasoning tokens（Claude extended thinking / OpenAI reasoning_effort）。如果支持，扩展 `wrappedOnStream` 分离 `thinking_delta` 和 `content_delta`。如果不支持，通过 prompt 工程让模型在工具调用前输出推理注释 | 用户能看到"因为 A，所以决定做 B" |
| 置信度评估 | 基于 `EvidenceChain` 的 contradiction 检测 + 来源数量计数（单源 = 低置信），实现基础四级置信度（高/中/低/推测） | 报告中关键断言带有置信图标 |
| 替代方案展示 | 低优先级。通过 prompt 让 Agent 在决策时列出 "considered but rejected" 选项 | 用户能看到 Agent 还考虑过哪些路径 |

### L3 — 状态可控（2-3 周，改动最大的层）

**目标**：让用户能在任意时刻干预。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 在 `AgentExecutionLoop` 中插入 interrupt 检查点 | 在 `while(true)` 循环的工具调用前增加 `if (shouldInterrupt(currentAction))` 判断，emit `interrupt_request` 事件，暂停循环等待 Bridge 返回用户决策 | Agent 可在工具调用前暂停 |
| 实现 `AgentInterruptManager` | 先做 Approve/Reject（二元决策，UI 简单），再做 Edit（需要参数编辑表单），最后做 Respond | 用户能以至少两种方式响应中断 |
| 条件中断策略 | 搜索类工具自动通过（`allowedTools` 已有过滤基础），写入类工具暂停审批 | 低风险操作不打扰用户，高风险操作必停 |
| 并发子任务的中断处理 | `AgentOrchestrator` 使用 `ConcurrencyQueue`，子任务中断时先做"仅暂停该子任务" | 一个子任务中断不影响其他并发子任务 |

### L4 — 结果可溯（2-3 周，可与 L1/L3 并行）

**目标**：让用户能验证每个结论的来源。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 溯源图谱可视化 | `EvidenceChain` 已有 claim-evidence 图结构，序列化为前端可消费的 JSON，在 `CompletedResearchView` 中展示为可交互的缩进树/列表视图（Zotero 窗口宽度有限，力导向图暂缓） | 每个结论可点击回溯到原始来源 |
| 三向链接 | 在综合阶段（Phase 5 writing-hooks）记录"报告段落 → 证据 ID"映射，最终报告中每个段落可点击回溯到 `EvidenceStore` 中的原始来源 | 点击报告中的引用跳转到来源 |
| 审计日志 | `actionLog` 已有工具调用记录，补充用户干预记录（Cancel/Resume/Approve/Reject 操作） | 管理员能查看完整审计轨迹 |
| 时间旅行 UI | 基于现有 checkpoint 实现，先做"回看历史检查点"（只读），再做"回溯并分叉" | 用户能回到任意历史点查看当时的状态 |

---

## 5. 必须先确认的三个技术前提

这三个答案会决定 Phase 1 的实际工期是 1 周还是 3 周。**建议在动手写代码前，先花半天时间确认。**

### 5.1 Zotero 沙箱里的实时推送通道性能

报告中的 L1 流式架构写的是 WebSocket/SSE，但 leadero 跑在 Zotero 的 XUL iframe 沙箱里。

需要确认的问题：
- 当前 `AgentEventBus` → Bridge → React 的实时推送走的是什么通道？是 `postMessage`？是 `CustomEvent`？还是已经接了某种轮询？
- 如果当前通道是**单次请求 + 事件轮询**，那 L1 的"实时工具调用日志"不需要新增基础设施，只需要把事件转发塞进现有通道
- 如果当前通道有**延迟或丢消息**，需要先升级通道再谈白盒化，否则"过程透明"会变成"过程延迟 3 秒才透明"
- Zotero 主线程卡顿时，`postMessage` 是否会在队列中堆积？堆积的消息在切回标签页时是否一次性涌入导致 UI 冻结？

### 5.2 LLM provider 的 reasoning token 支持情况

L2（决策透明）的核心瓶颈不是前端，是 **provider 返回的原始响应结构**。

需要确认的问题：
- 当前 deep research 默认用的模型是 Claude 还是 OpenAI？
- `AgentExecutionLoop.wrappedOnStream` 中，`thinking_delta` 是否已经被捕获但只是没推给前端？
- Claude 的 extended thinking 模式下，`thinking_delta` 和 `content_delta` 是否在同一个 stream 里返回？是否有独立的 finish_reason？
- 如果 provider 不支持 reasoning tokens，CoT 展示只有两条路：prompt 工程（效果差但零成本）或者换 provider（成本高但效果好）

这个问题的答案会直接决定 L2 是"2 周工作量"还是"2 周 + provider 迁移工作量"。

### 5.3 现有 `TOOL_START` 事件携带的数据完整性

这是 L1 最便宜的入口，但有一个隐藏陷阱。

需要确认的问题：
- `AgentEventBus.emit(TOOL_START)` 大概率只带了工具名称，可能**没有带参数**
- 工具参数可能是敏感信息（如 API key、数据库查询语句、用户隐私数据），直接展示给用户需要**脱敏层**
- 搜索结果摘要可能很长（一次网页抓取几千 token），需要**截断 + 折叠**逻辑，不能原样塞进日志流
- `TOOL_END` 事件是否携带了执行耗时？如果没有，需要补充，因为"当前步耗时"是检查清单的核心信息

---

## 6. Zotero 插件环境特有的约束

### 6.1 单窗口多 pane 的信息架构压力

Zotero 的阅读器窗口布局是固定的（左侧条目列表 + 右侧阅读区 + 底部笔记区）。deep research 的白盒化 UI 需要在这个狭小空间里塞进：
- 对话区（用户输入）
- Agent 推理过程
- 工具调用日志
- 研究阶段检查清单
- 中断弹窗
- 溯源图谱

如果全部平铺，阅读区会被挤压到几乎没有。

**结论：渐进式披露不是可选的，是必须的。** 默认只显示当前活跃阶段 + 最近 3 条工具调用，用户主动展开才显示完整日志。这个分级需要在前端的 Jotai atom 层就实现，不能在组件层做，否则每个组件都要维护自己的展开状态。

### 6.2 长时间运行的进程稳定性

deep research 一次跑 5-10 分钟是正常的。Zotero 插件在长时间运行中可能遇到：
- Zotero 主线程卡顿导致 `postMessage` 丢失
- 插件被 Zotero 的 GC 回收（如果 event listener 引用断裂）
- 用户中途切换 Zotero 标签页再切回来，React 组件的 Jotai atom 状态是否还在

当前 `PipelinePhaseState` + `MemoryStore` 已经做了 crash recovery，但**前端 UI 状态（滚动位置、展开/折叠）不会持久化**，用户切回来可能看到一个完全重置的面板。白盒化之后这个问题会更明显，因为用户会期望"我展开的工具调用日志在切回来之后还是展开的"。

### 6.3 多窗口/多会话并发

当前 `TaskRegistry` + `AgentSessionManager` 支持多会话，但前端 `ActiveResearchView` 是**单例**的——同一时间只能展示一个 active research。如果用户同时发起两个 deep research，第二个只能显示进度条，看不到过程细节。

这在白盒化场景下是个硬伤，因为用户发起第二个任务的目的恰恰是想对比两个 Agent 的研究过程。

**结论：L1 阶段就需要考虑多会话 UI 支持，否则白盒化做出来之后用户会发现"我只能看一个 Agent 的工作过程"。**

### 6.4 中断弹窗的模态语义

报告中写的是"中断弹窗"，但在 Zotero 环境里：
- 如果用原生 `alert/confirm`，会阻塞 Zotero 主线程，deep research 的所有流式输出会卡住
- 如果用 Zotero 的 `nsIPromptService`，同样有阻塞风险（参见 `splitViewFactory.ts` 中从 `Zotero.alert` 迁移到 `nsIPromptService.alert(null, title, msg)` 的历史教训）
- 如果用 Base UI `Dialog`，需要 `DismissibleLayer`（当前 codebase 已经有了自定义实现，参考 `SessionPane` 的 overlay 方案）
- **最安全的做法是 inline interrupt banner**（在研究面板顶部插入一个非模态的通知条），配合 Approve/Reject 按钮，用户不操作时 Agent 可以继续执行低风险步骤

---

## 7. 容易被低估的 UX 细节

### 7.1 "过程透明"的信息过载阈值

InterDeepResearch 论文的访谈里，用户说"能看到 Agent 在搜索和阅读，但信息太少了"。反过来，如果工具调用日志每 2 秒一条、推理文本逐字渲染、来源列表实时更新，用户同样会 overwhelm。

需要设定**信息密度分级**：
- **默认视图**：当前阶段名称 + 最近 1 条工具调用 + 语义进度条（不超过 3 行信息）
- **展开视图**：完整工具调用日志 + 推理文本 + 来源列表
- **审计视图**：`actionLog` 完整回放 + EvidenceChain 图

### 7.2 用户干预的副作用处理

报告写了 Approve/Edit/Reject/Respond 四种决策，但 Edit 模式的实现细节很多：
- 用户修改搜索关键词后，Agent 之前已经完成的步骤（如 Step 1 明确意图、Step 2 生成计划）是否需要重新评估？
- 如果用户说"跳过当前步骤"，Agent 的后续 prompt 里是否还包含该步骤的产出？
- 如果用户说"转而研究 Z"，当前分支的所有中间结果（已读取的网页、已提取的证据）是保留还是丢弃？

当前 `PipelinePhaseRunner` 的 phase 是线性的，`phaseOutputs` 是累积的。支持"跳步"或"改方向"需要引入**有向图执行模型**（phase 之间可以有分支和跳过），这比线性 phase 复杂一个量级。

**建议：Phase 2 先做 Approve/Reject + inline banner，Edit/Respond 放到 Phase 2 后期或 Phase 3。** Edit 需要参数编辑表单 + 分支执行模型，成本是 Approve 的 5 倍。

### 7.3 工具调用的并发展示

`AgentExecutionLoop.runToolCallsConcurrently()` 支持并发工具调用。如果 Agent 同时发起 3 个搜索请求，前端工具调用日志需要处理并发事件的时序问题：
- 3 个 `TOOL_START` 几乎同时到达，但 `TOOL_END` 的返回时间不同
- 用户看到的是"3 个搜索同时进行中"，而不是"搜索 A 开始 → 搜索 A 结束 → 搜索 B 开始"
- 需要在前端为每个工具调用分配唯一 ID，按 ID 分组展示，按完成时间排序

---

## 8. 数据和成本维度的细节

### 8.1 白盒化本身产生的 token 成本

L1/L2 做"过程透明"意味着要把更多中间产物推送给 LLM（prompt 里要包含推理过程、工具调用历史、置信度评估），同时前端展示的日志本身也会占用 token 上下文。

需要在 `AgentExecutionLoop` 中区分两类上下文：
- **Agent 自身的推理上下文**（必须保留，影响输出质量）
- **用户可见的展示上下文**（可以截断、摘要化，不影响 Agent 决策）

如果这两类混在一起，白盒化会导致 token 成本线性增长，用户会感知到"开了白盒之后 API 账单变多了"。

**建议：在 Phase 1 就做成本隔离。** 工具调用日志、推理文本等在推送给前端的同时，维护一个截断版本（最近 10 条），用于 prompt 上下文。完整日志只存 `actionLog` 不注入 prompt。

### 8.2 EvidenceStore 的 Zotero 笔记写入压力

`EvidenceStore` 的 `autoArchive` 是 fire-and-forget 异步写 Zotero note。当前每 5 个工具调用写一条 note，一次 deep research 可能写 20-40 条 note。白盒化之后如果用户反复查看推理过程、触发多次 resume，写入频率可能升到每 1 次工具调用写 1 条，导致：
- Zotero 笔记库污染（用户的研究目录里全是 `leadero-evidence-xxx` 笔记）
- SQLite 写入冲突（Zotero 主线程和插件同时写库）
- resume 时 deserialize 大量 note 的性能问题

**建议：给 EvidenceStore 加写入上限（如最多 20 条/次 research）和整理策略（将同个来源的多条证据合并为一条 note）。**

### 8.3 actionLog 的增长与内存压力

当前 `actionLog` 上限 500 条，checkpoint 时裁剪到 200 条。白盒化之后，如果前端需要回放完整研究过程，200 条的上限可能不够（一次深度研究可能有 100+ 次工具调用 + LLM 调用）。

**建议：区分 `actionLog`（用于 Agent 上下文，保持 200 条上限）和 `fullTrace`（用于审计/回放，无上限但持久化到磁盘而非内存）。**

---

## 9. 落地优先级（修正后）

综合以上细节，原方案（见白盒化报告 §7）的优先级需要调整：

| 新优先级 | 动作 | 原因 |
|---------|------|------|
| **P0 前置** | 确认 `TOOL_START` 数据完整性 + provider reasoning token 支持 + Zotero 推送通道性能 | 这三个答案会改变 L1/L2 的工作量估计 |
| **Phase 1 调整** | L1 先做工具调用日志（~3 天），推理文本后做 | 工具日志不涉及 provider 能力，确定性更高 |
| **Phase 1 新增** | 信息密度分级设计（默认/展开/审计三档） | 不做这个，Phase 1 做出来的 UI 会 overwhelm 用户 |
| **Phase 1 新增** | 多会话 UI 支持（至少区分 active 状态） | 白盒化之后用户会期望同时观察多个 Agent |
| **Phase 2 前置** | 先做 Approve/Reject + inline banner，再做 Edit/Respond | Edit 需要参数编辑表单 + 分支执行模型，成本是 Approve 的 5 倍 |
| **Phase 2 前置** | 成本隔离（展示上下文 vs 推理上下文分离） | 避免白盒化导致 token 账单暴涨 |
| **Phase 3 前置** | 确认 provider reasoning token 支持后再做 CoT 展示 | 如果 provider 不支持，需要提前决定是换 provider 还是 prompt 模拟 |
| **Phase 4 调整** | 溯源图谱先做缩进树/列表视图，力导向图后做 | Zotero 窗口宽度有限，力导向图很难 readable |

---

## 10. 风险矩阵

| 风险 | 影响 | 概率 | 缓解策略 |
|------|------|------|---------|
| Zotero 推送通道性能不足 | L1/L3 流式 UI 体验差 | 中 | P0 前置验证；如果不足，升级通道再谈白盒化 |
| Provider 不支持 reasoning tokens | L2 CoT 展示打折扣 | 中-高 | 确认当前 provider；不支持则评估 prompt 模拟 vs 换 provider |
| 前端信息过载 | 用户拒绝使用白盒化功能 | 高 | 信息密度分级设计必须前置 |
| Edit 模式实现复杂度超预期 | Phase 2 延期 | 高 | 先做 Approve/Reject，Edit 延后 |
| EvidenceStore 写入压力导致 Zotero 性能问题 | 用户感知卡顿 | 中 | 写入上限 + 整理策略 |
| 并发子任务中断处理复杂 | L3 架构复杂度上升 | 中 | 先做"仅暂停该子任务"，暂不做全局暂停 |
| 多会话 UI 缺失 | 用户无法对比多个 Agent | 中 | Phase 1 至少做 active 状态区分 |
| 白盒化导致 token 成本上涨 | 用户 API 账单增加 | 中 | 成本隔离（展示上下文 vs 推理上下文分离） |

---

## 11. Phase 1-2 实施发现（2026-08-19）

### 11.1 已完成的改动

**Phase 1 — 基础事件层（Foundation）**

| 文件 | 改动 | 作用 |
|------|------|------|
| `src/core/agent/AgentEventBus.ts` | 新增 `REASONING_DELTA`、`INTERRUPT_REQUEST`、`INTERRUPT_RESOLVED` 三个事件常量 | Pi-style stream 事件扩展 |
| `src/core/agent/AgentExecutionLoop.ts` | `wrappedOnStream` 捕获 `thinking_delta` 并 emit `REASONING_DELTA`；工具执行前插入 `shouldInterruptTool` 检查 | Agent 核心循环白盒化接入点 |

**Phase 2 — 人工干预管理器（AgentInterruptManager）**

| 文件 | 改动 | 作用 |
|------|------|------|
| `src/core/agent/AgentInterruptManager.ts` | **新增文件**：Singleton + `requestInterrupt`/`resolve`/`clearAll` + `shouldInterruptTool` 策略函数 | L3 状态可控核心模块 |
| `src/bridge/handlers/research.ts` | `setupAgentEventForwarding` 新增 `INTERRUPT_REQUEST` 处理器；新增 `handleInterruptDecision` | Bridge 层转发中断事件 + 接收前端决策 |
| `src/bridge/LeaderoAPI.ts` | `research` API 新增 `resolveInterrupt(interruptId, decision)` | 前端 API 入口 |
| `src/bridge/types.ts` | `LeaderoAPI.research` 接口新增 `resolveInterrupt` | 类型定义 |
| `src/react/atoms/research.ts` | 新增 `interruptRequestAtom`（`PendingInterrupt \| null`） | 前端状态 |
| `src/react/hooks/useProgressEvents.ts` | 新增 `interrupt_request` / `interrupt_resolved` switch case | 前端事件消费 |
| `src/bridge/handlers/index.ts` | `buildHandlerMap` 注册 `researchInterruptDecision` → `handleInterruptDecision` | 前端 action handler 注册 |

### 11.2 实际数据流

```
AgentExecutionLoop (while true)
  │
  ├─ response.toolCalls 非空
  │   ├─ shouldInterruptTool(name) → true
  │   │   └─ AgentInterruptManager.requestInterrupt()
  │   │       ├─ agentEvents.emit(INTERRUPT_REQUEST, { interruptId, toolCalls, ... })
  │   │       └─ return new Promise (5分钟自动 reject)
  │   │
  │   ├─ [用户决策阶段 — AgentExecutionLoop await 挂起]
  │   │
  │   └─ decision = await Promise
  │       ├─ approve → runToolCallsConcurrently(toolCalls)
  │       └─ reject → 注入 [permission_denied] 结果，过滤掉被拒 tool
  │
  └─ toolResults.push(...) → message.push(...) → 下一轮 while 循环

Bridge 层（前端↔后端）
  │
  ├─ setupAgentEventForwarding 监听 INTERRUPT_REQUEST
  │   └─ ctx.notify("progress", { type: "interrupt_request", ... })
  │       └─ useProgressEvents → store.set(interruptRequestAtom, request)
  │           └─ React UI 显示 interrupt banner (pending)
  │
  └─ 前端用户点击 Approve/Reject
      └─ bridge.request("researchInterruptDecision", { interruptId, decision })
          └─ handleInterruptDecision → api.research.resolveInterrupt
              └─ AgentInterruptManager.resolve()
                  ├─ clearTimeout(timer)
                  ├─ pending.resolve(decision)
                  └─ agentEvents.emit(INTERRUPT_RESOLVED, { interruptId, decision })
                      └─ useProgressEvents → store.set(interruptRequestAtom, null)
```

### 11.3 关键决策与修正

1. **EventBus 无需新建**：原方案担心需要新增 WebSocket/SSE 通道，实际发现 `AgentEventBus` 已存在且支持任意事件名，只需扩展 `STREAM_EVENTS` 常量即可。Bridge 层的 `setupAgentEventForwarding` 已经是标准扩展点。

2. **approval 模式参考失效**：原方案计划参考 `AgentApprovalManager`，但实际代码中 approval 是 `Promise<boolean>` 模式且不依赖 EventBus。`AgentInterruptManager` 选择了更接近 interrupt 语义的 `requestInterrupt` → `Promise<InterruptDecision>` 设计。

3. **shouldInterruptTool 策略简化**：Phase 2 采用保守策略（写工具 + 子 agent 派发工具 = 必须中断），搜索/读取类工具自动通过。这与 Phase 6  planned 的“条件中断策略”对齐，Phase 2 只需要最小可用集。

4. **INTERRUPT_RESOLVED 必要性**：原方案只设计了 `INTERRUPT_REQUEST` 单向事件，但前端 atom 需要在用户决策后清空。新增 `INTERRUPT_RESOLVED` 事件使前端可以安全地 `store.set(interruptRequestAtom, null)`，同时支持多中断场景的 `interruptId` 匹配。

5. **auto-reject 超时**：5 分钟无响应自动拒绝，防止 AgentExecutionLoop 永久挂起。这个超时是安全阀，不是 UX 设计——用户看到的中断 banner 应该在 UI 层面有自己的超时提示。

### 11.4 验证结果

- `npx tsc --noEmit` 通过（Phase 1 + Phase 2 所有改动）
- 类型覆盖：`InterruptRequest` / `InterruptDecision` / `PendingInterrupt` 三处共享同一类型定义，Bridge ↔ React 无序列化损失
- 会话隔离：`setupAgentEventForwarding` 在 `handleResearchStart` / `handleResumeResearch` 的 `try/finally` 中注册/清理，确保 research 结束后不留内存泄漏

### 11.5 对原可行性评估的修正

| 原评估结论 | 实际实施后修正 |
|-----------|--------------|
| L1 覆盖 ~60% | 提升至 ~80%（TOOL_START/END + REASONING_DELTA 已通） |
| L3 覆盖 ~40% | 提升至 ~70%（Approve/Reject 通路已通，Edit/Respond 待 Phase 2.5） |
| 需要新建事件总线 | 不需要，`AgentEventBus` 原生支持 |
| approval 模式可直接复用 | 不完全适用，interrupt 需要 `Promise<Decision>` 而非 `Promise<boolean>` |
| Bridge 通道需确认 | 已确认：现有 `progress` event + `setupAgentEventForwarding` 模式零延迟 |

### 11.6 2026-08-19 实施完成状态

| 层级 | 项目 | 状态 | 文件 |
|------|------|------|------|
| L1 | TOOL_START/END duration+sessionId 事件数据补全 | ✅ 完成 | `toolExecutor.ts`, `AgentExecutionLoop.ts` |
| L1 | Bridge forwarding reasoning_delta/tool_start/tool_end | ✅ 完成 | `bridge/handlers/research.ts` |
| L1 | frontend useProgressEvents 子类型处理 | ✅ 完成 | `useProgressEvents.ts` |
| L1 | LiveProgress step.duration 渲染 | ✅ 完成 | `LiveProgress.tsx` |
| L2 | tool-call-level checkpoint (saveToolCallSnapshot) | ✅ 完成 | `PipelinePersistence.ts`, `PipelinePhaseRunner.ts` |
| L2 | resumePipeline loadToolCallSnapshot | ✅ 完成 | `PipelineEngine.ts` |
| L3 | PipelineSubTaskRunner setPolicy/clearPolicy | ✅ 完成 | `PipelineSubTaskRunner.ts` |
| L3 | per-phase interruptTools require/allow | ✅ 完成 | `PipelinePhaseRunner.ts`, `types.ts` |
| L4 | reasoningText 原子（8000 char cap） | ✅ 完成 | `research.ts`, `useProgressEvents.ts` |
| L4 | latestToolRunning / lastCompletedTool 原子 | ✅ 完成 | `research.ts`, `useProgressEvents.ts` |
| — | 2 P0 frontend gaps | ✅ 已修复 | reasoning_delta + duration |
| — | 2 P1 backend bugs | ✅ 已修复 | subtask policy + snapshot resume |
| — | 测试验证 | ✅ 通过 | tsc clean, 308 tests pass |
| L2 | confidence scoring | ⏳ 待实施 | 基于来源客观质量（JCR分区/引用量/预警名单/来源类型）自动计算 evidence confidence，不由 agent 自我评估 |
| L2 | alternative paths display | ⏳ 待实施 | 需在 progress UI 中展示被中断/跳过的工具分支 |
| L4 | evidence-paragraph mapping | ⏳ 待实施 | 需在 ResearchGraphTracker 中记录段落级来源映射 |
| L4 | time-travel UI | ⏳ 待实施 | 需在前端实现 actionLog 回放控制器 |
| L3 | Respond 决策类型 | ✅ 完成 | `AgentInterruptManager.ts`, `AgentExecutionLoop.ts`, `MessageList.tsx` |
| L4 | Edit 决策类型 | ⏳ 待 Phase 3 | 需要参数编辑表单 + 分支执行模型 |
| L4 | 完整 audit log | ⏳ 待 Phase 3 | 当前 actionLog 仅存最近 100 条 |

---

## 附录：与白盒化报告的对照索引

| 报告章节 | 本评估覆盖位置 |
|---------|--------------|
| §2 白盒化核心原则 | [§2 四层差距对照表](#2-四层差距对照表) |
| §3 用户感知层设计模式 | [§4 L1 落地方案](#4-各层具体落地方案) |
| §4 用户干预层 | [§4 L3 落地方案](#4-各层具体落地方案) |
| §5 技术架构与实现细节 | [§3 架构决策](#3-核心架构决策自研演进-vs-langgraph-迁移) |
| §6 开源参考 | 本评估不涉及（推荐的自研路径不需要外部依赖） |
| §7 实施路线图 | [§9 落地优先级（修正后）](#9-落地优先级修正后) |
