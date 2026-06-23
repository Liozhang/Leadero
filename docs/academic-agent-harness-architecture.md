# Leadero Academic Agent Harness — 完整架构设计

> 基于文档 1（Coding vs Academic Agent 根本性异同分析）的五大设计原则，结合 Leadero 现有代码架构的深度调研，设计面向 Zotero 插件的完整 Academic Agent Harness。

---

## Executive Summary

本设计将 Academic Agent Harness 组织为**五大子系统**，每层有明确的职责边界和数据流契约：

1. **Execution Core** — 研究生命周期管理，从线性 pipeline 演进为 hypothesis tree
2. **Context Lifecycle** — 从截断-压缩的被动管理，升级为主动的四阶段生命周期
3. **Research Intelligence** — 将验证从事后检查提升为内嵌的持续验证
4. **Knowledge System** — 从分散的记忆模块统一为认知连续性系统
5. **Interaction Layer** — 从状态报告升级为研究伙伴式交互

设计遵循五大原则：Evidence-First、Verification Embedded、Resumable Cognition、Cross-Soul Validation、Domain Pluggability。

---

## 架构全景

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         Zotero Desktop Environment                           │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌────────────────┐  │
│  │ Chat Window  │  │ Brain Panel  │  │ Research UI  │  │ Reader Panel   │  │
│  │ (iframe)     │  │ (iframe)     │  │ (iframe)     │  │ (native)       │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └───────┬────────┘  │
│         │                 │                  │                   │           │
│         └─────────────────┴──────────────────┴───────────────────┘           │
│                              PostMessage Bridge                               │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼──────────────────────────────────────────┐
│                      Layer 5: Interaction Layer                               │
│  AgentEventBus · AgentSessionManager · UndoStore · ResearchProgressManager │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼──────────────────────────────────────────┐
│                    Layer 1: Execution Core                                     │
│  ┌─────────────────┐  ┌──────────────────┐  ┌─────────────────────────┐    │
│  │ AgentEngine      │  │ PipelineEngine   │  │ HypothesisTree          │    │
│  │ (ReAct Loop)     │  │ (Phase Orchestr.)│  │ (Branching Research)     │    │
│  └────────┬────────┘  └────────┬─────────┘  └───────────┬─────────────┘    │
│           │                    │                        │                   │
│  ┌────────▼────────────────────▼────────────────────────▼───────────────┐  │
│  │ ToolExecutor · ApprovalManager · StateMachine · CheckpointManager     │  │
│  └─────────────────────────────────┬───────────────────────────────────┘  │
│                                     │                                      │
└─────────────────────────────────────┼──────────────────────────────────────┘
                                      │
┌─────────────────────────────────────┼──────────────────────────────────────┐
│                    Layer 2: Context Lifecycle                               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │ Acquisition  │  │ Retention    │  │ Eviction      │  │ Restoration  │  │
│  │ (获取)        │→ │ (保留)        │→ │ (淘汰)        │→ │ (恢复)       │  │
│  │ ContextBudget │  │ CompactStrat │  │ Truncator     │  │ ResumeRecon │  │
│  │ ItemResolver  │  │ EvidenceLink │  │ Compactor     │  │ CitationRec │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  └─────────────┘  │
└─────────────────────────────────────┬──────────────────────────────────────┘
                                      │
┌─────────────────────────────────────┼──────────────────────────────────────┐
│                Layer 3: Research Intelligence                              │
│  ┌────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐ │
│  │ EvidenceChain   │  │ VerificationSys │  │ CrossSoulValidator          │ │
│  │ (证据链图谱)    │  │ (内嵌验证)       │  │ (交叉验证引擎)              │ │
│  │ EvidenceStore   │  │ CitationVerif.  │  │ SoulDispatcher              │ │
│  │ EvidenceGraph   │  │ ClaimSourceVer. │  │ ReviewProtocol              │ │
│  │ ContradictionD │  │ MetadataVerif.  │  │ BeliefRevisor               │ │
│  └────────────────┘  └─────────────────┘  └─────────────────────────────┘ │
└─────────────────────────────────────┬──────────────────────────────────────┘
                                      │
┌─────────────────────────────────────┼──────────────────────────────────────┐
│                   Layer 4: Knowledge System                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │ MemoryStore  │  │ Brain        │  │ Experience    │  │ Profile     │  │
│  │ (五层记忆)    │  │ (知识图谱)    │  │ (工具经验)    │  │ (用户画像)   │  │
│  │ Rules/Facts  │  │ ConceptGraph │  │ Metrics       │  │ DomainPref  │  │
│  │ Sessions     │  │ RelationMap  │  │ FailPattern   │  │ ResearchSty│  │
│  │ SemanticRetr │  │ DriftDetect  │  │ Reflection    │  │ Learnings  │  │
│  └──────────────┘  └──────────────┘  └──────────────┘  └─────────────┘  │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## Layer 1: Execution Core — 研究生命周期管理

