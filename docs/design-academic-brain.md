# Leadero 学术脑 (Academic Brain) 设计方案

> 日期: 2026-05-25（2026-06-23 更新）
> 状态: ✅ 已实现 — `src/core/brain/AcademicBrainStore.ts` + `src/ui/brain/BrainWindowBridge.ts` + `src/core/skill/builtin/handlers/brain.ts`
> 最新改进: Brain schema v6（新增 `status` 列支持信念生命周期）、BeliefRevisor（基于 EvidenceChain 的矛盾冲突自动降级）、EvidenceChain（声明-证据双向链接与矛盾检测）

## 一、系统定位

"学术脑" 是 Leadero 的增量知识管理子系统。从 Zotero 文库（论文、标注、笔记）中提取结构化学术知识，建立五层抽象模型（Level 1-5），以触发式（trigger-based）方式学习。

### 核心原则

1. **Zotero 文献库为唯一真实来源** — 论文和 Zotero 数据是主数据源
2. **对话是"窃窃私语"** — 不自动学习对话内容，仅极少数情况（产生真正学术洞见）才考虑内化
3. **不记录用户隐私** — 仅关注学术、学习内容
4. **触发式而非持续后台** — 用户启动文献库/集合/新增文献/笔记时触发消化
5. **提取公共可迁移知识** — 概念、路线、流程、方法论，而非具体参数值

### 不是什么

| 不是什么 | 原因 |
|---|---|
| 不是行为追踪器 | 不记录打开频率、停留时长 |
| 不是持续后台学习者 | 必须由用户动作触发 |
| 不是聊天记录归档 | 对话不自动学习 |
| 不是通用 RAG | 返回抽象概念，非原文片段 |

---

## 二、知识抽象五级模型

```
Level 5: 元范式 (Meta-Paradigm)    "深度学习从监督学习转向自监督学习"        ✅ 提取
Level 4: 理论框架 (Framework)      "Transformer self-attention 实现全局依赖"  ✅ 提取
Level 3: 方法论 (Methodology)      "两阶段检索范式：先召回后重排"             ✅ 提取
Level 2: 具体方法 (Method)         "ColBERT 用 late interaction 替代全交互"   ⚡ 条件提取
Level 1: 实现细节 (Detail)         "batch_size=32, lr=3e-5"                  ❌ 不提取
```

### 判断标准

| 维度 | 提取 | 不提取 |
|---|---|---|
| 时间稳定性 | 理论、范式、方法论（数年不变） | 超参数、API参数、版本号 |
| 领域可迁移性 | 概念路线、评估范式、实验设计思路 | 特定数据集上的数值 |
| 抽象层级 | "为什么这样做"（原理） | "具体怎么配"（配置） |
| 重现价值 | 对理解领域至关重要 | 只有复现该实验时才需要 |

### 例外：领域关键数值

即使层级较低也要提取的"基石数值"：
- ImageNet 1000 类 / ~130 万训练图片
- 人类工作记忆容量 7±2（Miller's Law）
- 判断标准："另一个研究者是否有用"

---

## 三、触发式学习

### 触发事件

| 触发事件 | 提取范围 | 优先级 |
|---|---|---|
| 新增论文到库 | 元数据+摘要（有PDF则含正文） | 高 |
| 添加/编辑标注 | 标注 + 所在段落上下文 | 最高 |
| 写/编辑笔记 | 笔记全文 + 关联论文 | 高 |
| 打开集合 | 集合内论文标题+摘要（概览级） | 中 |
| 主动发起 Digest | 用户指定范围 | 最高 |

### 处理管道

```
触发事件
  → [1] 事件过滤器（去重、节流、检查 brain.enabled）
  → [2] 内容采集器（Zotero API 获取元数据/PDF/标注/笔记）
  → [3] 知识提取器（LLM 五级抽象提取）
  → [4] 质量过滤器（过滤 L1、低置信度、重复）
  → [5] 知识融合器（去重合并、更新 occurrence_count）
  → [6] 存储（写入 knowledge + relations + 向量索引）
```

### 对话处理策略

对话内容分四类：

| 类型 | 例子 | 处理 |
|---|---|---|
| 学术洞见 | "对比学习和度量学习本质都是学距离空间" | 经质量过滤后提取 |
| 事实确认 | "这篇论文用了什么数据集？" | 不提取 |
| 个人偏好 | "我喜欢 APA 格式" | 走 profile 系统 |
| 非正式闲聊 | — | 不提取 |

