# Leadero Academic Agent Harness — 全面架构评审报告

> 基于设计文档 `academic-agent-harness-architecture.md` 的五大子系统标准，对当前 Leadero 代码库进行全面评审。
> 评审覆盖 Execution Core、Context Lifecycle、Research Intelligence、Knowledge System、Interaction Layer 五层。

---

## Executive Summary

| 子系统 | 评分 | 核心评价 |
|--------|------|---------|
| Execution Core | 4.5/10 | 单线程线性执行扎实，分支/回溯/异审空白 |
| Context Lifecycle | 6.5/10 | 引用感知截断超越设计标准，主动四阶段管理未落地 |
| Research Intelligence | 5.0/10 | 三层验证框架就绪但验证外挂，EvidenceChain 未实现 |
| Knowledge System | 6.0/10 | 五层记忆架构完整，信念修订和经验反思未实现 |
| Interaction Layer | 5.5/10 | Phase 进度条基础完成，语义化进度和证据可视化空白 |
| **综合** | **5.5/10** | **MVP 级学术 Agent，核心差异已识别但架构升级待实施** |

---

## 一、Execution Core 评审（4.5/10）

### 1.1 AgentEngine — 基础扎实，扩展不足

**符合度：C**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| ReAct 基础循环 | 完整稳健（executeInternal + toolExecutor + retry + cancel） | 9/10 |
| `reviewing` 状态 | 未实现（仅 4 状态：idle/thinking/executing/error） | 0/10 |
| 双 soul 执行模式 | 未实现（peer-reviewer 存在但 pipeline 未调用） | 0/10 |
| Stagnation 方向性检测 | 仅基础版（learnings/entities 计数差量） | 4/10 |
| idle timeout | 300s 可配置，pipeline 可覆盖 600s | 9/10 |

**关键差距**：
- `AgentStateMachine` 无 `reviewing` 状态，无法表达"被另一个 soul 审查"的语义
- 全局仅持有一个 `AgentStateMachine` 实例，不支持 soul 切换的隔离
- 验证仅在 `verifyContent`（execute 末尾）触发，不符合"Tier 1 Runtime Verification"设计

**改进**：
- P1: 扩展 `AgentStatus` 增加 `reviewing`，转换关系 `executing → reviewing → idle`
- P1: `execute()` 增加 `reviewerSoulId` 参数，主 soul 执行完后切换 reviewer soul 审查
- P1: stagnation 增加 query relevance 评分（连续 3 次 query 相似度 > 0.8 时触发警告）

### 1.2 PipelineEngine — 单线程执行完整，分支探索空白

**符合度：C**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| 线性 phase 序列 | 完整（runPhases + subTasks + loop） | 8/10 |
| Checkpoint/Resume | 完整（savePhaseState + loadPhaseState + onResume） | 9/10 |
| Ghost session 恢复 | 完整（启动时 executing → paused） | 9/10 |
| `pauseBefore`/`pauseAfter` | 逻辑完整但 preset 未启用 | 0/10（逻辑 8/10，启用 0/10） |
| HypothesisTree 分支 | 完全未实现 | 0/10 |
| `rewindToPhase` | 未实现（runPhases 是严格 for-loop） | 0/10 |
| 有限并行 | 未实现（singleton `running` 守卫） | 0/10 |
| Sub-task 并行 | 未实现（顺序 for-loop） | 0/10 |

**亮点**：
- `afterInit` hook + `onResume` hook 为 preset 提供状态重建入口，设计良好
- `actionLog` 截断到 200 条防止内存膨胀，兼顾 resume 需求
- EvidenceStore 每次新建独立实例，与 singleton chat agent 隔离

**关键差距**：
- HypothesisTree 是设计文档中最大的新增组件，当前零实现
- `pauseAfter` 是 P0 级改进（0.5d 工作量），但 preset 完全未使用

### 1.3 类型系统 — 抽象良好但扩展不足

**符合度：B**

- `PhaseDefinition.loop`（phase/subtask 两级 + shouldContinue 回调）设计优秀
- `qualityGate` 是 soft warning，与设计"Tier 2 不阻断"一致
- `EvidenceAdapter` 接口抽象良好，Task/Project 双后端分发模式与设计一致
- 缺少 `HypothesisNode`、`HypothesisTree`、`ReviewResult`、`ClaimEvidenceLink` 等设计中要求的类型

---

## 二、Context Lifecycle 评审（6.5/10）

