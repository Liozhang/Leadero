# Domain Lens（领域透视）功能设计

> 日期: 2026-07-03
> 状态: 设计阶段（待 implementation plan）
> 关联: 扩展 `docs/design-academic-brain.md`、`docs/domain-discovery.md`

## 一、定位与目标

Leadero 当前的两大持久化系统（Academic Brain、Domain Discovery）都存在两个结构性空白：

1. **数据源局限于 Zotero 库内**——不支持用户在外部整理的笔记和文本
2. **缺少共识/矛盾/交叉维度的视图**——EvidenceChain 有底层数据，但没有面向用户的"领域共识状态"展示；矛盾检测是 in-memory 的，不跨会话

**Domain Lens** 是 Academic Brain 的扩展层，填补这两段空白。核心动作是**采集 → 入库 → 展示查询**三段式：

- **输入**：研究问题 + 多源数据（库内 item/collection + Zotero 笔记 + 手动文本）
- **处理**：复用 Brain 的 ConceptExtractor + EvidenceChain，新增四性 LLM 评估层
- **输出**：五个维度的持久化视图（共识 / 矛盾 / 开放 / 交叉 / 四性）+ 可导出为 Zotero 笔记

### 不是什么

| 不是什么 | 原因 |
|---|---|
| 不是独立新模块 | 数据层、Dashboard、Bridge 都复用 Brain |
| 不是网页抓取工具 | 不主动 fetch URL，外部内容必须用户主动提供 |
| 不是一次性报告 | 持久化入库，跨会话可查、可累积、可演化追踪 |
| 不是选题评估器 | 不评估用户的研究想法，只透视已有数据 |

## 二、核心价值

1. **矛盾发现为一等公民**——EvidenceChain 检测到的矛盾从 in-memory 升级为持久化追踪，含跨域矛盾和演化记录
2. **多源融合**——把外部笔记/文本纳入分析，突破 Zotero 库的天然边界
3. **累积型领域资产**——inquiry 是累积的，可跨次对比（同一研究问题几个月后再跑，看共识/矛盾演化）
4. **复用最大化**——共识/交叉维度完全复用 EvidenceChain + knowledge relations 实时计算，不重复存储

## 三、架构定位（方案 C：混合）

```
┌───────────────────────────────────────────────────┐
│  Brain Dashboard (XUL + React iframe)             │
│  ├─ 概览 / 概念 / 关系 / 摘要 / 管理（现有）        │
│  └─ 领域透视（新 tab）                              │
│      ├─ ItemLensView（单 item 透视）               │
│      └─ CollectionLensView（collection 透视）      │
└───────────────────────────────────────────────────┘
                    ↓ Bridge API
┌───────────────────────────────────────────────────┐
│  Domain Lens Service Layer                         │
│  ├─ 多源输入适配器（公共基础层，可被 Deep Research  │
│  │  等其他功能复用）                                │
│  ├─ 聚合查询引擎（共识/矛盾/开放/交叉，实时算）     │
│  ├─ 四性 LLM 评估器（绑定 inquiry）                 │
│  └─ 笔记导出器                                     │
└───────────────────────────────────────────────────┘
                    ↓
┌───────────────────────────────────────────────────┐
│  Brain 持久化层（已有，复用）                       │
│  ├─ leadero_academic_knowledge（概念/声明）         │
│  ├─ leadero_knowledge_relations（关系）             │
│  ├─ EvidenceChain（声明-证据双向链接）              │
│  └─ BeliefRevisor（信念生命周期）                   │
└───────────────────────────────────────────────────┘
                    +
┌───────────────────────────────────────────────────┐
│  Domain Lens 新表（4 张）                          │
│  ├─ leadero_lens_inquiries                        │
│  ├─ leadero_brain_property_annotations            │
│  ├─ leadero_external_sources                      │
│  └─ leadero_brain_contradictions                  │
└───────────────────────────────────────────────────┘
```

