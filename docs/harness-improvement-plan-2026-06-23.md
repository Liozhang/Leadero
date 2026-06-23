# Leadero Harness 改进规划 (P0+P1)

> 基于 `leadero-harness-review-2026-06-23.md` 评审报告的 7 项 P0/P1 改进，由 Opus agent team 制定详细实施计划。
> 综合了 3 个并行 agent（P0+快速改进 / CrossSoulValidator / EvidenceChain+Cognitive Resume）的独立规划。

---

## 总览

| # | 改进项 | 优先级 | 工期 | 依赖 | 负责模块 | 状态 |
|---|--------|--------|------|------|---------|------|
| 1 | 启用 `pauseAfter` | P0 | 0.5d | 无 | Execution | ✅ 完成 |
| 2 | ClaimSourceVerifier + embedding 第二层 | P0 | 2d | 无 | Intelligence | ✅ 完成 |
| 3 | CrossSoulValidator 基础版 | P1 | 3d | 无 | Intelligence | ✅ 完成 |
| 4 | Evidence-linked 截断评分 | P1 | 1d | 无 | Context | ✅ 完成 |
| 5 | Cognitive Resume Summary | P1 | 2d | #6（可选） | Context | ✅ 完成 |
| 6 | EvidenceChain 双向链接 | P1 | 3d | 无 | Intelligence | ✅ 完成 |
| 7 | CoverageCheck + CitationBalanceCheck | P1 | 1d | #1 | Intelligence | ✅ 完成 |
| | **总计** | | **12.5d** | | | **全部完成** |

---

## 关键发现：soulId Bug

在制定 CrossSoulValidator 计划时发现一个重要问题：

**PipelineEngine 所有 `agent.execute({ soulId: state.sessionId, ... })` 把 sessionId 字符串当作 soulId 传入**。`SoulManager.buildSystemPrompt('xxx-uuid')` 找不到该 ID → 回退到 **default soul**。

这意味着当前不是"同 soul 自审"，而是"default soul 执行 research-review prompt template"。P1 改进 #3 只修 review phase 的 reviewer 调用，不动其他 phase 以控制回归风险。

---

## 实施顺序与依赖关系

```
Week 1 (6.5d):
  Day 1: #1 pauseAfter (0.5d) ──────── 独立，零风险
  Day 1-2: #7 CoverageCheck (1d) ────────── 同文件 #1，集中改
  Day 2-3: #4 Evidence-linked (1d) ────────── 独立模块
  Day 2-4: #2 ClaimSourceVerifier (2d) ────── 最复杂，async 改造
  Day 2-4: #6 EvidenceChain 核心接口 (Day1-2) ─ 基础设施，供后续使用
  Day 3-5: #6 EvidenceChain 集成 (Day3)

Week 2 (6d):
  Day 5-6: #6 EvidenceChain 集成完成
  Day 6-8: #5 Cognitive Resume ────────── 可选利用 #6 的 contradictionsCount
  Day 8-10: #3 CrossSoulValidator ────────── 最复杂，最后单独评审
```

### 依赖矩阵

```
#1(pauseAfter) ─→ #7(CoverageCheck 在 outline 后生效更有效)
#6(EvidenceChain) ─→ #5(Cognitive Resume 可包含 contradictionsCount)
#1-4, #6-7 全部独立于 #3(CrossSoulValidator)
#2 完全独立
```

**建议**：#1-#4 和 #6 在 Week 1 完成（可并行），#3 和 #5 在 Week 2 完成。

---

## 改进项 #1：启用 `pauseAfter`（P0, 0.5d）

### 改动

`src/core/pipeline/presets/research-task.ts`：exploration 和 outline phase 配置加 `pauseAfter: true`。

```typescript
// exploration phase（约行 384）
maxSubTasks: MAX_DIMENSIONS,
pauseAfter: true,  // ← 新增

// outline phase（约行 420）
hasSubTasks: false,
maxSubTasks: MAX_SECTIONS,
pauseAfter: true,  // ← 新增
```

### 风险：极低

PipelineEngine 的 pauseAfter 逻辑已完整实现（行 606-623），preset 层面零风险。`onResume` 已支持证据/learnings/graph 重建。

---

## 改进项 #2：ClaimSourceVerifier + Embedding 第二层（P0, 2d）

### 架构：双层验证

```
Layer 1 (同步, <5ms): Jaccard 相似度 ≥ 0.25 → verified
  ↓ 失败
Layer 2 (异步, ~500ms): Embedding 余弦相似度 ≥ 0.55 → verified
  ↓ 仍失败
标记 [UNVERIFIED_CLAIM]
```

只对 Jaccard 失败的 claim 调 embedding（节省成本）。结果缓存复用。

### 文件改动