### 1.1 设计目标

将当前的线性 Pipeline 演进为支持**分支探索**和**跨阶段回溯**的研究生命周期引擎。

### 1.2 HypothesisTree（新增核心组件）

**问题**：当前 Pipeline 是线性 phase 序列，不支持"在 Phase 4 写作时发现 Phase 2 的盲点，回到 Phase 2 补充调查后继续写作"。研究本质是试错+方向重定，线性 pipeline 无法表达。

**设计**：

```typescript
interface HypothesisNode {
  id: string;                              // UUID
  parentId: string | null;                 // 父节点（null = root）
  hypothesis: string;                      // 研究假设文本
  status: 'active' | 'abandoned' | 'merged' | 'completed';
  createdAt: number;                        // timestamp
  evidenceIds: string[];                   // 支撑此假设的 evidence IDs
  phaseSnapshots: Map<string, PhaseOutput>; // 各 phase 在此节点下的输出
  confidence: number;                       // 0-1，基于证据充分度
  children: string[];                       // 子节点 IDs
}

interface HypothesisTree {
  root: HypothesisNode;
  nodes: Map<string, HypothesisNode>;
  activeNodeId: string;

  // 操作
  fork(nodeId: string, newHypothesis: string): string;      // 创建分支
  merge(sourceId: string, targetId: string): void;           // 合并分支
  abandon(nodeId: string, reason: string): void;             // 放弃分支
  getActivePath(): HypothesisNode[];                          // 获取当前活跃路径
  snapshot(phaseId: string, output: PhaseOutput): void;      // 在当前节点记录 phase 输出
}
```

**与现有 PipelineEngine 的关系**：

- HypothesisTree 作为 `RunState` 的新增字段，与现有 phaseOutputs/subTaskOutputs 并存
- Phase 执行完成后，输出同时写入 `phaseOutputs`（向后兼容）和 `HypothesisTree.snapshot()`
- 新增 `fork` 操作时，当前 phase 之前的 phase 输出被复制到新分支

**演进策略**（非一次性重写）：

```
Phase 1: 在 RunState.mutable 中添加 hypothesisTree 字段，手动管理分支
Phase 2: PipelineEngine 增加 fork/merge API，preset 可选择启用
Phase 3: HypothesisTree 成为 PipelineEngine 的一等公民，替代线性 phaseOutputs
```

### 1.3 PipelineEngine 增强设计

**当前状态**：线性 phase 序列 + sub-task + 局部 loop。singleton 互斥。

**目标状态**：

| 能力 | 当前 | 目标 |
|------|------|------|
| Phase 间回退 | 不支持（线性推进） | `rewindToPhase(targetPhase, hypothesisNode)` |
| 分支探索 | 不支持 | fork + 独立执行 + merge |
| 并行 Pipeline | 不支持（singleton） | 有限并行（max 2，共享 evidence layer） |
| Phase loop | outline/section 支持 | 所有 phase 可配置 |
| Sub-task 并行 | 顺序执行 | 可选并行（independent dimensions） |

**关键新增接口**：

```typescript
class PipelineEngine {
  // 现有接口保持不变

  // 新增：分支管理
  forkPipeline(sessionId: string, newHypothesis: string): Promise<string>;
  switchBranch(sessionId: string, branchId: string): Promise<void>;
  mergeBranch(sourceId: string, targetId: string): Promise<void>;

  // 新增：回退
  rewindToPhase(sessionId: string, phaseIndex: number): Promise<void>;

  // 新增：有限并行
  startParallelPipeline(preset, config, onProgress, sharedEvidenceStore?): Promise<string>;
}
```

### 1.4 AgentEngine 增强

**当前状态**：4 状态（idle/thinking/executing/error），单实例 singleton。

**增强方向**：

1. **状态扩展**：新增 `reviewing` 状态（cross-soul 验证阶段），区分"自己思考"和"被另一个 soul 审查"
2. **双 soul 执行模式**：AgentEngine 支持"主 soul 执行 → 切换到 reviewer soul 审查 → 回到主 soul 修订"的三步循环
3. **Stagnation 检测升级**：从简单的 learnings 计数改为**方向性判断**（连续 N 次搜索无新维度/无高相关性结果 = 可能需要重新定向）

### 1.5 Checkpoint 增强

**当前状态**：phase/sub-task 级 checkpoint，序列化到 MemoryStore。

**增强方向**：