**核心架构赌注**：Domain Lens 与 Brain **共享同一份底层数据**——概念、声明、证据、关系都是同一套。Domain Lens 只新增"标注层"（四性）、"外部源层"（笔记/文本）、"持久化矛盾层"和"研究问题元数据"。如果未来证明领域透视需要 Brain 之外的大量实体（领域热度、外部领域映射等），再考虑分离。

## 四、数据模型

### 新增 4 张表

```sql
-- 1) 研究问题 + 数据源范围（每次"透视"的元数据）
CREATE TABLE IF NOT EXISTS leadero_lens_inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question TEXT NOT NULL,                  -- 研究问题
  scope_type TEXT NOT NULL,                -- 'single_item' | 'collection' | 'mixed'
  scope TEXT NOT NULL,                     -- JSON: {itemIds, collectionIds, noteIds, externalDocIds}
  status TEXT NOT NULL DEFAULT 'pending',  -- 'pending' | 'running' | 'done' | 'failed' | 'stale'
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  last_run_at INTEGER
);

-- 2) 四性标注（核心新数据，绑定 inquiry）
CREATE TABLE IF NOT EXISTS leadero_brain_property_annotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER NOT NULL REFERENCES leadero_lens_inquiries(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,               -- 'claim' | 'concept' | 'relation'
  target_id INTEGER NOT NULL,              -- 引用 leadero_academic_knowledge.id 等
  importance REAL,                         -- 0-1
  importance_reason TEXT,
  necessity REAL,
  necessity_reason TEXT,
  novelty REAL,
  novelty_reason TEXT,
  consensus_state TEXT,                    -- 'consensus' | 'controversial' | 'open'
  consensus_reason TEXT,
  computed_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  UNIQUE(inquiry_id, target_type, target_id)
);
CREATE INDEX IF NOT EXISTS idx_lens_anno_inquiry ON leadero_brain_property_annotations(inquiry_id);
CREATE INDEX IF NOT EXISTS idx_lens_anno_target ON leadero_brain_property_annotations(target_type, target_id);

-- 3) 外部源（用户主动粘贴的文本或导入的本地文件，不抓取 URL）
-- 注意：Zotero 原生笔记通过 inquiries.scope.noteIds 引用，不入此表
CREATE TABLE IF NOT EXISTS leadero_external_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_kind TEXT NOT NULL,               -- 'pasted_text' | 'imported_file'
  ref TEXT,                                -- 文件名（导入文件时）
  title TEXT,
  raw_text TEXT NOT NULL,
  added_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

-- 4) 矛盾追踪（持久化一等公民，含跨域矛盾）
CREATE TABLE IF NOT EXISTS leadero_brain_contradictions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inquiry_id INTEGER REFERENCES leadero_lens_inquiries(id) ON DELETE SET NULL,
                                           -- 可空：自动检测的矛盾不一定绑定 inquiry
  claim_id INTEGER,                        -- 被矛盾的声明（引用 knowledge.id）
  type TEXT NOT NULL,                      -- 'direct' | 'medium' | 'latent' | 'cross_domain'
  severity REAL NOT NULL DEFAULT 0.5,      -- 0-1
  stance_a TEXT,                           -- 一方立场自然语言描述
  stance_b TEXT,                           -- 另一方立场描述
  evidence_a_ids TEXT,                     -- JSON: 一方证据 evidence_id 数组
  evidence_b_ids TEXT,                     -- JSON: 另一方证据
  detected_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  resolved_at INTEGER,                     -- NULL = 仍活跃
  resolution TEXT,                         -- 解决说明
  status TEXT NOT NULL DEFAULT 'active'    -- 'active' | 'resolved' | 'archived'
);
CREATE INDEX IF NOT EXISTS idx_brain_contradictions_claim ON leadero_brain_contradictions(claim_id);
CREATE INDEX IF NOT EXISTS idx_brain_contradictions_status ON leadero_brain_contradictions(status);
CREATE INDEX IF NOT EXISTS idx_brain_contradictions_type ON leadero_brain_contradictions(type);
```

