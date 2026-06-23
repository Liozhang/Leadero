# Leadero Harness P2+P3 改进规划

> 基于 P0+P1 改进完成后的代码状态，规划剩余 11 项 P2/P3 改进。
> P0+P1（7 项）已全部实现并编译通过，参见 `harness-improvement-plan-2026-06-23.md`。

---

## 总览

| # | 改进 | 原始优先级 | 调整后 | 工作量 | 依赖 |
|---|------|-----------|---------|--------|------|
| 12 | extractItemIds 统一工具 | P2 | **P2-首批** | 0.5d | 无 |
| 10 | SemanticMemoryRetriever + EvidenceStore | P2 | **P2-首批** | 2d | 无 |
| 9 | CorrectionLoop 基础版 | P2 | **P2-第二批** | 3d | P1 #3 ✓ |
| 11 | ResearchProgressManager 语义化进度 | P2 | **P2-第二批** | 3d | 无 |
| 8 | HypothesisTree 基础版 (fork only) | P2 | **P2-第三批** | 5d | 无 |
| 18 | Experience Reflection 实现 | P3 | **P3-首批** | 3d | 无 |
| 15 | Evidence-Claim 可视化 Phase A (列表) | P3 | **P3-首批** | 2d | EvidenceChain ✓ |
| 17 | DimensionRegistry per-domain 验证 | P3 | **P3-首批** | 4d | 无 |
| 14 | BeliefRevisor 基础版 (标记矛盾) | P3 | **P3-中段** | 3d | EvidenceChain ✓ |
| 13 | KnowledgeSystem 统一接口 (薄代理) | P3 | **P3-后段** | 2d | #10 |
| 16 | PipelineEngine 有限并行 (reviewer only) | P3 | **P3-后段** | 2d | #8 可选 |
| | **总计** | | | | **31.5d** | |

---

## 依赖矩阵

```
#12 (0.5d) ── 独立
#10 (2d)  ── 独立，与 #12 并行
#9  (3d)  ── 依赖 P1 #3 CrossSoulValidator ✓
#11 (3d)  ── 独立，与 #9 并行
#8  (5d)  ── 独立（最大工作量）
#18 (3d)  ── 独立
#15 (2d)  ── 依赖 P1 #6 EvidenceChain ✓
#17 (4d)  ── 独立
#14 (3d)  ── 依赖 P1 #6 EvidenceChain ✓
#13 (2d)  ── 可选依赖 #10
#16 (2d)  ── 可选依赖 #8
```

---

## 并行化批次

```
Batch 1 (全部并行): #12 + #10          → 2.5d
Batch 2 (B1 完成后): #9 + #11         → 6d (并行)
Batch 3 (B2 完成后): #8               → 5d
Batch 4 (B3 完成后): #18 + #15 + #17    → 9d (并行)
Batch 5 (B4 完成后): #14 + #13 + #16    → 7d (并行)
```

---

## 优先级调整理由

| # | 调整 | 理由 |
|---|------|------|
| #12 | 提前到首批 | 0.5d 零风险，CLAUDE.md 要求"重复代码 ≥3 处立即提取" |
| #10 | 提前到首批 | 2d 低风险，解决"知识孤岛"评审问题 |
| #16 | 大幅推迟到末位 | 4d→2d(简化版)，高风险(Zotero DB 并发) + 低需求 |
| #13 | 拆分为薄代理 | 5d→2d，架构层统一短期无直接收益，CLAUDE.D 反对过度工程 |
| #14 | 拆分为标记矛盾 | 5d→3d，基础版只标记不做自动修订，降低复杂度 |
| #15 | 拆分 Phase A/B | 先做列表视图(2d)，图谱(3d)后续 |

---

## 改进项 #12: extractItemIds 统一工具 (0.5d)

### P0+P1 后状态
`ContextTruncator.ts:66` 已有 TODO 注释："parseItemIds should be extracted to a shared util"。同一模式在 `buildCompactBoundary`、`CitationVerifier`、`SessionSummarizer` 中重复 ≥3 处。