1. **Hypothesis-scoped checkpoint**：每个 hypothesis node 有独立的 checkpoint，允许"回到分支 A 的 Phase 2 checkpoint 恢复"
2. **Cognitive Resume**：恢复时不是直接继续执行，而是生成"研究恢复摘要"（上次我们发现了什么、当前处于哪个分支、还有哪些待调查的维度），注入到恢复后的第一轮 prompt
3. **Incremental checkpoint**：不再只在 phase/subtask 边界保存，改为基于 evidence 累积量的增量保存（每新增 N 条 evidence 自动保存）

---

## Layer 2: Context Lifecycle — 四阶段管理

### 2.1 设计目标

将当前分散的 ContextTruncator + ConversationCompactor + errorRecovery 统一为主动的四阶段生命周期管理器。

### 2.2 ContextLifecycleManager（新增核心组件）

```typescript
interface ContextLifecycleManager {
  // 阶段 1: Acquisition — 决定什么信息进入 context
  acquire(sources: ContextSource[]): AcquiredContext;
  // - system prompt (stable + dynamic)
  // - conversation history
  // - evidence manifest (citation-aware)
  // - attached items (budget-aware)
  // - brain context (quality-gated)
  // - dimension learnings

  // 阶段 2: Retention — 决定什么信息保留
  retain(context: AcquiredContext, budget: TokenBudget): RetainedContext;
  // - 引用感知保留策略（[[itemId:N]] 不可丢弃）
  // - evidence 级保留（与 evidence store 同步）
  // - 知识层级保留（brain concepts > learnings > tool results）

  // 阶段 3: Eviction — 决定淘汰什么
  evict(context: RetainedContext, pressure: number): EvictedContext;
  // - 渐进式淘汰（先低价值 → 再中价值 → 高价值最后）
  // - 淘汰元数据保留（CompactBoundary 增强）
  // - evidence 引用恢复（recoverPaperReferences 增强）

  // 阶段 4: Restoration — 从淘汰中恢复
  restore(sessionId: string, phaseState: PhaseState): RestoredContext;
  // - evidence store 反序列化
  // - hypothesis tree 恢复
  // - cognitive resume summary 生成
  // - GraphTracker replay
}
```

### 2.3 与现有模块的映射

| 阶段 | 现有模块 | 增强方向 |
|------|---------|---------|
| Acquisition | ContextBuilder + ContextBudgetManager | 统一入口，增加 evidence manifest 优先级 |
| Retention | ContextTruncator（评分截断） | 增加 evidence-link 感知，被引用的 tool result 保留优先级提升 |
| Eviction | ContextTruncator + errorRecovery | 增加"淘汰但不遗忘"机制——淘汰到 evidence store 而非直接丢弃 |
| Restoration | preset.onResume + recoverPaperReferences | 统一恢复流程，增加 cognitive resume summary |

### 2.4 引用感知截断策略增强

**当前**：`[[itemId:N]]` 标记保留，但原文上下文丢失。

**增强**：

```
原始 tool result:
  "Smith (2023) 发现 transformer 在 X 任务上比 CNN 提升 15% [[itemId:42]]
   具体来说，在 3 个数据集上..."
       ↓ 截断
当前行为（保留引用，丢失上下文）:
  "[搜索结果摘要]... [[itemId:42]]"
       ↓ 增强
目标行为（evidence-linked 截断）:
  1. 原文写入 EvidenceStore（已实现）
  2. 截断后保留: "[关于 itemId:42 的证据摘要: transformer vs CNN 对比] [[itemId:42]]"
  3. 恢复时从 EvidenceStore 读取完整原文
```

关键：截断的不是内容本身（已持久化到 EvidenceStore），而是 context 中的**呈现形式**。恢复时可以从 EvidenceStore 重建。

---

## Layer 3: Research Intelligence — 内嵌验证

### 3.1 设计目标

将验证从 `buildResult` 时的事后检查提升为**分层嵌入执行循环**的持续验证。

### 3.2 三层验证 + 两层修正

```
┌─────────────────────────────────────────────────────────────────┐
│ Tier 1: Runtime Verification（每轮工具调用后）                    │
│ ────────────────────────────────────────                        │
│ • 轻量检查，不调用 AI，<5ms                                      │
│ • CitationVerifier: itemId 存在性（已实现）                       │
│ • ClaimSourceVerifier: Jaccard 相似度（已实现，阈值 0.25）        │
│ • 新增: EvidenceCompletenessCheck — 引用的 evidence 是否已归档    │
│ • 新增: StagnationDetector — 连续无新增 learnings 检测            │
│ → 输出: warnings 注入到下一轮 prompt（已实现）                    │
│ → 不阻断执行，不影响控制流（保持当前行为）                        │
└─────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ Tier 2: Phase Verification（每个 phase 完成时）                  │
│ ────────────────────────────────────────                        │
│ • 结构检查 + 轻量语义检查                                      │
│ • qualityGate（已实现，soft warning）                            │
│ • 新增: CoverageCheck — 维度覆盖度检查（是否遗漏重要方向）        │
│ • 新增: EvidenceDensityCheck — 每个 claim 的 evidence 支撑密度   │
│ • 新增: CitationBalanceCheck — 引用是否集中在单一来源/作者/年份    │
│ → 输出: phase warnings + 修正建议                                │
│ → 可选: 触发定向修正（见 Correction Loop）                       │
└─────────────────────────────────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│ Tier 3: Final Verification（最终输出时）                          │
│ ────────────────────────────────────────                        │
│ • 完整语义检查                                                    │
│ • 3 层引用验证（R9 invalid + P1 unread + R10 low-similarity）     │
│   （已实现）                                                     │
│ • 新增: CrossSoulReview — 用 peer-reviewer soul 审查最终报告       │
│ • 新增: ContradictionCheck — 报告内部是否存在自相矛盾              │
│ • 新增: MetadataConsistency — 引用的 title/year/author 是否准确   │
│ → 输出: 最终 confidence score + warnings                          │
└─────────────────────────────────────────────────────────────────┘
```