### 字段扩展

`leadero_knowledge_processing_log.source_type` 增加取值 `'external'`，新增 `source_ref` 列指向 `leadero_external_sources.id`（与现有 `item_id` 互斥）。Zotero 原生笔记继续走现有 `source_type='note'` 路径，不在此处区分。

### Brain Schema 版本迁移

Brain 当前 v6（已含 `status` 列）。Domain Lens 引入新表，**不修改现有 knowledge 表结构**，因此不触发 v7 迁移。新表通过 Domain Lens 自有的 schema 初始化器创建。

### 实时计算（不建表）

| 维度 | 算法 |
|---|---|
| 共识聚类 | 给定范围内的 claims，按 EvidenceChain 的 `Σsupport_weight − Σcontradict_weight` 聚类：`>0.3` 且 contradict 证据数 < 总证据数 20% = 共识 |
| 交叉连接 | 同一 concept/relation 被 `knowledge.domain` 字段中 ≥2 个 domain 引用即为跨域 |

## 五、多源输入机制

| 源类型 | 采集方式 | 入库路径 |
|---|---|---|
| 库内 item/collection | 复用 ConceptExtractor pipeline | 直接进 `leadero_academic_knowledge` |
| Zotero 原生笔记 | Brain 已支持（`brain.source.notes`） | 走现有路径；inquiry 通过 `scope.noteIds` 引用 |
| **手动粘贴文本（新）** | 用户在 inquiry 创建时粘贴到文本框 | 入 `external_sources`（source_kind='pasted_text'）→ ConceptExtractor 提取 → 概念入主表，source_ref 指向 external_sources.id |
| **导入本地文件（新）** | 用户选择 `.md`/`.txt` 文件 | 入 `external_sources`（source_kind='imported_file'），其余同上 |

**关键设计：**

1. **不抓取 URL**：用户提到的"调研 URL"作为**笔记里的引用**记录，Leadero 不主动 fetch
2. **去重**：手动文本与库内已有 item 重合时（基于标题/内容哈希），不重复入库概念，只创建 source 关联
3. **失败可见**：文本提取失败时显示警告，不静默跳过（CLAUDE.md：用户操作必须有反馈）
4. **公共基础层**：多源输入适配器设计为通用层，未来 Deep Research 也能复用（用同一 API 喂外部文本）

## 六、五维度定义

| 维度 | 类型 | 算法 | 输出 |
|---|---|---|---|
| **共识** | 聚合 | claim 的 `Σsupport − Σcontradict > 0.3` 且 contradict 证据数 < 总证据数 20% | 共识点列表 |
| **矛盾** | 聚合 + 持久化 | EvidenceChain 检测（direct/medium）→ 自动 sync 到 `leadero_brain_contradictions` 表；跨域矛盾 = 同 claim 被 ≥2 个 domain 的证据反对。**矛盾本身全库持久化（不绑定 inquiry），视图查询时按 `inquiry.scope` 过滤显示** | 矛盾列表（含演化追踪） |
| **开放** | 聚合 | 证据数 < 阈值（如 <3 条），或 netConfidence 在 `(−0.1, 0.1)` | 开放问题列表 |
| **交叉** | 聚合 | 同一 concept/relation 被 ≥2 个 domain 引用；方法迁移机会 = "A 域方法 + B 域问题"的 concept pair | 跨域连接列表 |
| **四性** | 判断 | LLM 对每个 claim/concept 评估，**绑定 inquiry 范围**，喂 EvidenceChain 聚合结果作为上下文 | 4 维评分（0-1）+ 文字理由 |

**核心设计决策：**