保守原则：默认不学习对话，会话总结时由 LLM 判断是否产生学术洞见，用户可在设置中开启/关闭。

---

## 四、Settings 面板设计

### 位置
独立类别，位于"聊天与交互"之后，CSS 图标色用紫色系。

### Preference Keys

```typescript
"brain.enabled"              : boolean  // default: false
"brain.manualOnly"           : boolean  // default: true
"brain.source.papers"        : boolean  // default: true
"brain.source.annotations"   : boolean  // default: true
"brain.source.notes"         : boolean  // default: true
"brain.source.conversations" : boolean  // default: false
"brain.abstractionLevel"     : string   // default: "L3"
"brain.batchLimit"           : number   // default: 5
"brain.confidenceThreshold"  : number   // default: 0.5
"brain.excludedCollections"  : string   // default: ""
"brain.excludedTags"         : string   // default: ""
"brain.autoCleanup"          : boolean  // default: false
"brain.cleanupInterval"      : number   // default: 7
"brain.tokenWarningAccepted" : boolean  // default: false
```

### Token 成本警告

- 首次启用 `brain.enabled` 时弹出确认对话框
- 必须点"我已了解"才能设置 `brain.tokenWarningAccepted = true`
- checkbox 在 `tokenWarningAccepted === false` 时禁用

### 设置面板布局

```
╔═══════════════════════════════════════════════════════════════╗
║  🧠 学术脑                                                    ║
║  从你的文献库中构建个人学术知识图谱                               ║
╠═══════════════════════════════════════════════════════════════╣
║  ┌── ⚠ Token 成本警告 ────────────────────────────────────┐  ║
║  │  学术脑功能需要大量 AI Token                              │  ║
║  │  知识提取和关系推理会消耗显著数量的 Token                   │  ║
║  │  建议使用高性价比模型作为学术脑的处理模型                    │  ║
║  │                     [ 我已了解，启用学术脑 ]               │  ║
║  └─────────────────────────────────────────────────────────┘  ║
║                                                               ║
║  ☐ 启用学术脑功能    ☐ 手动模式（不自动触发）                   ║
║                                                               ║
║  ── 知识来源 ──                                               ║
║  ☑ 论文元数据与全文   ☑ 标注与高亮   ☑ 笔记                    ║
║  ☐ 对话内容（需用户确认，默认关闭）                             ║
║                                                               ║
║  ── 提取策略 ──                                               ║
║  抽象层级: [自动(全部层级) ▼]                                  ║
║  批量上限: [10] 篇/次    置信度阈值: [60]%                      ║
║                                                               ║
║  ── 排除规则 ──                                               ║
║  排除集合: [____________]  排除标签: [____________]             ║
║                                                               ║
║  ── 数据管理 ──                                               ║
║  知识库: 已提取 1,234 条知识，234 条关系                        ║
║  ☑ 自动清理孤立知识 (每 [30] 天)                               ║
║          [导出知识库]  [清空知识库]  [重建索引]                   ║
╚═══════════════════════════════════════════════════════════════╝
```

---

## 五、Brain Dashboard UI

### 入口
Tools → Leadero → 学术脑

独立 XUL 窗口 (1100×750)，内嵌 React iframe，左侧导航 + 右侧内容区。

### 概览视图

```
┌──────────────────────────────────────────────────────────────────────┐
│  🧠 学术脑                              [搜索框]  [设置⚙]  [关闭✕]   │
├────────┬─────────────────────────────────────────────────────────────┤
│        │                                                             │
│  概览   │  ┌─ 知识总览 ─────────────────────────────────────────┐   │
│  ●     │  │                                                       │   │
│        │  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │   │
│  概念   │  │ │ 1,234    │ │ 234      │ │ 89       │ │ 567    │ │   │
│  ○     │  │ │ 知识条目  │ │ 概念关系  │ │ 覆盖论文  │ │本周新增 │ │   │
│        │  │ └──────────┘ └──────────┘ └──────────┘ └────────┘ │   │
│  关系   │  │                                                       │   │
│  ○     │  │  提取进度 ████████████████░░░░  1,234/1,890 篇已处理 │   │
│        │  │                                        [继续提取]     │   │
│  摘要   │  │                                                       │   │
│  ○     │  │  ── 最近活动 ──                                        │   │
│        │  │  📄 "Attention Is All You Need" → 5个新概念            │   │
│  管理   │  │  📝 标注提取: "BERT" → 3个新关系                       │   │
│  ○     │  │  🔗 "transfer learning" 扩展关联网络                    │   │
│        │  └───────────────────────────────────────────────────────┘   │
├────────┼─────────────────────────────────────────────────────────────┤
```

