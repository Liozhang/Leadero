# Leadero 学术 Agent Harness 全面设计

> 基于对 OpenCode 与 Leadero agent harness 的深度对比分析，提出 Leadero 作为学术 agent 的 harness 系统完整设计方案。

---

## 一、当前架构评估

### 强项

**1. 上下文管理（三层架构）**
- **ContextBudgetManager**：多论文附加时的预算分配，systemPrompt → history → per-item budget → outputReserve
- **ContextTruncator**：运行中渐进式截断，基于 age/size/tool_importance 评分
- **errorRecovery.emergencyCompact**：API 报 context overflow 时的应急压缩 + AI 摘要

**2. 引用验证（学术独有，三层体系）**
- **CitationVerifier**：验证 `[[itemId:N]]` ID 是否在证据库中存在（R9）
- **ClaimSourceVerifier**：Jaccard 词袋相似度，验证 claim 与工具结果文本的匹配度（P1/R10）
- **MetadataVerifier**：元数据一致性检查

**3. Pipeline 编排（已有基础）**
- **PipelineEngine**：通用多阶段执行器，支持 checkpoint/resume
- **researchTaskPreset**：5 阶段研究流程（exploration → investigation → outline → section-writing → review）
- 每个 phase 支持 allowedTools 限制、idleTimeout、disableForceSynthesis、qualityGate

### 问题

| 问题 | 描述 |
|------|------|
| 上下文管理分散 | 三层独立运作，无统一生命周期概念 |
| 验证事后触发 | 只在最终输出时验证，运行时无监督 |
| ClaimSourceVerifier 精度低 | 简单词袋模型，语义相近但措辞不同时误判率高 |
| Pipeline 线性无分支 | 缺少研究路径动态调整机制 |
| 缺少证据链概念 | EvidenceStore 有归档，但没有"链"的完整性和可追溯性 |

---

## 二、学术 Agent Harness 顶层设计

学术 agent 与 coding agent 的根本差异：

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| 正确性验证 | 测试/编译 | 引用溯源/事实核查 |
| 上下文增长 | 代码文件（有限） | 论文全文（理论上无限） |
| 任务周期 | 分钟级 | 小时级甚至跨天 |
| 输出产物 | 代码/PR | 报告/综述/笔记 |
| 中间状态 | 可丢弃 | 必须持久化（证据链） |
| 协作模式 | 人机交互 | 人机共同研究 |

### 五大核心子系统

```
┌─────────────────────────────────────────────────────────┐
│              ResearchAgentHarness                         │
├─────────────────────────────────────────────────────────┤
│  Layer 1: Execution Core                                 │
│  ├── AgentEngine (已有)                                  │
│  ├── AgentStateMachine (已有)                            │
│  ├── PipelineEngine (已有)                               │
│  └── AgentApprovalManager (已有)                         │
├─────────────────────────────────────────────────────────┤
│  Layer 2: Context Management                             │
│  ├── ContextLifecycleManager (新增)                      │
│  │   ├── ContextBudgetManager                            │
│  │   ├── ContextTruncator                                │
│  │   └── ErrorRecovery                                   │
│  ├── TokenBudgetEstimator (已有)                         │
│  └── InitialContextBuilder (已有)                        │
├─────────────────────────────────────────────────────────┤
│  Layer 3: Research Intelligence                          │
│  ├── VerificationSystem (新增)                           │
│  │   ├── CitationVerifier                                │
│  │   ├── ClaimSourceVerifier                             │
│  │   └── MetadataVerifier                                │
│  ├── EvidenceChainSystem (新增)                          │
│  │   ├── EvidenceStore                                   │
│  │   ├── ResearchGraphTracker                            │
│  │   └── CitationNetwork                                 │
│  └── ResearchExecutionManager (新增)                     │
│      ├── Session lifecycle                               │
│      ├── Checkpoint/resume                               │
│      └── Progress tracking                               │
├─────────────────────────────────────────────────────────┤
│  Layer 4: Knowledge & Learning                           │
│  ├── ProfileManager (已有)                               │
│  ├── ExperienceStore (已有)                              │
│  ├── BrainTriggers (已有)                                │
│  └── KnowledgeSystem (新增)                              │
├─────────────────────────────────────────────────────────┤
│  Layer 5: User Interface                                 │
│  ├── AgentEventBus (已有)                                │
│  ├── AgentSessionManager (已有)                          │
│  ├── UndoStore (已有)                                    │
│  └── ContextInfo (已有)                                  │
└─────────────────────────────────────────────────────────┘
```