1. **聚合维度跨 inquiry 共享**：共识/矛盾/开放/交叉是基于 EvidenceChain + relations 的事实查询，**不依赖 inquiry**。inquiry 只是"过滤范围"。
2. **四性维度绑定 inquiry**：同一概念在不同研究问题下重要性不同，四性评分必须挂在 inquiry 上。
3. **LLM 评估上下文化**：四性评分不能让 LLM 凭空打分，必须喂 EvidenceChain 的聚合结果（"这个 claim 有 5 条 support / 0 contradict，覆盖 3 个 domain，请评估四性"），避免主观。
4. **矛盾自动 sync**：Brain 现有 EvidenceChain 的 in-memory contradictions → 自动写入 `leadero_brain_contradictions` 表。BeliefRevisor 每次降级时同时生成一条 `type='direct'` 的矛盾记录，让降级决策留痕可查。

## 七、item vs collection 差异化机制

**核心洞察**：单 item 和 collection 不是"范围大小"的差异，而是**视角差异**。单 item 是"个体立场分析"，collection 是"群体共识/分歧分析"。

| 维度 | 单 item 透视 | collection 透视 |
|---|---|---|
| **触发位置** | item 右键菜单 / Reader 工具栏 | collection 右键菜单 |
| **数据范围** | 该 item 的 claim + **全库作为对照基准** | collection 内所有 claim |
| **对照基准** | 必须扩到库内（"这篇 vs 领域"） | 可在集合内自洽（"集内 A vs B"） |
| **矛盾算法** | 这篇的 claim 与库内其他证据冲突 | 集合内证据互相冲突 |
| **共识算法** | 该 item 支持哪些已有共识 / 反对哪些 | 集合内一致支持的 claim |
| **四性对象** | 该文献的**核心贡献**（不是单 claim） | 集合共同**回答/未回答的研究问题** |
| **核心视图** | **立场雷达图**（这篇在 5-7 个争议点上的立场） | **对比矩阵**（文献 × 主张，谁支持谁反对，自动识别阵营） |
| **跨域视角** | 该 item 跨多少 domain | 集合内子领域之间的连接 |
| **导出笔记** | 挂为该 item 的子笔记 | 挂为集合下的独立笔记 |

**实现层面：**

- `inquiries.scope_type` 字段（`'single_item' | 'collection' | 'mixed'`）决定 pipeline 走哪条路径
- 单 item 透视自动扩展对照基准到全库（用户不需要选）
- collection 透视默认封闭在集合内，可选"扩展到全库"作为对照
- 视图组件两套：`ItemLensView`（立场雷达为主）、`CollectionLensView`（对比矩阵为主）
- **共享底层 pipeline**：五维度算法本身不变，差异封装在"数据范围参数"和"视图渲染层"，避免重复实现

## 八、触发模式

- **手动触发为主**：用户创建 inquiry → 点"开始透视" → 跑 pipeline → 入库 → 展示
- **Stale 标记**：inquiry 范围内 Brain 数据变化时（新概念/新证据），通过 Brain 现有 Triggers 在写入时检查相关 inquiry，标记其状态为 `stale`，UI 显示"数据已更新，建议重新评估"，**不自动重跑**
- **增量重算**：用户点"重算"时只重新跑四性 LLM 评估，聚合维度（共识/矛盾/开放/交叉）始终实时算
- **不加 Cron**：inquiry 是问题驱动的，不是周期性任务，不需要定时重跑

## 九、笔记导出

- **触发**："领域透视"tab 的"导出为 Zotero 笔记"按钮
- **格式**：结构化 markdown，按五维度分章节（共识 / 矛盾 / 开放 / 交叉 / 四性）
- **引用保留**：保留 `[[itemId:N]]` 内部引用，便于跳转
- **挂载位置**（取决于 scope_type）：
  - `single_item` → 笔记作为该 item 的子笔记
  - `collection` → 笔记作为该 collection 下的独立笔记
  - `mixed` → 创建为独立笔记，附数据源清单