### 3.3 Correction Loop（新增）

**当前问题**：验证发现问题时，只标注 warning，不自动修正。Phase 4 写作时引用了一篇幻觉论文，到 Phase 5 才发现，整个 section 已经基于幻觉展开。

**设计**：

```typescript
interface CorrectionLoop {
  // 定向修正：验证失败时，针对特定问题生成修正指令
  targetRevision(
    issue: VerificationIssue,
    content: string,
    evidenceStore: EvidenceStore
  ): RevisionInstruction;

  // 不确定性传播：当一条 claim 的 evidence 支持度降低时，
  // 标记所有依赖此 claim 的下游内容
  propagateUncertainty(
    claimId: string,
    newConfidence: number
  ): AffectedClaims[];
}
```

**演进策略**：

```
Phase 1: Tier 2 的 phase warnings 增加"修正建议"字段（纯文本，不阻断）
Phase 2: section-writing 的 self-review loop 利用修正建议自动重写
Phase 3: Tier 3 的 CrossSoulReview 产生结构化 review → 触发修订 phase
```

### 3.4 EvidenceChain（证据链图谱）

**当前状态**：EvidenceStore 是平铺的 entry 列表，EvidenceAdapter 做简单分发。

**目标状态**：

```typescript
interface EvidenceChain {
  // 核心数据结构
  entries: Map<string, EvidenceNode>;
  claimLinks: Map<string, ClaimEvidenceLink>;  // claim → evidence 映射

  // 操作
  addEvidence(entry: EvidenceEntry): string;              // 添加证据，返回 ID
  linkClaimToEvidence(claimId: string, evidenceId: string,
                      relation: 'supports' | 'contradicts' | 'qualifies'): void;
  getEvidenceForClaim(claimId: string): LinkedEvidence[];  // claim → evidence 双向查询
  getClaimsForEvidence(evidenceId: string): LinkedClaim[];  // evidence → claim 反向查询
  getConfidenceForClaim(claimId: string): ClaimConfidence;  // 综合支撑强度

  // 矛盾检测
  detectContradictions(): Contradiction[];
  // 信念修订
  reviseBelief(evidenceId: string, newStatus: 'confirmed' | 'refuted' | 'outdated'): void;
}

interface EvidenceNode {
  id: string;
  type: 'pdf' | 'webpage' | 'search' | 'imported' | 'note';
  source: string;             // URL / itemId / query
  content: string;            // 全文或摘要
  confidence: 'high' | 'medium' | 'low';
  timestamp: number;
  status: 'active' | 'refuted' | 'outdated';
  contradictionIds: string[]; // 与之矛盾的其他 evidence IDs
}

interface ClaimEvidenceLink {
  claimId: string;            // AI 输出中的 claim 标识（位置+内容 hash）
  evidenceId: string;
  relation: 'supports' | 'contradicts' | 'qualifies';
  strength: number;           // 0-1
  source: 'agent' | 'verification';  // 是 agent 主动引用还是验证时发现的
}
```

**与现有 EvidenceStore 的关系**：

- EvidenceChain 包裹 EvidenceStore，增加 claim-evidence 双向链接和矛盾检测
- 现有 `archiveIfNeeded` 行为不变，只是在归档时额外建立 link
- ClaimSourceVerifier 的验证结果作为 link 的 `source: 'verification'` 标注

### 3.5 CrossSoulValidator（交叉验证引擎）

**当前问题**：phase loop 是同 soul 自审。CLAUDE.md 明确要求"审核必须用不同子 agent，禁止自写自审"，但当前 pipeline 未贯彻。

**设计**：