### 2.1 ContextBuilder — stable/dynamic 分块优秀

**符合度：B**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| Stable/Dynamic 分块 | 优秀（Anthropic cache_control 优化） | 9/10 |
| Profile 注入 | 精准（score≥4 高分维度 + top 5 facts） | 8/10 |
| Brain context 注入 | 未集成到 ContextBuilder | 0/10 |
| Dimension learnings 注入 | 未集成（在 preset hooks 中实现） | 5/10 |
| sanitizeExternalContent | 防御 prompt injection | 9/10 |
| Rules 修改延迟生效 | 已认知（注释标注此权衡） | 8/10 |

**关键差距**：
- Brain context 质量门控注入由 `shared-hooks.ts` 的 `loadContexts` 实现，但仅用于 pipeline，不用于普通 chat
- ContextBuilder 本身不感知 evidence manifest（由 PipelineEngine 拼接）

### 2.2 ContextTruncator — 引用感知超越设计标准

**符合度：B+**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| `[[itemId:N]]` 引用保留 | 超越设计（扩展 cut point + "Lost references" 追加） | 10/10 |
| 两阶段截断策略 | 优秀（Phase 1 全清除 + Phase 2 评分截断） | 8/10 |
| Evidence-linked 评分（被后续引用提升优先级） | 未实现 | 0/10 |
| 淘汰回写 EvidenceStore | 未显式断言（理论上 onToolResult 即时归档已满足） | 5/10 |
| `alreadyTruncated` 防重复截断 | 实现良好 | 8/10 |

**亮点**：
- `[[itemId:N]]` 引用的处理比设计文档的描述更完善——不仅保留引用标记，还会扩展截断点避免切断引用上下文，并追加 "Lost references" 提醒
- `HIGH_VALUE_TOOLS`/`LOW_VALUE_TOOLS` 二分法简洁有效

**关键差距**：
- `scoreToolResult` 不检查"content 中的 itemId 是否被后续 assistant 消息引用"——一个已被 AI 引用到报告中的 evidence 比未引用的更重要，但当前评分无此区分

### 2.3 errorRecovery — 三级降级精良

**符合度：B+**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| 三级降级策略 | 精良（AI summary → aggressive truncate → hard truncate） | 9/10 |
| `buildCompactBoundary` 元数据 | 完整（keyItems/reason/tokensSaved） | 8/10 |
| `recoverPaperReferences` | 动态 budget，itemId 恢复完整 | 8/10 |
| 统一 restoration 流程 | 散落 3 处，无统一入口 | 3/10 |

### 2.4 ContextBudgetManager — 基础完整但常量硬编码

**符合度：B**

- 三级 PDF fallback（MinerU → native markdown → plain text）优秀
- `SYSTEM_PROMPT_RESERVE = 3000`/`OUTPUT_RESERVE = 4096` 硬编码，违反 CLAUDE.md
- `buildSectionLevelContext` 可能是死代码（需验证调用方）

---

## 三、Research Intelligence 评审（5.0/10）

### 3.1 EvidenceStore — 平铺存储，缺少图谱能力

**符合度：B-**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| 证据自动归档 | 完整（archiveIfNeeded 同步触发异步保存） | 9/10 |
| Dedup 去重 | 完整（per-type dedup key） | 8/10 |
| 置信度分级 | 完整（high/medium/low） | 7/10 |
| Claim-evidence 双向链接 | 未实现 | 0/10 |
| Evidence 版本化/矛盾标记 | 未实现 | 0/10 |
| 闭式引用宇宙 | 完整（buildCitationUniverse 限制写作阶段引用） | 9/10 |

**亮点**：
- `trackSave` 模式（保存失败时移除 entry + 清除 dedup key，允许重试）——对 Zotero API 不稳定的现实适配良好
- `flush()` 等待所有 pendingSaves（phase 间调用）——确保 evidence 一致性
- `getManifestSummary` 注入 system prompt 的 3000 字符上限——合理的 budget 控制

**关键差距**：
- Evidence 是平铺 entry 列表，没有 claim → evidence 映射，无法回答"这条 claim 由哪些 evidence 支撑"
- 没有 evidence 矛盾检测——一篇新论文推翻旧结论时，旧 evidence 不会被标记

### 3.2 三层验证 — 框架就绪但验证外挂

**符合度：C**