- **矛盾章节特殊处理**：每条矛盾显示双方证据的链接，用户点击可跳转到原文
- **复用**：Zotero 原生 API `Zotero.EditorInstance.createNote` + Leadero 已有 docx 导出能力

## 十、视图设计

### Brain Dashboard 新增"领域透视"tab

```
┌─ 领域透视 ─────────────────────────────────────────────────┐
│  Inquiry: "transformer vs SSM 的共识差异"   [管理数据源]   │
│  范围: 12 篇文献 + 3 条笔记 + 1 个外部文本                │
│  状态: ✓ 已完成 (2026-07-02)                              │
│                                                            │
│  [共识 23] [矛盾 7] [开放 11] [交叉 5] [四性总览]         │
│                                                            │
│  ── 当前视图：矛盾 ──                                      │
│  ┌────────────────────────────────────────────────────┐   │
│  │ ⚠ direct · severity 0.85 · cross_domain            │   │
│  │ Claim: "SSM 在长序列任务上全面优于 Transformer"     │   │
│  │ A 方: [3 篇 SSM 论文] "在 16K+ 长度上 SSM 更优"     │   │
│  │ B 方: [2 篇 Longformer/BigBird] "在 32K+ 上仍竞争"  │   │
│  │ [追踪演化] [加入对话] [导出笔记]                    │   │
│  └────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────┘
```

### ItemLensView（单 item 透视，立场雷达）

```
       Claim A ······●  (该 item: support)
            ╱        ════ 领域共识立场
Claim B ●·····       (该 item: contradict)
            ╲
       Claim C ······●  (该 item: neutral)
       (5-7 个领域关键争议点，标出该 item 在每个点上的立场)
```

### CollectionLensView（collection 透视，对比矩阵）

```
                Paper1  Paper2  Paper3  Paper4  Paper5
Claim A          ✓       ✓       ✗       ✓       —
Claim B          ✓       —       ✗       ✓       ✓
Claim C          ✗       ✗       ✗       —       ✓
(✓=support ✗=contradict —=未涉及，自动识别阵营)
```

## 十一、Bridge API 扩展

```typescript
// lens.*
lens: {
  createInquiry: (question, scopeType, scope) => request('lens.createInquiry', {...}),
  listInquiries: () => request('lens.listInquiries'),
  runInquiry: (inquiryId) => request('lens.runInquiry', { inquiryId }),
  deleteInquiry: (inquiryId) => request('lens.deleteInquiry', { inquiryId }),
  getConsensus: (inquiryId) => request('lens.getConsensus', { inquiryId }),
  getContradictions: (inquiryId, filters?) => request('lens.getContradictions', { inquiryId, filters }),
  getOpenIssues: (inquiryId) => request('lens.getOpenIssues', { inquiryId }),
  getCrossDomain: (inquiryId) => request('lens.getCrossDomain', { inquiryId }),
  getPropertyAnnotations: (inquiryId, targetType?, targetId?) =>
    request('lens.getPropertyAnnotations', { inquiryId, targetType, targetId }),
  addExternalSource: (sourceKind, title, rawText) =>
    request('lens.addExternalSource', { sourceKind, title, rawText }),
  exportToNote: (inquiryId, parentId?) => request('lens.exportToNote', { inquiryId, parentId }),
}
```

## 十二、文件结构（计划）