---

## 三、子系统详细设计

### 子系统一：研究上下文生命周期管理（Research Context Lifecycle）

**设计动机**：当前三层上下文管理（Budget/Truncator/Recovery）各管各的，缺乏统一的"上下文生命周期"概念。

**四阶段模型**：

```
ContextLifecycleManager
├── Phase 1: Acquisition（获取）
│   ├── multi-paper budget allocation（已有 ContextBudgetManager）
│   ├── section-level context injection（已有 buildSectionLevelContext）
│   └── 【新增】relevance scoring before injection
│       — 按与当前问题的相关性排序，不是所有 section 都注入
│
├── Phase 2: Retention（保留）
│   ├── active working set（最近 N 轮对话 + 关键工具结果）
│   ├── warm cache（中间产物，通过 EvidenceStore 外化）
│   └── cold storage（全文通过 EvidenceStore 持久化，按需检索）
│
├── Phase 3: Eviction（淘汰）
│   ├── score-based truncation（已有 ContextTruncator）
│   ├── emergency compact（已有 errorRecovery）
│   └── 【新增】smart eviction based on citation graph
│       — 被引用的论文不应被淘汰，即使它们很旧
│       — ContextTruncator.ts 的 score 函数应加入 citation-weight 信号
│
└── Phase 4: Restoration（恢复）
    ├── session summary reload（已有）
    ├── paper reference recovery（已有 recoverPaperReferences）
    └── 【新增】evidence chain reconstruction
        — 从 EvidenceStore 重建"这个结论是怎么来的"完整链路
```

**关键设计原则**：上下文不是"尽量塞更多"，而是"精准保留推理链所需的"。引用关系是保留/淘汰的核心信号。

### 子系统二：多层次验证与自我修正（Verification → Correction Loop）

**设计动机**：验证只在最终输出时触发，验证失败不触发修正。学术严谨性需要在 agent 运行时持续验证。

**三层验证 + 两层修正**：

```
VerificationSystem
├── Tier 1: Runtime Verification（运行时，每轮工具调用后）
│   ├── ClaimSourceVerifier（已有）— 应升级为 embedding-based similarity
│   ├── 【新增】ContradictionDetector
│   │   — 检测新工具结果是否与之前的结论矛盾
│   │   — 实现：维护已建立的事实集合，新证据加入时检查冲突
│   └── 【新增】CompletenessChecker
│       — 检测是否所有研究维度都有足够的证据覆盖
│       — 触发时机：Phase 2 (investigation) 每个 subTask 完成后
│
├── Tier 2: Phase Verification（阶段完成时）
│   ├── qualityGate（已有，在 PipelineEngine 中）
│   ├── citation network integrity（已有）
│   └── 【新增】Evidence Sufficiency Score
│       — 每个 claim 需要多少条独立证据支撑？（当前没有量化）
│
├── Tier 3: Final Verification（最终输出时）
│   ├── CitationVerifier（已有）
│   ├── MetadataVerifier（已有）
│   └── 【新增】Cross-Reference Check
│       — 对比多个来源对同一事实的陈述是否一致
│       — 实现：对同一 research question 的多次 search 结果做语义聚类
│
└── Correction Loop（修正循环）
    ├── 【新增】VerifiableClaim 标记
    │   — agent 输出时主动标记 claim 的可验证性
    │   — 在 system prompt 中加入标记指引
    ├── 【新增】Targeted Revision
    │   — 验证失败后，只修正受影响的段落，不重写全文
    │   — 实现：verifyCitations 中将 invalid 引用替换为 placeholder，
    │     再调用一次 AgentEngine 仅修正该段落
    └── 【新增】Uncertainty Propagation
        — 如果某条证据被标记为低置信度，引用它的所有下游结论都应降级
        — 实现：维护 evidence → claim → conclusion 的引用 DAG
```

**关键设计原则**：
- 验证不是"事后检查"，而是"运行时持续监督"
- 验证失败应当触发定向修正，而非仅标记警告
- 不确定性应该在整个推理链中传播