| 验证层 | 当前状态 | 评分 |
|--------|---------|------|
| CitationVerifier（itemId 存在性） | 完整，静态，<5ms | 8/10 |
| ClaimSourceVerifier（Jaccard 相似度） | 完整但粗糙（仅词袋匹配） | 5/10 |
| MetadataVerifier（元数据一致性） | 存在 | 6/10 |
| Tier 1 Runtime（每轮后验证） | 未实现（仅在 verifyContent 事后触发） | 0/10 |
| Tier 2 Phase（coverage/balance check） | 未实现（qualityGate 仅检查 outputLength/citations） | 0/10 |
| Tier 3 Final（cross-soul review） | 未实现（review phase 是同 soul 自审） | 0/10 |

**关键差距**：
- **验证外挂**：所有验证都在 `buildResult` 时触发，执行循环中无验证。如果 Phase 4 引用幻觉论文，到 Phase 5 才发现，整个 section 已基于幻觉展开
- **Jaccard 粗糙**：`SIMILARITY_THRESHOLD = 0.25` 是词袋匹配，语义相近但措辞不同时误判率高。设计文档要求增加 embedding 相似度作为第二层
- **同 soul 自审**：review phase 的 `shouldContinue` 由同一个 soul 判断，违反 CLAUDE.md「禁止自写自审」

### 3.3 ResearchGraphTracker — 维度追踪有效但孤岛化

**符合度：B**

- 维度追踪（Phase 1 后动态发现 + 回溯归属 explorationSearches）实现完整
- Token 匹配算法（英文 whitespace + CJK 2-char bigrams，阈值 0.15）合理
- **孤岛问题**：有状态 singleton 需要 preset.onResume 从 actionLog 重建，复杂度高
- 不支持 hypothesis-scoped 追踪

### 3.4 CitationNetwork — 引用分析基础完整

**符合度：B**

- 无状态单例设计正确（读取 metadata 即可，无需 reset）
- `findMetadataRelations` 的 shared-author/shared-tag/same-journal 计算合理
- **架构问题**：`analyzeResearchLineage` 反向调用 `AgentEngine.execute`，违反分层原则
- 未被 qualityGate 使用（citation balance check 缺失）

### 3.5 CrossSoulValidator — 完全未实现

**符合度：C（不符合）**

这是当前最大的架构缺口之一：
- 12 个 soul 存在，但 pipeline 内只用一个 soul
- `peer-reviewer` 和 `devils-advocate` 的认知方法论 prompt 已定义，但从未被 pipeline 调用
- 没有 soul 间通信协议
- 违反 CLAUDE.md「审核必须用不同子 agent，禁止自写自审」硬性原则

---

## 四、Knowledge System 评审（6.0/10）

### 4.1 Memory 系统 — 五层架构完整

**符合度：B+**

| 层 | 模块 | 状态 | 评分 |
|----|------|------|------|
| Rules | MemoryManager | stable 区自动注入 | 8/10 |
| Profile | ProfileManager | score≥4 注入 | 7/10 |
| Facts | MemoryManager | 按需拉取（memory tools） | 7/10 |
| Sessions | SessionSummarizer | AI 结构化摘要 | 6/10 |
| Brain | AcademicBrainStore | 质量门控注入 | 7/10 |

**关键差距**：
- 按需拉取模式（memory tools）合理，但缺少 query-aware 的预取（KnowledgeSystem.injectSessionContext）
- SemanticMemoryRetriever 不检索 EvidenceStore（evidence 和 memory 是两个孤岛）

### 4.2 Brain 系统 — 概念图谱基础完整

**符合度：B**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| 概念提取 | ConceptExtractor 实现 | 7/10 |
| 关系构建 | RelationBuilder（6 种关系类型） | 7/10 |
| 知识图谱查询 | getNetworkGraph BFS | 8/10 |
| 智能合并 | 同 concept+domain 保留最优 | 8/10 |
| 质量门控 | MIN_CONCEPTS=10 | 7/10 |
| 时间衰减 | 180 天 confidence 衰减到 0.5 | 7/10 |
| 矛盾检测 | 未实现 | 0/10 |
| 信念修订 | 未实现 | 0/10 |

**亮点**：
- 智能合并策略（保留更长的 description、更高的 level/confidence）——避免重复概念
- `BATCH_SIZE=900` SQLite 限制遵守——安全
- BrainContextBuilder 四道质量门控（embedding + related items + keyword cross-validation + author cross-validation）