### 概念浏览器

```
┌─ 概念浏览器 ──────────────────────────────────────────────────────┐
│  [搜索概念...]  [域▼] [层级▼] [来源▼] [排序▼]                     │
│                                                                   │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │ transformer architecture                        L3 │ 论文  │  │
│  │ 基于自注意力机制的序列到序列架构...                             │  │
│  │ 来源: Attention Is All You Need (2017)                      │  │
│  │ 关系: → self-attention, → encoder-decoder                  │  │
│  │ 置信度: 95%                             [× 不关注]          │  │
│  ├────────────────────────────────────────────────────────────┤  │
│  │ self-attention                                  L2 │ 标注  │  │
│  │ 一种将单个序列的不同位置关联的注意力机制...                      │  │
│  │ 来源: 3篇论文, 2条标注                                      │  │
│  │ 关系: ← transformer, → BERT                               │  │
│  │ 置信度: 92%                             [× 不关注]          │  │
│  └────────────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────────────┘
```

### 知识图谱视图

```
┌─ 知识图谱 ────────────────────────────────────────────────────────┐
│  [选中: transformer]  [深度▼: 2]  [布局▼: 力导向]                  │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │      pre-training ──────► transfer learning                │ │
│  │           ▲                     │                          │ │
│  │           │                     ▼                          │ │
│  │      self-supervised        fine-tuning                    │ │
│  │           ▲                     │                          │ │
│  │           │                     ▼                          │ │
│  │    self-attention ────── BERT ── ML tasks                  │ │
│  │         ▲                      │                           │ │
│  │         │                      ▼                           │ │
│  │    transformer ──────── GPT ── language model              │ │
│  └─────────────────────────────────────────────────────────────┘ │
│  节点大小 = 连接数    颜色 = 层级 (L2蓝 L3绿 L4金)                  │
│  [导出为图片]  [导出为 Mermaid]  [在对话中探索]                     │
└───────────────────────────────────────────────────────────────────┘
```

### 内容管理视图

```
┌─ 知识管理 ────────────────────────────────────────────────────────┐
│  [搜索知识...]                 [筛选▼] [排序▼] [列表/卡片]         │
│                                                                   │
│  ┌─ 筛选面板 ─────────────────────────────────────────────────┐  │
│  │ 域: [NLP] [计算机视觉] [机器学习]                          │  │
│  │ 层级: [全部] [L1] [L2] [L3] [L4] [L5]                     │  │
│  │ 来源: [全部] [论文] [标注] [笔记] [对话]                    │  │
│  │ 置信度: ─────●───── (>80%)                                  │  │
│  └────────────────────────────────────────────────────────────┘  │
│                                                                   │
│  [✓ 全选]  已选 0 项   [删除选中]  [排除相似]  [导出选中]          │
│                                                                   │
│  ┌────────────────────────────────────────────────────────────┐  │
│  │ □  transformer architecture                                │  │
│  │   L3 │ 论文 │ NLP │ 95% │ 来源: 3篇论文        [× 不关注]  │  │
│  ├────────────────────────────────────────────────────────────┤  │
│  │ □  batch normalization                                     │  │
│  │   L2 │ 标注 │ 深度学习 │ 89% │ 来源: 1论文+1标注 [× 不关注]│  │
│  └────────────────────────────────────────────────────────────┘  │
│                                                                   │
│  [◀ 上一页]  第 1 页 / 共 25 页  (1,234 条)  [下一页 ▶]           │
└───────────────────────────────────────────────────────────────────┘
```

### "不关注"确认弹窗

```
┌─ 不再关注此内容 ───────────────────────────────┐
│                                                 │
│  概念: transformer architecture                 │
│                                                 │
│  ☑ 从知识库中删除此概念                          │
│  ☑ 将 "transformer" 加入排除词列表               │
│  ☐ 同时排除相似概念（基于嵌入向量）               │
│      相似度阈值: [0.85] ─────●─────              │
│                                                 │
│            [确认不关注]    [取消]                  │
└─────────────────────────────────────────────────┘
```

---

## 六、Agent 原子工具（8个）

### 工具列表