| 文件 | 改动 |
|------|------|
| `ClaimSourceVerifier.ts` | `verify()` 改 async；新增 `runEmbeddingRecheck()`；embedding 失败时降级到纯 Jaccard |
| `AgentEngine.ts` | `verifyContent()` 改 async；调用点加 await |

### 关键设计

- **Lazy init**: EmbeddingsManager 首次使用时动态 import，避免启动时加载
- **Batch embed**: `embedBatch()` 批量调用，result embedding 缓存到 `reset()` 之间
- **Graceful degradation**: embedding 不可用时 `embeddingDisabled = true`，静默降级
- **阈值**: `SIMILARITY_THRESHOLD = 0.25`（Jaccard），`EMBEDDING_SIMILARITY_THRESHOLD = 0.55`（余弦）

### 风险

| 风险 | 缓解 |
|------|------|
| async 改造扩散 | `verifyContent` 是私有方法，调用点有限 |
| embedding API 成本 | 只对 Jaccard 失败的 claim 调用；批量+缓存 |
| 用户未配置 embedding | catch 中降级，不阻塞主流程 |

---

## 改进项 #3：CrossSoulValidator 基础版（P1, 3d）

### 架构

```
Phase 4 (Writing) 完成
  → Phase 5 (Review, default soul, 现有)
    → onPhaseComplete: CrossSoulValidator.review()
      → 新建 AgentEngine.execute({
          soulId: 'peer-reviewer',
          conversationHistory: [],  // 不继承主 soul 历史
          allowedTools: REVIEWER_TOOLS, // 只读白名单
        })
      → parseReviewResult (JSON, 容错降级)
      → toWarnings → _qualityWarnings
  → buildResult (warnings 自动流入最终结果)
```

### 新增文件

```
src/core/validation/types.ts           — ReviewResult / ReviewFinding / ClaimCritique
src/core/validation/reviewPrompt.ts   — 结构化 review prompt + JSON schema
src/core/validation/parseReview.ts   — 三层降级 JSON 解析
src/core/validation/CrossSoulValidator.ts — 核心 review() + toWarnings()
```

### 关键设计

- **Context 隔离**: `conversationHistory: []` + `customInstructions: ''`，reviewer 不继承主 soul 历史
- **工具隔离**: `REVIEWER_TOOLS` 只含读权限工具（get-item, get-pdf-text, qa-paper-fulltext 等）
- **Cancel 共享**: `preserveCancel: true`，reviewer 响应主 pipeline 的暂停/取消
- **结果合并**: 通过 `_qualityWarnings` 自动流入 buildResult 的 warnings 数组
- **JSON 解析容错**: 三层降级（JSON.parse → 正则提取 → raw fallback）

### 风险

| 风险 | 缓解 |
|------|------|
| LLM 不严格遵循 JSON schema | 三层降级解析 + prompt 明确指令 |
| reviewer 执行时间过长 | idleTimeout 5min + prompt 限制 output < 2000 tokens |
| reviewer 引入新引用 | 工具白名单不含 search/import + R9 验证兜底 |
| 现有 soulId bug | P1 只修 review phase reviewer 调用，不改 PipelineEngine |

---

## 改进项 #4：Evidence-linked 截断评分（P1, 1d）

### 改动

`src/core/agent/ContextTruncator.ts`：`scoreToolResult` 增加被后续引用的 evidence 保留优先级。

### 算法

1. 预构建反向索引：扫 messages 中的 tool/assistant，建立 `referencedToolIndices: Set<number>`
2. 被引用的 tool result 评分 `score -= 12`（比 HIGH_VALUE_TOOLS 的 -8 更高优先级）
3. 仍受 `CLEAR_AGE_THRESHOLD` 和 `alreadyTruncated` 约束，不会被永久保留

### 关键设计

- **O(n) 性能**：预构建 Map 后 scoreToolResult 是 O(1) 查询
- **`parseItemIds` 辅助函数**：提取 `[[itemId:N]]`，Set 去重
- **注意**：与现有 itemId 提取逻辑（ContextTruncator 内 2 处 + errorRecovery 内 1 处）构成重复，符合"≥3 处提取"原则，应提取到 `src/utils/extractItemIds.ts`

---

## 改进项 #5：Cognitive Resume Summary（P1, 2d）

### 架构

```
resumePipeline(sessionId)
  → preset.onResume (现有，重建 evidence/learnings)
  → 新增: CognitiveResumeBuilder.build(state) → summary
  → 注入 state.mutable._cognitiveResumeSummary
  → Phase 1-5 的 buildMessage 检测 summary → prepend 到 user message (只注入一次)
```

### 新增文件

```
src/core/pipeline/CognitiveResumeBuilder.ts — build() + toPromptText()
```

### 输出示例