**关键差距**：
- **数据分裂**：`MemoryManager.addKnowledge` 与 `AcademicBrainStore.storeKnowledge` 是两套平行的学术知识系统，数据不互通
- DriftDetector 只做时间衰减，不做语义矛盾检测
- `analyzeResearchLineage` 反向调用 AgentEngine（架构问题）

### 4.3 Experience 系统 — 记录完整，反思未实现

**符合度：B-**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| 工具调用日志 | ExperienceStore 完整 | 8/10 |
| 聚合统计 | ToolMetricsManager Welford 在线更新 | 8/10 |
| 失败模式检测 | FailurePatternAnalyzer 纯启发式 | 7/10 |
| Reflection | 类型已定义但无实现 | 0/10 |

**关键差距**：
- ExperienceReflection 在类型定义中存在但无实现——从模式中学习的关键能力缺失
- 工具经验数据未被 ContextBuilder 利用（chat 模式下 AI 不知道自己过去用某个工具的成功率）

### 4.4 KnowledgeSystem 统一接口 — 未实现

**符合度：C**

- 设计文档要求的 `KnowledgeSystem.queryRelevantKnowledge` / `restoreCognitiveState` / `notifyContradiction` / `injectSessionContext` 四个核心接口完全未定义
- 各记忆模块独立运作，无统一入口

---

## 五、Interaction Layer 评审（5.5/10）

### 5.1 Phase 进度 UI — 基础完成

**符合度：B**

- `ActiveResearchView.tsx` 的 5-phase 进度条（completed/active/pending 三态）实现完整
- `SubtaskList.tsx` 显示 dimensions/sections 列表
- quality warnings 折叠面板

**关键差距**：
- 无语义化进度（"evidence 充分度"、"维度覆盖度"）
- 无方向性提示（"on_track"/"exploring"/"stuck"）
- 无预估剩余时间

### 5.2 审批系统 — Phase 级审批未启用

**符合度：C**

- `AgentApprovalManager` 的 approval/continuation 机制完整
- pipeline 中被自动绕过（`resolveApproval(approvalId, 'allow_session')`）
- `pauseBefore`/`pauseAfter` 存在但 preset 未使用
- 用户无方向控制权

### 5.3 结果交付 — 半成品管理基础

**符合度：B**

- `CompletedResearchView.tsx` 的 Report/References tab + actions（Copy/Export/Open/Delete/Retry）
- `[[itemId:N]]` 可点击直达 Zotero
- EvidenceList 展示 evidence 时间线
- **缺失**：claim-evidence 映射可视化、contradiction panel、coverage radar

### 5.4 Soul & Routing — 12 个 soul 就绪但 pipeline 未利用

**符合度：C**

- 12 个预设 soul + AgentRouter 三级路由完整
- soul 作为独立人格的认知方法论注入（peer-reviewer、devils-advocate 等）实现良好
- **关键差距**：pipeline 内只用一个 soul，cross-soul validation 的架构完全未建立

---

## 六、Preset 实现评审（6.0/10）

### 6.1 research-task.ts（Deep Research 5-Phase）

**符合度：B+**

| 设计要求 | 当前状态 | 评分 |
|---------|---------|------|
| Phase 声明式定义 | 完整（5 phase + loop + qualityGate） | 9/10 |
| Pre-search | 完整（2 轮 30 篇） | 8/10 |
| 3 层引用验证 | 完整（R9 + P1 + R10） | 8/10 |
| Closed citation universe | 完整（buildCitationUniverse） | 9/10 |
| 跨维度 learnings 反馈 | 完整（investigation buildMessage 注入） | 8/10 |
| Section 自审循环 | 完整（self-review protocol + `<!-- self-review: pass/fail -->`） | 8/10 |
| Fallback 内容降级链 | 完整（section drafts → evidence entries → search queries） | 9/10 |
| Cross-soul review | 未实现（review phase 是同 soul 自审） | 0/10 |
| Cognitive resume | 未实现（onResume 重建 mutable 但无语义摘要） | 3/10 |
| CoverageCheck / CitationBalanceCheck | 未实现（qualityGate 仅检查 outputLength/citations） | 0/10 |

### 6.2 research-project.ts（Domain Discovery 4+3-Phase）

**符合度：B**

- Task/Project 双 preset 架构清晰
- EvidenceAdapter dispatcher 模式（Task→Zotero Notes / Project→SQLite）抽象良好
- 增量挖掘（incremental-project preset）设计前瞻
- ProjectEvidenceAdapter 大量 no-op（接口过大，暗示需要拆分）

