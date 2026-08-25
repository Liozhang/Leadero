# 研究者目的功能规格书（Purposes Spec）

> **文档定位**：本文是 `docs/archive/hub-design-spec.md §2`（18 目的）与源代码之间的**功能规格层**。它把每个目的从"一句话"分解到"可直接开工"的颗粒度——回答"实现这个目的到底需要什么具体要求"。
>
> **方法论**：每个目的按统一 8 维度拆解（见 §1.3）。维度⑥（leadero 现状）以源码为唯一依据：194 个工具定义取自 `src/core/tool/builtin/definitions/*.ts` 的 `id` 字段；数据模型取自各 `schema.ts` / `types.ts`。文档（含 `docs/archive/hub-design-spec.md`）只作背景，不作现状依据。
>
> **状态**：V2.2（全量代码事实核验版）。覆盖 18 个原始目的 + 3 个共性能力条目（X1-X3），共 21 条。
>
> **V2 修订说明**：V1 的 18 条能力 gap 经代码审核后 **6 条被证伪**（leadero 实际已实现 matchReason/关系语义/图层合并/health-report/provenance 散见/Agent 重试）。V2 核心结论：病是"散"不是"缺"。
>
> **V2.1 修订说明**：V2 称第一优先"接线即可、ROI 最高"——经工程路径核验也是错的。§10.4 按"功能价值 × 工程成本"双维度重排。
>
> **V2.2 修订说明（全量核验）**：对 spec 中**所有可量化的代码事实声称**（14 条量化声称 + 全部文件:行号引用 + 194 工具词汇表 + 12 个表名）逐条用脚本核验。修正结果：
> - **量化数字 4 处偏差**：matchReason 21→**11**、notify 251→**205**、关系语义 37→**35**、provenance 213→**180**（V2 用模糊 grep 算的数字均偏高）
> - **关系类型视觉编码**：V2.1 称"前端仅透传矛盾"——**错**，`nodeRender.ts:176` getEdgeColorVar 已为 7 种 type 全分色 + 虚线，**已完整视觉编码**。此 gap 撤回。
> - **维度覆盖雷达图**：V2.1 称"数据已到前端只差可视化、真·接线"——**错**，`checkDimensionCoverage` 产出 warning **字符串数组**非结构化 per-dimension 数据，画雷达图需后端先改产出结构。移至第二档（中量）。
> - **第一档"真·轻量接线"实际为空**——V2.1 的乐观核心判断不成立，所有真实 gap 都至少需改组件或动后端
> - **附录**误把 datasource-query 的参数名当工具计入，已删，加总修正为 194 与标题一致
> - ✅ **75 个工具 id 引用全部真实存在（0 错误）**；✅ 所有源码文件路径引用真实存在；✅ 表名引用全部正确（`leadero_tasks.sqlite` 是文件名非表名，表名是 `tasks`）
>
> **日期**：2026-08（V2.2）

---

## 目录