| 工具 ID | 名称 | Token消耗 | 需审批 | 说明 |
|---|---|---|---|---|
| `brain-extract-concepts` | 提取学术概念 | 高 | 首次 | 从论文/集合中提取概念和关系 |
| `brain-search-concepts` | 搜索知识库 | 无 | 否 | 搜索概念，支持语义和模糊匹配 |
| `brain-get-network` | 获取概念网络 | 无 | 否 | 获取概念关联网络图数据 |
| `brain-extract-from-conversation` | 从对话提取知识 | 中 | **每次** | 从对话中提取知识（隐私敏感） |
| `brain-explain-concept` | 解释概念 | 低 | 否 | 利用知识库上下文解释概念 |
| `brain-forget-concept` | 遗忘概念 | 无 | **每次** | 删除概念并可加入排除列表 |
| `brain-find-gaps` | 发现知识空白 | 中 | 首次 | 分析知识库中的缺口 |
| `brain-generate-digest` | 生成知识摘要 | 中 | 首次 | 周报/领域综述/概念地图 |

### 权限分类

写入类工具加入 `WRITE_SKILL_IDS`:
- `brain-extract-concepts`
- `brain-extract-from-conversation`
- `brain-forget-concept`
- `brain-generate-digest`

工具栏可见（`TOOLBAR_SKILL_IDS`）:
- `brain-extract-concepts`, `brain-search-concepts`
- `brain-explain-concept`, `brain-find-gaps`
- `brain-generate-digest`

### 工具参数定义

#### brain-extract-concepts
```typescript
{
  itemIds?: number[],        // Zotero item IDs（空=当前选中）
  collectionId?: number,     // 从集合中提取
  maxItems?: number,         // 最大处理数 (default: 10, max: 50)
  forceReindex?: boolean,    // 强制重新提取
}
// 返回: { processedItems, newConcepts, newRelations, skippedItems, tokensUsed }
```

#### brain-search-concepts
```typescript
{
  query: string,             // 搜索查询
  level?: "L1"|"L2"|"L3"|"L4"|"L5",
  domain?: string,           // 学术领域
  limit?: number,            // 最大结果数 (default: 10)
}
// 返回: Array<{ id, concept, description, level, domain, confidence, sources, relations }>
```

#### brain-get-network
```typescript
{
  seedConcepts: string[],    // 种子概念
  depth?: number,            // 扩展深度 (default: 2, max: 4)
  maxNodes?: number,         // 最大节点数 (default: 30, max: 100)
}
// 返回: { nodes: Array<{id, label, level, domain}>, edges: Array<{source, target, type, strength}> }
```

#### brain-extract-from-conversation
```typescript
{
  context: string,           // 对话上下文
  focus?: string,            // 聚焦领域
}
// 返回: { extractedConcepts, extractedRelations, preview }
```

#### brain-explain-concept
```typescript
{
  concept: string,           // 要解释的概念
  depth?: "brief"|"standard"|"comprehensive",
}
```

#### brain-forget-concept
```typescript
{
  conceptId: number,         // 知识条目 ID
  addToExclusionList?: boolean, // 加入排除列表 (default: true)
}
```

#### brain-find-gaps
```typescript
{
  domain?: string,           // 分析的领域
  collectionId?: number,     // 限定集合范围
}
// 返回: { gaps: Array<{type, description, suggestedAction}>, coverageScore }
```

#### brain-generate-digest
```typescript
{
  type: "weekly"|"domain_overview"|"concept_map"|"reading_guide",
  domain?: string,           // 目标领域
  since?: string,            // 时间范围 (ISO date)
}
```

---

## 七、数据存储

### 新增表