### 子系统三：可恢复的长时间研究执行（Resumable Research Execution）

**设计动机**：PipelineEngine 有 checkpoint/resume，但 AgentEngine 单次执行无状态。学术研究可能跨越多天。

**三级恢复机制**：

```
ResearchExecutionManager
├── Level 1: Intent Persistence（意图持久化）
│   └── 【新增】ResearchIntent 对象
│       — 持久化: research question, scope, hypotheses, methodology
│       — 即使会话完全重建，agent 也能"回忆"研究目标
│       — 存储: AgentSessionStore 新表 + ChatHistoryStore 的 summary
│
├── Level 2: Incremental Checkpoint（增量检查点）
│   ├── phase outputs（已有 PipelinePhaseState）
│   ├── actionLog for graph replay（已有）
│   └── 【新增】subTask-level checkpoint
│       — 当前是 phase 完成时 checkpoint
│       — 应在每个 subTask 完成后增量保存
│       — 实现: PipelineEngine.runSubTasks 的 onSubTaskComplete
│         中增加 auto-checkpoint 逻辑
│
├── Level 3: Context-aware Resume（上下文感知恢复）
│   ├── 用户主动暂停 → 保存完整状态，允许恢复
│   ├── 系统崩溃/超时 → 从最近 checkpoint 恢复
│   └── 【新增】Resume Briefing
│       — 恢复时不只是恢复状态，而是给 agent 注入 briefing:
│       — "You previously investigated X across 3 dimensions.
│       —  Dimension 1 (Methodology) is complete.
│       —  Dimension 2 (Results) is 60% done. Continue from here."
│
└── Progress Intelligence
    └── 【新增】Estimated Time Remaining
        — 基于历史执行数据估算剩余时间
        — 数据源: TokenBudgetEstimator 的校准数据 + 实际 phase 耗时
```

### 子系统四：知识积累与跨会话学习（Cross-Session Knowledge）

**已有基础**：
- ProfileManager 的用户维度（7 个维度 + 评分 + top facts）
- BrainTriggers 的自动学习
- ExperienceStore 的经验记录
- ToolMetricsManager 的工具指标
- ResearchGraphTracker 的引用图谱

**三层知识模型**：

```
KnowledgeSystem
├── Layer 1: User Model（已有 ProfileManager）
│   ├── 7 个维度 + 评分（已有）
│   ├── top facts（已有）
│   └── 【增强】Research Habit Learning
│       — 记录用户的研究模式：偏好综述 vs 批判性分析
│       — 偏好逐篇精读 vs 批量扫描
│       — 对哪些领域有先验知识
│
├── Layer 2: Library Model（已有 ResearchGraphTracker）
│   ├── citation network（已有 CitationNetwork）
│   ├── dimension attribution（已有）
│   └── 【增强】Library Intelligence
│       — 记录用户图书馆的领域分布
│       — 识别"高影响力论文"（被引用次数最多的）
│       — 识别"研究空白"（有引用但缺乏深入分析的论文簇）
│
└── Layer 3: Execution Model（已有 ExperienceStore）
    ├── tool usage patterns（已有）
    ├── error patterns（已有 agentErrors）
    └── 【增强】Research Strategy Learning
        — 哪些搜索策略在哪些领域有效
        — 哪些 dimension 定义产生了高质量的 investigation
        — 哪些证据收集模式导致高置信度的结论
```

### 子系统五：证据链完整性保障（Evidence Chain Integrity）

**设计动机**：这是学术 agent 最核心的独特需求。当前的 EvidenceStore 已有基础但缺少"链"的概念。