### 改动
- 新增 `src/utils/extractItemIds.ts` — 统一 `extractItemIds(content: string): number[]`
- 替换 `ContextTruncator.ts` 中的 `parseItemIds`
- 替换 `buildCompactBoundary` 中的引用提取
- 替换 `CitationVerifier` 中的引用提取
- 替换 `SessionSummarizer` 中的引用提取

### 风险：极低。纯重构，零行为变更。

---

## 改进项 #10: SemanticMemoryRetriever 集成 EvidenceStore (2d)

### P0+P1 后状态
EvidenceChain 和 EvidenceStore 有完整序列化，但 SemanticMemoryRetriever 的 `keywordSearch` 只搜索 MemoryManager facts、Profile observations、Session summaries，不检索 EvidenceStore。

### 改动
- 修改 `src/core/memory/SemanticMemoryRetriever.ts`
  - `keywordSearch()` 新增第四个源：从当前 pipeline session 的 EvidenceStore 搜索
- 修改 `research-task.ts` preset hooks
  - exploration/investigation buildMessage 中调用 SemanticMemoryRetriever 时传入当前 evidence

### 设计要点
- 基础版只做 pipeline 内 evidence + SemanticMemoryRetriever 集成，不做跨 session
- EvidenceStore 是 per-session 的，跨 session 需要额外持久化接口（P3）

---

## 改进项 #9: CorrectionLoop 基础版 (3d)