### 6.3 shared-hooks.ts — 共享逻辑完整

**符合度：B+**

- 6 职责共享 handler（learnings + GraphTracker + evidence + citation network + Brain + entity tracking）实现完整
- `parseDimensions` 5 策略 fallback 鲁棒
- `MAX_LEARNINGS = 100` + `splice(0, 20)` FIFO 截断（LRU 会更好）

---

## 七、总体评估

### 7.1 与设计标准的关键差距

| # | 差距 | 子系统 | 优先级 | 工作量 |
|---|------|--------|--------|--------|
| 1 | pauseAfter 未启用 | Execution | P0 | 0.5d |
| 2 | ClaimSourceVerifier 缺 embedding 第二层 | Intelligence | P0 | 2d |
| 3 | CrossSoulValidator 未实现 | Intelligence | P1 | 3d |
| 4 | Evidence-linked 截断评分 | Context | P1 | 1d |
| 5 | Cognitive Resume Summary | Context | P1 | 2d |
| 6 | EvidenceChain claim-evidence 双向链接 | Intelligence | P1 | 3d |
| 7 | CoverageCheck / CitationBalanceCheck | Intelligence | P1 | 1d |
| 8 | HypothesisTree 基础版（fork, 不含 merge） | Execution | P2 | 5d |
| 9 | CorrectionLoop 基础版 | Intelligence | P2 | 3d |
| 10 | SemanticMemoryRetriever 不检索 EvidenceStore | Knowledge | P2 | 2d |
| 11 | ResearchProgressManager 语义化进度 | Interaction | P2 | 3d |
| 12 | ContextLifecycleManager 统一四阶段 | Context | P3 | 4d |
| 13 | KnowledgeSystem 统一接口 | Knowledge | P3 | 5d |
| 14 | BeliefRevisor 信念修订 | Knowledge | P3 | 5d |
| 15 | Evidence-Claim 可视化面板 | Interaction | P3 | 5d |
| 16 | PipelineEngine 有限并行 | Execution | P3 | 4d |
| 17 | DimensionRegistry per-domain 验证标准 | Execution | P3 | 4d |
| 18 | Experience Reflection 实现 | Knowledge | P3 | 3d |

### 7.2 已超越设计标准的部分

以下实现在某些方面超越了设计文档的文字描述：

| 实现 | 位置 | 超越之处 |
|------|------|---------|
| itemId 引用保护 | `ContextTruncator.ts:202-236` | 扩展 cut point + "Lost references" 追加，比设计 2.4 节更完善 |
| 三级降级策略 | `errorRecovery.ts:16-69` | AI summary → aggressive truncate → hard truncate，比设计描述更具体 |
| CompactBoundary 元数据 | `ContextTruncator.ts:261-307` | 结构化 keyItems 为未来 EvidenceChain 提供数据基础 |
| Closed citation universe | `research-task.ts:88-98` | 写作阶段限制引用范围，防止幻觉引用，设计中未详述此机制 |
| Evidence 自动归档 | `EvidenceStore.archiveIfNeeded` | 7 种工具类型的归档路由表 + trackSave 模式，工程设计精细 |

### 7.3 架构优势（应保持）

1. **声明式 Pipeline 架构**：`PhaseDefinition` + `PhaseHooks` 分离"做什么"和"怎么做"，新增 pipeline 只需定义 preset
2. **EvidenceAdapter dispatcher 模式**：Task（Zotero Notes）和 Project（SQLite）双后端，通过统一接口分发
3. **三层验证框架**：Citation → Claim → Metadata 的分层设计为 Tier 1/2/3 嵌入验证提供了扩展点
4. **Singleton + Cancel Token**：PipelineEngine 的单例互斥 + session 级 cancel token 是正确的 MVP 设计
5. **Provider feature-based 路由**：`TOOL_FEATURE_MAP` + `setActive/restore` 避免配置变更后 stale provider

### 7.4 架构风险