```
EvidenceChainSystem
├── Evidence Capture（已有 TaskEvidenceAdapter）
│   ├── 工具调用自动归档（已有）
│   ├── 分阶段标签（已有 setPhaseLabel）
│   └── 【新增】Provenance Recording
│       — 每条证据记录: 来源工具、参数、时间戳、调用时的 agent 状态
│       — 实现: TaskEvidenceAdapter.archive() 增加 provenance 字段
│
├── Evidence Indexing（已有基础）
│   ├── 按 paper 分组（已有）
│   ├── 按 phase 分组（已有）
│   └── 【新增】Semantic Index
│       — 对证据内容做 embedding，支持语义检索
│       — 当 agent 需要"关于 X 的证据"时，不用关键词匹配而是语义搜索
│
├── Evidence Quality
│   ├── 已归档（已有）
│   ├── 已引用 vs 未引用（已有）
│   └── 【新增】Evidence Freshness
│       — 对有时间敏感的研究（如医学），标记证据的"新鲜度"
│       — 新证据 vs 旧结论的冲突检测
│
└── Chain Visualization（新增）
    └── 为用户提供"证据链图谱"：
        — 研究问题 → 使用的工具 → 检索的论文 → 提取的要点 → 生成的结论
        — 每条边都可回溯到原始工具调用
        — 实现: ResearchGraphTracker 已有基础，需要前端可视化
```

---

## 四、实施优先级

### P0 — 立即可做（不需要新基础设施）

| # | 改进项 | 描述 | 预估工作量 |
|---|--------|------|-----------|
| 1 | ClaimSourceVerifier 升级为运行时验证 | 当前只在 `verifyContent` 最终输出时调用。应改为每轮工具调用后实时注册和验证 | 2-3 天 |
| 2 | ContextTruncator 加入 citation-weight | 修改 `score()` 函数，消息包含 `[[itemId:N]]` 引用时分数不被截断 | 半天 |
| 3 | research-task preset self-review 增强 | 已有 loop 配置，但只检查长度和引用存在。应加入内容质量评估 | 1-2 天 |

### P1 — 短期（需要新增模块，1-2 周）

| # | 改进项 | 描述 | 预估工作量 |
|---|--------|------|-----------|
| 4 | ContextLifecycleManager | 将 ContextBudgetManager + ContextTruncator + errorRecovery 统一为有明确阶段接口的类 | 3-5 天 |
| 5 | ContradictionDetector | 在 AgentEngine executeInternal 循环中，每轮工具调用后检查新结果是否与已建立事实矛盾 | 2-3 天 |
| 6 | Incremental Checkpoint | PipelineEngine runSubTasks 中增加 autoCheckpoint，每个 subTask 完成后自动保存 | 2-3 天 |

### P2 — 中期（需要新设计和实现，2-4 周）

| # | 改进项 | 描述 | 预估工作量 |
|---|--------|------|-----------|
| 7 | EvidenceChainSystem | EvidenceStore 增加 provenance 字段和 semantic index，需要 embedding 支持 | 1-2 周 |
| 8 | ResearchIntent Persistence | 研究意图持久化到 SQLite，恢复时自动注入 system prompt | 3-5 天 |
| 9 | VerificationSystem 统一接口 | 将三层 Verifier 统一为 `VerificationSystem.verify(content, context)`，加入 Correction Loop | 1 周 |

### P3 — 长期（研究型功能，4+ 周）

| # | 改进项 | 描述 | 预估工作量 |
|---|--------|------|-----------|
| 10 | Uncertainty Propagation | 维护 evidence → claim → conclusion 的 DAG，实现不确定性传播 | 2-3 周 |
| 11 | KnowledgeSystem 三层统一 | 将 ProfileManager、ExperienceStore、BrainTriggers 统一 | 2-3 周 |
| 12 | Chain Visualization | 前端证据链图谱可视化 | 3-4 周 |

---

## 五、场景对比：改进前后

### 论文综述场景

**改进前（当前）**：
```
用户: "帮我综述 transformer 在医学影像中的应用"
→ Pipeline: research-task 5 阶段线性执行
→ Phase 1→5 顺序执行
→ 输出: 综述报告 + 引用验证（仅最终）
```

**问题**：Phase 2 可能重复搜索同一篇论文；Phase 4 发现关键论文没读到但无法回溯；验证只在最终做。