```typescript
interface CrossSoulValidator {
  // 结构化评审：用指定 soul 对内容进行审查
  review(params: {
    content: string;
    reviewerSoulId: string;       // peer-reviewer / devils-advocate
    context: ReviewContext;        // evidence manifest + outline
  }): Promise<ReviewResult>;

  // 评审结果整合：收集多个 reviewer 的意见，生成修正指令
  integrateReviews(reviews: ReviewResult[]): RevisionPlan;
}

interface ReviewResult {
  soulId: string;
  findings: ReviewFinding[];     // Observation + Why it matters + Suggested fix
  overallAssessment: 'approve' | 'revise' | 'reject';
  claimCritiques: Map<string, ClaimCritique>;  // claim-level 批评
}

interface ReviewFinding {
  type: 'logical_gap' | 'evidence_weak' | 'claim_unsupported' |
        'confirmation_bias' | 'structural_issue' | 'citation_problem';
  location: string;              // 报告中的位置
  severity: 'critical' | 'major' | 'minor';
  description: string;
  suggestion: string;
}
```

**集成到 Pipeline**：

```
Phase 4 (Writing) → Phase 5 (Self-Review, current)
  ↓ 增强
Phase 4 (Writing) → Phase 5 (Cross-Soul Review) → Phase 6 (Revision) → Phase 7 (Final)
```

或作为 Phase 4 sub-task loop 的增强：

```
section 写完 → self-review (current)
  ↓ 增强
section 写完 → self-review → cross-soul-review → revision
```

**Soul 通信协议**（新增）：

```typescript
interface SoulCommunicationProtocol {
  // 评审请求
  requestReview(params: ReviewRequest): Promise<ReviewResult>;
  // 修订请求
  requestRevision(params: RevisionRequest): Promise<string>;
  // 评审结果序列化（用于 checkpoint）
  serializeReview(review: ReviewResult): string;
  // 从序列化恢复
  deserializeReview(data: string): ReviewResult;
}
```

---

## Layer 4: Knowledge System — 认知连续性

### 4.1 设计目标

将当前分散的 MemoryManager / Brain / Experience / Profile 统一为面向**认知连续性**的知识系统。

### 4.2 KnowledgeSystem 统一接口

```typescript
interface KnowledgeSystem {
  // 跨 session 知识查询
  queryRelevantKnowledge(question: string, options?: {
    domain?: string;
    timeRange?: [number, number];
    maxResults?: number;
  }): Promise<KnowledgeEntry[]>;

  // 认知恢复：给定 sessionId，重建该研究的认知状态
  restoreCognitiveState(sessionId: string): Promise<CognitiveState>;

  // 知识演进通知：当新 evidence 与已有知识矛盾时
  notifyContradiction(newEvidence: EvidenceEntry, conflictingEntries: KnowledgeEntry[]): void;

  // 跨 session 知识继承：新 session 启动时，注入相关历史知识
  injectSessionContext(question: string): Promise<ContextBlock[]>;
}

interface CognitiveState {
  summary: string;               // 人类可读的研究恢复摘要
  activeHypotheses: string[];    // 当前活跃的研究假设
  coveredDimensions: string[];    // 已覆盖的维度
  pendingInvestigations: string[]; // 待调查的方向
  keyLearnings: string[];        // 关键发现
  evidenceCount: number;          // 已收集的证据数
  confidenceLevel: number;        // 整体置信度
}
```

### 4.3 与现有模块的映射

| 现有模块 | 在 KnowledgeSystem 中的角色 | 增强方向 |
|---------|--------------------------|---------|
| MemoryManager (Rules/Facts) | 声明式知识层 | 增加规则触发条件（不只是注入，还能主动触发 pipeline 行为） |
| AcademicBrainStore | 概念图谱层 | 增加 time-decay 自动衰减、矛盾自动检测 |
| ProfileManager | 用户认知模型 | 增加研究风格识别（偏好深度 vs 广度、学科偏向） |
| ExperienceStore | 工具执行经验 | 增加 Reflection 实现（从模式中学习，不只是记录） |
| SemanticMemoryRetriever | 语义检索层 | 与 EvidenceChain 集成，支持 evidence 级检索 |

### 4.4 Experience Reflection（新增）

**当前状态**：ExperienceStore 记录工具调用日志，ToolMetricsManager 聚合统计，FailurePatternAnalyzer 检测失败模式。类型定义中 ReflectionEntry 已存在但无实现。

**设计**：

```typescript
interface ExperienceReflection {
  // 从历史中提取模式
  reflect(options: {
    sessionId?: string;
    timeRange?: [number, number];
    toolId?: string;
  }): Promise<ReflectionInsight[]>;

  // 基于反思调整行为
  applyInsights(insights: ReflectionInsight[], context: ExecutionContext): BehaviorAdjustment[];
}

interface ReflectionInsight {
  type: 'pattern' | 'preference' | 'anti-pattern' | 'strategy';
  domain: 'tool_selection' | 'search_strategy' | 'evidence_quality' | 'writing_style';
  description: string;
  confidence: number;       // 基于样本量
  sampleSize: number;
  suggestion: string;       // 给 agent 的行为建议
}
```