### P0+P1 后状态
CrossSoulValidator (P1 #3) 产生 `ReviewResult` 存入 `state.mutable._crossSoulReview`，但结果仅转为 warning 字符串，未驱动修正行为。section-writing 的 self-review loop 只做自我审查，无外部审查反馈。

### 改动
- 新增 `src/core/validation/CorrectionLoop.ts`
  - `generateRevisionPlan(reviewResult, reportContent, evidenceManifest): RevisionPlan`
  - 基础版不回退 phase，在 buildResult 时根据 RevisionPlan 对报告做一次修订 pass
- 修改 `research-task.ts` review phase onPhaseComplete
  - 当 `_crossSoulReview.overallAssessment === 'revise'` 时调用 CorrectionLoop

### 设计要点
- CorrectionLoop 基础版不回退到 writing phase（避免重新执行的复杂性）
- 而是在 buildResult 阶段，将 ReviewFinding 的 suggestion 转为结构化修订指令
- 与 #8 (HypothesisTree) 独立——CorrectionLoop 不需要分支

---

## 改进项 #11: ResearchProgressManager 语义化进度 (3d)

### P0+1 后状态
PipelineProgressEvent 已有 phase/dimension/section/warnings 信息，ActiveResearchView.tsx 显示进度条。但缺少语义化指标。

### 改动
- 新增 `src/core/pipeline/ResearchProgressManager.ts`
  - `getSemanticProgress(state): SemanticProgress` — evidence 充分度、维度覆盖度、置信度趋势
  - `getDirectionHint(state): DirectionHint` — on_track/exploring/narrowing/stuck/pivoting
- 修改 PipelineEngine `makeOnIteration` — 附加语义化指标到 progress event
- 修改 React UI `ActiveResearchView.tsx` — 消费新字段
- i18n 三层同步（FTL + i10n.d.ts + Bridge LOCALE_KEYS）

### 设计要点
- 方向性提示准确性依赖 stagnation 检测质量
- i18n 三层同步是反复踩坑点，需要严格验证

---

## 改进项 #8: HypothesisTree 基础版 (5d)

### P0+P1 后状态
EvidenceChain 提供了 claim-evidence 关联和序列化基础。PipelineEngine 仍是严格线性 `for` 循环，无分支概念。

### 改动
- 新增 `src/core/pipeline/HypothesisTree.ts`
  - `HypothesisNode`: id, parentId, hypothesis, status, evidenceIds, phaseSnapshots, confidence, children
  - `HypothesisTree`: root, nodes, activeNodeId
  - 核心方法: `fork()`, `abandon()`, `getActivePath()`, `snapshot()`
  - 暂不实现 `merge()`
  - 序列化：利用 `PipelinePhaseState.metadata` 扩展点
- 修改 `src/core/pipeline/types.ts` — RunState 新增 `hypothesisTree?`
- 修改 `PipelineEngine.ts` — 初始化 + forkPipeline/switchBranch 方法

### 设计要点
- phaseSnapshots 存储完整 phase output 会很大，需要截断策略
- 基础版先实现 preset 自动触发 fork（如 evidence 矛盾达到阈值时），后续再加 UI 手动 fork
- 不修改 `runPhases` 循环结构——fork 后仍线性执行子分支

### 风险
- 序列化大小控制（phase output 可能很大）
- UI 交互需要新 bridge 消息类型

---

## 改进项 #18: Experience Reflection 实现 (3d)

### P0+P1 后状态
ExperienceStore 有完整 CRUD + query + count。ToolMetricsManager 有 Welford 在线聚合。FailurePatternAnalyzer 有启发式失败检测。ReflectionEntry 类型已定义但无实现。AgentEngine 的 `triggerSessionReflection` 只做 cleanup，不做真正反思。

### 改动
- 新增 `src/core/experience/ExperienceReflector.ts`
  - `reflect(options): ReflectionInsight[]` — 分析 ExperienceStore 数据
  - 基础版纯统计（成功率趋势、高频失败工具、搜索策略对比），不调用 AI
- 修改 `AgentEngine.triggerSessionReflection` — 调用 ExperienceReflector 后写入结果
- 可选：新增 `leadero_reflections` 表持久化

---

## 改进项 #15: Evidence-Claim 可视化 Phase A (2d)

### P0+P1 后状态
EvidenceChain 已有 `getEvidenceForClaim`/`getClaimsForEvidence`/`getConfidenceForClaim` 完整 API。CompletedResearchView.tsx 有 Report/References tab。数据层就绪。

### 改动
- 新增 `src/react/components/Research/EvidenceMapView.tsx` — 列表视图（非图谱）
- 修改 `CompletedResearchView.tsx` — 添加 Evidence Map tab
- buildResult 将 EvidenceChain 状态写入 PipelineResult
- i18n 三层同步
- Phase B (图谱，3d) 后续再做

---

## 改进项 #17: DimensionRegistry per-domain 验证标准 (4d)

### P0+P1 后状态
DimensionRegistry 有 7 默认维度 + per-domain 持久化。qualityGate 的 CoverageCheck 使用通用阈值，不考虑 domain-specific 标准。

### 改动
- 修改 DimensionProposal 新增 `validationStandards` 字段
- 修改 DimensionRegistry.load() 返回带验证标准的维度
- 修改 qualityGate 逻辑参数化

---

## 改进项 #14: BeliefRevisor 基础版 (3d)

### P0+P1 后状态
EvidenceChain.detectContradictions() 已实现，但结果未被消费方使用。DriftDetector 只做时间衰减。

### 改动
- 新增 `src/core/knowledge/BeliefRevisor.ts`
  - `detectConflicts(brainStore): Conflict[]` — 利用 EvidenceChain + Brain concepts
  - 基础版只标记矛盾，不做自动修订
- AcademicBrainStore concepts 新增 `status: 'active' | 'contradicted'` 字段（需要 migration）

---

## 改进项 #13: KnowledgeSystem 统一接口 (2d)

### P0+P1 后状态
MemoryManager、ProfileManager、SemanticMemoryRetriever 各自独立，无统一入口。

### 改动
- 新增 `src/core/knowledge/KnowledgeSystem.ts`
  - 定义 `queryRelevantKnowledge()`, `restoreCognitiveState()`, `notifyContradiction()`, `injectSessionContext()` 接口
  - 薄代理实现：委托到现有 MemoryManager/Brain/Experience
  - 基础版只实现 `injectSessionContext()` 一个方法

---

## 改进项 #16: PipelineEngine 有限并行 (2d, 简化版)

### P0+1 后状态
PipelineEngine singleton 互斥。CrossSoulValidator 串行执行。

### 改动
- 修改 `PipelineEngine.ts`
  - `running` 改为 `Map<string, boolean>`（per-session）
  - 基础版：允许 reviewer agent 与主 pipeline 共存（同 session）
- 不做完全独立的两个研究并行

### 风险
- Zotero DB 并发写入需竞态保护
- EvidenceStore 的 `trackSave` + `pendingSaves` 在并发下可能不一致