**改进后（目标）**：
```
用户: "帮我综述 transformer 在医学影像中的应用"

→ ResearchIntent 持久化
→ Pipeline 执行:
  → Phase 1: 探索
    → 运行时验证: 每篇检索到的论文记录 relevance score
    → EvidenceChain: 自动归档所有检索结果
  → Phase 2: 深度研究（per dimension）
    → Incremental Checkpoint: 每个 dimension 完成后保存
    → ContradictionDetector: 检测不同来源的矛盾结论
    → CompletenessChecker: 确保每个维度有 ≥3 篇论文覆盖
    → self-review loop: 初稿 → 质量检查 → 修正 → 通过
  → Phase 3: 大纲
    → 引用图谱检查: 大纲中提到的每个主题是否有对应的证据
  → Phase 4: 写作（per section）
    → ContextLifecycle: 只注入相关论文的相关 section
    → 运行时验证: 每个 claim 实时检查是否有证据支撑
    → Targeted Revision: 如果引用无效，只修正该段
  → Phase 5: 审阅
    → 完整验证链: R9 + P1 + R10 + Cross-Reference
    → Uncertainty Propagation: 低置信度证据标记
→ 输出: 综述报告 + 置信度评分 + 证据链回溯链接 + 知识库更新
→ 知识积累: Profile 更新 research_domain score, BrainTriggers 学习新论文
```

---

## 六、核心设计原则

Leadero 的 harness 系统应围绕以下 5 个不可妥协的原则设计：

### 1. Evidence First（证据优先）

所有输出必须可追溯到工具调用，所有工具调用必须可追溯到来源。EvidenceChainSystem 是学术 agent 的脊柱。

### 2. Verification Embedded（验证内嵌）

验证不是最终步骤，而是每一轮执行的伴随物。运行时验证 → 阶段验证 → 最终验证，三层递进。

### 3. Context as Research Memory（上下文即研究记忆）

上下文管理不应该只是"塞更多进去"，而应该基于引用关系和证据链智能地保留/淘汰内容。

### 4. Resumable Cognition（可恢复的认知）

学术研究是长时间跨度的思维活动。harness 必须支持"停下来 → 恢复时继续思考"的完整循环，包括意图恢复和上下文重建。

### 5. Knowledge Accumulation（知识积累）

每次研究都应该让 agent "更聪明"——不仅是更好的 prompt，而是对用户研究习惯、图书馆内容、研究策略的持续学习。

---

## 七、与 OpenCode Harness 的本质差异

> OpenCode 的 harness 是一个"执行引擎"——核心抽象是"执行工具直到任务完成"。Leadero 的 harness 应该是一个"研究伙伴"——核心抽象是"建立可靠的证据链并形成可信的结论"。这不仅是功能差异，更是架构哲学的根本不同。OpenCode 追求效率（快速执行），Leadero 追求可信度（证据完整 + 引用准确 + 结论可追溯）。

---

## 附录：现有文件与改进项的映射

| 现有文件 | 所属子系统 | 改进项 |
|----------|-----------|--------|
| AgentEngine.ts | Execution Core | 加入 ContradictionDetector 调用点 |
| AgentStateMachine.ts | Execution Core | - |
| AgentApprovalManager.ts | Execution Core | - |
| PipelineEngine.ts | Execution Core | Incremental Checkpoint |
| ContextBudgetManager.ts | Context Management | → ContextLifecycleManager |
| ContextTruncator.ts | Context Management | citation-weight 评分 |
| ConversationCompactor.ts | Context Management | → ContextLifecycleManager |
| errorRecovery.ts | Context Management | → ContextLifecycleManager |
| TokenBudgetEstimator.ts | Context Management | 增强 ResearchIntent 估算 |
| initialContextBuilder.ts | Context Management | → ContextLifecycleManager |
| ContextBuilder.ts | Context Management | → ContextLifecycleManager |
| CitationVerifier.ts | Research Intelligence | → VerificationSystem |
| ClaimSourceVerifier.ts | Research Intelligence | 升级为运行时 + embedding |
| MetadataVerifier.ts | Research Intelligence | → VerificationSystem |
| EvidenceStore.ts | Research Intelligence | provenance + semantic index |
| ResearchGraphTracker.ts | Research Intelligence | → EvidenceChainSystem |
| CitationNetwork.ts | Research Intelligence | → EvidenceChainSystem |
| AgentSessionManager.ts | User Interface | - |
| AgentEventBus.ts | User Interface | - |
| UndoStore.ts | User Interface | - |
| ContextInfo.ts | User Interface | - |
| ProfileManager.ts | Knowledge | → KnowledgeSystem |
| ExperienceStore.ts | Knowledge | → KnowledgeSystem |
| BrainTriggers.ts | Knowledge | → KnowledgeSystem |