```
src/core/lens/
  LensStore.ts                      -- 4 张新表 CRUD + 查询
  LensInquiryEngine.ts              -- inquiry 生命周期 + pipeline 编排
  LensAggregator.ts                 -- 共识/矛盾/开放/交叉的实时聚合算法
  LensPropertyAssessor.ts           -- 四性 LLM 评估器
  LensExternalSourceAdapter.ts      -- 多源输入适配器（公共层）
  LensNoteExporter.ts               -- 导出为 Zotero 笔记
  ContradictionSync.ts              -- EvidenceChain → contradictions 表同步
  schema.ts                         -- Domain Lens schema 初始化

src/core/skill/builtin/definitions/
  lens.ts                           -- 原子工具定义
src/core/skill/builtin/handlers/
  lens.ts                           -- handler 实现

src/ui/brain/
  (现有 BrainWindow.ts 扩展 tab 注册)

src/react/components/Lens/
  LensDashboard.tsx                 -- 主面板（嵌入 Brain Dashboard）
  LensInquiryCreator.tsx            -- 创建/编辑 inquiry
  LensConsensusView.tsx             -- 共识视图
  LensContradictionView.tsx         -- 矛盾视图
  LensOpenIssuesView.tsx            -- 开放问题视图
  LensCrossDomainView.tsx           -- 交叉视图
  LensPropertyOverview.tsx          -- 四性总览
  ItemLensView.tsx                  -- 单 item 立场雷达
  CollectionLensView.tsx            -- collection 对比矩阵
```

## 十三、实现路径

| Phase | 内容 | 核心价值 | 验收标志 |
|---|---|---|---|
| **P0 基础设施** | Schema 迁移（4 张新表）+ 多源输入适配器 + Bridge API 框架 + LensStore | 数据底座 | 能创建 inquiry、添加外部文本、查询聚合数据 |
| **P1 聚合透视** | EvidenceChain → contradictions 表 sync + 共识/矛盾/开放/交叉的聚合算法 + "领域透视" tab 框架 + 矛盾视图 | **核心价值：能看到矛盾**（用户最关心） | 用户能在单 item / collection 两种模式下看到 4 个聚合维度 |
| **P2 四性评估** | LLM prompt 设计（喂聚合上下文）+ property_annotations 写入 + 四性总览视图 | 完整五维度 | 五维度全部可用 |
| **P3 交互增强** | 矛盾演化追踪 + 跨域矛盾专项视图 + 对比矩阵/立场雷达 + 对话中引用透视结果 + inquiry 管理 UI + 笔记导出 | 深度使用 | 完整产品体验 |
| **P4 优化** | 性能缓存 + 验证（评分一致性、矛盾检测 recall）+ UI 打磨 + i18n 三层同步 | 生产级 | 通过审核，可发布 |

**关键里程碑**：P1 完成时即交付用户最关心的"矛盾发现"价值，不必等全部 Phase 完成。

## 十四、风险与未决

| 风险 | 缓解 |
|---|---|
| 四性评分一致性（LLM 主观） | 喂 EvidenceChain 聚合上下文 + 评分前定义明确 rubric + P4 做一致性验证 |
| 矛盾检测 recall（漏掉隐含矛盾） | `latent` 类型在 P3 引入专门 prompt 跨文献推理；P1 先交付 EvidenceChain 已检测的 |
| 性能（聚合实时算） | P0 用索引 + 范围限定（inquiry scope）；P4 必要时加缓存表 |
| Brain schema 污染 | 不修改现有表结构，新表独立；BeliefRevisor 集成只新增 sync 不改原逻辑 |
| 单 item 全库对照基准性能 | 单 item 透视时只取"相关 claim"（基于 concept 重叠）作为对照，不是全库扫描 |

## 十五、与现有功能的关系

| 现有功能 | 关系 |
|---|---|
| Academic Brain | **扩展**：复用 knowledge/relations/EvidenceChain/BeliefRevisor，新增 4 张表 + 1 个 Dashboard tab |
| Domain Discovery | **互补**：DD 做"领域内有什么"的统计挖掘，Domain Lens 做"领域对什么达成共识/还在吵"的状态透视。两者不重叠 |
| Deep Research | **未来受益**：多源输入适配器作为公共层，DR 未来也能用同一 API 喂外部文本 |
| Verification 系统 | **复用**：四性评分的 LLM 输出可走现有 CitationVerifier + ClaimSourceVerifier 验证 |