```
[Research Resume Context]
## Current Phase: Phase 3: Outline (drafting)
## Completed Dimensions (3/5): Leading Researchers, Methodology Trends, Clinical Trials
## Pending Dimensions (2/5): Funding Sources, Policy Impact
## Key Findings (top 5): ...
## Evidence Archive: 23 entries (12 high confidence)
## Outline Status: Drafted with 4 sections
Continue from where we left off.
```

### 关键设计

- **不持久化 summary 本身**：每次 resume 实时计算，避免"摘要与状态不一致"
- **长度控制**：keyFindings top-5（各 ≤200 字符），总输出 ≤ 2500 字符
- **只注入一次**：`_cognitiveResumeInjected: boolean` 标记防止重复注入
- **与 EvidenceChain 协作**：可选传入 chain 获取 `contradictionsCount`

---

## 改进项 #6：EvidenceChain 双向链接（P1, 3d）

### 架构

```typescript
class EvidenceChain {
  constructor(store: EvidenceStore);  // 包裹，不改源码

  // 包裹现有 API
  archiveIfNeeded(toolName, args, result, success): void;
  getEntries(): EvidenceEntry[];
  serialize(): string;  // 包含 store + links
  deserialize(data: string): boolean;  // 含旧格式兼容

  // 新增
  linkClaimToEvidence(claimId, evidenceId, relation, opts): void;
  getEvidenceForClaim(claimId): LinkedEvidence[];
  getClaimsForEvidence(evidenceId): LinkedClaim[];
  getConfidenceForClaim(claimId): ClaimConfidence;
  detectContradictions(): ContradictionRecord[];
}
```

### 链接建立时机

| 时机 | source | 说明 |
|------|--------|------|
| Agent 输出 `[[itemId:N]]`（writingHooks.onToolResult） | `agent` | AI 主动引用 |
| ClaimSourceVerifier 验证通过 | `verification` | 验证器确认匹配 |
| verifyCitations 最终审计 | `verification` | R9/P1/R10 结果 |

### 新增文件

```
src/core/research/evidenceChainTypes.ts  — 类型定义
src/core/research/EvidenceChain.ts           — 核心实现
```

### 关键设计

- **evidenceId** = 复用 `dedupKeyFor` 逻辑（稳定可重建）
- **claimId** = `phaseId:p{paraIdx}:{contentHash8}`（位置+内容 hash）
- **矛盾检测**：同 itemId 不同 confidence → medium 矛盾；同 claimId supports + contradicts → high 矛盾
- **序列化兼容**：旧格式（纯 EvidenceStore）自动识别，links 初始化为空
- **大小控制**：links 上限 1000 条 LRU

---

## 改进项 #7：CoverageCheck + CitationBalanceCheck（P1, 1d）

### 改动

`research-task.ts` 的 section-writing qualityGate + exploration onPhaseComplete。

### 两个新检查

**CoverageCheck**: 探索维度 vs 实际引用维度。覆盖率 < 50% 时 warning。
- 数据源：`mutable._discoveredDimensions`（新增，exploration 完成时写入）
- 通过 evidence store 的 `dimensionLabel` 或 GraphTracker 映射 itemId → dimension

**CitationBalanceCheck**: 检测引用过度集中。
- 单一来源 >40% → warning
- 单一作者 >50% cited items → warning
- 单一年份 >50% cited items → warning

### 关键设计

- 软警告（qualityGate 返回 string[]），不阻断 pipeline
- 所有 check 在 50+ 引用时才启用（数据量不足时不评估）
- warnings 通过现有 `_qualityWarnings` 通道自动流入 buildResult

---

## 新增文件总览

```
src/core/validation/types.ts              (#3 CrossSoulValidator)
src/core/validation/reviewPrompt.ts       (#3)
src/core/validation/parseReview.ts       (#3)
src/core/validation/CrossSoulValidator.ts (#3)
src/core/research/evidenceChainTypes.ts  (#6 EvidenceChain)
src/core/research/EvidenceChain.ts        (#6)
src/core/pipeline/CognitiveResumeBuilder.ts (#5 Cognitive Resume)
src/utils/extractItemIds.ts              (#4 共享 util)
```

修改文件：
```
src/core/pipeline/presets/research-task.ts  (#1, #3, #5, #7)
src/core/verification/ClaimSourceVerifier.ts (#2)
src/core/agent/AgentEngine.ts               (#2 连带)
src/core/agent/ContextTruncator.ts         (#4)
src/core/pipeline/PipelineEngine.ts        (#5 注入点)
src/core/pipeline/EvidenceAdapter.ts      (#6 getChain)
src/core/pipeline/types.ts                (#5 buildResumePrompt hook)
```

---

## 审核策略

按 CLAUDE.md 要求"独立审核"：
- 每个 P0/P1 改进项完成后，用不同子 agent 审核
- 审核覆盖：问题真实性（设计是否解决背景问题）+ 代码正确性（边界、错误处理、类型安全）
- 所有改进完成后，再做一次全量审核（3 个改进项为一组）
