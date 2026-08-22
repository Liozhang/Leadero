# Deep Research Agent 白盒化: 用户感知、干预与系统实现
## 调研报告 (无代码版)

> **版本**: v1.1  
> **日期**: 2026-08-19  
> **范围**: 涵盖白盒化设计原则、用户感知与干预机制、技术架构、开源参考与实施路线图

---

## 目录

1. [摘要与核心结论](#1-摘要与核心结论)
2. [白盒化的核心原则](#2-白盒化的核心原则)
3. [用户感知层: 如何让研究过程可见](#3-用户感知层)
4. [用户干预层: 如何让用户有效介入](#4-用户干预层)
5. [技术架构与实现细节](#5-技术架构与实现细节)
6. [开源参考与可复用组件](#6-开源参考与可复用组件)
7. [实施路线图](#7-实施路线图)
8. [附录: 关键术语表](#8-附录)

---

## 1. 摘要与核心结论

### 1.1 问题定义

当前主流 Deep Research Agent(如 OpenAI Deep Research、Perplexity Deep Research)采用**黑盒模式**: 用户输入查询,等待数分钟,接收最终报告。这种模式的根本缺陷在于:

- **过程不可见**: 用户无法了解 Agent 正在搜索什么、读取什么、如何推理
- **方向不可控**: 一旦 Agent 偏离用户意图,用户只能眼睁睁看着它继续错下去
- **结果不可溯**: 报告中的结论与原始证据之间的映射关系断裂,用户难以验证
- **反馈滞后**: 只能在完整报告生成后通过追问修正,无法在研究中途介入

### 1.2 核心结论

白盒化 Deep Research Agent 需要构建**四层透明体系**:

| 层级 | 目标 | 关键机制 |
|------|------|---------|
| **L1 过程透明** | 用户能实时看到 Agent 在做什么 | 流式推理日志、动态检查清单、实时状态面板 |
| **L2 决策透明** | 用户能理解 Agent 为什么这样做 | 思维链可视化、置信度指示、替代方案展示 |
| **L3 状态可控** | 用户能在任意时刻干预 | Checkpoint 中断、Human-in-the-Loop、方向重定向 |
| **L4 结果可溯** | 用户能验证每个结论的来源 | 溯源图谱、跨视图联动、审计日志 |

> **关键洞察**: 白盒化不是事后解释,而是过程即透明——透明性必须嵌入 Agent 的每一个执行步骤,而非在最终结果上附加注释。

---

## 2. 白盒化的核心原则

### 2.1 四大设计原则

基于学术界(InterDeepResearch 论文)、工业界(LangGraph、Letta、AutoGen)和监管要求(EU AI Act Article 14)的综合分析,白盒化 Agent 界面设计遵循以下原则:

#### 原则一: Transparency(透明性)

> "Transparency means showing the agent's reasoning at every decision point, not just the output."
> —— FuseLab Creative, Agent UX Design 2026

- **在决策点展示推理**: 当 Agent 选择搜索关键词、决定深入某个子主题、或综合多个来源时,必须展示其推理依据
- **展示评估的选项和权衡**: Agent 选择了方案 A,应同时展示它考虑过但放弃的 B 和 C,以及选择理由
- **置信度可视化**: 对不确定的信息明确标注置信等级,而非假装确定

#### 原则二: User Control(用户控制)

> "User control means override, pause, and redirect capabilities at every stage of a multi-step workflow."
> —— FuseLab Creative, Agent UX Design 2026

- **步骤级干预**: 任何步骤都可以暂停、修改或跳过,不影响已完成步骤
- **方向重定向**: 用户发现 Agent 偏离预期时,可实时修正研究方向
- **权限分级**: 低风险操作自动执行,高风险操作必须人工审批

#### 原则三: Proactive Status(主动状态通信)

> "Silence while the agent works is the fastest path to user anxiety."
> —— FuseLab Creative, Agent UX Design 2026

- **预判性更新**: Agent 在执行耗时操作前主动告知"我将搜索 X、预计需要 Y 秒"
- **进度可量化**: 用动态检查清单替代模糊的进度条,让用户知道"当前在第几步,还剩几步"
- **异常即时通报**: 遇到搜索失败、来源冲突、信息不足时立即通知,而非静默忽略

#### 原则四: Structured Error Recovery(结构化错误恢复)

- **三段式错误消息**: 发生了什么(What) -> 为什么(Why) -> 建议怎么做(What to try next)
- **失败降级**: 当某个子研究失败时,Agent 应自动切换替代策略并告知用户
- **状态保留**: 错误发生后,已完成的进度和中间结果不丢失

### 2.2 监管驱动因素

| 法规 | 要求 | 对白盒化的影响 |
|------|------|--------------|
| **EU AI Act Article 14** | 高风险 AI 系统必须具备人类监督能力 | 必须在关键决策点设置可证明的人工审批 |
| **NIST AI RMF** | 人类监督必须是 trained, measurable, and provable | 需要审计日志和可量化的干预记录 |
| **CFPB(美国)** | AI 驱动的信用决策必须具备可解释性 | 每个结论必须有可追溯的证据链 |

---

## 3. 用户感知层: 如何让研究过程可见

### 3.1 用户研究揭示的核心痛点

InterDeepResearch 论文(2026年3月,arXiv)通过对 8 名深度研究 Agent 用户的形成性研究,识别出三大核心挑战:

**C1. Agent 研究过程展示不清晰**

> "I can see the system showing that it's searching for something about a topic one moment, and reading a webpage the next, but the information displayed is very limited. I don't know what specific content it's searching for or reading." —— P2

用户能看到 Agent 在"搜索"和"阅读",但看不到:
- 具体搜索了什么查询词
- 从网页中提取了什么关键信息
- 各步骤之间的依赖关系
- 当前整体研究状态

**C2. 缺乏及时的研究方向引导机制**

> "Sometimes I notice the agent's research direction deviating from my original expectations, but I have no way to correct it — I can only watch helplessly as it continues down that path." —— P7

用户希望:
- 暂停研究并调整方向
- 在发现关键线索后让 Agent 深入追踪
- 在 Agent 陷入细节时引导其进行更广泛的探索

**C3. 海量研究上下文导航效率低下**

> "Often I want to trace the sources of certain conclusions in the report, but finding the information sources that support the corresponding conclusions and then locating the relevant supporting evidence within those sources is very cumbersome." —— P5

用户难以:
- 从报告结论回溯到原始来源
- 在研究过程和最终报告之间建立映射
- 高效定位特定信息

### 3.2 感知层设计模式

#### 模式 1: Split-Screen(分屏实时透明)

**设计**: 左侧为对话/报告区,右侧为 Agent 的推理与行动流。

**适用场景**: 研究助手、数据分析 Agent、技术故障排查工具。

**关键元素**:
- **实时工具调用展示**: 显示当前调用的搜索工具、参数、返回结果摘要
- **Token 级流式输出**: LLM 的推理过程逐字显示,而非等待完整响应
- **状态指示器**: "正在搜索 3 个数据库"、"正在比较 14 个选项"

**实现要点**: 采用左右分屏布局,左侧承载用户对话和最终报告,右侧专用于展示 Agent 的实时推理过程、工具调用日志和来源列表。通过 WebSocket 或 SSE 实现前后端实时同步。

#### 模式 2: Dynamic Checklist(动态检查清单)

**设计**: 将 Agent 的完整研究计划展示为可交互的检查清单,实时更新进度。

**优势**:
- 比进度条更有效地管理不可预测的时间
- 用户知道"延迟发生在某步骤",自然更耐心
- 需要前后端状态同步(WebSocket 或 SSE)

**示例**:
```
研究计划
├── [已完成] Step 1: 明确研究意图与范围
├── [已完成] Step 2: 生成初始搜索查询(3个)
├── [进行中] Step 3: 执行广度搜索(当前: 搜索 solid-state battery 2026)
├── [待执行] Step 4: 评估来源质量与相关性
├── [待执行] Step 5: 深度钻取高价值线索
├── [待执行] Step 6: 综合发现与冲突检测
└── [待执行] Step 7: 生成结构化报告
```

#### 模式 3: Research Action Dependency Graph(研究动作依赖图)

**设计**: 以有向图形式展示研究动作之间的依赖关系。

**来源**: InterDeepResearch 论文中的核心创新。

**价值**:
- 用户理解"为什么 Agent 先搜 A 再搜 B"
- 识别研究路径中的关键分支点
- 支持跨动作回溯(Cross-Action Backtrace)

**用户反馈**:
> "Cross-action backtrace mechanism was appreciated by nearly all users (mu=4.33, sigma=0.62), who found it greatly improved the efficiency of information tracing." —— InterDeepResearch

#### 模式 4: Audit Trail(审计追踪)

**设计**: 在最终结果页面提供"Show Work"交互,允许用户回放决策逻辑。

**关键元素**:
- **来源链接**: 每个结论直接链接到支撑它的原始网页/文档
- **计算过程**: "查看这个价格是如何计算的"
- **时间线回放**: 按时间顺序重放 Agent 的完整执行轨迹
- **记忆审计**: 展示 Agent 记住了什么、何时使用、如何影响输出

> "The mere presence of the receipt tells the user that the system stands behind its work." —— Smashing Magazine, 2026

#### 模式 5: Confidence Visualization(置信度可视化)

**设计**: 对 Agent 的每个断言标注置信等级。

**等级定义**:
| 等级 | 图标 | 含义 | 用户行动 |
|------|------|------|---------|
| **高置信** | 绿色 | 多源交叉验证,数据一致 | 可直接使用 |
| **中置信** | 黄色 | 有限来源支持,或存在轻微冲突 | 建议二次确认 |
| **低置信** | 红色 | 单一来源,或来源间存在显著冲突 | 必须人工验证 |
| **推测** | 灰色 | 基于推理的合理推断,无直接证据 | 明确标注为推测 |

### 3.3 渐进式披露策略

并非所有信息都需要同时展示。采用**渐进式披露(Progressive Disclosure)**:

- **Level 1 (默认)**: 当前步骤 + 简要状态,如"正在搜索: 固态电池 2026 最新进展"
- **Level 2 (点击展开)**: 详细推理链,包括搜索查询词、返回结果摘要、Agent 的评估理由
- **Level 3 (深度展开)**: 完整原始数据,包括原始网页内容、完整 API 响应、Token 消耗详情

---

## 4. 用户干预层: 如何让用户有效介入

### 4.1 干预的三种模式

| 模式 | 定义 | 适用场景 | 技术实现 |
|------|------|---------|---------|
| **Human-in-the-Loop (HITL)** | 人类必须在 Agent 执行前审批 | 高风险、不可逆操作 | Checkpoint + Interrupt |
| **Human-on-the-Loop (HOTL)** | Agent 自主执行,人类监控并可事后干预 | 中风险、可撤销操作 | 实时流 + 事后审查 |
| **Mixed-Initiative** | 人机交替主导,Agent 主动请求帮助 | 复杂、模糊的研究任务 | 置信度阈值触发 |

对于 Deep Research Agent,推荐**混合模式**:
- **规划阶段**: HITL —— Agent 生成研究计划后暂停,等待用户确认或修改
- **搜索阶段**: HOTL —— Agent 自主搜索,用户实时监控
- **综合阶段**: Mixed-Initiative —— 当置信度低于阈值或检测到冲突时主动请求用户判断

### 4.2 干预的时机与触发条件

#### 4.2.1 固定检查点(Fixed Checkpoints)

在研究流程的预定义节点强制暂停:

```
研究流程图(带检查点)

[开始]
  |
  V
[澄清意图] --> 检查点 1: 用户确认研究范围
  |
  V
[生成计划] --> 检查点 2: 用户确认/修改研究计划
  |
  V
[广度搜索] --> 检查点 3: 用户评估初步发现,决定是否深入
  |
  V
[深度钻取] --> 检查点 4: 用户确认关键线索的追踪方向
  |
  V
[综合报告] --> 检查点 5: 用户审阅草稿,提出修改意见
  |
  V
[完成]
```

#### 4.2.2 动态触发(Dynamic Triggers)

基于运行时状态自动触发干预:

| 触发条件 | 干预类型 | 示例 |
|---------|---------|------|
| **置信度低于阈值** | 请求人类判断 | "关于 X 的数据仅来自单一来源,置信度 0.3,是否继续?" |
| **来源冲突** | 请求人类裁决 | "来源 A 说 X,来源 B 说非 X,您倾向于哪一方?" |
| **搜索无结果** | 请求人类调整 | "关于 Y 的搜索返回 0 条结果,是否更换关键词?" |
| **偏离目标** | 请求人类确认 | "当前研究已偏离原始主题,是否调整方向?" |
| **高成本操作** | 请求人类审批 | "深入分析该子主题预计消耗 5000 tokens,是否继续?" |
| **敏感内容** | 强制人工审批 | 涉及隐私、法律、医疗等敏感领域 |

#### 4.2.3 用户主动干预

用户可在任意时刻主动触发:
- **暂停(Pause)**: 冻结当前执行,保留所有状态
- **重定向(Redirect)**: "请停止当前方向,转而研究 Z"
- **注入知识(Inject)**: "我发现了这个关键信息,请纳入考虑"
- **加速(Fast-forward)**: "跳过当前步骤,直接进入综合"

### 4.3 干预的四种决策类型

基于 LangGraph HumanInTheLoopMiddleware 的设计,人类对 Agent 行动的响应可分为四种:

| 决策类型 | 图标 | 行为 | 适用场景 |
|---------|------|------|---------|
| **Approve** | 对勾 | 按原参数执行 | 搜索、读取等低风险操作 |
| **Edit** | 铅笔 | 修改参数后执行 | 调整搜索关键词、修改查询范围 |
| **Reject** | 叉号 | 拒绝执行并返回反馈 | 拒绝访问敏感数据源、拒绝错误方向 |
| **Respond** | 对话 | 直接回复作为工具结果 | 回答 Agent 的澄清问题、提供额外背景 |

### 4.4 干预的 UX 设计细节

#### 4.4.1 中断界面设计

当 Agent 触发中断时,界面应展示:

- **当前步骤信息**: 正在执行什么、预计消耗、已用时间
- **Agent 的推理依据**: 为什么需要用户决策、置信度评估
- **可选操作**: 继续/修改/跳过/提供额外背景
- **上下文保留**: 已完成的进度和中间结果不丢失

#### 4.4.2 批量审批

当 Agent 并发执行多个子任务时,支持批量审批:

- 展示所有待审批操作的列表,每个可单独勾选
- 支持"全部批准"、"逐一审查"、"全部拒绝"三种批量操作
- 对于需要额外权限的操作(如访问外部数据库),单独高亮提示

---

## 5. 技术架构与实现细节

### 5.1 整体架构

白盒化 Deep Research Agent 采用分层架构:

**用户界面层**: 包含对话/报告区、推理可视化区和干预控制面板三个核心区域。通过 WebSocket 或 SSE 与后端保持实时连接。

**API 网关层**: 负责 Thread 管理、Interrupt 路由和状态同步。每个研究任务分配唯一的 thread_id,作为持久化指针。

**Agent 编排层**: 基于状态机(如 LangGraph)构建,包含规划节点、搜索节点、综合节点和验证节点。节点之间通过显式的有向边连接,执行路径完全可追溯。

**Checkpoint 层**: 嵌入在编排层中,在每个节点执行前后自动保存状态快照,支持暂停、恢复、回溯和时间旅行。

**工具与数据层**: 包含搜索引擎、浏览器工具、向量存储和知识图谱等外部依赖。

### 5.2 核心技术: Checkpoint + Interrupt

#### 5.2.1 状态持久化(Checkpointing)

Checkpoint 是白盒化的基础设施。它使得 Agent 可以在任意点暂停、恢复、甚至回溯。

**关键设计**:
- 每个图节点的执行前后自动保存状态快照
- thread_id 作为持久化指针,复用则恢复,新建则从头开始
- 支持**时间旅行(Time Travel)**: 回溯到任意历史检查点并分叉新路径
- 开发测试阶段使用内存存储,生产环境使用 PostgreSQL 等持久化存储

#### 5.2.2 中断原语(Interrupt)

Interrupt 是 Human-in-the-Loop 的核心机制。

**基本用法**: 在需要人类审批的节点调用中断函数,传入当前内容和可选操作列表。Agent 暂停执行,等待用户通过 Command 恢复。

**四种决策模式**:
- **Approve**: 直接按原参数执行,适用于搜索、读取等低风险操作
- **Edit**: 用户修改参数后执行,适用于调整搜索关键词、修改查询范围
- **Reject**: 拒绝执行并返回反馈,适用于拒绝访问敏感数据源、拒绝错误方向
- **Respond**: 直接回答 Agent 的问题,适用于回答澄清问题、提供额外背景

**流式处理中断**: 在流式输出过程中检测中断事件,展示中断信息并获取用户输入,然后通过 Command 恢复执行。

#### 5.2.3 条件中断(Conditional Interrupt)

不是所有工具调用都需要审批。通过条件函数实现智能中断:

- 定义敏感关键词列表(如 medical、legal、financial、personal data)
- 仅当查询包含敏感关键词时才触发中断
- 读操作自动通过,写操作全部需要审批
- 支持基于工具类型、查询内容、置信度等多维度动态触发

### 5.3 可观测性(Observability)

#### 5.3.1 Trace 结构

一个完整的 Agent Trace 应包含层级化的 Span 结构:

- **顶层 Span**: 规划阶段、广度搜索、信息提取、综合报告、最终输出
- **子 Span**: 每个 LLM 调用、每次工具调用、每次中断等待
- **元数据**: Prompt 摘要、Completion 摘要、Token 使用量、耗时、错误信息

#### 5.3.2 开源可观测性工具

| 工具 | 开源 | 核心能力 | 适用场景 |
|------|------|---------|---------|
| **LangSmith** | 否(有免费层) | 全栈 Trace、Annotation Queue、LLM-as-Judge | LangChain/LangGraph 生态 |
| **Langfuse** | 是 | Trace、评估、提示词管理、成本追踪 | 框架无关 |
| **Arize Phoenix** | 是 | OpenTelemetry 兼容、自定义评估器 | 生产级监控 |
| **Confident AI** | 部分开源 | 异常检测、Human Feedback Workflow、Trace-to-Dataset | 企业级 |

#### 5.3.3 自定义 Trace 实现

核心功能包括:
- **Span 生命周期管理**: 开始 Span、记录子事件、结束 Span
- **工具调用日志**: 记录工具名称、参数、输出摘要、延迟
- **LLM 调用日志**: 记录模型、Prompt 预览、Completion 预览、Token 使用
- **溯源图谱转换**: 将 Trace 转换为 PROV-AGENT 标准的溯源图谱

### 5.4 溯源图谱(Provenance Graph)

#### 5.4.1 PROV-AGENT 模型

基于 W3C PROV 标准扩展的 Agent 溯源模型,包含三类核心实体:

**Entity(实体)**:
- SourceDocument: 原始文档(网页、论文等)
- ExtractedFact: 从来源提取的事实
- SynthesizedClaim: 综合后的断言
- FinalReport: 最终报告

**Activity(活动)**:
- SearchActivity: 搜索活动
- ReadActivity: 阅读活动
- ExtractActivity: 提取活动
- SynthesizeActivity: 综合活动
- VerifyActivity: 验证活动

**Agent(Agent)**:
- ResearchAgent: 研究Agent
- SearchAgent: 搜索Agent
- CriticAgent: 批判Agent
- WritingAgent: 写作Agent

**关系**:
- wasGeneratedBy: 实体由活动生成
- used: 活动使用了实体
- wasAttributedTo: 实体归因于Agent
- wasDerivedFrom: 实体派生自另一实体

#### 5.4.2 核心功能

- **添加来源**: 为每个原始文档创建节点,记录 URL、标题和内容摘要
- **添加事实**: 将提取的信息关联到其来源,标注置信度
- **添加断言**: 将综合后的结论关联到支撑它的事实,记录推理过程
- **回溯追踪**: 从任意结论节点回溯到原始来源,支持最大深度限制
- **证据提取**: 获取支持某断言的所有证据列表,包含来源 URL 和相关内容

### 5.5 流式架构

#### 5.5.1 服务端推送

采用 WebSocket 长连接实现实时双向通信:

**消息类型**:
- **status**: 初始状态通知,告知用户研究任务已启动
- **token**: LLM 生成的逐字 Token,实现流式推理展示
- **state_update**: 状态更新,包含当前步骤、已完成步骤、已发现来源数量
- **interrupt**: 中断请求,包含中断原因、当前上下文和可选操作
- **complete**: 研究完成通知,包含最终报告

**循环逻辑**: 服务端持续流式输出,直到检测到中断或完成。中断时等待用户决策,通过 Command 恢复执行。

#### 5.5.2 前端消费

前端通过 React Hook 封装 WebSocket 连接:

**状态管理**:
- status: 当前研究状态(idle/running/waiting_for_user/completed)
- tokens: 累积的流式推理文本
- interrupt: 当前中断请求的详细信息
- report: 最终生成的研究报告

**核心方法**:
- startResearch(query): 建立 WebSocket 连接并发送初始查询
- sendDecision(decision): 向服务端发送用户决策,恢复 Agent 执行

---

## 6. 开源参考与可复用组件

### 6.1 白盒基础设施框架

| 仓库 | Stars | 白盒化定位 | 核心可复用组件 |
|------|-------|-----------|--------------|
| **letta-ai/letta** | ~21K | **唯一官方白盒 Agent Runtime** | ADE 可视化调试器、透明三层内存(Core/Recall/Archival)、可编辑 Memory Blocks |
| **langchain-ai/langgraph** | — | **状态机驱动的可观测编排** | Checkpoint 持久化、Interrupt 原语、Time Travel、HumanInTheLoopMiddleware |
| **microsoft/autogen** | — | **消息透明的多 Agent 编排** | ConversableAgent、异步消息传递、层级嵌套团队 |

### 6.2 完整 Deep Research 实现

| 仓库 | Stars | 白盒化亮点 | 最佳复用场景 |
|------|-------|-----------|-------------|
| **langchain-ai/open_deep_research** | — | LangGraph 图节点即步骤、LangGraph Studio 可视化、Checkpoint 干预 | 白盒化改造的最佳成品起点 |
| **SkyworkAI/DeepResearchAgent** | — | Tracer 模块、Versioning 模块、RSPL/SEPL 协议、显式 Inspectable 目标 | 科研级审计需求 |
| **dzhng/deep-research** | 19K | 极简实现、代码量小、迭代逻辑清晰 | 从零理解原理 |
| **LearningCircuit/local-deep-research** | 8.7K | 全本地+加密、10+搜索引擎支持 | 隐私敏感场景 |

### 6.3 可观测性与溯源

| 仓库 | Stars | 核心能力 |
|------|-------|---------|
| **langfuse/langfuse** | — | 开源 Trace 存储、评估、提示词管理、成本追踪 |
| **arize-ai/phoenix** | — | OpenTelemetry 兼容、自定义评估器、本地运行 |
| **trustgraph-ai/trustgraph** | — | 确定性上下文工程、显式关系路径遍历、事实级溯源 |
| **browser-use/browser-use** | 99K | 浏览器操作可视化、所有网页交互可录制回放 |

### 6.4 参考模板

**KirtiJha/langgraph-interrupt-workflow-template**

这是一个可直接运行的参考模板,展示了三种互补的 HITL 模式:

| 模式 | 文件 | 适用场景 |
|------|------|---------|
| 自定义多步中断图 | backend/graph.py | 多个显式决策点的工作流 |
| 审批/编辑/拒绝工作流 | backend/approval_workflow.py | 草稿-审查流程 |
| 预构建 Agent + HITL 中间件 | backend/agent.py | 工具使用 Agent 的敏感操作审批 |

**核心特性**:
- 零配置运行(内置 Mock LLM)
- 并行研究(Send 原语)
- 长期记忆(跨会话)
- 时间旅行(回溯并分叉)
- 防护中间件(PII 脱敏)
- MCP 工具集成

---

## 7. 实施路线图

### 阶段一: 过程透明(1-2 周)

**目标**: 让用户能看到 Agent 在做什么。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 接入流式输出 | WebSocket/SSE 推送 LLM Token 和状态更新 | 用户能看到实时生成的推理文本 |
| 实现动态检查清单 | 前后端状态同步 | 用户能看到当前步骤和剩余步骤 |
| 添加工具调用日志 | 记录每个工具的名称、参数、结果摘要 | 用户能看到 Agent 调用了什么工具 |
| 基础置信度标注 | 对提取的信息标注高/中/低置信度 | 报告中关键断言带有置信图标 |

### 阶段二: 决策透明(2-3 周)

**目标**: 让用户理解 Agent 为什么这样做。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 思维链展示 | 在推理区展示 Agent 的 CoT | 用户能看到"因为 A,所以决定做 B" |
| 来源即时展示 | 搜索返回后立即展示来源列表 | 用户能在搜索完成后立即看到找到了什么 |
| 冲突检测与展示 | 自动检测来源间的矛盾并标注 | 报告中冲突信息以特殊样式展示 |
| 替代方案展示 | 展示 Agent 考虑过但未选择的路径 | 用户能看到"Agent 还考虑过 X 和 Y" |

### 阶段三: 状态可控(3-4 周)

**目标**: 让用户能在任意时刻干预。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 接入 Checkpoint | LangGraph Checkpoint + 持久化存储 | Agent 可在任意点暂停并恢复 |
| 实现 Interrupt | 在关键节点调用中断函数 | Agent 能在规划、搜索、综合阶段暂停 |
| 构建干预 UI | 中断弹窗: Approve/Edit/Reject/Respond | 用户能以四种方式响应中断 |
| 条件中断策略 | 基于工具类型、查询内容、置信度动态触发 | 低风险操作自动通过,高风险操作暂停 |
| 用户主动干预 | 暂停、重定向、注入知识按钮 | 用户能随时主动介入 |

### 阶段四: 结果可溯(2-3 周)

**目标**: 让用户能验证每个结论的来源。

| 任务 | 实现 | 验收标准 |
|------|------|---------|
| 构建溯源图谱 | PROV-AGENT 模型实现 | 每个结论可点击回溯到原始来源 |
| 跨视图联动 | 报告段落 <-> 研究动作 <-> 原始来源的三向链接 | 点击报告中的引用跳转到来源 |
| 审计日志 | 持久化所有干预记录和决策理由 | 管理员能查看完整审计轨迹 |
| 时间旅行 | 基于 Checkpoint 的回溯与分叉 | 用户能回到任意历史点重新选择 |

### 阶段五: 生产强化(持续)

| 任务 | 实现 |
|------|------|
| 接入可观测性平台 | Langfuse / Phoenix 生产级 Trace |
| 评估体系 | LLM-as-Judge + 人工标注的混合评估 |
| A/B 测试 | 不同白盒化策略的效果对比 |
| 性能优化 | 流式渲染、增量更新、懒加载 |

---

## 8. 附录: 关键术语表

| 术语 | 定义 |
|------|------|
| **Checkpoint** | Agent 执行过程中的状态快照,支持暂停、恢复、回溯 |
| **Interrupt** | 在图执行中动态插入的暂停点,等待外部输入后恢复 |
| **Trace** | Agent 完整执行轨迹的结构化记录,包含所有 LLM 调用、工具调用、状态变更 |
| **Span** | Trace 中的单个操作单元(如一次 LLM 调用、一次工具调用) |
| **Provenance Graph** | 记录"结论->证据->原始来源"血统关系的有向图 |
| **HITL (Human-in-the-Loop)** | 人类必须在 Agent 执行前审批的干预模式 |
| **HOTL (Human-on-the-Loop)** | 人类监控 Agent 自主执行并可事后干预的模式 |
| **Time Travel** | 回溯到历史检查点并分叉新执行路径的能力 |
| **Thread ID** | LangGraph 中标识一次完整对话/任务执行的持久化指针 |
| **ReAct** | Reasoning + Acting 的 Agent 模式,显式输出思考->行动->观察循环 |
| **MCP (Model Context Protocol)** | 标准化模型与外部工具/数据源交互的协议 |
| **CoT (Chain-of-Thought)** | 思维链,LLM 显式展示推理过程的技术 |

---

## 参考文献

1. InterDeepResearch: Enabling Human-Agent Collaborative Information Seeking through Interactive Deep Research. arXiv:2603.12608, 2026.
2. Unified Provenance for Tracking AI Agent Interactions in Agentic Workflows. arXiv:2508.02866, 2025.
3. LangGraph Documentation: Human-in-the-Loop, Interrupts, Checkpointing. LangChain, 2026.
4. Letta Documentation: White-box Agent Framework. Letta AI, 2026.
5. Agent UX: Designing UI for AI Agents in 2026. FuseLab Creative, 2026.
6. Practical Interface Patterns For AI Transparency. Smashing Magazine, 2026.
7. Human-in-the-Loop: A 2026 Guide to AI Oversight That Actually Works. Strata.io, 2026.
8. AI Agent Observability, Tracing & Evaluation with Langfuse. Langfuse, 2025.
9. Top 8 AI Agent Observability Platforms for 2026. Confident AI, 2026.
10. SkyworkAI/DeepResearchAgent GitHub Repository. Skywork AI, 2026.
11. KirtiJha/langgraph-interrupt-workflow-template. GitHub, 2026.
12. TrustGraph: The Deterministic Context Engineering Platform. TrustGraph AI, 2026.

---

> **文档说明**: 本报告基于 2026 年 8 月的最新学术文献、开源项目和技术文档编制。所有技术描述均基于实际可运行的开源实现。建议在实施前验证各依赖库的最新版本兼容性。