```sql
-- 知识主表
CREATE TABLE IF NOT EXISTS leadero_academic_knowledge (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  concept TEXT NOT NULL,
  description TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'L2',
  domain TEXT,
  confidence REAL NOT NULL DEFAULT 0.8,
  keywords TEXT,                        -- JSON array
  metadata TEXT,                        -- JSON: 额外元数据
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  UNIQUE(concept, domain)
);

-- 概念关系表
CREATE TABLE IF NOT EXISTS leadero_knowledge_relations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id INTEGER NOT NULL REFERENCES leadero_academic_knowledge(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES leadero_academic_knowledge(id) ON DELETE CASCADE,
  relation_type TEXT NOT NULL DEFAULT 'related_to',
  strength REAL NOT NULL DEFAULT 0.5,
  description TEXT,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  UNIQUE(source_id, target_id, relation_type)
);

-- 处理日志（防重复提取）
CREATE TABLE IF NOT EXISTS leadero_knowledge_processing_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER,
  source_type TEXT NOT NULL,
  concepts_extracted INTEGER NOT NULL DEFAULT 0,
  relations_extracted INTEGER NOT NULL DEFAULT 0,
  tokens_used INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'success',
  error_message TEXT,
  processed_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  UNIQUE(item_id, source_type)
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_brain_knowledge_concept ON leadero_academic_knowledge(concept);
CREATE INDEX IF NOT EXISTS idx_brain_knowledge_domain ON leadero_academic_knowledge(domain);
CREATE INDEX IF NOT EXISTS idx_brain_knowledge_level ON leadero_academic_knowledge(level);
CREATE INDEX IF NOT EXISTS idx_brain_knowledge_confidence ON leadero_academic_knowledge(confidence);
CREATE INDEX IF NOT EXISTS idx_brain_relations_source ON leadero_knowledge_relations(source_id);
CREATE INDEX IF NOT EXISTS idx_brain_relations_target ON leadero_knowledge_relations(target_id);
```

### 复用现有 EmbeddingStore

知识片段的向量存储在 `leadero_embeddings` 表中，通过负数 ID 区分 Zotero item。

### 来源追踪

通过 processing_log 追踪，同一概念可来自多篇论文但只占一条知识记录。

---

## 八、Bridge API 扩展

```typescript
// brain.*
brain: {
  getStats: () => request('brain.getStats'),
  searchKnowledge: (query, filters, page, pageSize) =>
    request('brain.searchKnowledge', { query, filters, page, pageSize }),
  getConcept: (id) => request('brain.getConcept', { id }),
  deleteKnowledge: (ids) => request('brain.deleteKnowledge', { ids }),
  excludeConcept: (conceptId, excludeSimilar, threshold) =>
    request('brain.excludeConcept', { conceptId, excludeSimilar, threshold }),
  getNetwork: (seedConcepts, depth, maxNodes) =>
    request('brain.getNetwork', { seedConcepts, depth, maxNodes }),
  exportKnowledge: (ids, format) =>
    request('brain.exportKnowledge', { ids, format }),
}
```

---

## 九、文件结构

```
src/core/brain/
  AcademicBrainStore.ts      -- 知识库 CRUD + 查询
  ConceptExtractor.ts        -- AI 驱动的概念提取（五级抽象）
  RelationBuilder.ts         -- 关系推理
  BrainTriggers.ts           -- 触发器注册
  schema.ts                  -- DB schema 初始化

src/core/skill/builtin/definitions/
  brain.ts                   -- 8 个原子工具定义
src/core/skill/builtin/handlers/
  brain.ts                   -- 工具 handler 实现

src/ui/brain/
  BrainWindow.ts             -- XUL 窗口管理

src/react/components/Brain/
  BrainDashboard.tsx          -- 主面板
  BrainOverview.tsx           -- 概览统计
  BrainConceptBrowser.tsx     -- 概念浏览+搜索+筛选
  BrainNetworkGraph.tsx       -- 知识图谱可视化
  BrainContentManager.tsx     -- 内容管理（删除/排除/导出）
  BrainExclusionDialog.tsx    -- "不关注"确认弹窗

addon/content/brain/
  brainWindow.html            -- XUL 包裹的 HTML 入口

addon/content/chat/react/
  leadero-brain.css           -- Brain Dashboard 样式
```

---

## 十、差异化定位

> Academic Brain 是唯一一个以用户个人文献库为基础、自动将论文提炼为结构化概念、且完全本地运行的学术知识内化系统。

| vs | 区别 |
|---|---|
| Readwise | 不是重浮现原文高亮，而是提炼概念 |
| Elicit | 学的是你**读过**的论文，不是公共数据库 |
| Obsidian+AI | 有类型的关系（extends/contradicts），不是扁平双向链接 |
| RAG | 返回**预融合的抽象概念**，不是原文片段拼接 |

---

## 十一、实现路径

| Phase | 内容 | 核心价值 |
|---|---|---|
| **P0** | Schema + AcademicBrainStore + ConceptExtractor + Settings | 基础设施和数据存储 |
| **P1** | brain-extract-concepts + brain-search-concepts + Brain Dashboard 概览 | 用户能看到提取的知识 |
| **P2** | Brain 概念浏览器 + 内容管理 + brain-forget-concept | 用户可管理不关心的内容 |
| **P3** | 知识图谱可视化 + brain-get-network + brain-find-gaps | 可视化探索和空白发现 |
| **P4** | brain-generate-digest + 触发器集成 + brain-explain-concept | 主动摘要和对话中利用知识 |