### 4.5 信念修订（Belief Revision）

**当前状态**：Brain 概念一旦写入，没有显式的"被推翻"机制。DriftDetector 只做时间衰减，不做语义矛盾检测。

**设计**：

```typescript
interface BeliefRevisor {
  // 检测知识库中的矛盾
  detectConflicts(knowledgeStore: AcademicBrainStore): Conflict[];

  // 评估矛盾严重度
  assessConflict(conflict: Conflict): ConflictSeverity;

  // 执行信念修订
  revise(conflict: Conflict, strategy: 'replace' | 'qualify' | 'mark_uncertain'): void;
}

interface Conflict {
  sourceA: KnowledgeEntry;
  sourceB: KnowledgeEntry;
  type: 'direct_contradiction' | 'nuance_difference' | 'temporal_change';
  evidence: string[];        // 支持矛盾判断的 evidence IDs
}
```

---

## Layer 5: Interaction Layer — 研究伙伴式交互

### 5.1 设计目标

将当前的"状态报告式"交互升级为"研究伙伴式"交互——让用户理解 agent 的思考过程，在关键时刻介入，而不是全程监督或全程放任。

### 5.2 研究进度语义化

**当前状态**：Phase 进度条（5 个圆点）+ sub-task 列表 + quality warnings。

**增强方向**：

```typescript
interface ResearchProgressManager {
  // 语义化进度（不只是"phase 3/5"）
  getSemanticProgress(state: RunState): SemanticProgress;

  // 方向性提示（不只是"running"）
  getDirectionHint(state: RunState): DirectionHint;

  // 有意义的中断点建议
  suggestPausePoints(state: RunState): PausePoint[];
}

interface SemanticProgress {
  overallPhase: string;
  phaseLabel: string;          // i18n 友好的标签

  // 语义化指标
  dimensionsExplored: number;
  dimensionsTotal: number;
  evidenceCollected: number;
  evidenceQuality: 'building' | 'sufficient' | 'strong';
  coverageGaps: string[];      // "尚未覆盖的方向 X"
  confidenceTrend: 'rising' | 'stable' | 'declining';

  // 预估
  estimatedRemainingPhases: number;
  estimatedComplexity: 'low' | 'medium' | 'high';
}

interface DirectionHint {
  type: 'on_track' | 'exploring' | 'narrowing' | 'stuck' | 'pivoting';
  message: string;             // i18n 友好的描述
  suggestion?: string;         // 可选的用户操作建议
}
```

### 5.3 Phase-Level Human-in-the-Loop 增强

**当前状态**：`pauseBefore` / `pauseAfter` 字段存在但未被 preset 使用。`AgentApprovalManager` 在 pipeline 中被自动绕过。

**增强设计**：

```typescript
interface PhaseCheckpointConfig {
  // 关键 phase 边界强制暂停（需要用户确认方向）
  mandatoryPauseAfter: string[];  // ['exploration', 'outline']
  // 可选暂停（用户可以选择自动跳过）
  optionalPauseAfter: string[];   // ['investigation']
  // 暂停时展示的内容
  pauseContent: {
    summary: string;           // 到目前为止的摘要
    keyDecisions: string[];    // AI 做出的关键决策
    suggestedNextSteps: string[]; // 建议的下一步
    userOptions: ('continue' | 'pivot' | 'pause' | 'cancel')[];
  };
}
```

### 5.4 Evidence-Claim 可视化

**当前状态**：`EvidenceList.tsx` 展示 evidence 时间线，`CompletedResearchView.tsx` 展示 report + bibliography。但没有 evidence → claim 的映射可视化。

**增强方向**：

- 报告中每个 claim 的引用可点击（已实现 `[[itemId:N]]` → Zotero URI）
- 新增：Evidence Map 面板——显示 evidence 到 claim 的支撑关系图
- 新增：Contradiction Panel——显示 evidence 之间的矛盾关系
- 新增：Coverage Radar——多维度的 evidence 覆盖度雷达图

---

## 六、数据流总览

### 6.1 从用户发起到最终输出的完整数据流