1. [通用约定](#1-通用约定)
   - 1.1 [四层抽象模型](#11-四层抽象模型)
   - 1.2 [认知深度层次（L1-L6）](#12-认知深度层次l1-l6)
   - 1.3 [8 维拆解模板](#13-8-维拆解模板)
   - 1.4 [符号与术语](#14-符号与术语)
2. [A 类·发现（Discovery）](#2-a-类发现discovery) — A1, A2, A3, A4
3. [B 类·理解（Comprehension）](#3-b-类理解comprehension) — B1, B2, B3, B4
4. [C 类·整合（Synthesis）](#4-c-类整合synthesis) — C1, C2, C3
5. [D 类·产出（Output）](#5-d-类产出output) — D1, D2, D3, D4
6. [E 类·监控（Monitoring）](#6-e-类监控monitoring) — E1, E2, E3
7. [F 类·维护（Maintenance）](#7-f-类维护maintenance) — F1, F2, F3
8. [X 类·共性能力](#8-x-类共性能力横切所有目的) — X1, X2, X3
9. [目的依赖图](#9-目的依赖图)
10. [覆盖度、能力归位与实施优先级（V2·审核修正版）](#10-覆盖度能力归位与实施优先级v2审核修正版)
11. [附录：完整工具词汇表（194）](#11-附录完整工具词汇表194)

---

# 1. 通用约定

## 1.1 四层抽象模型

一个目的从抽象到可代码化，必须穿透四层。本规格书填补的是 L2-L4：

| 层 | 回答 | 形态 | leadero 现状 |
|---|---|---|---|
| **L1 目的层** | 研究者要达成什么 | 一句话 + "真实表述" | ✅ `docs/archive/hub-design-spec.md §2` |
| **L2 场景层** | 这目的下有几种根本不同的情况 | 子场景清单 | ❌ 缺（本文补）|
| **L3 契约层** | 输入/输出/质量/依赖是什么 | schema + 质量轴 | ❌ 缺（本文补）|
| **L4 验收层** | 怎么算"做好了" | Given-When-Then | ❌ 缺（本文补）|

**关键判断**：leadero 自评"16/18 ✅"是 L1 层判断（有能力服务该目的）。**注：此数字来自 `docs/archive/hub-design-spec.md:220` 的自评，本文未独立核验"16/18"是否成立——它可能是 leadero 团队的主观评估。** 但无论该数字是否精确，L2-L4 缺位意味着同一目的下不同子场景被混在同一入口、同一工具里，用户分不清、工具调不准、质量无法验收，这一点是本文独立分析得出的结论。

## 1.2 认知深度层次（L1-L6）

研究认知有可分层结构，工具能帮的层次从浅到深急剧递减。本文用这套层次标注每个目的的"挖掘深度"：

| 层 | 是什么 | 典型手段 | 工具能帮的程度 |
|---|---|---|---|
| **L1 获取** | 拿到原始物 | 检索/爬取/订阅/去重 | 高 |
| **L2 摘要** | 压缩成要点 | 摘要/关键词/术语/翻译 | 高 |
| **L3 结构化** | 拆解成结构 | 字段抽取/关系建模/方法对比表 | 中 |
| **L4 理论框架** | 理解为什么 | 理论对照/范式识别/操作化 | 低（依赖领域知识）|
| **L5 批判评估** | 判断有多可信 | 证据强度/风险偏倚/矛盾检测 | 低-中 |
| **L6 元认知战略** | 知道自己缺什么 | 研究地图/空白觉察/方向判断 | 极低（依赖长期记忆）|

> **跨目的观察**：leadero 的 18 目的几乎全落在 L1-L3。L5/L6 是结构性盲区（仅 A4/D2 隐含触及）。本文在每个目的的"深度定位"栏标注其落点，并在 §10 标出哪些 L4-L6 空白值得补。

## 1.3 8 维拆解模板

每个目的按下表 8 维填写。模板本身即是"描述语言"：

| 维度 | 回答 | 产出形态 |
|---|---|---|
| ① 场景分解 | 这目的下用户实际有几种根本不同的入口/意图？ | 子场景列表（通常 2-5 个）|
| ② 输入契约 | 每场景下用户给系统什么？兜底是什么？ | 输入类型 + 兜底 |
| ③ 输出契约 | 系统返回什么？排序清单/结构化对象/解释/可视化 | 输出 schema |
| ④ 质量维度 | 怎么判断"做好了"？各场景的权重 | 质量轴 × 权重表 |
| ⑤ 依赖 | 实现需要什么数据源/模型/索引/前置目的 | 依赖清单 |
| ⑥ leadero 现状 | 代码层做到哪了？工具名 + 文件 + 覆盖度 | 现状映射 + 差距 |
| ⑦ 验收标准 | Given-When-Then，可被测试的条件 | 3-7 条 |
| ⑧ 非功能要求 | 延迟/成本/隐私/离线/降级 | 约束 |

## 1.4 符号与术语

- **覆盖度标记**：✅ 完整实现 / 🟡 部分（有工具但缺场景或质量）/ ❌ 缺失
- **工具引用格式**：`tool-id`（如 `search-online-papers`）。完整清单见 §11。
- **文件引用格式**：`相对路径:行号`（如 `src/core/citation/CitationGraphBuilder.ts:16`）
- **GWT**：Given-When-Then 验收条件格式
- **依赖箭头**：`A1 → A2` 表示 A1 的输出是 A2 的典型输入（数据流依赖）

---

# 2. A 类·发现（Discovery）

> 类定位："找到该读的"。研究生命周期的**输入端**。深度落点 L1（获取）+ L2（摘要）。
> 共性质量维度：相关性、查全率、时效性、多样性、可解释性。

---

## A1 ｜ 找到相关文献

> "我要研究 X，哪些论文和它相关？"

**深度定位**：L1 获取（主）+ L2 摘要（命中理由）

### ① 场景分解

A1 不是单一场景，是 5 个根本不同的检索意图，输入/输出/质量维度各异：

| 子场景 | 意图 | 典型触发 |
|---|---|---|
| **A1-a 种子扩展** | 我有 1 篇论文 → 找方法/主题相似的 | 在读一篇好论文 |
| **A1-b 概念检索** | 我有关键词/概念 → 找相关文献 | 开题阶段搜方向 |
| **A1-c 问题驱动** | 我有研究问题 → 找能回答/支撑它的 | 写综述、找证据 |
| **A1-d 里程碑追踪** | 摸清某子方向的奠基+前沿 | 进入新领域 |
| **A1-e 盲区发现** | 我有"不相关"集合 → 找可能漏掉的 | 综述查全、审稿防漏 |

### ② 输入契约

| 场景 | 主输入 | 兜底 |
|---|---|---|
| A1-a | `itemId`（单篇，必有全文优先）| 无全文则降级到只用标题+摘要 |
| A1-b | 文本查询 | 短查询自动扩展同义词（`QueryExpander`）|
| A1-c | 自然语言问题 | 必须先抽关键词再检索 |
| A1-d | 主题词 + 时间窗 | 必须配时间过滤（奠基=高被引早期，前沿=近 2 年）|
| A1-e | `itemId[]`（≥5 篇）| <5 篇则提示样本不足 |

### ③ 输出契约

统一 schema，所有场景共用：
```ts
{
  itemId?: number,        // 已在库则填，否则 null（候选未导入）
  title: string,
  year: number,
  relevanceScore: number, // 0-1，归一化
  matchReason: string,    // 【关键】为什么相关——一句话可解释
  sourceProvider: string, // openalex|crossref|pubmed|semantic-scholar|...
  matchType: 'seed'|'concept'|'question'|'milestone'|'blindspot'
}
```
**`matchReason` 是当前 leadero 最大缺口**：现在只给分数不给理由，用户无法判断该不该读。

### ④ 质量维度（按场景加权）

| 轴 | A1-a | A1-b | A1-c | A1-d | A1-e |
|---|---|---|---|---|---|
| 相关性 | 高 | 高 | 高 | 中 | 低 |
| 查全率 | 中 | 高 | 高 | 高 | **极高** |
| 时效性 | 中 | 中 | 中 | 高 | 中 |
| 多样性 | 中 | 中 | 中 | 低（要奠基）| **高** |
| 可解释性 | 高 | 中 | 高 | 高 | 高 |

冲突点：A1-e（盲区）的"高多样性"与 A1-d（奠基）的"低多样性"对立——**不能共用同一排序函数**。

### ⑤ 依赖

- 数据源：10 个学术源（arXiv/bioRxiv/CORE/Crossref/Dimensions/EuropePMC/GitHub/OpenAlex/PubMed/S2）+ 6 个专利源
- 索引：向量索引（`IVFIndex`/`EmbeddingStore`）、co-citation 图（`CitationGraphBuilder`，节点上限 2048）
- AI：`QueryExpander`、`QueryRewriter`、`SearchQualityFilter`、`PaperEvaluator`
- 前置目的：无（A 类是入口）

### ⑥ leadero 现状

| 场景 | 工具 | 文件 | 覆盖 |
|---|---|---|---|
| A1-a | `discover-related-papers`, `semantic-search-library` | `handlers/academic-search/`, `search/SemanticSearch.ts` | 🟡 有种子扩展，无 matchReason |
| A1-b | `search-online-papers`, `search-library`, `deep-search` | `definitions/search.ts` | ✅ 10 源检索完整 |
| A1-c | （靠 `deep-search` 间接）| — | 🟡 无"问题→证据"专门路径 |
| A1-d | `rank-items-by-relevance`, `recommend-papers` | `definitions/search.ts` | ❌ 无"奠基+前沿"双排序 |
| A1-e | （无）| — | ❌ 无盲区发现工具 |

**最大差距**：① 5 场景共用一套入口，用户分不清；② 输出无 `matchReason`；③ A1-d/A1-e 完全缺失。

### ⑦ 验收标准（GWT）

- G 选 1 篇种子 W 调用相关文献 → T 返回 ≤20 篇，每篇带 `matchReason`，前 5 篇与种子 co-citation ≥0.3
- G 输入短查询"X" W 无结果 → T 自动扩展同义词重试并在结果中标注"已扩展"
- G A1-d 场景 W 返回 → T 前 3 篇为高被引早期文献（年份 < 中位数 且 被引 > 阈值），后 3 篇为近 2 年
- G A1-e 给 5 篇"不相关" W 调盲区发现 → T 返回与集合主题相邻居但未被覆盖的文献，`matchType='blindspot'`
- G 任意场景 W 结果 → T 每条带 `sourceProvider`，可在 UI 区分来源

### ⑧ 非功能要求

- 单次检索 <8s（多源并行，取前 N）
- 离线时降级到本地库 `search-library`
- API 成本：OpenAlex/Crossref/S2 免费有配额；Dimensions/PubMed 需 token
- 隐私：查询不带用户 API key 上传第三方

---

## A2 ｜ 发现领域全貌

> "这个领域有哪些子方向？谁在做？用什么方法？"

**深度定位**：L2 摘要 + L3 结构化（领域地图雏形）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **A2-a 结构扫描** | 这领域分几个子方向/主题簇？ |
| **A2-b 行动者地图** | 谁是核心作者/机构/团队？ |
| **A2-c 方法地图** | 主流方法/数据集/工具是什么？ |
| **A2-d 时间脉络** | 这领域怎么演化到现在？ |

### ② 输入契约

| 场景 | 主输入 | 兜底 |
|---|---|---|
| A2-a | 领域名/关键词 | 自动跑 A1-b 检索补种子 |
| A2-b | 领域名 +（可选）时间窗 | 无本地数据时纯靠在线源作者聚合 |
| A2-c | 领域名 | 同上 |
| A2-d | 领域名 | 必须按年份分桶 |

### ③ 输出契约

```ts
// A2-a 结构扫描
{ clusters: [{ label, keywords, paperCount, representativePaperIds[] }][] }
// A2-b 行动者地图
{ authors: [{ name, affiliation, paperCount, hIndex? }][],
  orgs:   [{ name, paperCount, authors[] }][] }
// A2-c 方法地图
{ methods: [{ name, description, papersUsingIt[] }][],
  datasets: [{ name, url, papersUsingIt[] }][] }
// A2-d 时间脉络
{ timeline: [{ year, milestones: string[], keyPapers[] }][] }
```

### ④ 质量维度

| 轴 | A2-a | A2-b | A2-c | A2-d |
|---|---|---|---|---|
| 覆盖度 | 高 | 高 | 高 | 高 |
| 结构清晰度 | **高** | 中 | 中 | 中 |
| 时效性 | 中 | 中 | 中 | **高** |
| 可解释性 | 高 | 中 | 高 | 高 |

### ⑤ 依赖

- 检索：A1-b（拿种子文献）
- 实体抽取：`discover-extract-entities`（`src/core/discovery/`）、`brain-extract-concepts`
- 实体存储：`leadero_domain_entities`（`DomainSchema.ts:41`，7 类实体：person/org/venue/work/method/funding/policy）
- 关系：`leadero_entity_relations`（`DomainSchema.ts:77`，谓词 works_at/publishes_in/uses_technology 等）
- 持久化：`leadero_domains`（`DomainSchema.ts:24`，研究域对象，v4 起 `collection_id`）
- 可视化：`Hub/graph/UnifiedGraphCanvas`、`adapters.ts`

### ⑥ leadero 现状

| 场景 | 工具/实现 | 覆盖 |
|---|---|---|
| A2-a 结构扫描 | `discover-search-domain`, `brain-get-network` | 🟡 有概念网络，无主题簇聚合 |
| A2-b 行动者地图 | `discover-extract-entities`（person/org 类）| 🟡 实体抽取有，作者聚合弱（OpenAlex 仅覆盖 ~37% 中文核心，出处：Zhang et al. 2026, *Scientometrics*）|
| A2-c 方法地图 | `discover-extract-entities`（method/work 类）| 🟡 同上 |
| A2-d 时间脉络 | （无专用工具）| ❌ 无时间分桶脉络 |

**差距**：实体图基础在（`leadero_domain_entities` + `leadero_entity_relations`），但缺 A2-d 时间脉络视图，且作者聚合在中文场景不可靠。

### ⑦ 验收标准

- G 输入领域"X" W 跑结构扫描 → T 返回 3-8 个主题簇，每簇带关键词和代表论文
- G A2-b 行动者 → T 返回作者表，每作者带发文数、机构、代表论文
- G A2-d → T 返回时间线，每年里程碑 + 关键论文

### ⑧ 非功能要求

- 领域扫描首屏 <30s（增量更新，非全量重算）
- 实体抽取的 `source` 字段区分 'ai'/'user'（`DomainSchema.ts:55` 已有，A2 输出须透传）

---

## A3 ｜ 保持最新

> "我关心的学者/领域又出了什么新东西？"

**深度定位**：L1 获取（持续）+ L2 摘要（推送时）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **A3-a 作者追踪** | 某/某些作者一发文就通知我 |
| **A3-b 领域订阅** | 某领域有新论文就通知我 |
| **A3-c 关键词/RSS 订阅** | 订阅期刊/预印本/RSS 源 |
| **A3-d 智能推荐** | 基于我阅读历史推我可能关心的 |

### ② 输入契约

| 场景 | 主输入 | 兜底 |
|---|---|---|
| A3-a | 作者名/ORCID/OpenAlex ID | ORCID 解析失败时降级到姓名匹配 |
| A3-b | 领域名 + 关键词 | 无关键词时用领域种子词 |
| A3-c | RSS URL / 期刊 ISSN | URL 失效时标记并暂停 |
| A3-d | 无（读历史/笔记自动构建画像）| 冷启动时用最近 N 篇标注文献 |

### ③ 输出契约

```ts
{
  newItems: [{ itemId?, title, authors, year, source, publishedAt,
               relevanceScore, reason }][],
  source: 'author'|'domain'|'rss'|'recommendation',
  fetchedAt: number
}
```

### ④ 质量维度

| 轴 | A3-a | A3-b | A3-c | A3-d |
|---|---|---|---|---|
| 时效性 | **高** | 高 | 高 | 中 |
| 相关性 | 高（作者=强信号）| 高 | 中 | **高** |
| 信噪比 | 高 | 中 | 低（RSS 噪声大）| **高** |
| 可解释性 | 高 | 中 | 低 | **高**（必须给推荐理由）|

### ⑤ 依赖

- 作者追踪：`src/core/entityTracking/OpenAlexAuthorClient.ts`、`ORCIDClient.ts`
- RSS：`feeds.ts` 7 个工具（subscribe/list-items/score-relevance/read-article 等）
- 推荐画像：`extract-user-profile`、`record-profile-dimension`（`memory.ts`）
- 调度：`src/core/cron/`、`HookManager.ts`、`AutoActions.ts`
- 后台任务模型：`src/types/backgroundTasks.ts`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| A3-a 作者追踪 | tracking 工具 + `OpenAlexAuthorClient` | 🟡 **V2.3 核验精化**：`OpenAlexAuthorClient:42-43` 已显式 throw error（audit 修过），但 `AcademicIncrementalBackends:66-70/134-135` catch→return null 把错误吞掉，最终仍静默。无重试退避（确证）。归因：非 client 静默，是 backend 层 catch→null |
| A3-b 领域订阅 | `discover-search-domain` 定时跑 | 🟡 同上，错误处理弱 |
| A3-c RSS | `rss-subscribe`, `rss-list-items`, `rss-score-relevance` | ✅ RSS 基础完整 |
| A3-d 智能推荐 | `extract-user-profile`, `recommend-papers` | 🟡 有画像机制，缺主动推送闭环 |

**差距**：① 调度与错误处理弱（OpenAlex 失败静默）；② A3-d 推荐缺"主动推送"闭环，目前是 pull 式。

### ⑦ 验收标准

- G 订阅作者 X W 每日跑 → T 检测到新论文时入待审队列，带 `reason`
- G RSS 订阅 W 抓取 → T 用 `rss-score-relevance` 过滤，仅相关项入队
- G OpenAlex 请求失败 W → T 标记 run 失败并重试，不静默当"无新论文"
- G A3-d W 推荐一篇 → T 必须带 `reason`（"因为你读了 Y"）

### ⑧ 非功能要求

- 调度频率可配（默认每日）；失败指数退避
- RSS 抓取超时 20s/源，并发 ≤5
- 推荐画像数据不上传第三方模型

---

## A4 ｜ 发现研究空白

> "这个领域还有什么没被研究过？"

**深度定位**：L6 元认知（这是 18 目的中唯一明确触及元认知层的）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **A4-a 覆盖空白** | 某变量/人群/方法没被研究 |
| **A4-b 方法学局限** | 某方法被普遍误用或局限集中 |
| **A4-c 矛盾未解** | 同一问题结论冲突，未被解决 |
| **A4-d 跨域迁移机会** | A 领域方法可解 B 领域问题 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| A4-a | 领域名 +（可选）已有文献集 |
| A4-b | 领域名 |
| A4-c | 领域名 或 矛盾对（两篇冲突文献）|
| A4-d | 源领域 + 目标领域 |

### ③ 输出契约

```ts
{
  gaps: [{
    type: 'coverage'|'methodological'|'contradiction'|'cross_domain',
    description: string,
    evidence: { supportingIds: number[], contradictingIds: number[] },
    opportunity: 'high'|'medium'|'low',   // 研究价值
    confidence: number,                    // 0-1
    validated: boolean                     // 是否经在线源验证非"已有研究"
  }][]
}
```

### ④ 质量维度

| 轴 | 权重说明 |
|---|---|
| **新颖性** | 极高——空白必须是真空白，不能是"已有人做了" |
| 可验证性 | 高——每个 gap 必须有证据链 |
| 可解释性 | 高——必须说明"为什么是空白" |
| 时效性 | 中 |

**核心质量风险**：AI 编造"假空白"（领域其实已有人做）。必须有 `validated=true` 校验。

### ⑤ 依赖

- 概念覆盖：`brain-find-gaps`（比对已抽概念 vs 领域预期）
- 综合分析：`find-research-gaps`（`handlers/research/research.ts`）
- 矛盾检测：`leadero_brain_contradictions`（`brain/domainLens/schema.ts:82`）
- 跨域：`src/core/crossdomain/`（ConceptAbstractor/CrossDomainMatcher/MigrationAssessor）
- 独立管线：`pipeline/presets/gap-analysis.ts`（scope→inventory→method-map→cross-analysis→**online-validation**→report）
- 前置：A1（拿文献）、C3（领域地图做对照底图）

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| A4-a 覆盖空白 | `brain-find-gaps`, gap-analysis 管线 | 🟡 三条独立路径，逻辑重复 |
| A4-b 方法学局限 | gap-analysis 的 method-map 阶段 | 🟡 有，深度依赖 AI 质量 |
| A4-c 矛盾未解 | `leadero_brain_contradictions` 表 | ✅ **强项**，有专门数据结构 |
| A4-d 跨域迁移 | `src/core/crossdomain/` 全套 | ✅ 有独立模块 |

**差距与亮点**：A4-c/A4-d 是 leadero 真正做得深的地方（矛盾建模 + 跨域迁移是少见的）；A4-a 的问题是**三条路径重复**（brain-find-gaps / find-research-gaps / gap-analysis），需统一入口。

### ⑦ 验收标准

- G 跑 A4-a W 返回 gap → T 每个 gap 必须有 evidence（支撑/反对 itemId），且 `validated=true`（经在线源查证无遗漏）
- G A4-c 给两篇冲突文献 → T 在 `leadero_brain_contradictions` 建一条记录，带 stance_a/stance_b/evidence_a_ids/evidence_b_ids
- G A4-d 源领域 A 目标 B → T 返回迁移机会，带方法名 + 在 A 中证据 + 在 B 中空白证据

### ⑧ 非功能要求

- 在线验证（online-validation）阶段必须调外部源，防止假空白——这是 A4 的信任底线
- gap 数量上限（如 20）防过载

---

# 3. B 类·理解（Comprehension）

> 类定位："读懂读透"。**单篇文献为主对象**。深度落点 L2-L4。
> **类共性**：B 类的主战场是**侧边栏 Reader Copilot**（`chat-entry-purpose-spec.md §3`），不是 Hub。

---

## B1 ｜ 快速把握论文要点

> "这篇论文的核心贡献是什么？3 句话告诉我"

**深度定位**：L2 摘要

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **B1-a 速读判断** | 这篇值不值得读？（first pass）|
| **B1-b 摘要速览** | 给我 3-5 句核心贡献 |
| **B1-c 关键数字** | 样本量/效果量/关键指标是什么 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| B1-a/b | `itemId`（必有 PDF 优先）|
| B1-c | `itemId` +（可选）指定指标名 |

### ③ 输出契约

```ts
// B1-a/b
{ tldr: string,            // ≤3 句
  contributions: string[], // 核心贡献点列表
  methodology?: string,    // 一句话方法
  keyResults?: string[] }
// B1-c
{ metrics: [{ name, value, unit, context }] }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 忠实度（不编造）| **极高** |
| 简洁性 | 高 |
| 覆盖核心贡献 | 高 |

### ⑤ 依赖

- PDF 解析：`parse-pdf-to-markdown`、`PdfAnalyzerPipeline`、`SectionTreeBuilder`
- 摘要：`summarize-paper`、`summarize-section`、reader-copilot First Pass 策略
- 提示词：`prompts/summarize-pdf.md`、`analyze-paper.md`
- 验证：B 类输出经 Chat 三层验证（Citation/ClaimSource/Metadata）

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| B1-a 速读 | reader-copilot First Pass 策略 | ✅ |
| B1-b 摘要 | `summarize-paper`, `summarize-section` | ✅ |
| B1-c 关键数字 | （靠 LLM 抽取，无专用工具）| 🟡 无结构化指标抽取 |

### ⑦ 验收标准

- G 给 itemId W 调 B1-b → T 返回 tldr ≤3 句，contributions 3-5 点，全部能在 PDF 原文找到支撑（ClaimSource 验证）
- G B1-c → T 返回的 metrics 数值与原文一致（Metadata 验证）

### ⑧ 非功能要求

- 首 token <5s；全文摘要 <30s
- 输出必须经 B 类验证层，warning 透传 UI

---

## B2 ｜ 跨语言理解

> "我是中文研究者，英文论文读得慢/有术语障碍"

**深度定位**：L2 摘要（语言转换）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **B2-a 选段翻译** | 选中一段翻成中文 |
| **B2-b 全文译读** | 整篇双语对照读 |
| **B2-c 术语解释** | 这术语用中文怎么说、什么意思 |
| **B2-d 中英双向** | 我用中文写，帮我翻成学术英文 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| B2-a | 选区文本（来自 reader）|
| B2-b | `itemId` |
| B2-c | 术语文本 + 上下文 |
| B2-d | 中文文本 + 目标语种 |

### ③ 输出契约

- B2-a/b：译文（保留排版，分栏对照见 `src/core/pdf/splitview/`）
- B2-c：`{ term, translation, definition, contextExample }`
- B2-d：学术英文文本

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 术语准确性 | **极高** |
| 排版保真 | 高（B2-b）|
| 学术语体 | 高（B2-d）|

### ⑤ 依赖

- 翻译：`translate-text`、`LayoutPreservingRenderer`（`pdf/translation/`）
- 分栏视图：`src/core/pdf/splitview/`
- 模型：Translation 专用 provider 路由（`architecture.md` provider 分配）

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| B2-a 选段 | `translate-text`, `explain-text` | ✅ |
| B2-b 全文 | `LayoutPreservingRenderer`, splitview | ✅ 排版保真翻译是强项 |
| B2-c 术语 | `explain-text` | 🟡 无专门术语库 |
| B2-d 中→英 | （靠 LLM）| 🟡 无专门工具 |

### ⑦ 验收标准

- G 选段 W 翻译 → T 译文保留原文段落结构，术语翻译一致（同术语多次出现翻译统一）
- G 全文对照 → T 左英右中分栏，滚动同步

### ⑧ 非功能要求

- 术语一致性：同篇内同术语翻译统一（需术语表缓存）
- 译文不可作为引用原文（标注"机器翻译"）

---

## B3 ｜ 深读与批注

> "我要边读边标注、记笔记，这些笔记以后要能检索"

**深度定位**：L2-L3（批注结构化）+ 落地为可检索资产

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **B3-a 主动批注** | 我手动高亮+批注 |
| **B3-b AI 辅助批注** | 帮我标关键句、加批注 |
| **B3-c 批注沉淀** | 批注存成结构化笔记，可检索 |
| **B3-d 批注聚合** | 把我多篇批注聚成主题 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| B3-a | 选区 + 颜色/标签 |
| B3-b | `itemId` + 章节 |
| B3-c | 批注集合 |
| B3-d | 多篇 `itemId` |

### ③ 输出契约

- B3-a/b：Zotero Annotation（原生）
- B3-c：Zotero Note（结构化，挂 `parentItem`）
- B3-d：聚合笔记（主题分组）

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 检索性 | **极高**（"以后能检索"是核心诉求）|
| 结构化 | 高（B3-c/d）|
| AI 批注准确度 | 高（B3-b）|

### ⑤ 依赖

- 批注工具：`mark-pdf-text`, `auto-annotate-sections`, `batch-annotate-comments`, `update-annotation`
- 批注导出：`export-annotations-grouped/plain/structured`
- 笔记：`create-note`, `append-to-note`
- 聚合：`cluster-annotations`, `synthesize-notes`, `summarize-annotations`
- 检索：`search-annotations`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| B3-a 主动批注 | `mark-pdf-text`, `update-annotation` | ✅ |
| B3-b AI 批注 | `auto-annotate-sections`, `batch-annotate-comments` | ✅ |
| B3-c 沉淀 | `create-note`（**核验纠正：`chat-entry-purpose-spec.md` 曾记 parentId bug，但当前 `handlers/notes/notes.ts:27-32` 已正确处理 parentItemId**——检查参数→异步拿 parent→设 note.parentID。bug 在当前代码不存在，可能是旧版或另一 saveAsNote 路径）| ✅ 已正确实现 |
| B3-d 聚合 | `cluster-annotations`, `synthesize-notes` | ✅ |

**差距**：B3-c 的 `create-note` 不挂 parentItem 是已知缺陷，直接影响"批注可检索"。

### ⑦ 验收标准

- G B3-b AI 批注 → T 标注关键句带批注，颜色按类型区分
- G B3-c 沉淀 → T 笔记必须挂 `parentItem=当前 itemId`（修复 bug 后）
- G 检索某批注 W → T 能通过 `search-annotations` 或笔记全文检索命中

### ⑧ 非功能要求

- 批注同步：`sync-annotation-tags` 保持标签一致
- 外部批注检测：`detect-external-annotations`（已读 PDF 已有批注）

---

## B4 ｜ 理解论文间关系

> "这篇引用的那篇，方法有什么不同？"

**深度定位**：L3 结构化 + L4 理论（方法对比触及理论层）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **B4-a 引用关系** | A 引用 B，B 对 A 的作用是什么 |
| **B4-b 方法对比** | 两篇/多篇方法差异 |
| **B4-c 演化脉络** | 一个想法怎么从 A 演化到 B |
| **B4-d 立场对比** | 两篇对同一问题立场异同 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| B4-a | `itemId` A + 引用项 B |
| B4-b | `itemId[]`（≥2）+ 对比维度 |
| B4-c | `itemId[]`（按时间序）|
| B4-d | `itemId[]` + 议题 |

### ③ 输出契约

```ts
// B4-b 方法对比
{ dimensions: [{ name, paperA: string, paperB: string, difference: string }][] }
// B4-a 引用关系
{ citingItem, citedItem, relationType: 'extends'|'contradicts'|'uses'|'improves'|'context',
  explanation: string }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 对比维度合理性 | 高 |
| 论据忠实 | **极高** |
| 可解释性 | 高 |

### ⑤ 依赖

- 引用链：`trace-citation-chain`, `ReferenceExtractor`, `CitationResolver`
- 关系图：`build-relationship-graph`, `find-item-backlinks`
- 跨论文：`cross-analyze-papers`（支持 dimensions/methodology/findings/conclusions，mode: abstracts-only/section-level/full-text）
- 关系管理：`RelationManager.ts`（谓词 `leadero:cites/cited-by/discusses/similar`）
- 提示词：`prompts/cross-paper-compare.md`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| B4-a 引用关系 | `trace-citation-chain`, `find-item-backlinks` | 🟡 引用解析有，关系类型分类弱 |
| B4-b 方法对比 | `cross-analyze-papers` | ✅ **强项**，支持多维对比 |
| B4-c 演化脉络 | （靠 `trace-citation-chain` 串联）| 🟡 无专用演化脉络视图 |
| B4-d 立场对比 | `cross-analyze-papers` + Domain Lens 矛盾表 | ✅ 借 C 类矛盾建模 |

### ⑦ 验收标准

- G B4-b 给 2 篇 + 维度"methodology" → T 返回方法对比表，每行差异能在两篇原文找到支撑
- G B4-a → T 返回 `relationType`（非模糊"相关"），带 explanation

### ⑧ 非功能要求

- 跨论文对比 <60s（视 mode 而定，full-text 最慢）
- 关系写入 `RelationManager`，带 `source:'ai'|'user'` 和 confidence

---

# 4. C 类·整合（Synthesis）

> 类定位："把碎片变成知识"。**多篇文献/跨阶段**。深度落点 L3-L6。
> **类共性**：C 类是 18 目的中挖掘深度最深的，也是 leadero 真正的差异化所在（图谱 + 矛盾建模）。但三套图谱割裂是工程债。

---

## C1 ｜ 构建个人知识库

> "我读了 100 篇，但记不住谁说了什么——我要一个能检索的'第二大脑'"

**深度定位**：L3 结构化 + L6 元认知（"第二大脑"= 跨会话认知连续性）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **C1-a 自动沉淀** | 我读/标注的东西自动进知识库 |
| **C1-b 检索回忆** | "我记得某篇说过 X" → 找出来 |
| **C1-c 知识结构化** | 把零散笔记抽成概念/事实 |
| **C1-d 遗忘管理** | 旧知识过期了，更新或弃用 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| C1-a | 触发事件（新增条目/标注/笔记）|
| C1-b | 自然语言查询 |
| C1-c | 笔记/对话集合 |
| C1-d | 时间窗 + 概念 |

### ③ 输出契约

- C1-a：自动写入 `leadero_academic_knowledge` / `leadero_memory`
- C1-b：`[{ itemId/noteId, excerpt, concept }]`
- C1-c：概念 + 关系（写入图谱）
- C1-d：弃用标记（`status: 'deprecated'/'superseded'`）

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 跨会话连续性 | **极高**（"第二大脑"核心）|
| 检索召回 | 高 |
| 知识新鲜度 | 高（C1-d）|
| AI/人工区分 | 高（provenance）|

### ⑤ 依赖

- 学术脑：`leadero_academic_knowledge` + `leadero_knowledge_relations`（`brain/schema.ts:42,79`），L1-L5 抽象层级
- 抽取：`brain-extract-concepts`, `brain-extract-from-conversation`, `ConceptExtractor`, `BrainTriggers`
- 记忆：`leadero_memory`（双层 Facts + History）、`SemanticMemoryRetriever`
- 检索：`brain-search-concepts`, `search-recorded-knowledge`, `SemanticSearch`
- 弃用：`BeliefRevisor`、`brain-forget-concept`
- 触发：新增条目/标注自动抽取（`BrainTriggers`）

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| C1-a 自动沉淀 | `BrainTriggers`（新增条目/标注触发）| ✅ 自动抽取闭环 |
| C1-b 检索 | `brain-search-concepts`, `search-recorded-knowledge` | 🟡 有，跨图谱统一检索弱 |
| C1-c 结构化 | `brain-extract-concepts`, `RelationBuilder` | ✅ |
| C1-d 遗忘 | `BeliefRevisor`, `brain-forget-concept` | ✅ 有信念修订机制 |

**强项**：C1 是 leadero 真正做得深的地方——`Academic Brain L1-L5` + 双层记忆 + 信念修订，是"第二大脑"的实质实现。
**差距**：① provenance 散见多处（`source:'ai'|'user'` 在 RelationManager/DomainSchema；`modelId` 在配置层），但**未系统化收口**为笔记/报告层的可溯标记，也无"AI 使用说明"导出（详见 §8 X2 / §10.3）；② 三套图谱（Brain/Discovery/Citation）无统一检索入口。

### ⑦ 验收标准

- G 新增带标注条目 W → T 自动触发概念抽取并写入 `leadero_academic_knowledge`，带 `source`
- G 查询"X" W → T 跨图谱（脑+记忆+笔记）返回相关条目
- G 概念过期 W 调 `brain-forget-concept` → T 标记 `status='deprecated'`，后续检索降权

### ⑧ 非功能要求

- 自动抽取后台异步，不阻塞用户操作
- 记忆检索 <2s

---

## C2 ｜ 发现跨论文联系

> "这 5 篇论文的方法有关联，但散在不同地方，我想看见联系"

**深度定位**：L3 结构化（关系发现）+ L5 批判（矛盾识别）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **C2-a 方法联系** | 多篇用了相关方法/数据集 |
| **C2-b 矛盾识别** | 多篇对同一问题结论冲突 |
| **C2-c 共识识别** | 多篇对同一问题一致 |
| **C2-d 因果链** | A 的发现 + B 的发现 → 联合含义 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| C2-a/b/c | `itemId[]` 或领域范围 + 议题 |
| C2-d | `itemId[]` + 假设 |

### ③ 输出契约

```ts
// C2-b 矛盾
{ contradictions: [{
    claim, stanceA: {ids, text}, stanceB: {ids, text},
    type: 'direct'|'medium'|'latent'|'cross_domain',
    severity, resolution?: string }][] }
// C2-c 共识
{ consensus: [{ claim, supportingIds[], consensusState: 'consensus'|'controversial'|'open' }] }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 关系准确 | **极高** |
| 矛盾识别召回 | 高 |
| 可解释性 | 高（每条关系带证据）|

### ⑤ 依赖

- 矛盾/共识建模：`leadero_brain_contradictions` + `leadero_brain_property_annotations`（`brain/domainLens/schema.ts:44,82`）
- ConsensusState：consensus/controversial/open（`domainLens/types.ts:59`）
- 跨论文：`cross-analyze-papers`, `qa-cross-papers`
- 聚类：`cluster-annotations`, `synthesize-notes`
- 假设树：`HypothesisTree.ts`（fork/abandon，上限 20 节点）
- 证据链：`EvidenceChain.ts`、`ClaimEvidenceLink`（supports/contradicts/qualifies）

### ⑥ leadero 现状

| 场景 | 工具/数据 | 覆盖 |
|---|---|---|
| C2-a 方法联系 | `cross-analyze-papers`, `synthesize-notes` | ✅ |
| C2-b 矛盾 | `leadero_brain_contradictions` + Domain Lens | ✅ **强项**，专门数据结构 |
| C2-c 共识 | `consensus_state` 字段 | ✅ |
| C2-d 因果链 | `HypothesisTree`, `EvidenceChain` | 🟡 运行时结构，不进持久图谱 |

**强项**：C2-b/c 是 leadero 最有辨识度的能力——Domain Lens 的矛盾建模（stance_a vs stance_b + 证据 + 类型 + 严重度）比通用工具深得多。
**差距**：C2-d 假设树/证据链是运行时态（pipeline `RunState.mutable`），会话结束即消失，**不沉淀进图谱**——长期研究丢失假设演化历史。

### ⑦ 验收标准

- G C2-b 给议题 + 多篇 → T 在 `leadero_brain_contradictions` 建矛盾记录，带双方证据 itemId
- G C2-c → T 标注 `consensus_state`
- G C2-d 假设演化 → T 假设树节点带 evidenceIds（**但当前不持久化——列为待补**）

### ⑧ 非功能要求

- 矛盾检测对大文献集需增量处理
- 关系写入带 confidence + source

---

## C3 ｜ 形成领域地图

> "我对这个领域的整体认知——概念、人物、机构、方法的分布"

**深度定位**：L3 结构化 + L6 元认知（"我对领域的整体认知"= 元认知地图）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **C3-a 概念地图** | 概念间关系全景 |
| **C3-b 行动者地图** | 人物/机构分布（同 A2-b，但偏整体认知）|
| **C3-c 引用网络** | 谁引谁的影响力图 |
| **C3-d 演化地图** | 领域随时间演化 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| C3-a/b/c | 领域名 或 `itemId[]` 集合 |
| C3-d | 领域名 + 时间窗 |

### ③ 输出契约

- 可视化图谱（节点+边）+ 可导出 Mermaid/图片
- 节点带 `{type, label, weight}`，边带 `{relationType, strength}`

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 覆盖度 | 高 |
| 结构清晰 | 高 |
| 可交互 | 高（缩放/过滤/钻取）|

### ⑤ 依赖

- 统一图谱 UI：`Hub/graph/UnifiedGraphCanvas`, `CanvasGraphCanvas`, `adapters.ts`, `graphFilter.ts`
- 三套图后端：
  - Brain：`BrainNetworkStore`（概念-关系）
  - Discovery：`leadero_domain_entities/relations`（命名实体）
  - Citation：`CitationGraphBuilder`（共被引/文献耦合/直接引用，节点上限 2048）
- 工具：`brain-get-network`, `build-relationship-graph`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| C3-a 概念地图 | `brain-get-network`, `ForceGraph.tsx` | ✅ |
| C3-b 行动者 | Domain 实体图 | 🟡 同 A2-b 中文局限 |
| C3-c 引用网络 | `CitationGraphBuilder`, `PaperGraph.tsx` | ✅ 仿 Connected Papers |
| C3-d 演化 | （无）| ❌ |

**强项**：三套图都有，统一 UI 层（`adapters.ts`）做了视图归一。
**核心工程债（V2.2 修正）**：三套图**底层表 ID 不统一**（Brain 用 ID 外键，Discovery 用 (type,name) 复合键，Citation 用 Zotero RDF 谓词 URI）。但**视图层有统一命名空间**：`adapters.ts` 用 `concept:`/`paper:`/`cross:` 前缀做跨层唯一区分（`adapters.ts:8`），`mergeLayers` 按前缀去重合并。准确说法是"底层异构、视图归一"，非"无统一 ID 空间"（原 V2 称述夸大）。真正的工程债是底层跨图查询要绕过前缀层做表 join，这是性能/维护问题，不是"无法查询"。

### ⑦ 验收标准

- G 打开领域地图 W → T 渲染统一图，可按节点类型/关系类型过滤
- G 导出 → T 支持 Mermaid 和图片

### ⑧ 非功能要求

- 节点 >500 时需 LOD（细节见 `graph-performance-optimization-plan.md`，已归档至 `docs/archive/`）
- 图谱数据增量更新，不全量重算

---

# 5. D 类·产出（Output）

> 类定位："写出可信的东西"。深度落点 L3-L5。
> **类共性**：D 类是验证要求最严的——产出文本必须经引用真实性校验。这是 leadero 的核心安全线。

---

## D1 ｜ 写文献综述

> "我要写一篇综述，覆盖这个领域的 N 个维度，带正确引用"

**深度定位**：L3 结构化 + L5 批判（综述要平衡呈现）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **D1-a 全新综述** | 从研究问题出发，自动跑完整流程 |
| **D1-b 草稿润色** | 我已有草稿，帮我改 |
| **D1-c 章节续写** | 我写了引言，帮我写下一节 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| D1-a | 研究问题 + 范围 + 约束 + `collectionId?` |
| D1-b | 草稿文本 |
| D1-c | 已有章节 + 目标章节 |

### ③ 输出契约

```ts
{
  title, sections: [{ title, content, citations: number[] }][],
  bibliography: [{ itemId?, citation, type?, excerpt? }][],
  confidence: number,           // 0-1
  warnings: string[],           // 质量门禁告警
  reviewResult?: RevisionPlan   // 交叉灵魂评审结果
}
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 引用真实性 | **极高**（不可有幻觉引用）|
| 维度覆盖 | 高（N 维度都要覆盖）|
| 引用平衡 | 高（不偏单一来源）|
| 元数据正确 | 高（标题/年份不编造）|
| 逻辑连贯 | 高 |

### ⑤ 依赖

- 管线：`pipeline/presets/research-task.ts`（5 阶段：exploration→investigation×N→outline→writing×N→review）
- 证据持久化：`EvidenceStore`（工具结果异步写 Zotero 笔记，对抗上下文压缩）
- 认知：`HypothesisTree`, `EvidenceChain`, 语义进度 hint（on_track/exploring/narrowing/stuck/pivoting）
- 引用校验（深度研究路径）：`verifyCitations`（R9 invalid/P1 unread/R10 low-similarity）→ `MetadataVerifier` → `CrossSoulValidator`（peer-reviewer soul 只读重审，5 分钟超时）→ `CorrectionLoop`（6 种修正动作）
- 质量门禁：`checkDimensionCoverage`, `checkCitationBalance`，零引用/过短告警
- 前置目的：A1（检索）、C2（矛盾整合）、C3（领域地图）

### ⑥ leadero 现状

| 场景 | 工具/管线 | 覆盖 |
|---|---|---|
| D1-a 全新综述 | research-task 5 阶段管线 | ✅ **完整** |
| D1-b 草稿润色 | `writing-coach` soul, methodology 注入 | ✅ |
| D1-c 章节续写 | （管线内 section-writing 阶段）| ✅ |

**强项**：D1 是 leadero 最完整的目的——5 阶段管线 + 4 层验证 + 交叉灵魂评审 + 修正循环，端到端。
**已知短路**（`verification.md:18`）：无工具调用/内容为空时验证整体不执行；CorrectionLoop 当前只以 warning 呈现，**不自动回送写作 Agent**（即发现错误但不自动改）。
**中文场景**：领域覆盖依赖 OpenAlex，中文核心仅 ~37%（出处：Zhang et al. 2026, *Scientometrics*——OpenAlex 索引 ~37% 中文核心期刊 GCJC、~24% 文章；91% 样本期刊覆盖率 < 50%）。

### ⑦ 验收标准

- G D1-a 跑完 → T 报告每节 citations 全部为有效 itemId（`verifyCitations` 通过）
- G 评审 → T `CrossSoulValidator` 产出 ReviewResult，非空报告必经评审（跳过/失败须 user-visible warning）
- G 元数据 → T `MetadataVerifier` 无 mismatch（AI 不编造标题/年份）
- G 维度覆盖 → T `checkDimensionCoverage` 无告警，每维度有引用
- G 引用平衡 → T `checkCitationBalance` 无偏单一来源告警

### ⑧ 非功能要求

- 管线支持断点续跑（`PipelinePersistence`）
- 单次研究报告 <30 分钟
- MAX_DIMENSIONS=10, MAX_SECTIONS=10

---

## D2 ｜ 回应审稿人

> "审稿人说我的方法选择没依据，我要找文献反驳/支撑"

**深度定位**：L5 批判（这是被动批判场景）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **D2-a 反驳找据** | 找文献反驳审稿人意见 |
| **D2-b 支撑找据** | 找文献支撑我的方法 |
| **D2-c 起草回复** | 帮我写 point-by-point 回复 |
| **D2-d 预审防雷** | 投稿前模拟审稿人挑刺 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| D2-a/b | 审稿意见 + 我的稿件 |
| D2-c | 审稿意见 + 立场 |
| D2-d | 我的稿件 |

### ③ 输出契约

- D2-a/b：`[{ itemId, howItHelps, excerpt }]`
- D2-c：point-by-point 回复草稿
- D2-d：模拟审稿意见 + 弱点清单

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 文献相关性 | **极高** |
| 论据忠实 | 极高 |
| 回复策略 | 高（D2-c）|

### ⑤ 依赖

- Souls：`rebuttal-strategist`, `devils-advocate`, `peer-reviewer`
- 检索：A1-c（问题驱动检索）
- 方法论注入：`methodology/response-rebuttal.md`
- 评审：D2-d 复用 `CrossSoulValidator` 的 peer-reviewer

### ⑥ leadero 现状

| 场景 | 工具/soul | 覆盖 |
|---|---|---|
| D2-a/b 找据 | A1-c + `rebuttal-strategist` | 🟡 靠通用检索+灵魂 |
| D2-c 起草 | `rebuttal-strategist` | ✅ |
| D2-d 预审 | `devils-advocate`, `peer-reviewer` | ✅ |

### ⑦ 验收标准

- G D2-c 回复 → T 每条审稿意见有对应回复，引用文献真实（经引用校验）
- G D2-d 预审 → T 产出弱点清单，每点可追溯到稿件段落

### ⑧ 非功能要求

- 模拟审稿用独立 soul，工具只读白名单（防误改稿件）

---

## D3 ｜ 起草学术文本

> "帮我把这些发现组织成 Introduction/Related Work"

**深度定位**：L3 结构化（文本组织）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **D3-a 结构生成** | 给我 IMRaD 大纲 |
| **D3-b 章节起草** | 帮我写某节 |
| **D3-c 衔接润色** | 帮我改句子逻辑衔接 |
| **D3-d 引用插入** | 在文中正确位置插引用 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| D3-a | 发现集合 + 目标结构 |
| D3-b | 大纲 + `itemId[]` |
| D3-c | 文本 |
| D3-d | 文本 + `itemId[]` |

### ③ 输出契约

- 文本（带 Zotero 原生 citation span，与 Word 插件兼容）

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 逻辑连贯 | 高 |
| 引用正确 | **极高** |
| 学术语体 | 高 |

### ⑤ 依赖

- Souls：`writing-coach`（IMRaD 引导）、`synthesis-agent`
- 引用插入：`add-citation-to-note`（Zotero 原生 citation span）、`InlineCitationFormatter`、`CitationAdvisor`
- 引用建议：`suggest-citations`, `check-citations`, `find-inline-citations`
- 方法论：`methodology/writing-drafting.md`, `polishing-core.md`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| D3-a 结构 | `writing-coach` | ✅ |
| D3-b 起草 | `synthesis-agent` | ✅ |
| D3-c 润色 | `writing-coach` + polishing 方法论 | ✅ |
| D3-d 引用 | `add-citation-to-note`, `suggest-citations` | ✅ 复用 Zotero 原生 span |

**强项**：D3-d 用 Zotero 原生 citation span，与 Word/LibreOffice 插件兼容——这是工程上聪明的选择。

### ⑦ 验收标准

- G D3-d 插引用 → T 引用为 Zotero 原生 span，导出 Word 后能正确生成参考文献表
- G D3-b 起草 → T 每段引用真实（经校验）

### ⑧ 非功能要求

- 引用插入实时（`CitationAdvisor` 写作时推荐）

---

## D4 ｜ 格式化引用

> "我的参考文献要符合 APA/IEEE/特定期刊格式"

**深度定位**：L1-L2（机械转换）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **D4-a 单条格式化** | 这条引用转成 APA |
| **D4-b 批量生成** | 生成整篇参考文献表 |
| **D4-c 期刊适配** | 按目标期刊格式 |
| **D4-d 格式审查** | 检查我的引用格式对不对 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| D4-a | `itemId` 或元数据 |
| D4-b | `itemId[]` + 格式 |
| D4-c | `itemId[]` + 期刊名 |
| D4-d | 文本中的引用 |

### ③ 输出契约

- 格式化引用文本（APA/IEEE/Springer/Elsevier/GB-T7714）

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 格式准确 | **极高** |
| 期刊覆盖 | 高 |

### ⑤ 依赖

- 模板：`addon/content/format-templates/`（apa/ieee/springer/elsevier/gb-t7714）
- 工具：`format-citation`, `generate-bibliography`, `export-bibtex`, `list-format-templates`
- 审查：`format-review`
- CSL 支持

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| D4-a/b/c | `format-citation`, `generate-bibliography` | ✅ 5 模板 |
| D4-d 审查 | `format-review` | ✅ |

### ⑦ 验收标准

- G D4-a 给 itemId + APA → T 输出符合 APA 第 7 版
- G D4-c 给期刊名 → T 匹配对应模板（如 Elsevier）

### ⑧ 非功能要求

- 格式化本地完成，不上传元数据

---

# 6. E 类·监控（Monitoring）

> 类定位："不让重要的溜走"。持续、被动、推送式。深度落点 L1（获取）。
> **类共性**：E 类依赖调度层（cron/hooks/auto-actions），错误处理是关键（leadero 已知 OpenAlex 失败静默问题）。

---

## E1 ｜ 追踪学者发文

> "Hinton 最近又发了什么？"

**深度定位**：L1 获取（持续）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **E1-a 单作者追踪** | 订阅某作者 |
| **E1-b 多作者/团队** | 订阅一组作者 |
| **E1-c 作者影响力变化** | 某作者被引/影响力变化 |

### ② 输入契约

| 场景 | 主输入 | 兜底 |
|---|---|---|
| E1-a/b | ORCID / OpenAlex ID / 姓名 | ID 解析失败降级姓名匹配 |
| E1-c | 作者 ID + 时间窗 | — |

### ③ 输出契约

```ts
{ authorId, newPubs: [{ itemId?, title, year, venue }][],
  citationDelta?: number, fetchedAt }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 时效性 | **高** |
| 作者消歧 | **极高**（同名问题）|
| 完整性 | 高 |

### ⑤ 依赖

- 客户端：`OpenAlexAuthorClient.ts`, `ORCIDClient.ts`
- 追踪模型：`leadero_entities`（person 类）+ `leadero_tracking_events`（`tracking/schema/TrackingSchema.ts:53,82`）
- 调度：cron + `TrackingScheduler`
- 已知缺陷：OpenAlex 请求失败被当"无新论文"，无重试退避

### ⑥ leadero 现状

| 场景 | 实现 | 覆盖 |
|---|---|---|
| E1-a/b | `OpenAlexAuthorClient` + tracking | 🟡 错误处理弱 |
| E1-c 影响力 | `CitationCountFetcher` | 🟡 无变化推送 |

### ⑦ 验收标准

- G 订阅作者 W 每日跑 → T 检测新发文入队
- G OpenAlex 失败 W → T 标记失败并重试，不当"无新论文"
- G 同名作者 W → T 用 ORCID/OpenAlex ID 消歧，无法消歧时提示

### ⑧ 非功能要求

- 作者消歧优先用 ID；姓名匹配须人工确认
- 失败指数退避

---

## E2 ｜ 追踪网页/资源变化

> "这个会议的 deadline 变了吗？这个 dataset 页面更新了吗？"

**深度定位**：L1 获取（网页差异）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **E2-a 页面差异** | 页面内容变了通知我 |
| **E2-b 特定字段** | 只盯某个数字/日期 |
| **E2-c 结构化监控** | deadline 倒计时 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| E2-a | URL |
| E2-b | URL + 字段选择器 |
| E2-c | URL + 解析规则 |

### ③ 输出契约

```ts
{ url, changed: boolean, diff?: string, extractedValue?: string, fetchedAt }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 变更检测准确 | 高 |
| 抗噪声 | 高（广告/页脚变化不算）|
| 时效性 | 高 |

### ⑤ 依赖

- 抓取：`FetchWithBrowser.ts`、`visit-webpage`、`attach-web-snapshot`
- 调度：cron
- 解析：LLM 抽字段

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| E2-a 差异 | （靠 cron + 抓取）| 🟡 无专用 diff 工具 |
| E2-b 字段 | （LLM 抽取）| 🟡 |
| E2-c 倒计时 | （无）| ❌ |

### ⑦ 验收标准

- G 订阅 URL W 抓取 → T 检测有意义变更（过滤噪声）才通知

### ⑧ 非功能要求

- 抓取超时 20s；JS 渲染页用浏览器抓取

---

## E3 ｜ 追踪引用

> "我的论文被谁引用了？这篇高被引论文的影响扩散到哪了？"

**深度定位**：L1 获取 + L3（引用网络）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **E3-a 我的论文被引** | 我的论文被谁引了 |
| **E3-b 影响扩散** | 某高被引论文的影响扩散 |
| **E3-c 引用方向追踪** | 上游/下游引用链 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| E3-a | 我的 `itemId` 或 DOI |
| E3-b | 高被引 `itemId` |
| E3-c | `itemId` + 方向（upstream/downstream）|

### ③ 输出契约

```ts
{ citingItems: [{ itemId?, title, year, context }][],
  direction: 'citing'|'cited-by', totalCitations?: number }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 引用数据完整 | **极高** |
| 方向正确 | 高 |
| 时效性 | 中 |

### ⑤ 依赖

- 引用计数：`CitationCountFetcher`（S2/OpenAlex/Crossref）
- 引用解析：`CitationResolver`, `DOIIndex`, `trace-citation-chain`
- 引用图：`CitationGraphBuilder`（共被引/文献耦合/直接引用）
- **OpenCitations 未集成**（全仓无）——引用方向追踪受限
- 已知缺陷：resolver 未覆盖引用方向（audit）

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| E3-a 我的被引 | `CitationCountFetcher` | 🟡 计数有，具体谁引了弱 |
| E3-b 影响扩散 | `CitationGraphBuilder` | ✅ 仿 Connected Papers |
| E3-c 方向追踪 | `trace-citation-chain` | 🟡 resolver 未覆盖引用方向 |

**差距**：OpenCitations 缺席是 E3 的核心短板——引用方向（谁引了谁）数据不全。

### ⑦ 验收标准

- G E3-a 我的论文 → T 返回引用列表（不只计数）
- G E3-c 上游链 → T 返回引用的引用

### ⑧ 非功能要求

- 引用数据每周刷新
- **建议集成 OpenCitations/COCI 补引用方向**（中英文覆盖均不足，audit 已记）

---

# 7. F 类·维护（Maintenance）

> 类定位："保持库的健康"。批量、低频、机械。深度落点 L1。
> **类共性**：F 类是 18 目的中最机械的，但 leadero 做得很完整（批量工具 + 风险期刊数据）。

---

## F1 ｜ 去重/清理

> "我库里有重复的 PDF、不一致的元数据"

**深度定位**：L1（数据卫生）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **F1-a 条目去重** | 重复文献条目 |
| **F1-b PDF 去重** | 重复 PDF 文件 |
| **F1-c 元数据修复** | 不一致/缺失元数据 |
| **F1-d 附件整理** | 错放的附件 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| F1-a/b/c/d | 全库 或 指定集合 |

### ③ 输出契约

```ts
{ duplicates: [{ group: number[], confidence }][],
  fixed: { count, details }, pendingReview: number }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 去重准确 | **极高**（误删灾难）|
| 安全性 | 极高（dry-run + 审批）|

### ⑤ 依赖

- 去重：`find-duplicates`, `merge-duplicates`, `merge-duplicate-sets`
- 批量 PDF：`batch-deduplicate-pdfs`, `batch-check-attachments`
- 元数据：`batch-normalize-metadata`
- 附件：`batch-move-attachments`, `batch-rename-attachments`
- 自动：pref `autoActions.duplicateCheck`
- 安全：dry-run + merge 审批（`chat-entry-purpose-spec.md` 批量操作需审批）

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| F1-a 条目去重 | `find-duplicates`, `merge-duplicates` | ✅ |
| F1-b PDF 去重 | `batch-deduplicate-pdfs` | ✅ |
| F1-c 元数据 | `batch-normalize-metadata`, `batch-update-item-fields` | ✅ |
| F1-d 附件 | `batch-move-attachments`, `batch-rename-attachments` | ✅ |

**强项**：F1 覆盖完整，且批量操作有 dry-run/审批。

### ⑦ 验收标准

- G F1-a 跑去重 → T 返回重复组，merge 前 dry-run 确认
- G F1-c → T 元数据修复带变更明细

### ⑧ 非功能要求

- 所有 merge/delete 走审批，可 undo（`undoBatch.ts`）
- 大库增量处理

---

## F2 ｜ 批量整理

> "几百篇的作者格式不统一，要批量规范化"

**深度定位**：L1（批量规整）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **F2-a 作者格式** | 作者名格式统一 |
| **F2-b 字段批量改** | 批量改某字段 |
| **F2-c 标签规整** | 标签合并/规范化 |
| **F2-d 日期/卷期** | 规范化 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| F2-a | 范围 + 目标格式 |
| F2-b | 范围 + 字段 + 规则 |
| F2-c | 标签映射 |
| F2-d | 范围 |

### ③ 输出契约

```ts
{ updated: number, preview: [{itemId, before, after}][], failed: number }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 规则准确 | **极高** |
| 可预览 | 高（变更前可见）|
| 可回滚 | 极高 |

### ⑤ 依赖

- 作者：`batch-format-creators`
- 字段：`batch-update-item-fields`, `batch-replace-field`
- 标签：`merge-tags`, `analyze-tags`, `modify-tags`
- 预览/回滚：dry-run + `undoBatch.ts`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| F2-a 作者 | `batch-format-creators` | ✅ |
| F2-b 字段 | `batch-update-item-fields`, `batch-replace-field` | ✅ |
| F2-c 标签 | `merge-tags`, `analyze-tags` | ✅ |
| F2-d 日期 | （靠 `batch-normalize-metadata`）| 🟡 |

### ⑦ 验收标准

- G F2-a 跑作者格式 → T 预览变更，确认后执行，可 undo

### ⑧ 非功能要求

- 必须预览 + 可回滚

---

## F3 ｜ 识别风险期刊

> "我引用的期刊里有没有掠夺性/预警期刊？"

**深度定位**：L1（风险数据对照）

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **F3-a 库内排查** | 我引用的期刊有没有风险 |
| **F3-b 投稿前查** | 我想投的期刊安不安全 |
| **F3-c 撤稿检查** | 我引用的文献有没有被撤稿 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| F3-a | 全库 或 集合 |
| F3-b | 期刊名/ISSN |
| F3-c | 全库 或 `itemId[]` |

### ③ 输出契约

```ts
{ riskyJournals: [{ name, reason: 'predatory'|'warning'|'retracted', source }][],
  safeCount: number }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 数据时效 | **极高**（预警名单常更新）|
| 覆盖 | 高 |
| 误报率 | 低（宁可漏不可错杀）|

### ⑤ 依赖

- 数据源：JCR（`JCRStore`）、中科院分区 CASS（`CASSStore`）、Beall's List（`BeallsListStore`）、预警名单（`WarningListStore`）、OpenAlex 期刊缓存
- 撤稿：`check-item-retraction`, `scan-library-retractions`
- 期刊指标：`get-journal-metrics`, `analyze-journal-fit`, `recommend-journals`

### ⑥ leadero 现状

| 场景 | 工具 | 覆盖 |
|---|---|---|
| F3-a 库内 | （需组合 `library-health-report` + 数据源）| 🟡 无一键排查 |
| F3-b 投稿查 | `analyze-journal-fit`, `get-journal-metrics` | ✅ |
| F3-c 撤稿 | `check-item-retraction`, `scan-library-retractions` | ✅ |

**强项**：期刊质量数据源齐全（JCR + CASS + Beall's + 预警 + 撤稿），是 RMS 里少见的反 predatory 能力。
**差距**：F3-a 无"一键全库风险排查"工具，需组合。

### ⑦ 验收标准

- G F3-a 全库 → T 返回风险期刊清单 + 涉及的 itemId
- G F3-c → T 标记被撤稿文献

### ⑧ 非功能要求

- 预警名单每月更新
- 数据源离线缓存

---

# 8. X 类·共性能力（横切所有目的）

> 这 3 条不是独立目的，而是支撑 18 目的的横切能力。但它们在 leadero 代码层有真实缺口，必须作为一等公民 spec 化。

---

## X1 ｜ 引用真实性校验（学术安全线）

> 横切 B1/B3/B4/C2/D1/D2/D3——所有产出文本或论断的目的都依赖它。

### ① 场景分解

| 子场景 | 触发 |
|---|---|
| **X1-a 对话路径** | Chat 回复含 `[[itemId:N]]` |
| **X1-b 深度研究路径** | 管线产出报告 |
| **X1-c 导入路径** | RIS/BibTeX 批量导入 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| X1-a | AI 回复文本 |
| X1-b | 管线报告 |
| X1-c | 导入的引用集合 |

### ③ 输出契约

```ts
{ overallConfidence: number,
  warnings: [{ type: 'invalid'|'unverified'|'metadata_mismatch'|'unread_source',
               detail, itemId? }] }
```

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 召回（不漏幻觉）| **极高** |
| 精确（不误报）| 高 |
| 速度 | 中 |

### ⑤ 依赖

- X1-a 三层：`CitationVerifier` → `ClaimSourceVerifier`（containment + embedding）→ `MetadataVerifier`（trigram）
- X1-b 管线路径：`verifyCitations`（3 档）→ `MetadataVerifier` → `CrossSoulValidator` → `CorrectionLoop`
- X1-c：`PendingRefMatcher`（导入后引用匹配）
- 统一入口：`AgentVerifier.ts`

### ⑥ leadero 现状

| 场景 | 实现 | 覆盖 |
|---|---|---|
| X1-a 对话 | 三层验证 | ✅ **强项** |
| X1-b 深度研究 | 管线 + 交叉灵魂 + 修正循环 | ✅ **最强** |
| X1-c 导入 | `PendingRefMatcher` | 🟡 仅事后匹配 |

**已知短路**：无工具调用/内容为空时验证整体不执行（`verification.md:18`）；CorrectionLoop 只 warning 不自动回送写作 Agent。

### ⑦ 验收标准

- G X1-a AI 编造 itemId → T `CitationVerifier` 标 invalid
- G X1-a AI 编造标题/年份 → T `MetadataVerifier` 标 mismatch
- G X1-a 论断无源支撑 → T `ClaimSourceVerifier` 标 unread_source

### ⑧ 非功能要求

- 验证不阻塞首 token（异步）
- warning 必须 user-visible

---

## X2 ｜ AI 生成内容溯源（provenance）

> 横切所有 AI 产出目的（B/C/D）。这是 leadero 的真实缺口。

### ① 场景分解

| 子场景 | 意图 |
|---|---|
| **X2-a 内容标记** | 哪些是 AI 生成的 |
| **X2-b 来源记录** | 用了哪个模型/提示 |
| **X2-c 使用说明导出** | 期刊要求的 AI 使用声明 |

### ② 输入契约

| 场景 | 主输入 |
|---|---|
| X2-a/b | AI 生成事件 |
| X2-c | 文档 |

### ③ 输出契约

- X2-a：内容内联标记 `<span data-ai-generated data-model>`
- X2-b：`leadero_ai_provenance(entity_type, entity_id, model_id, prompt_hash, accepted_by, accepted_at)`
- X2-c：AI 使用说明文档

### ④ 质量维度

| 轴 | 权重 |
|---|---|
| 完整性 | 高（每条 AI 内容可溯）|
| 不可篡改 | 中 |

### ⑤ 依赖

- 现状仅：笔记尾部固定字符串 `*Generated by Leadero*`（`noteTemplate.ts:60`）、`AutoAnalyzer.ts:350`
- 图谱层：`source:'ai'|'user'`（`RelationManager.ts:18`, `DomainSchema.ts:55`）；配置层：`modelId` 散见多处。**审核修正**：V1 称"仅 2 处"是误判——provenance/modelId 相关代码实际散见 180 处，但未系统化收口为内容层可溯标记，也无"AI 使用说明"导出。真问题是"散"非"无"。

### ⑥ leadero 现状

| 场景 | 实现 | 覆盖 |
|---|---|---|
| X2-a 标记 | 尾注字符串 | 🟡 非结构化 |
| X2-b 来源 | （无）| ❌ |
| X2-c 导出 | （无）| ❌ |

**这是 leadero 的真空白**——AI 写作伦理收紧下是合规风险。

### ⑦ 验收标准

- G X2-a AI 生成笔记 → T 含结构化 provenance 标记
- G X2-c → T 一键导出 AI 使用说明

### ⑧ 非功能要求

- provenance 数据随内容持久化

---

## X3 ｜ 研究任务的尺度感知与统一上下文（修正版）

> 横切 A/D——研究活动需要"一个上下文"把这次活动涉及的文献/笔记/产出松散捆住。
>
> **设计前提修正（V1.1）**：V1 把"研究任务"默认成长期课题（学位论文/课题，挂数年、带里程碑/甘特）。这是**错的**——绝大多数研究任务是短期、聚焦、做完即弃的（"今晚读完这篇""对比这 3 篇方法""写这一节 related work""回这条审稿意见"），不该套重型项目壳。**长期课题只是尺度连续谱的一端，不是默认形态。**
>
> **代码核验后的关键认知**：leadero 实际**已经有完整的尺度谱系**，问题不是"缺对象"，而是**谱系断裂、无统一容器**。

### 0. leadero 已有的任务尺度谱系（代码核验）

| 尺度 | 代码对象 | 生命周期 | 形态 | 依据 |
|---|---|---|---|---|
| **瞬时** | Chat 会话 | 分钟-小时 | 单次问答 | `chat-*` |
| **短任务** | 通用 Todo（`tasks` 表）| 小时-天 | 轻量待办，绑 soul/session | `src/types/task.ts` |
| **一次性研究** | `PipelineSession`（research-task preset）| 小时-天 | 跑一次出报告 | `pipeline/types.ts:355` |
| **可复用流程** | `Protocol` / `Pipeline` | **长期、反复执行** | 带版本、executionCount、可 fork | `src/core/protocol/types.ts:30-73` |
| **持久领域** | `leadero_domains` | 月-年 | 持续挖掘实体图 | `DomainSchema.ts:24` |

**关键发现 1**：`Protocol`/`Pipeline`（`protocol/types.ts`）是 leadero **已有的中等尺度可复用任务对象**——带 `ProtocolCategory: experiment/computational/analysis/sop/custom`、`version`、`executionCount`、`ProtocolVersion.changedBy: 'user'|'ai-extract'|'import'|'fork'`、版本快照审计。**它不是缺口，是被低估的能力。** 任何"任务对象"设计若无视它就是重复造轮子。

**关键发现 2**：`TemporalMode = 'task' | 'project'`（`pipeline/types.ts:17`，注释 "Task=one-shot, Project=persistent"）是**死代码**——定义了但 preset 实际未使用（grep `src/core/pipeline/` 下零命中实际用法）。说明 leadero 自己意识到要区分尺度，但没落地。

**关键发现 3**：五层对象**各自独立，无统一容器**。用户做"一个研究任务"时横跨 Chat + Todo + PipelineSession + 可能挂 Domain + 可能复用 Protocol，但**这些对象之间没有显式关联**。这才是真问题。

### ① 场景分解（按真实尺度，而非默认长期）

| 子场景 | 尺度 | 典型表述 | 频次 |
|---|---|---|---|
| **X3-a 即兴捆绑** | 分钟-小时 | "我正在读这 3 篇 + 写这一节，别让我切来切去" | **极高** |
| **X3-b 短期聚焦任务** | 小时-天 | "帮我做这个对比/这篇深读/这节综述" | 高 |
| **X3-c 可复用流程** | 反复 | "这个分析流程我以后还要跑，存下来" | 中（**Protocol 已覆盖**）|
| **X3-d 持久课题** | 月-年 | "我的学位论文/课题，跨多月" | 低 |

**判断**：X3-a/X3-b 是**高频但当前完全无容器**的场景——用户每次都在裸操作，靠记忆和标签维系上下文。X3-c 已有 `Protocol`。X3-d 是低频长尾，不该是默认设计目标。

### ② 输入契约

| 场景 | 主输入 | 强制性 |
|---|---|---|
| X3-a 即兴 | {itemIds?, noteIds?, sessionIds?} 松散集合 | **容器可选、可后绑** |
| X3-b 短期 | 同上 + 任务名 | 可选里程碑（多数情况不需要）|
| X3-c 流程 | 复用 `Protocol` schema | — |
| X3-d 持久 | 任务 + 时间线 + 成员 | 才需要里程碑/甘特 |

**关键约束**：X3-a/b **绝不强制**填里程碑/时间线/成员——那是 X3-d 才需要的重型字段。容器必须是**轻量、可选、可后绑**（先做事再归类，而非先建项目才能做事）。

### ③ 输出契约

- 统一的 `TaskContext`：一个**松散关联视图**，聚合该上下文涉及的任意尺度对象
```ts
{
  contextId, label?, scale: 'ephemeral'|'short'|'reusable'|'long',
  // 松散引用（非强外键，任何子集可为空）
  itemIds?: number[], noteIds?: number[], sessionIds?: string[],
  pipelineSessionIds?: string[], protocolIds?: string[], domainIds?: string[],
  // 仅 long 尺度才填
  milestones?: { name, dueAt, status }[],
  createdAt, closedAt?
}
```
- **核心**：是"上下文/捆绑"，不是"项目"。可随时创建、随时丢弃、可后绑。

### ④ 质量维度

| 轴 | X3-a 即兴 | X3-b 短期 | X3-c 流程 | X3-d 持久 |
|---|---|---|---|---|
| 创建摩擦 | **极低（关键）** | 低 | 中 | 中 |
| 关联灵活性 | 高 | 高 | 中 | 中 |
| 一对象多上下文 | 高 | 高 | 中 | 中 |
| 进度追踪 | 不需要 | 可选 | 复用 Protocol | 需要 |

**核心冲突**：X3-a 的"极低创建摩擦"与 X3-d 的"完整项目结构"对立。**不能用一套 schema 服务两端**——要么按尺度分支，要么让重字段全部可选。

### ⑤ 依赖（复用而非重造）

- **复用 `Protocol`/`Pipeline`**（`protocol/types.ts`）覆盖 X3-c——**不要新建可复用流程对象**
- **复用 `tasks` 表**（`src/types/task.ts`）覆盖 X3-b 的轻量待办部分
- **复用 `leadero_domains.collection_id` 模式**做 X3-d 持久课题的容器
- **新增**：仅一层轻量 `TaskContext` 把上述对象 + 文献/笔记/会话松散关联起来
- 横切：所有 A 类检索、D 类产出都可"挂到当前 context"

### ⑥ leadero 现状（修正后）

| 场景 | 实现 | 覆盖 |
|---|---|---|
| X3-a 即兴捆绑 | （无）| ❌ **高频缺口** |
| X3-b 短期任务 | `tasks` 表（但无文献/笔记关联字段）| 🟡 有 todo，无内容关联 |
| X3-c 可复用流程 | `Protocol`/`Pipeline` + 版本审计 | ✅ **已有强项，勿重造** |
| X3-d 持久课题 | `leadero_domains`（偏挖掘，非课题）| 🟡 勉强可借 |

**修正后判断**：leadero 的真问题**不是"没有任务对象"**（它有 5 层），而是**① X3-a/X3-b 高频场景无轻量容器；② 五层对象无统一关联层；③ `TemporalMode` 死代码说明尺度意识未落地**。X3 的正解是**加一层薄薄的 TaskContext 关联层**，不是新建重型项目对象。

### ⑦ 验收标准（按尺度差异化）

- G X3-a 用户在读 3 篇文献 + 写笔记 W 一键建上下文 → T 创建摩擦 <5 秒，3 秒内可后绑第 4 篇，无强制字段
- G X3-b 短期任务 W 完成 → T 可标记 closed，不强制里程碑
- G X3-c 复用流程 → T 走 `Protocol` 执行（`executionCount` +1，存版本快照）
- G X3-d 持久课题 → T 才出现里程碑/时间线 UI（按 `scale='long'` 渐进披露）
- G 一篇文献挂 N 个上下文 → T 角色可选填，不强制造冲突
- G 关闭上下文 → T 不删除底层文献/笔记（松绑，非拥有）

### ⑧ 非功能要求

- X3-a 创建：<5 秒，零必填字段
- 上下文数据可独立 SQLite（仿 `leadero_tasks.sqlite`），但**轻量**
- **渐进披露**：UI 按 `scale` 字段决定展示哪些字段——即兴只给个 label，长期才给里程碑面板
- **松绑语义**：删除 context 不级联删底层对象

### ⑨ 与 V1 的差异（修正说明）

| 维度 | V1（错误）| V1.1（修正）|
|---|---|---|
| 默认尺度 | 长期课题 | 即兴/短期（高频）|
| 容器形态 | 重型项目（里程碑/甘特/成员）| 轻量可选 context |
| leadero 现状判断 | "无任务对象"（漏看 Protocol）| "5 层谱系存在但断裂" |
| 实施策略 | 新建 ResearchProject 大表 | 加薄 TaskContext 关联层 + 复用 Protocol |
| 复用 | 仅提 collection_id | **Protocol/Pipeline 复用为 X3-c** |

> **教训**：设计任务对象前必须先穷尽 leadero 已有的尺度对象，否则必然重复造轮子（V1 的 ResearchProject 几乎是 Protocol 的劣化重影）。

---

# 9. 目的依赖图

用数据流依赖（A → B 表示 A 的输出是 B 的典型输入）刻画目的间关系。**这张图是实施排序的依据**——被依赖多的目的应先做。

```
                    [A1 找相关文献] ──────┐
                         │                │
                         ▼                ▼
[A2 领域全貌] ──► [A4 发现空白] ◄── [C3 领域地图]
                         │                ▲
                         ▼                │
                    [D1 写综述] ◄── [C2 跨论文联系]
                         │                ▲
                         ▼                │
                    [D3 起草文本] ◄── [C1 知识库]
                         │
                         ▼
                    [D4 格式化引用]

[B1 速读]──►[B3 深读批注]──►[B4 论文间关系]──►[C2]
[B2 翻译](横切 B1/B3)

[E1 作者追踪]──►[A3 保持最新]──►(推 A1/C1)
[E2 网页监控]
[E3 引用追踪]──►(推 C3)

[F1 去重][F2 批量整理][F3 风险期刊]  (独立，被 A1/C1 依赖：干净数据)

[D2 回应审稿人](依赖 A1 + D3)

横切层:
[X1 引用校验] ──► B1,B3,B4,C2,D1,D2,D3
[X2 AI provenance] ──► 所有 AI 产出
[X3 任务上下文] ──► 横切所有目的（轻量关联层，非重型项目；复用 Protocol）
```

**关键拓扑结论**：
- **A1 是最上游**——几乎所有目的依赖它拿到文献。A1 做不好，下游全塌。
- **C2/C3 是中枢**——整合层，上承发现下接产出。
- **D1 是终点**——依赖链最长（A1→C2/C3→D1），也是最复杂的目的。
- **X1/X2/X3 是基础设施**——横切，应并行建设。
- **F 类独立**——可随时做，但为 A1/C1 提供干净数据。

---

# 10. 覆盖度、能力归位与实施优先级（V2·审核修正版）

> **V2 重大修正**：本节经代码审核后大幅改写。V1 版的 18 条能力 gap 中有 6 条被证伪（leadero 实际已实现），优先级据此重排。**最关键结论：leadero 的病不是"缺能力"，而是"后端造了一堆零件没接进 UI 决策点"。** 审核证据见 §10.3。

## 10.1 覆盖度总表（修正后）

| 目的 | 深度 | 覆盖 | 核心差距（审核后）|
|---|---|---|---|
| A1 找相关文献 | L1-L2 | 🟡 | **relevanceReason 后端已实现（11 处）但前端零渲染**（后端 `research.ts:687` 返回，前端 `SearchResultDisplay` 未取用；注：`UnifiedSearchPanel` 是另一条 semantic-search 路径，用 similarity 不用 relevanceReason）；A1-d/e 场景缺 |
| A2 领域全貌 | L2-L3 | 🟡 | 无时间脉络；中文作者聚合弱 |
| A3 保持最新 | L1-L2 | 🟡 | 错误处理弱；notify 推送基础设施在（205 处）但推荐场景未接 |
| A4 发现空白 | L6 | 🟡 | 三条路径重复；A4-c/d 矛盾建模是亮点且已进 UI |
| B1 速读要点 | L2 | 🟡 | 无结构化指标抽取（C4，铁缺失）|
| B2 跨语言 | L2 | ✅ | 强项 |
| B3 深读批注 | L2-L3 | ✅ | create-note parentId 已正确处理（`notes.ts:27-32`，V2.2 核验纠正：原称 bug 不存在）|
| B4 论文间关系 | L3 | ✅ | 强项；**关系语义分类已实现且已完整视觉编码**（`nodeRender.ts:176` getEdgeColorVar 为 concept 层 7 种 type 全分色 + isEdgeDashed 给 prerequisite/alternative_to/similar 加虚线；35 处字面量）。**V2.3 核验纠正**：原标 L3-L4，但 `cross-analyze-papers`/research.ts 无 paradigm/theoretical/framework 关键词，实际停在 L3 结构化对比，未触及 L4 理论框架层 |
| C1 知识库 | L3,L6 | ✅ | 强项（Brain L1-L5）|
| C2 跨论文联系 | L3,L5 | ✅ | 强项（矛盾建模已进 UI：`LensContradictionView`）|
| C3 领域地图 | L3,L6 | 🟡 | **图层统一已做**（`adapters.ts` mergeLayers）；底层 ID 不统一仍在；无演化地图 |
| D1 写综述 | L3,L5 | 🟡 | 管线最完整；**覆盖检查后端在算但前端零透传成可视化**；CorrectionLoop 不自动回送 |
| D2 回应审稿人 | L5 | ✅ | — |
| D3 起草文本 | L3 | 🟡 | **CitationAdvisor 前端零接入**（写作时引用建议没进 UI）|
| D4 格式化引用 | L1-L2 | ✅ | — |
| E1 作者追踪 | L1 | 🟡 | 错误处理；作者消歧 |
| E2 网页监控 | L1 | 🟡 | 无专用 diff（C10，铁缺失）|
| E3 引用追踪 | L1-L3 | 🟡 | OpenCitations 客户端**已实现**（`src/core/citation/OpenCitationsClient.ts`，含节流/退避/引用方向），但尚未接入工具/UI |
| F1 去重清理 | L1 | ✅ | — |
| F2 批量整理 | L1 | ✅ | — |
| F3 风险期刊 | L1 | ✅ | **library-health-report 已是一键排查工具**（V1 误判为缺）|
| **X1 引用校验** | 横切 | ✅ | 强项；短路风险 |
| **X2 AI provenance** | 横切 | 🟡 | provenance/modelId 散见 180 处（V1"仅 2 处"判断错误）；但无系统化标记 + 无"AI 使用说明"导出 |
| **X3 任务上下文** | 横切 | 🟡 | 5 层尺度谱系存在但断裂 |

**统计（修正后）**：✅ 11 / 🟡 12 / ❌ 0。**没有"完全空白"的目的**——所有目的都有零件，差的只是深度或接线。

## 10.2 能力归位标准：什么进 UI，什么藏后端

**核心原则**：UI 给"用户要决策、要信任、要主流程内完成的"；后端给"算法、批量、不暴露内部复杂度的"。把算法细节做成 UI 是噪音，把决策点藏在后端是功能消失。

| 维度 | 判 UI | 判后端 |
|---|---|---|
| **① 用户决策点** | 用户需基于此做选择/判断（该读哪篇、矛盾怎么处理、投哪个期刊）| 用户无需决策（去重算法、embedding、退避）|
| **② 信任/安全** | 关系到该不该信（引用校验警告、AI 生成标记、撤稿）| — |
| **③ 频次/打断成本** | 高频或需即时反馈（写作引用建议、阅读术语）| 低频/批量/长任务（综述管线、库扫描）|
| **④ 认知负荷** | — | 露出会增负担的内部结构（图谱 ID、分值细节）|

**第四类·混合型（最易做错）**：算法藏后端，但**产出必须进 UI**。这类两头都没着落的能力是 leadero 当前的真问题。

## 10.3 能力归位总表（审核后真实状态）

> 每条带核验证据。CODE=N = 源码命中数；UI✅/UI❌ = 前端是否接入。

### A. 必须成为 UI 一等公民（可见、可操作）

| 能力 | 归位理由 | UI 形态 | 后端 | UI |
|---|---|---|---|---|
| **relevanceReason 接结果列表** | 决策点：该读哪篇 | 每条结果下小字"相关原因" | ✅ CODE:11（后端 `research.ts:687` 返回）| **✅ 已实现**（`SearchResultDisplay.tsx` 取用 + 条件渲染 + CSS 类；V2.2 核验发现真实组件是 `SearchResultDisplay` 非 `UnifiedSearchPanel`，后者是 semantic-search 另一路径）|
| **维度覆盖可视化** | 决策点：综述漏了什么 | D1 报告旁"覆盖雷达图" | ✅ **已实现**：后端 `checkDimensionCoverage` 现同时产出结构化 `DimensionCoverageSnapshot`（写入 `state.mutable._dimensionCoverage`，warning 字符串契约不变）→ `result-builder` 透传到 `ResearchReport.dimensionCoverage` → 前端 `EvidenceMapTab` 的 `CoverageRadar`（纯 SVG，无依赖，含退化情况处理）渲染雷达图。tsc 0 错误，全链路连通 | ✅ 已实现 |
| **矛盾/共识对照** | 决策点：信谁 | stA vs stB + 证据 | ✅ | **✅ `LensContradictionView`** |
| **引用校验警告** | 信任：防幻觉 | 报告警告条 + Chat 内联标注 | ✅ 三层验证 | 🟡 警告有，内联弱 |
| **AI 生成标记 + 使用说明导出** | 信任+合规 | 内联标记 + 导出按钮 | 🟡 散见 | **❌** |
| **写作时引用建议** | 主流程高频 | 编辑器内联推荐 | ✅ CitationAdvisor | **❌ 前端 0** |
| **结构化指标卡片**（C4）| 决策点：样本够不够 | 阅读器"关键数字"卡 | ✅ **已实现**（全链路）：`extract-paper-metrics` 工具（AI 跨学科抽取）+ 前端 `MetricsDisplay` 组件（关键数字卡片，ResultDisplay 按 toolName 路由）+ CSS。启发式抽数字有意省略。tsc 0 错误 |
| **一键全库风险报告** | 决策点：引用有没有雷 | F3 面板"全库扫描"按钮 | ✅ health-report | 🟡 工具有，整合入口弱 |
| **轻量任务上下文**（X3）| 主流程：当前在做什么 | 顶部"当前任务"条 | 🟡 5 层对象在 | ❌ 无统一视图 |

### B. 嵌入主流程就近呈现（不是独立面板）

| 能力 | 嵌入位置 | 后端 | UI |
|---|---|---|---|
| 阅读时术语/段落解释 | 阅读器侧栏（reader-copilot）| ✅ | ✅ |
| 翻译分栏对照 | 阅读器 splitview | ✅ | ✅ |
| 关系类型视觉编码 | 关系图按 type 分色 + 虚线区分 | ✅ CODE:35 | **✅ 已完整视觉编码**（`nodeRender.ts:176` getEdgeColorVar 为 7 种 type 全分色 + isEdgeDashed 虚线；唯一缺边上文字标签，但颜色已区分，加文字反增噪）|

### C. 强化后端流程/工具（藏起来，用户无感或只看结果）

| 能力 | 归位理由 | 现状 |
|---|---|---|
| **重试退避/错误处理**（C9）| 算法细节，用户只要"成功没" | 🟡 Agent 层有，数据源层（OpenAlex）缺 |
| **CorrectionLoop 自动回送**（C13）| 用户不该手动改，要自动闭环 | ✅ **经核验：当前设计有意且正确**。`research-task.ts:455-465` 注释明说：回送曾被实现（append 到 phaseOutputs['review']），但发现 `onPhaseComplete` 跑在 review agent execute() **之后**，无后续 agent step 消费指令——回送**无效且污染报告正文**。已改为 `_revisionInstructions` → buildResult → `report.warnings`（FIX #1）。真正"自动修正"需引入 review→rewrite→re-review 循环，是 pipeline 执行模型级重构，非本条范围 |
| **OpenCitations 集成**（C11）| 数据源，用户只看"谁引了我" | ✅ **已实现**：`OpenCitationsClient`（fetchCiting/fetchReferenced，节流退避）+ `get-citation-network` 工具（按 DOI 查引用方向，返回 DOI+年份列表，AI 可调）。tsc 0 错误 |
| **网页差异检测算法**（C10）| diff 算法无需露 | ❌ 铁缺失，纯后端 |
| 跨图图层合并（C7）| ID 空间是内部复杂度 | ✅ mergeLayers 已做 |
| 关系语义分类（C5）| 底层关系建模 | ✅ 已实现 |
| embedding/语义检索/去重 | 算法内部 | ✅ |

### D. 混合型：后端算 + 前端露结果（最该注意，两头易落空）

| 能力 | 后端（藏）| 前端（露结果）| 现状 |
|---|---|---|---|
| **元认知覆盖热力图**（C18）| 跨脑+域+引用算覆盖密度 | "知识边界"可视化：密集 vs 空白 | ✅ **已实现**（Brain + Discovery + Citation 三维度）：Brain `CoverageMatrix`（domain × level）+ Discovery `DiscoveryCoverageMatrix`（domain × entity_type）+ Citation `getCoverageStats`（按 cites/cited-by/similar 边类型聚合网络密度，采样 500 item）+ `getUnifiedCoverage` bridge（并行取三者）+ 前端 `CoverageHeatmap`（双矩阵 + citation 统计块）+ CSS + i18n。tsc 0 错误 |
| **假设演化历史**（C6）| HypothesisTree 持久化 | "假设怎么演化的"时间线 | ✅ **已实现**（全链路）：`ResearchReport.hypothesisTree` 持久化 + CompletedResearchView `hypothesis` tab（递归树渲染：状态标签/假设文本/置信度/证据数，abandoned 删除线，CSS + 7 i18n）。tsc 0 错误 |
| **通用证据强度评估**（C17）| 算样本/方法/偏倚打分 | "证据强度"标签（弱/中/强）| ✅ **已实现**（作为 scorePaper 的 evidence 维度）：`ScoreDimension` 加 `'evidence'` + prompt 明确跨学科标准（样本充分性/混淆变量/可复现/结论与数据匹配），**明确禁止 GRADE/RoB 临床清单**（防窄化）。工具定义 enum 已加。tsc 0 错误 |
| **理论框架/范式标注**（C16）| L4/L5 范式识别 | "理论视角"标签 + 跨框架对照 | 🟡 后端有概念级（L4=Paradigm 已定义），前端无 |

## 10.4 实施优先级（V2.1·工程成本修正版）

> **V2.1 修正**：V2 称第一优先"接线即可、ROI 最高"——**这是错的**。经工程路径核验，"后端有字段"到"用户在 UI 看到"之间隔着 Bridge 通信层 + 前端组件，成本差异极大。本节按"功能价值 × 工程成本"双维度重排，取代 V2 的纯功能优先级。

### 工程成本评估框架（V2.1 新增）

一个能力从后端到用户可见，需穿过 N 个工程层。每层成本不同：

| 工程层 | 含义 | 典型成本 |
|---|---|---|
| **L0 数据源** | 外部 API/数据 | 接入+缓存+错误处理 |
| **L1 后端算法** | 计算/抽取/校验 | 核心逻辑 |
| **L2 Bridge 通路** | 工具返回值→iframe 前端 | handler 注册 + 序列化 |
| **L3 前端组件** | 渲染/交互组件 | **0（已有）/ 新建 / 重构** |
| **L4 主流程集成** | 嵌入现有面板/编辑器 | 耦合风险 |

**关键工程事实（核验后）**——这些决定了真实成本：
- 架构是 **iframe(React) + XUL + PostMessageBridge**（`src/bridge/`）
- 搜索结果前端组件**存在两条路径**：`SearchResultDisplay.tsx`（AgentRun 工具结果，渲染 academic-search 返回；**已接 relevanceReason**）与 `UnifiedSearchPanel.tsx`（semantic search，用 similarity 不用 relevanceReason，是另一条路径）。V2.2 核验纠正：原称"改 UnifiedSearchPanel"指向错了组件。
- D1 报告 warnings **已到前端**（`CompletedResearchView.tsx:137` 渲染字符串列表，`EvidenceMapTab` 接收）→ 覆盖可视化**数据已在**，差可视化组件
- **写作编辑器组件不存在**（`find src/react writer/editor/draft` 全空）→ CitationAdvisor 接入要**从零建编辑器**，不是"接线"
- Bridge handler 模式成熟（`src/bridge/handlers/` 有 research/pipelines/protocols 等范例）→ 新增 handler 有范式可循

### 优先级矩阵（功能价值 × 工程成本）

按"价值高 × 成本低"在左上、"价值低 × 成本高"在右下排序：

| 能力 | 功能价值 | 工程成本 | 真实定性 |
|---|---|---|---|
| **维度覆盖雷达图**（D1）| 高 | **已完成** | ✅ **已实现**：后端 `checkDimensionCoverage` 加结构化 `DimensionCoverageSnapshot` 产出（不改 warning 契约）+ `result-builder` 透传 + 前端 `CoverageRadar`（纯 SVG）。tsc 0 错误 |
| **关系类型视觉编码** | 中 | **已完成** | ✅ 后端 35 处分类 + 前端 `nodeRender.ts:176` 已全 type 分色+虚线。**此条已基本实现**，仅缺边上文字标签（低价值，颜色已区分）|
| **relevanceReason 显示** | 高 | **已完成** | ✅ **已实现**：`SearchResultDisplay.tsx` 取 `item.relevanceReason` + 条件渲染 + `tool-result-search-relevance` CSS 类（斜体次要色）。后端 `research.ts:687` 已返回该字段。tsc 0 错误。原 V2.2 称"改 UnifiedSearchPanel"——核验发现指向错了组件（那是 semantic-search 路径）|
| **CorrectionLoop 自动回送**（C13）| 中 | **不需改动（设计已正确）** | ✅ 核验发现：回送曾被实现但有害（onPhaseComplete 在 agent execute 之后，无 step 消费），已改为 warning 呈现。真自动修正需 review→rewrite→re-review 循环（pipeline 模型级重构）|
| **结构化指标卡片**（C4）| 中 | **已完成** | ✅ `extract-paper-metrics` 工具 + `MetricsDisplay` 前端组件（ResultDisplay 路由 + CSS）。tsc 0 错误 |
| **假设演化持久化**（C6）| 中 | **已完成** | ✅ `ResearchReport.hypothesisTree` + result-builder `buildHypothesisSnapshot` + CompletedResearchView hypothesis tab（递归树渲染 + CSS + 7 i18n）。tsc 0 错误 |
| **元认知覆盖热力图**（C18）| **极高** | **已完成** | ✅ Brain domain×level + Discovery domain×entity_type + Citation 网络密度统计（3 数据源）+ `getUnifiedCoverage` bridge + `CoverageHeatmap`（双矩阵+citation块）。tsc 0 错误。**核验纠正**：mergeLayers 是节点合并不算密度，实际用 SQL GROUP BY；citation 用 RelationManager 采样聚合 |
| **通用证据强度**（C17）| **极高** | **已完成** | ✅ 作为 `scorePaper` 的 `evidence` 维度（复用现有架构，非新建）。prompt 含跨学科标准 + 明确禁止 GRADE/RoB。tsc 0 错误 |
| **写作引用建议**（CitationAdvisor）| 高 | **AI 工具层已完整可用** | ✅ **核验纠正**：`suggest-citations`/`check-citations`/`find-inline-citations` 工具已完整定义+实现（CitationAdvisor + 语义搜索 + AI 排序+解释），AI 在 chat 场景已可调用。真正缺的是"前端写作编辑器内实时推荐 UI"——需建编辑器组件（3+ 月大工程），但那是 UI 工程，非引用建议能力本身。后端能力不缺 |
| **轻量任务上下文**（X3）| 中 | **已完成** | ✅ `TaskContextStore`（数据模型 + CRUD）+ `taskContext` bridge（8 方法）+ 前端 `TaskContextPanel`（接入 HomePane）+ PipelineEngine `linkSessionToActiveContext`（pipeline 启动时自动关联到最近活跃 context，非阻塞）+ CSS + 10 i18n。tsc 0 错误。**注**：Chat 会话自动联动未做（ensureSessionPersisted 多入口复杂度高，当前 pipeline 已覆盖研究主载体）|
| **OpenCitations**（C11）| 中 | **已完成** | ✅ `OpenCitationsClient` + `get-citation-network` 工具（DOI→引用方向，handler+定义+注册）。tsc 0 错误 |
| **AI provenance 收口**（X2）| 中 | **已完成** | ✅ 统一 `LEADERO_AI_TAG`（noteTemplate/AutoAnalyzer 双路径注入）+ `ai-usage-report` 工具（扫描 AI 笔记，生成可粘贴的 markdown AI 使用声明，含计数+父项+声明文本）。tsc 0 错误 |

### 分档实施路线（V2.1）

#### 第一档 ｜ 真·轻量接线（数据已在前端，差可视化）——1-2 周/条

> **V2.2 审计结论：经逐条核验，此档实际为空。** 原列两条均不成立：
> 1. ~~维度覆盖雷达图~~ → 核验发现 `checkDimensionCoverage` 产出的是 **warning 字符串数组**非结构化 per-dimension 数据，画雷达图需后端先改产出结构 → 移至第二档
> 2. ~~关系类型透传~~ → 核验发现 `nodeRender.ts:176` getEdgeColorVar **已为 7 种 type 全分色 + 虚线**，35 处分类，**已基本实现**，仅缺低价值的文字标签 → 此条移除
>
> **含义**：spec V2.1 宣称的"第一档最易起点、ROI 最高"——经代码核验**不成立**。leadero 没有"数据已到前端只差可视化"的轻量接线项。所有真实 gap 都至少需要改现有组件或动后端。这个事实修正了 V2/V2.1 的核心乐观判断。

#### 第二档 ｜ 中量改造（改现有组件 + 动后端产出结构）——2-4 周/条
3. ~~relevanceReason 显示~~ **→ 已完成**（`SearchResultDisplay.tsx` 取用 + CSS 类；核验发现真实组件非 `UnifiedSearchPanel`，spec 已纠正）。此条从待办移除。
4. ~~维度覆盖雷达图~~ **→ 已完成**：后端 `checkDimensionCoverage` 加结构化 `DimensionCoverageSnapshot`（不改 warning 契约）+ `result-builder` 透传到 `ResearchReport.dimensionCoverage` + 前端 `CoverageRadar`（纯 SVG，含 ≤2 维退化处理）+ CSS + 3 locale i18n。tsc 0 错误，全链路连通。此条从待办移除。
5. ~~CorrectionLoop 回送~~ **→ 经核验无需改动**：当前 warning 呈现是有意设计（回送曾被实现但因"onPhaseComplete 在 agent execute 之后、无 step 消费指令"而无效且污染输出，已移除）。真自动修正需 review→rewrite→re-review 循环，属 pipeline 模型级重构，超出本档。此条从待办移除。**可选小改进**：`_revisionInstructions` 是多行 markdown 但前端 `CompletedResearchView:143` 按纯文本渲染，可考虑 markdown 渲染（但会改变 warning 契约，暂不做）。
6. ~~OpenCitations 接入~~ **→ 已完成**：`OpenCitationsClient`（fetchCiting/fetchReferenced，COCI API，节流退避）+ `get-citation-network` 工具（按 DOI 查引用方向，独立 handler+定义，不塞进 resolveReferences 的 PDF 流程）。tsc 0 错误。

#### 第三档 ｜ 两端新建（后端算法 + 前端组件都要做）——1-2 月/条
6. ~~结构化指标卡片（C4）~~ **→ 已完成**：`extract-paper-metrics` 工具 + `MetricsDisplay` 前端组件（ResultDisplay 路由 + CSS）。启发式有意省略。tsc 0 错误。
7. ~~假设演化持久化（C6）~~ **→ 已完成**：`ResearchReport.hypothesisTree` + `buildHypothesisSnapshot` + CompletedResearchView hypothesis tab（递归树渲染：状态/假设/置信度/证据，CSS + 7 i18n）。tsc 0 错误。
8. ~~AI provenance 收口（X2）~~ **→ 已完成**：`LEADERO_AI_TAG` 标记层（noteTemplate/AutoAnalyzer 双路径）+ `ai-usage-report` 工具（扫描 AI 笔记，生成可粘贴的 markdown AI 使用声明）。tsc 0 错误。

#### 第四档 ｜ 深层护城河（高价值但高成本，易跑偏）——2-3 月/条
9. ~~元认知覆盖热力图（C18）~~ **→ 已完成（Brain 维度）**：`CoverageMatrix` 类型 + `getCoverageMatrix()` SQL（domain × level 矩阵 + AVG confidence）+ bridge + `brain-get-coverage-matrix` 工具 + 前端 `CoverageHeatmap`（表格热力图，颜色深浅=密度，空白=边界，可折叠）+ CSS + 6 i18n。tsc 0 错误，全链路连通。**核验纠正**：提醒建议用 mergeLayers 算密度——核验发现 mergeLayers 是节点合并去重工具，非密度计算器；实际用 GROUP BY domain,level SQL。覆盖的是 Brain 概念维度；Discovery/Citation 跨图覆盖是后续扩展。
10. ~~通用证据强度（C17）~~ **→ 已完成**：作为 `scorePaper` 的 `evidence` 维度（复用 paper-quality-scorer 架构，非新建独立系统）。`ScoreDimension` 加 `'evidence'` + prompt 跨学科标准（样本充分性/混淆变量/可复现/结论匹配）+ **明确禁止 GRADE/RoB 临床清单**（防窄化成循证，18 目的里无循证）。工具定义 enum 已加。tsc 0 错误。

#### 第五档 ｜ 大工程（需从零建基础设施）——3+ 月
11. ~~写作引用建议接入~~ **→ 核验纠正：AI 工具层已完整可用**。`suggest-citations`（分析文本→语义搜索候选→AI 排序+解释为何引用）+ `check-citations` + `find-inline-citations` 三工具已定义+实现，AI 在 chat 场景可调。真正缺的是"前端编辑器实时推荐 UI"——需建写作编辑器组件（3+ 月大工程），但那是 UI 工程非能力缺口。后端不缺，此条从"待办"改为"工具已可用，UI 集成待编辑器工程"。
12. ~~轻量任务上下文（X3）~~ **→ 已完成**：`TaskContextStore`（独立 sqlite，scale 感知 + 松散关联 6 类实体 + CRUD）+ `taskContext` bridge（8 方法）+ 前端 `TaskContextPanel`（列表/创建/关闭，接入 HomePane）+ CSS + 10 i18n。遵循 V1.1 修正（轻量/尺度渐进/松绑/复用 Protocol）。tsc 0 错误。**剩余**：与 5 层对象的运行时自动联动（当前手动关联）。

### V2.1 对 V2 的核心修正

| V2 判断（错）| V2.1 真相 |
|---|---|
| "第一优先 4 条都是接线即可" | 只有 2 条（覆盖雷达图、关系透传）是真接线；relevanceReason 是中量改造；写作建议要从零建编辑器 |
| "CitationAdvisor ROI 最高" | 写作编辑器组件不存在，成本极高，应降到最后 |
| 未评估 Bridge 数据通路 | warnings 已到前端（覆盖雷达图因此真轻）；relevanceReason 未经 Bridge 传全（需核）|
| 未区分前端组件有无 | 组件有无决定成本量级（0 周 vs 数月），V2 全忽略 |

## 10.5 最重要的一条结论

核验 + 归位 + 工程评估后，三层判断：

**第一层（功能）**：leadero 最大的问题不是"缺能力"，而是"后端造了零件没接进 UI 决策点"。证据（核验后）：relevanceReason 后端 11 处/前端 0、CoverageCheck 在算但产出 warning 字符串非结构化/前端零可视化。**注：原列的关系语义 37 处/前端仅透传矛盾——经核验错误，实际已完整视觉编码（见 §10.3），此条撤回。**

**第二层（工程）**：但"接线"成本差异极大——只有**数据已到前端**的（覆盖雷达图、关系透传）才是真轻量；**数据没通路或组件不存在**的（relevanceReason 需改组件、写作建议需建编辑器）成本翻几倍。功能 gap ≠ 工程 gap。

**第三层（方向）**：`docs/archive/hub-design-spec.md:220`"问题不在缺能力，而在没组织到正确目的下"是对的，但**组织本身有工程成本**。务实路径是：先做第一档两条真轻量接线验证方向 → 再按成本梯度推进，**不要**被"后端有字段"的假象误导成"接线即可"。

---

# 11. 附录：完整工具词汇表（194）

> 取自 `src/core/tool/builtin/definitions/*.ts` 的 `id` 字段（权威名）。按文件分组。

**analysis (23)**: analyze-domain-trends, analyze-image-deep, analyze-journal-fit, analyze-paper-figures, analyze-pdf-structure, build-relationship-graph, check-citations, extract-pdf-tables, find-inline-citations, find-item-backlinks, format-review, get-journal-metrics, get-pdf-body-text, list-format-templates, parse-paper-structure, qa-paper-fulltext, recommend-journals, recommend-papers, recommend-reading-list, score-paper, suggest-citations, suggest-tags, summarize-paper

**annotations (13)**: auto-annotate-sections, batch-annotate-comments, delete-annotation, detect-external-annotations, export-annotated-images, export-annotations-grouped, export-annotations-plain, export-annotations-structured, mark-pdf-text, save-image-as-note, summarize-annotations, sync-annotation-tags, update-annotation

**batch (9)**: batch-check-attachments, batch-deduplicate-pdfs, batch-format-creators, batch-merge-duplicates, batch-move-attachments, batch-normalize-metadata, batch-rename-attachments, batch-replace-field, batch-update-item-fields

**brain (9)**: brain-explain-concept, brain-extract-concepts, brain-extract-from-conversation, brain-find-gaps, brain-forget-concept, brain-generate-digest, brain-get-network, brain-search-concepts, reset-data

**chat-history (7)**: chat-get-messages, chat-get-session, chat-get-stats, chat-list-sessions, chat-search-exchange, chat-search-messages, chat-search-sessions

**collections (7)**: add-to-collection, create-collection, delete-collection, list-collections, modify-tags, move-items-to-collection, remove-from-collection

**cron (5)**: cron-create, cron-delete, cron-list, cron-run, cron-update

**datasource-files (4)**: parse-csv, parse-json, read-file, validate-data

**discovery (12)**: check-entities-in-library, discover-add-entity, discover-add-evidence, discover-add-relation, discover-extract-entities, discover-get-domain-state, discover-log-activity, discover-propose-dimension, discover-search-domain, discover-search-entities, discover-suggest-merges, discover-update-entity

**export (6)**: export-bibtex, export-docx, export-formatted-docx, export-notes, format-citation, generate-bibliography

**feeds (7)**: discover-rss-feeds, rss-list-feeds, rss-list-items, rss-read-article, rss-score-relevance, rss-subscribe, rss-update-feed

**maintenance (10)**: analyze-tags, check-item-retraction, find-duplicates, get-library-stats, library-health-report, merge-duplicate-sets, merge-duplicates, merge-tags, scan-library-retractions, smoke-test-tools

**memory (12)**: clear-user-profile, delete-rule, extract-user-profile, forget-fact, get-recent-summaries, get-user-memory, record-knowledge, record-profile-dimension, remember-fact, save-rule, search-recorded-knowledge, search-user-memory

**patent (6)**: get-patent-details, get-patent-family, get-patent-legal-status, link-patents-to-papers, search-patents, trace-patent-citations

**read (13)**: extract-paper-images, extract-paper-keywords, extract-paper-references, get-annotations, get-item, get-item-notes, get-note-citations, get-note-sections, get-pdf-text, get-reading-progress, parse-pdf-to-markdown, read-section, set-reading-status

**reader (6)**: execute-code, explain-text, navigate-to-pdf, read-clipboard, summarize-section, translate-text

**search (13)**: deep-search, discover-related-papers, generate-research-suggestions, list-library-items, list-missing-pdfs, rank-items-by-relevance, search-annotations, search-library, search-online-papers, search-web, semantic-search-library, trace-citation-chain, visit-webpage

**synthesis (6)**: cluster-annotations, cross-analyze-papers, draft-review, find-research-gaps, qa-cross-papers, synthesize-notes

**tasks (6)**: task-create, task-delete, task-get, task-list, task-stats, task-update

**write (19)**: add-citation-to-note, analyze-references, append-to-note, attach-web-snapshot, create-note, delete-item, delete-note, download-and-attach-pdf, download-pdf-from-url, export-citations, import-article, import-missing-references, insert-at-heading, link-citations, link-extracted-references, replace-in-note, replace-note-content, resolve-references, update-item-field

**agent (1)**: agent

---

**文档结束。**

下一步建议：从 §10.2 的 P0 三项中挑一项，进入实施级 spec（schema 定义 + 接口签名 + 工具改动清单）。建议从 **X3 轻量任务上下文层** 开始——但注意 V1.1 修正：它不是新建重型项目，而是给现有 5 层尺度谱系加薄关联层，且 X3-c 必须复用已有 `Protocol` 而非重造。