---

## 十二、EvidenceChain（声明-证据双向链接）

> 状态: ✅ 已实现 — 与 Pipeline Engine 重构同步落地，为 BeliefRevisor 和 CrossSoulValidator 提供证据后端。

### 定位

EvidenceChain 是研究过程中"声明 ↔ 证据"的可追溯数据结构，解决两个长期痛点：

1. LLM 产出的声明难以追溯到具体来源
2. 同一声明在不同证据下出现矛盾时缺乏自动检测

### 数据结构

```typescript
interface EvidenceChain {
  claims: ClaimNode[];           // 声明节点
  evidences: EvidenceNode[];     // 证据节点
  links: ClaimEvidenceLink[];    // 双向链接
  contradictions: Contradiction[]; // 已检测到的矛盾
}

interface ClaimEvidenceLink {
  claimId: string;
  evidenceId: string;
  stance: "support" | "contradict" | "neutral";
  weight: number;                // 0-1
}
```

### 矛盾检测

两种冲突类型：

| 检测类型 | 触发条件 | 含义 |
|---|---|---|
| `direct` | 同一证据同时被标记为 support 和 contradict | 明确的声明冲突 |
| `medium_conflict` | 一条声明的支持证据与反对证据的 netConfidence 落在中等冲突区间 | 弱冲突，需人工/agent 复核 |

### 置信度计算

`netConfidence` 范围 -1 到 1：

```
netConfidence = Σ(support_weight) - Σ(contradict_weight)
```

- `> 0.3` 视为支持
- `< -0.3` 视为反对
- 中间区间进入 `medium_conflict`

### Checkpoint 与 LRU

- **序列化/反序列化**：EvidenceChain 支持完整 JSON 序列化，通过 Persistence 模块落盘，断点续研时可还原全部证据链接
- **LRU 驱逐**：单 chain 最大链接数 `MAX_LINKS = 1000`，超出时按访问时间 LRU 淘汰最早的证据链接（不淘汰声明本身，只淘汰链接关系，避免丢失结论）

---

## 十三、BeliefRevisor（信念修正器）

> 状态: ✅ 已实现 — Brain schema v5 → v6 迁移完成。

### 定位

BeliefRevisor 是 Academic Brain 的信念生命周期管理器。当新证据与既有知识冲突时，自动执行信念降级（而非粗暴删除），保留可追溯的"知识演化历史"。

### 触发流程

```
EvidenceChain.detectContradictions()
  → BeliefRevisor.review(contradictions)
  → 按 conflictType 映射处理策略
  → 更新 brain row 的 status 字段
  → 记录 supersede 关系
```

### 冲突类型映射

| EvidenceChain 类型 | BeliefRevisor 动作 | brain.status 终态 |
|---|---|---|
| `direct` | 标记为 claim_mismatch，原信念降级 | `deprecated` |
| `medium_conflict` | 标记为 source_conflict，进入复核队列 | `superseded`（等人工/agent 复核） |
| 无冲突 | 不处理 | `active` |

### Brain Schema v5 → v6 迁移

`leadero_academic_knowledge` 表新增 `status` 列：

```sql
ALTER TABLE leadero_academic_knowledge ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
-- 取值: 'active' | 'deprecated' | 'superseded'
CREATE INDEX IF NOT EXISTS idx_brain_knowledge_status
  ON leadero_academic_knowledge(status);
```

三种状态语义：

| status | 含义 | 是否参与查询 |
|---|---|---|
| `active` | 当前有效信念 | 是 |
| `deprecated` | 被 direct 矛盾证据推翻 | 否（除非显式查询历史） |
| `superseded` | 被 medium_conflict 标记待复核 | 否（除非显式查询历史） |

默认 `AcademicBrainStore` 查询仅返回 `status = 'active'` 的信念；`includeHistory: true` 选项可返回全部，用于知识演化可视化。

### 集成点

- **research-task.ts `buildResult`**：Deep Research 的 review 阶段产出 EvidenceChain 后，调用 BeliefRevisor 把发现的新矛盾同步回 brain；最终报告引用已降级信念时标注"（已被新证据修正）"
- **brain-search-concepts 工具**：默认过滤 deprecated/superseded，避免向用户呈现过时结论
- **Brain Dashboard 概览视图**：新增"信念演化"区块，展示近 N 条 status 变更记录