```
用户: "综述 transformer 在医学影像中的应用"
  │
  ▼
[Interaction Layer] 接收请求，显示"正在准备研究..."
  │
  ▼
[Execution Core]
  ├─ PipelineEngine.startPipeline(researchTaskPreset, config)
  ├─ 创建 HypothesisTree(root: "综述 transformer 在医学影像中的应用")
  ├─ 创建 EvidenceChain()
  ├─ preset.beforePipeline → 创建 Zotero Collection
  │
  ▼
Phase 1: Exploration
  ├─ ContextLifecycle.acquire() → 构建 system prompt + evidence manifest
  ├─ AgentEngine.execute() → ReAct 循环
  │   ├─ search-online-papers → EvidenceChain.addEvidence()
  │   ├─ get-pdf-text → EvidenceChain.addEvidence()
  │   ├─ Research Intelligence Tier 1: 每轮工具调用后验证
  │   └─ ContextLifecycle.evict() → 引用感知截断
  ├─ parseDimensions → 生成 subTasks
  ├─ Research Intelligence Tier 2: qualityGate（维度覆盖度检查）
  ├─ pauseAfter('exploration') → 向用户展示"发现了 7 个维度，是否调整方向？"
  └─ HypothesisTree.snapshot('exploration', output)
  │
  ▼
Phase 2: Investigation (per dimension)
  ├─ 对每个 dimension:
  │   ├─ 注入跨维度 learnings + 当前维度已用 queries
  │   ├─ EvidenceChain.linkClaimToEvidence()
  │   ├─ StagnationDetector 检测
  │   └─ HypothesisTree.snapshot('investigation', output)
  ├─ Tier 2: evidence density check
  └─ pauseAfter('investigation') → 向用户展示各维度证据覆盖度
  │
  ▼
Phase 3: Outline
  ├─ AgentEngine.execute() → 生成大纲
  ├─ Tier 2: sections count check
  ├─ loop (maxIterations=2): outline 自审循环
  └─ HypothesisTree.snapshot('outline', output)
  │
  ▼
Phase 4: Section-Writing (per section)
  ├─ 对每个 section:
  │   ├─ 注入 closed citation universe + dimension summary
  │   ├─ EvidenceChain.linkClaimToEvidence()
  │   ├─ loop: self-review → (optional) cross-soul review → revision
  │   └─ HypothesisTree.snapshot('section-writing', output)
  └─ Tier 2: citation count + length check
  │
  ▼
Phase 5: Cross-Soul Review (新增/增强)
  ├─ CrossSoulValidator.review({reviewerSoulId: 'peer-reviewer'})
  ├─ CrossSoulValidator.review({reviewerSoulId: 'devils-advocate'})
  ├─ CrossSoulValidator.integrateReviews() → RevisionPlan
  └─ HypothesisTree.snapshot('review', output)
  │
  ▼
Phase 6: Final Synthesis (增强)
  ├─ 根据 RevisionPlan 修订报告
  ├─ EvidenceChain.getConfidenceForClaim() → 逐 claim 置信度
  ├─ EvidenceChain.detectContradictions() → 标记内部矛盾
  ├─ Tier 3: 完整验证（3 层引用 + 交叉审查 + 矛盾检查）
  ├─ calculateConfidence → 最终置信度
  └─ HypothesisTree.snapshot('final', output)
  │
  ▼
[Execution Core] buildResult
  ├─ 保存报告 Note (Zotero)
  ├─ 保存 Evidence Map Note
  ├─ 保存 Research Summary Note
  └─ BrainTriggers 同步
  │
  ▼
[Interaction Layer]
  ├─ CompletedResearchView: Report + References + Evidence Map
  ├─ Confidence Dashboard
  └─ Export / Edit / Retry
```

### 6.2 Resume 数据流

```
用户: "继续上次的研究"
  │
  ▼
[Execution Core]
  ├─ PipelineEngine.resumePipeline(sessionId)
  ├─ MemoryStore.loadPhaseState → currentPhaseIndex, hypothesisTree, evidenceChain
  ├─ ContextLifecycle.restore(sessionId, phaseState)
  │   ├─ EvidenceChain.deserialize()
  │   ├─ HypothesisTree.restore()
  │   └─ KnowledgeSystem.restoreCognitiveState() → CognitiveResume summary
  ├─ preset.onResume → GraphTracker replay, mutable 重建
  │
  ▼
AgentEngine.execute() — 注入 CognitiveResume summary 作为第一轮 context
  "## 研究恢复
   上次研究到 Phase 2 Investigation，维度 3/7 已完成。
   关键发现：X 方法在 Y 场景下效果显著。
   待调查：Z 方向尚未覆盖。"
  │
  ▼
继续从断点执行
```

---

## 七、接口定义汇总

### 7.1 核心新增接口