1. **自写自审**：当前 review phase 是同 soul 自审，违反 CLAUDE.md 硬性原则。长期运行会降低输出可信度
2. **验证外挂**：验证在 `buildResult` 时触发，执行循环中无验证。幻觉链（hallucination cascade）无法被及时阻断
3. **Brain/Memory 数据分裂**：两套学术知识系统并行，数据不互通，浪费 LLM 上下文预算
4. ** singleton 有状态依赖**：ResearchGraphTracker 和 CitationNetwork 作为 singleton 被 preset.onResume 重建，增加了恢复复杂度
5. **actionLog 截断（200 条）**：长时间运行的研究可能丢失早期 tool calls，导致 resume 时 GraphTracker replay 不完整

---

## 八、Top 10 改进优先级

### P0 — 立即可做（利用现有基础设施）

| # | 改进 | 文件 | 工作量 | 收益 |
|---|------|------|--------|------|
| 1 | **启用 `pauseAfter`** | `research-task.ts` exploration/outline phase | 0.5d | 用户获得研究方向控制权 |
| 2 | **ClaimSourceVerifier 增加 embedding 第二层** | `ClaimSourceVerifier.ts` | 2d | 减少语义相近时的误判率 |

### P1 — 短期（1-2 周）

| # | 改进 | 文件 | 工作量 | 收益 |
|---|------|------|--------|------|
| 3 | **CrossSoulValidator 基础版** | 新增 `CrossSoulValidator.ts` | 3d | 落实"异审原则" |
| 4 | **Evidence-linked 截断评分** | `ContextTruncator.ts` | 1d | 被引用证据不被误截断 |
| 5 | **Cognitive Resume Summary** | `PipelineEngine.ts` | 2d | 恢复后 AI 立即了解研究状态 |
| 6 | **EvidenceChain 双向链接** | 新增 `EvidenceChain.ts` | 3d | 证据可追溯性 |
| 7 | **CoverageCheck + CitationBalanceCheck** | `research-task.ts` qualityGate | 1d | 质量门控更全面 |

### P2 — 中期（2-4 周）

| # | 改进 | 工作量 | 收益 |
|---|------|--------|------|
| 8 | HypothesisTree 基础版（fork, 不含 merge） | 5d | 非线性研究支持 |
| 9 | CorrectionLoop 基础版 | 3d | 验证驱动改进 |
| 10 | SemanticMemoryRetriever 集成 EvidenceStore | 2d | 知识孤岛互通 |
| 11 | ResearchProgressManager 语义化进度 | 3d | 用户理解 agent 思考过程 |
| 12 | `extractItemIds` 统一工具 | 0.5d | 消除重复代码 |

### P3 — 长期（4+ 周）

| # | 改进 | 工作量 | 收益 |
|---|------|--------|------|
| 13 | KnowledgeSystem 统一接口 | 5d | 认知连续性 |
| 14 | BeliefRevisor 信念修订 | 5d | 知识演进 |
| 15 | PipelineEngine 有限并行 | 4d | 多研究线程 |
| 16 | HypothesisTree merge | 4d | 完整分支探索 |
| 17 | Evidence-Claim 可视化面板 | 5d | 可审计性 |
| 18 | Experience Reflection | 3d | 从模式中学习 |
| 19 | DimensionRegistry per-domain 验证 | 4d | 领域可插拔 |

---

## 九、结论

Leadero 的 Academic Agent Harness 已完成 **MVP 级实现**——线性 pipeline 执行、引用感知截断、三层验证框架、EvidenceStore 持久化、checkpoint/resume 这些核心能力已就绪且质量较高。在某些方面（itemId 引用保护、三级降级、closed citation universe）甚至超越了初步设计标准。

但**学术研究的核心认知需求**——分支探索（HypothesisTree）、内嵌验证（Verification Embedded）、交叉验证（Cross-Soul Validation）、信念修订（Belief Revision）、认知恢复（Resumable Cognition）——这些将 Academic Agent Harness 与 Coding Agent Harness 本质区分的能力，大部分仍处于"设计文档"阶段，尚未落地。

当前最大的风险是**验证外挂 + 自写自审**的组合：执行循环中无验证，最终审查是同 soul 自审。这意味着幻觉链无法被及时阻断，输出可信度依赖 LLM 自身的"良知"而非 harness 的架构保障。

**建议立即实施 P0 + P1 的 7 项改进**（约 12.5d 工作量），可在不重构现有架构的前提下显著提升 harness 的学术可信度。P2/P3 的改进可渐进式实施，避免一次性大重构。

---

> 评审日期：2026-06-23
> 设计标准：`docs/academic-agent-harness-architecture.md`
> 对比分析：`docs/coding-vs-academic-agent-harness-analysis.md`