| 接口 | 层级 | 职责 | 与现有模块关系 |
|------|------|------|--------------|
| `HypothesisTree` | L1 Execution | 分支探索管理 | 新增 RunState 字段 |
| `CrossSoulValidator` | L3 Intelligence | 交叉验证 | 包裹 AgentEngine，切换 soul |
| `EvidenceChain` | L3 Intelligence | 证据链图谱 | 包裹 EvidenceStore |
| `CorrectionLoop` | L3 Intelligence | 定向修正 | 消费 Verification 输出 |
| `ContextLifecycleManager` | L2 Context | 四阶段管理 | 统一现有截断/压缩模块 |
| `KnowledgeSystem` | L4 Knowledge | 认知连续性 | 统一 Memory/Brain/Experience |
| `BeliefRevisor` | L4 Knowledge | 信念修订 | 包裹 AcademicBrainStore |
| `ResearchProgressManager` | L5 Interaction | 语义化进度 | 消费 RunState 数据 |
| `SoulCommunicationProtocol` | L3 Intelligence | Soul 间通信 | 新增，供 CrossSoulValidator 使用 |

### 7.2 现有模块增强清单

| 模块 | 增强内容 |
|------|---------|
| PipelineEngine | fork/merge API, rewindToPhase, 有限并行 |
| AgentEngine | `reviewing` 状态, 双 soul 执行模式, stagnation 升级 |
| EvidenceStore | 持久化 claim-evidence link, 矛盾标记 |
| ClaimSourceVerifier | 增加语义级验证（embedding 相似度作为第二层） |
| DimensionRegistry | 增加 per-domain validation 标准配置 |
| ToolRegistry | 增加 per-dimension 工具集配置 |
| ConversationCompactor | 增加 evidence-linked 截断策略 |
| ResearchGraphTracker | 支持 hypothesis-scoped 追踪 |

---

## 八、实施路线图

### P0 — 立即可做（利用现有基础设施）

| # | 改进 | 工作量 | 影响 |
|---|------|--------|------|
| 1 | 启用 `pauseAfter` 在 exploration/outline phase | 0.5d | 用户获得方向控制权 |
| 2 | Tier 2 增加 CoverageCheck 和 CitationBalanceCheck | 1d | 质量门控更全面 |
| 3 | ClaimSourceVerifier 增加 embedding 相似度作为第二层 | 2d | 减少误判率 |

### P1 — 短期（1-2 周）

| # | 改进 | 工作量 | 影响 |
|---|------|--------|------|
| 4 | EvidenceChain 包裹 EvidenceStore，增加 claim-evidence 双向链接 | 3d | 证据可追溯性 |
| 5 | Cognitive Resume summary（resume 时生成研究恢复摘要） | 2d | 用户体验显著提升 |
| 6 | CrossSoulValidator 基础版（peer-reviewer soul 审查最终报告） | 3d | 落实"异审原则" |

### P2 — 中期（2-4 周）

| # | 改进 | 工作量 | 影响 |
|---|------|--------|------|
| 7 | HypothesisTree 基础版（fork + branch 切换） | 5d | 非线性研究支持 |
| 8 | ContextLifecycleManager 统一四阶段管理 | 4d | 上下文管理一致性 |
| 9 | CorrectionLoop 基础版（phase warnings → 修正建议 → 自动修订） | 3d | 验证驱动改进 |
| 10 | ResearchProgressManager 语义化进度 | 3d | 用户理解 agent 思考过程 |

### P3 — 长期（4+ 周）

| # | 改进 | 工作量 | 影响 |
|---|------|--------|------|
| 11 | HypothesisTree 完整版（merge + rollback + cognitive path） | 7d | 完整非线性研究 |
| 12 | KnowledgeSystem 统一 + BeliefRevisor | 5d | 认知连续性 |
| 13 | PipelineEngine 有限并行 | 4d | 多研究线程 |
| 14 | Evidence-Claim 可视化面板 | 5d | 可审计性 |
| 15 | DimensionRegistry per-domain 验证标准 | 4d | 领域可插拔 |

---

## 九、不可妥协的设计原则

### 1. Evidence First
Evidence 是学术研究的原子单位，不是中间状态。所有 tool result 在返回 LLM 前先经过 evidence layer 判定。Evidence 有完整生命周期（created → verified → cited → potentially invalidated）。

### 2. Verification Embedded
验证分层嵌入执行循环，不是仅在最终输出时触发。Tier 1 (Runtime) 不阻断，Tier 2 (Phase) 产生修正建议，Tier 3 (Final) 决定最终质量。

### 3. Resumable Cognition
中断后不只是恢复 phase index，而是恢复认知状态。"上次我们发现了什么、当前处于哪个分支、还有哪些待调查的维度"必须在恢复后的第一轮 context 中明确呈现。

### 4. Cross-Soul Validation
禁止自写自审。最终报告必须经过至少一个认知立场对立的 soul 审查。交叉验证是架构组件，不是可选功能。

### 5. Domain Pluggability
Phase 定义从 DimensionRegistry 动态组装，不硬编码在 preset 中。学科专家可以贡献 dimension pack，每个 dimension 有自己的 tool chain、validation 标准、output schema。

---

> **下一步**：基于此设计标准，对当前 Leadero 代码库进行全面评审（文档 3）。
