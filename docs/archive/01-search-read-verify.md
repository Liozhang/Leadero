# 检索 / 阅读 / 验证流 深度对照

> 审计范围：nature-academic-search · nature-literature-pipeline · nature-reader · nature-ref-verifier
> 对照 Leadero：`src/core/{search,research,pipeline,discovery,reader,reading,citation,verification,fulltext,knowledge,metadata,notes,tool/builtin}`
> 审计日期：2026-07-13

---

## 证据来源

### nature-skills（已读原始文件）
- `skills/nature-academic-search/SKILL.md`、`manifest.yaml`
- `skills/nature-academic-search/static/core/tools.md`、`routing-and-ops.md`
- `skills/nature-academic-search/references/source-tiers.md`
- `skills/nature-academic-search/references/workflows/wf1-multi-source-search.md`、`wf6-strict-other-citation-impact-audit.md`
- `skills/nature-literature-pipeline/SKILL.md`、`references/{scoring-system,gap-analysis,note-template,push-format,review-compilation-workflow,cron-setup}.md`
- `skills/nature-reader/SKILL.md`、`manifest.yaml`、`static/core/{principles,workflow,output-contract}.md`、`static/fragments/source/pdf-text.md`、`references/{output-spec,grounding-rules}.md`
- `skills/nature-ref-verifier/SKILL.md`、`references/common-patterns.md`

### Leadero（已读 .ts 源码 + grep 交叉验证）
- `src/core/search/SearchPipeline.ts`、`scoring/academic-scorer.ts`、`scoring/search-result-scorer.ts`、`scoring/score-fusion.ts`、`AcademicQueryAdapter.ts`、`WebSearchProvider.ts`、`ProviderHealthChecker.ts`
- `src/core/research/{prompts,CitationNetwork,EvidenceStore}.ts`
- `src/core/citation/{CitationCountFetcher,CitationResolver}.ts`
- `src/core/pipeline/{PipelineEngine,EvidenceAdapter}.ts`、`presets/{research-task,literature-scan,gap-analysis,research-project,citation-trace}.ts`
- `src/core/verification/{MetadataVerifier,ClaimSourceVerifier,CitationVerifier}.ts`、`validation/{types,CrossSoulValidator,CorrectionLoop,reviewPrompt}.ts`
- `src/core/reader/ReaderState.ts`、`reading/{ReadingProgress,ReadingScheduler}.ts`
- `src/core/pdf/PdfMarkdownConverter.ts`、`pdf/layout/TableDetector.ts`、`tool/builtin/atomic/figure-caption-extractor.ts`
- `src/core/tool/builtin/handlers/academic-search/{sources,index}.ts`、`handlers/analysis/pdf.ts`、`handlers/items/citations.ts`
- `src/core/discovery/{DiscoveryCronManager,DiscoveryEvidenceArchiver,IncrementalAnalyzer}.ts`
- `addon/content/souls/{translation-bridge,reader-copilot}.md`
- grep 交叉验证项：`strict.*(other|self).*(citation|cite)|他引`（0 命中）、`source_map|paper\.md|S001`（仅 soul 文档命中，无代码结构）、`feishu|telegram|daily.*push`（仅 prompts.ts 无关命中）

---

## 逐项对照

### 能力 1：多源学术检索（Multi-Source Academic Search）

#### nature-skills 有什么（密度计数）
- **6 个编号工作流**（manifest.yaml:31-37，wf1-wf6）
- **3 级来源可靠性分层（T1/T2/T3）**显式标注 + 6 条 fallback 路由规则（`source-tiers.md`:42-51，编号 1-6）
- **6 行 domain→tier 映射表**（`source-tiers.md`:55-62）
- **每源 rate-limit 数值**：PubMed 3/s(10/s)、CrossRef 50/s、arXiv 1/3s、S2 1/s(100/s)（`source-tiers.md`:19-28）
- **2 个 stdlib-only fallback 脚本**（`routing-and-ops.md`:51-62，OpenAlex + format-converter）
- **5 步 routing protocol**（`SKILL.md`:27-67，编号 1-5）
- **3 类错误模式 + 处置**（`wf1-multi-source-search.md`:34-37）
- **密度计数**：编号步骤 5、具体规则(数值/阈值) 12+、强制模板 1、分类枚举 3(T1/T2/T3)、输出格式规范 1、QA 检查项 0、反幻觉规则 0、数值阈值 8、领域知识 6(domain mapping)、决策分支 6

#### Leadero 有什么（实现深度）
- **10 个学术源 provider** 集成（`academic-search/sources.ts`：Semantic Scholar/CrossRef/OpenAlex/arXiv/bioRxiv/CORE/Europe PMC/Dimensions/PubMed/GitHub），实际覆盖广度 **超过** nature 列举的源
- **隐式优先级**（`SearchPipeline.ts`:112）：`DEFAULT_SOURCES = ["openalex","semantic-scholar","crossref","arxiv","europe-pmc","pubmed"]` — 有顺序但 **无 T1/T2/T3 显式标签**，无"scraped/unstable 警告用户"规则
- **去重引擎**（`SearchPipeline.ts`:204-226）：DOI → URL → Jaccard title(>0.8)，比 nature 的 dedup-engine.md 更工程化（SQL batch、merge 策略 utils.ts:38-110）
- **Multi-round iterative deep search**（`SearchPipeline.ts`：default 3 rounds/max 5，QUERIES_PER_ROUND=5）— nature **无此概念**
- **MeSH 映射表 85 条**（`AcademicQueryAdapter.ts`:24-86）+ PubMed/Europe PMC boolean 查询构造（:226-261）— 比 nature 的 wf3（仅流程描述）**代码层更厚**
- **ProviderHealthChecker**（20+ provider，8s timeout，ok/unreachable/untested 状态）— nature **无运行时健康检查**
- **未实现**：Google Scholar、Scopus（无 API）；显式 T1/T2/T3 tier 标签；"scraped source 须警告用户"规则

#### 差距矩阵
| 维度 | nature | Leadero | 差距比 |
|---|---|---|---|
| 源数量 | 9（含 GS/WoS/Scopus 标注为 T3） | 10 实际集成 | Leadero 略多（实际可调用） |
| 显式可靠性分层 | T1/T2/T3 + 6 条路由规则 | 隐式优先级数组，无分层标签 | nature 方法论密度高（规则 6:0） |
| Rate-limit 文档化 | 4 个数值阈值 | 代码内常量（S2 1/s、CrossRef 50/s） | 平齐（形式不同） |
| 去重逻辑 | 描述性（dedup-engine.md） | 工程实现（DOI/URL/Jaccard + merge） | Leadero 代码层更优 |
| Fallback 脚本 | 2 个 stdlib-only 脚本 | 无（依赖集成 provider） | nature 有（MCP 不可用时） |
| MeSH | workflow 描述 | 85 条映射 + boolean 构造 | Leadero 代码层更优 |
| 运行时健康检查 | 无 | ProviderHealthChecker | Leadero 代码层更优 |
| 错误模式处置规则 | 3 类编号 | try/catch + 指数退避 | 平齐（层面不同） |

#### 排除的替代解释
- Leadero 的 `DEFAULT_SOURCES` 数组顺序 ≠ nature 的 T1/T2/T3 语义：数组是"默认查这些"，无"scraped 须警告"、"T1 exhausted 才升级 T2"的规则链。已核 `SearchPipeline.ts`:112 上下文确认。
- nature 的 `dedup-engine.md` 是方法论描述，Leadero 是真实运行代码 — 不可直接比"条数"，应比"去重维度覆盖"：两者都覆盖 DOI/title，Leadero 额外有 URL + Jaccard 阈值。

#### 结论
**差距性质**：检查层面不同（nature = 方法论密度 / 路由规则；Leadero = 代码工程 / 实际集成广度）。**Leadero 在源集成广度、去重工程、MeSH 映射、健康检查上代码层更优**；**nature 在显式可靠性分层、fallback 路由规则链、scraped-source 警告规则上方法论更密**。置信度：✅已确认（grep + 源码双源验证）。

---

### 能力 2：严格他引审计（Strict Other-Citation Impact Audit）— nature wf6

#### nature-skills 有什么（密度计数）
- **5 级分类标签**（`wf6`:24-31）：`confirmed_strict_other_citation` / `probable_external_citation` / `self_or_team_citation` / `collaborator_or_affiliation_overlap` / `unknown_metadata`
- **7 步编号流程**（`wf6`:38-110）
- **9 类 citation function 分类**（`wf6`:99-101）：background_support / method_used / data_or_code_used / benchmark_or_comparison / direct_extension / replication_or_validation / limitation_or_critique / review_summary / incidental_mention
- **5 类 stance 分类**（`wf6`:103）：positive/neutral/critical/mixed/not_assessable
- **4 级 high-profile citer 身份证据优先级**（`wf6`:78-86）：official pages → fellow lists → researcher profiles → news/bio
- **6 类 profile signals**（`wf6`:87-92）：academy member/院士、president、dean、杰青/长江/优青、IEEE/AAAS Fellow、highly cited、editor
- **7 列 article-summary table 强制 schema**（`wf6`:126-133）
- **6 条 counting rules**（`wf6`:137-150）
- **5 条 Red Lines**（`wf6`:223-233）："Do not call someone academy member without evidence"、"Do not treat same-name as identity"、"Do not treat h-index as 大牛 proof"、"Do not infer context from abstracts"、"Do not hide coverage limits"
- **密度计数**：编号步骤 7、具体规则 25+、强制模板 3、分类枚举 19、输出格式规范 2、QA 检查项 0、反幻觉规则 5、数值阈值 0、领域知识 10、决策分支 15

#### Leadero 有什么（实现深度）
- **无对应能力**。grep `strict.*(other|self).*(citation|cite)|他引|self_citation` → **0 命中**（全 `src/core` 扫描）
- `CitationNetwork.ts`:35-77 有 `buildCitationGraph` / `findCitationPath` / `getInfluentialPapers` — 但 **influential = citation count 排序**，**无自引/他引/团队/合作者区分**
- `CitationResolver.ts`:97-143 解析 cites/cited-by 双向关系 — 但 **无作者重叠检测、无机构冲突判定、无身份证据分级**
- `CitationCountFetcher.ts` 仅取引用总数（S2 → Crossref fallback）— **无 strict-other 计数**
- research/prompts.ts:103-108 有 4 条 RED LINES（禁止编造 paper/author/year/DOI/stats）— **但无 wf6 特有的"禁止无证据称大牛/院士"规则**

#### 差距矩阵
| 维度 | nature | Leadero | 差距比 |
|---|---|---|---|
| 自引/他引区分 | 5 级分类 | 0（无此概念） | nature 5:0 |
| 高影响力 citer 识别 | 6 类 profile signals + 4 级证据 | 0（仅 citation count） | nature 10:0 |
| Citation function 分类 | 9 类 | 0 | nature 9:0 |
| Stance 分类 | 5 类 | 0 | nature 5:0 |
| 反幻觉 Red Lines（专项） | 5 条 | 0（仅有通用 4 条） | nature 5:0 |
| Citation graph 工程 | 描述性 | 真实 BFS/pathfinding 代码 | Leadero 代码层更优 |

#### 排除的替代解释
- Leadero 的 `getInfluentialPapers` 字面含 "influential"，但核 `CitationNetwork.ts` 实现确认 = citation count top-N，**非** wf6 的 strict-independence 判定。不可误判为"部分对应"。
- research/prompts.ts 的 RED LINES 是通用研究诚信规则（禁止编造），**非** wf6 的专项反幻觉（禁止无证据称院士/大牛）。性质不同。

#### 结论
**差距性质**：**Leadero 缺整个方法论层**（非"缺几条规则"）。这是 nature 独有的、面向中国学术评价场景（院士/杰青/长江学者他引判定）的专项能力，Leadero 的 citation graph 是通用图谱工程，两者目标不同。置信度：✅已确认（grep 0 命中 + 源码双验证）。

---

### 能力 3：参考文献多源验证（Reference Verification）— nature-ref-verifier

#### nature-skills 有什么（密度计数）
- **3 级严重度分类**（`SKILL.md`:57-82）：🔴Critical / 🟡Warning / 🟢Info
- **4 级置信度**（`SKILL.md`:88-93）：✅Verified / ⚠️Check suggested / ❌Needs fix / ❓Unverifiable
- **4 类 Critical 检查项**（:59-64）：作者姓名/顺序、页码≥5、标题核心词、DOI 指向不同论文
- **5 类 Warning 检查项**（:67-74）：卷年≠DOI年、中间名、期号缺失、页码≤4、出版社名
- **3 类 Info 检查项**（:77-82）：大小写、缩写、标点
- **5 来源覆盖表**（:44-49）：Crossref/IEEE/WebSearch/CNKI/Zotero + 覆盖率数值（~70%）
- **5 步编号 workflow**（:24-122）
- **8 类常见错误模式**（`common-patterns.md`）：卷年/作者名/页码/DOI/会议年/学位论文/产品手册/出版社历史
- **数值阈值**：页码差 ≥5 = Critical、≤4 = Warning
- **3 种输出格式**（:99-122）：Markdown 摘要 / BibTeX Patch / Zotero CLI 命令
- **密度计数**：编号步骤 5、具体规则 20+、强制模板 3、分类枚举 12、输出格式规范 3、QA 检查项 12、反幻觉规则 0、数值阈值 2、领域知识 8、决策分支 15

#### Leadero 有什么（实现深度）
- **`MetadataVerifier.ts`**（核 :90-167）：**仅查 title（trigram 0.1-0.7 区间）+ year（diff>1）**，**无 volume/issue/pages/DOI 字段对比**
- **`ClaimSourceVerifier.ts`**：claim-to-source 文本相似度（Jaccard 0.25 / embedding 0.55）— **这是"claim 是否有据"验证，非"参考文献元数据是否正确"验证**
- **`CitationVerifier.ts`**：`[[itemId:N]]` 是否存在 Zotero + (Author,Year) 解析 — **本地库存在性检查，非外部源交叉验证**
- **`validation/types.ts`:12**：有 `FindingSeverity = "critical"|"major"|"minor"` — **3 级，但用于 research report review，非 reference 字段错误**
- **`CrossrefClient.ts`**：仅查 PDF link，**非元数据字段验证**
- **外部 API client**（Crossref/S2/Elsevier/PubMed/Wiley）：**仅用于找 PDF / 取引用数，无字段级对比**
- **无**：CNKI/IEEE Xplookup；page-delta 阈值；DOI-year vs volume-year 冲突检测；zotero-cli edit 批量修正

#### 差距矩阵
| 维度 | nature | Leadero | 差距比 |
|---|---|---|---|
| 字段对比维度 | 8（author/title/year/vol/issue/pages/DOI/journal） | 2（title/year only） | nature 8:2 |
| 严重度分级（字段错误） | 3 级（Critical/Warning/Info） | 0（MetadataVerifier 无分级） | nature 3:0 |
| 置信度输出 | 4 级 | 0（仅 confidence 比率） | nature 4:0 |
| 数值阈值（page-delta） | 2（≥5/≤4） | 0 | nature 2:0 |
| 已知错误模式库 | 8 类 | 0 | nature 8:0 |
| 外部源交叉验证 | 5 源 | 0（仅本地 Zotero） | nature 5:0 |
| 批量修正输出 | 3 格式（MD/BibTeX/Zotero-CLI） | 0 | nature 3:0 |
| Claim-vs-source 验证 | 0（不在此 skill 范畴） | 真实双层代码（Jaccard+embedding） | Leadero 代码层更优（不同能力） |

#### 排除的替代解释
- Leadero 的 `ClaimSourceVerifier` 名字含 "Verifier"，易误判为对应。核源码确认：它验证"AI 的 claim 是否有 source 文本支撑"（防幻觉），**非**"参考文献元数据是否与权威源一致"。**不同能力，不计为对应**。
- `MetadataVerifier` 是最接近的，但字段覆盖仅 title/year，**缺 nature 的 6 个核心字段（vol/issue/pages/DOI/journal/author-order）**。

#### 结论
**差距性质**：**Leadero 缺整个方法论层 + 缺字段级对比代码**。nature 是"投稿前参考文献核查"专项，Leadero 是"AI 写作时引用防幻觉"。两者验证对象不同（人写参考文献 vs AI 生成引用）。Leadero 在 AI-claim 验证上代码层更优，但在传统 ref 核查上近乎空白。置信度：✅已确认（源码字段逐行核对）。

---

### 能力 4：每日文献推送 Pipeline（Daily Literature Push）— nature-literature-pipeline

#### nature-skills 有什么（密度计数）
- **5 阶段流程图**（`SKILL.md`:22-43）：SEARCH(30) → COARSE FILTER(30→5) → FINE READ(5) → DELIVER → ARCHIVE
- **6 维评分系统**（`scoring-system.md`:8-14）：Topic Match×35 + Methodology×20 + Journal×15 + Network×10 + Applied×10 + Archival×10（**权重总和 100**）
- **3 条 scoring rules**（:18-21）：cap at weight、total recalculate、Topic<10 auto-reject（**gate rule**）
- **subagent prompt 模板**（:24-43）：强制 JSON 输出 schema
- **3 条 calibration 规则**（:53-56）：top 常 90+ = 太松、无 60+ = 太窄、按反馈调权重
- **4 步 gap-analysis 方法论**（`gap-analysis.md`）+ **cost control**（≤4 web_search、≤5 edge papers、≤6 tool calls）
- **6 节文献笔记模板**（`note-template.md`：核心主张/方法/关键发现/批判/Connection/下一步）+ **8 字段 YAML frontmatter** + **5 级 classification**（A_核心主线…E_暂存）+ **文件命名规范**
- **Feishu push 强制模板**（`push-format.md`:8-30）：🏅rank/title/journal/⭐score/💡一句话/🔬方法/📊关键结果/🧭点评/📎link
- **5 条 field guidelines**（:36-42）：一句话 15s 可判断、关键结果禁止空泛表述等
- **6 阶段综述编译 workflow**（`review-compilation-workflow.md`）
- **cron 排查记录**（`cron-setup.md`：lesson = 创建后必须 list 验证）
- **5 条 Built-in Safeguards**（`SKILL.md`:84-88）：score validation、triple dedup、graceful degradation、read-only archive
- **5 条 Pitfalls**（:109-114）
- **密度计数**：编号步骤 30+、具体规则 40+、强制模板 6、分类枚举 15、输出格式规范 5、QA 检查项 8、反幻觉规则 3（score inflation 等）、数值阈值 15、领域知识 20、决策分支 25

#### Leadero 有什么（实现深度）
- **`literature-scan.ts`**：5 阶段 collect→extract→relate→categorize→digest（MAX_EXTRACT=30）— **阶段名不同，无"30→5 coarse filter"显式阶段**
- **`academic-scorer.ts`:1-12`**：**4 维评分**（Citation 30/Journal 30/Recency 15/PeerReview 15）— **非 nature 的 6 维**，**无 Topic Match gate、无 Methodology/Network/Applied/Archival 维度**
- **`search-result-scorer.ts`**：5 维 heuristic（Content Length/Title/Keyword/Source/Features）— 通用网页评分，**非学术方法论评分**
- **`score-fusion.ts`**：AI(0.7) + Heuristic(0.3) 融合 — nature **无此融合概念**
- **`gap-analysis.ts`**：6 阶段代码 pipeline（scope→inventory→method-map→cross-analysis→online-validation→report）+ 报告结构（:192-198）— **是代码 pipeline，非 nature 的 4 步 cost-controlled 方法论**；**无"≤4 web_search"、"≤5 edge papers"等 cost 约束**
- **`DiscoveryCronManager.ts`**：daily cron（default "0 9 * * 1"周一 9 点）+ 60s 轮询 + stale 恢复(2h) — **有 cron 工程，但无 Feishu/Telegram delivery**
- **`CronScheduler.ts`**：通用调度（one-shot、consecutiveErrors 追踪）— nature **无此通用调度器**
- **Triple dedup**：DOI/arXiv/OpenAlex ID — **有**（`academic-search/index.ts`:301-325）
- **Graceful degradation**：ProviderHealthChecker + multi-source parallel — **有**，比 nature 描述更工程化
- **无**：Feishu/Telegram push 格式模板（grep `feishu|telegram|daily.*push` 仅 prompts.ts 无关命中）；6 维评分；A-E classification；文献笔记 6 节模板；subagent scoring prompt；score inflation 校验规则；"read-only archive"显式规则

#### 差距矩阵
| 维度 | nature | Leadero | 差距比 |
|---|---|---|---|
| 评分维度 | 6（含 Topic gate） | 4（无 Topic gate） | nature 6:4 |
| Scoring rules | 3（cap/recalc/gate） | 0（无 gate rule） | nature 3:0 |
| Calibration 规则 | 3 | 0 | nature 3:0 |
| Delivery 模板 | Feishu 强制模板 + 5 field rules | 0（无 delivery） | nature 6:0 |
| 文献笔记模板 | 6 节 + 8 字段 + 5 级分类 | 0（无标准化模板） | nature 19:0 |
| Gap analysis cost control | 3 数值约束 | 0 | nature 3:0 |
| Cron 工程 | 描述 + 排查记录 | 真实 CronManager + stale 恢复 | Leadero 代码层更优 |
| Triple dedup | 描述 | 真实代码 | Leadero 代码层更优 |
| Graceful degradation | 描述 | ProviderHealthChecker | Leadero 代码层更优 |
| Pipeline 阶段持久化 | 无 | PipelineEngine checkpoint/resume | Leadero 代码层更优 |

#### 排除的替代解释
- Leadero 的 `literature-scan` 5 阶段 ≠ nature 的 SEARCH→FILTER→READ→DELIVER→ARCHIVE：Leadero 是"批处理已有 collection"，**无 SEARCH 阶段（collect 用 search-library/search-online）**，**无 DELIVER 阶段**。阶段语义不同。
- Leadero 的 4 维 academic-scorer 权重和 = 90（30+30+15+15），**非 100** — 注释写 "total 0-100" 但实际 max=90，这是代码细节，不影响"维度少于 nature"的结论。
- nature 的 scoring 是"方法论密度"（人/AI 评分指引），Leadero 是"自动化代码评分" — 不可直接比"谁对"，应比"覆盖维度"。

#### 结论
**差距性质**：**部分方法论缺失 + 部分Leadero 代码层更优**。nature 强在评分维度密度、delivery 模板、笔记标准化、cost control；Leadero 强在 cron 工程、dedup 代码、degradation 自动化、pipeline 持久化。**最显著缺口**：Feishu/Telegram delivery 完全缺失、6 维评分降为 4 维（缺 Topic gate + Methodology）、文献笔记模板缺失。置信度：✅已确认（4 维评分逐行核对 academic-scorer.ts:1-12）。

---

### 能力 5：全文双语阅读器（Full-Paper Bilingual Reader）— nature-reader

#### nature-skills 有什么（密度计数）
- **5 步 routing protocol**（`SKILL.md`:19-63）
- **5 source-format fragments**（manifest.yaml:28-32）：pdf-text/scanned-pdf/html/doi-arxiv/pasted-text
- **6 步 reading workflow**（`workflow.md`）：source-map-first、stable ID（S001/C001/F001/T001）
- **6 类 stable block ID**（`workflow.md`:22-25）：S/C/F/T + page index + reading-order
- **source_map.json 强制 schema**（`output-spec.md`:34-83）：paper/blocks/pages/figures/glossary 5 段，每段字段定义
- **4 文件 output contract**（`output-contract.md`:3-9）：paper.md + source_map.json + translation_notes.md + assets/
- **5 项 pre-response verification checklist**（`output-contract.md`:16-21）
- **5 类"不可降级"反幻觉规则**（`principles.md`:18-26）：禁止降级为 summary/review/caption-only/keypoints/abstract-only
- **7 条 translate-conservatively 规则**（`workflow.md`:33-44）：保留术语/公式/引用/段落序、不猜、不跳 Methods
- **Terminology Ledger** 概念（跨文档术语一致性）
- **grounding rules 5 步**（`grounding-rules.md`:5-11）+ 3 good/bad answer 模式
- **figure/table card 强制格式**（`output-spec.md`:124-138）
- **密度计数**：编号步骤 16、具体规则 30+、强制模板 5、分类枚举 11、输出格式规范 8、QA 检查项 5、反幻觉规则 8、数值阈值 0、领域知识 10、决策分支 20

#### Leadero 有什么（实现深度）
- **`ReaderState.ts`**：AI 阅读进度（0-1）+ 高亮 + notes/questions 计数 — **会话状态，非 reader 产物**
- **`ReadingProgress.ts`**：SQLite 持久化阅读状态（unread/reading/read/skimmed）+ 进度 + 时间 + streak — **阅读追踪，非 reader 构建**
- **`ReadingScheduler.ts`**：AI 排序阅读建议（priority 1-5）+ 7 天计划 — **阅读调度，非 reader 构建**
- **`PdfMarkdownConverter.ts`**：PDF→Markdown（@pdf2md.core，15MB limit，无 OCR）— **提取层，非双语对齐层**
- **`figure-caption-extractor.ts`**：正则提取 Fig/图 caption + caption-to-image 匹配 — **提取，非 placement-near-mention**
- **`TableDetector.ts`**：双策略表格检测（edge-intersection + text-cluster）+ 9 几何阈值 — **提取，非 reader 组件**
- **`translation-bridge.md` soul**：context-aware 学术翻译 + running glossary（**内存中，非持久化文件**）+ 4 质量自检
- **`reader-copilot.md` soul**：section-by-section 阅读指引 + 8 策略模式 + tool usage 指引
- **`translate-text` tool**（`reader.ts`:48-83）：独立模型配置 + 语言自动检测
- **verification**（CitationVerifier/ClaimSourceVerifier）：`[[itemId:N]]` 级引用验证 — **item 级，非 paragraph block 级**

#### 差距矩阵
| 维度 | nature | Leadero | 差距比 |
|---|---|---|---|
| Source-block 稳定 ID | S001/C001/F001/T001 6 类 | 0（仅 itemId 级） | nature 6:0 |
| source_map.json schema | 5 段强制 schema | 0（无此文件） | nature 5:0 |
| paper.md 双语对齐 | paragraph-level Original/中文 pair | 0（无此产物） | nature 1:0 |
| translation_notes.md | 强制产物 | 0 | nature 1:0 |
| Pre-response checklist | 5 项 | 0 | nature 5:0 |
| 反降级规则 | 5 类"不可降级" | 0（无显式 guard） | nature 5:0 |
| Figure/table placement | near-first-mention + tight-crop | 提取 only（无 placement） | nature 规则:0 |
| Terminology ledger | 持久化文档 | soul 内存（非持久化） | nature 持久:0 |
| Source-format 路由 | 5 fragment + manifest | 无（统一 PdfMarkdownConverter） | nature 5:1 |
| PDF 提取工程 | 描述性（依赖 pdf skill） | 真实代码（pdf2md + TableDetector） | Leadero 代码层更优 |
| Figure caption 提取 | 描述性 | 真实正则 + 多语言 | Leadero 代码层更优 |
| 翻译 soul | 无（reader 自带规则） | translation-bridge.md（4 自检） | Leadero 有 soul 层 |

#### 排除的替代解释
- Leadero 的 `translation-bridge.md` running glossary ≠ nature 的 Terminology Ledger：soul 的是"对话内维护"，**非** nature 的"持久化到 paper.md 术语表 + source_map.json glossary 段"。grep `source_map|paper\.md|S001` 仅命中 soul 文档与 PromptTemplateManager（非结构化产物），**无代码生成这些文件**。
- Leadero 的 `figure-caption-extractor` 是提取 caption 文本，**非** nature 的"crop figure 到 assets/ + place near first mention + 双语 caption card"。提取 ≠ 放置。
- Leadero 有 PDF→Markdown + 翻译 tool，**但无"组装成双语 reader 产物"的编排层**。组件存在，集成缺失。

#### 结论
**差距性质**：**Leadero 缺整个 reader 产物编排层 + 缺稳定锚点体系**。组件（提取/翻译/验证）部分存在且代码层不弱，但 **无 paper.md/source_map.json/translation_notes.md 产物 schema、无 S001 block ID、无 placement 规则、无反降级 guard**。这是"有零件无整车"的差距。置信度：✅已确认（grep + soul 文档 + 代码三源验证）。

---

## 该组总差距矩阵

| 能力 | nature 方法论密度 | Leadero 代码工程 | 差距性质 | 置信度 |
|---|---|---|---|---|
| 1. 多源学术检索 | 高（T1/T2/T3 + 6 路由） | 高（10 源 + 健康检查 + dedup） | **检查层面不同，互有优劣** | ✅ |
| 2. 严格他引审计 | 极高（5 标签 + 9 function + 5 Red Lines） | 0（无此能力） | **Leadero 缺整个方法论层** | ✅ |
| 3. 参考文献验证 | 高（3 级严重度 + 8 字段 + 8 模式） | 低（2 字段 title/year，无分级） | **Leadero 缺字段级对比 + 分级体系** | ✅ |
| 4. 每日推送 Pipeline | 极高（6 维 + delivery + 笔记模板） | 中（4 维 + cron + dedup，无 delivery） | **部分缺失（delivery/模板）+ 部分 Leadero 更优（cron 工程）** | ✅ |
| 5. 双语阅读器 | 极高（5 步 + stable ID + 反降级） | 低（组件存在，无编排层） | **Leadero 缺产物 schema + 锚点体系** | ✅ |

**密度计数汇总**（nature 全组）：编号步骤 63、具体规则 127+、强制模板 18、分类枚举 60、输出格式规范 19、QA 检查项 25、反幻觉规则 16、数值阈值 25、领域知识 54、决策分支 81

---

## 归因（三问）

### 1. 架构限制 or 设计选择？
- **能力 2（严格他引）+ 能力 3（参考文献验证）= 设计选择缺失**：Leadero 是 Zotero 插件（管理已入库文献），非投稿前核查工具，也非学术评价工具。这两项是 nature 面向"论文投稿/基金申请"场景的专项，**不在 Leadero 产品定位内**。
- **能力 4（delivery）= 架构限制**：Leadero 运行在 Zotero 桌面内，**无 Feishu/Telegram 推送通道**（Zotero 无网络推送能力）。cron 已有，但 delivery 端受限于宿主。
- **能力 5（双语 reader 产物）= 设计选择**：Leadero 定位是"AI 阅读助手"（对话式），**非**"生成可存档 reader 文件"。组件（翻译/提取）服务对话，不服务文件产物。
- **能力 1（多源检索）= 互有优劣，非差距**：两者目标重合，实现路径不同。

### 2. 缺几条规则 or 缺整个方法论层？
- **能力 2、3、5 = 缺整个方法论层**：非"补几条规则"可解决，需新建专项 skill/preset。
- **能力 4 = 部分缺方法论层（delivery/笔记模板）+ 部分缺规则（6→4 维评分可补 gate rule）**。
- **能力 1 = 缺规则（T1/T2/T3 标签 + scraped 警告），非缺层**。

### 3. 增强现有 or 新建？
- **能力 1**：**增强现有** SearchPipeline（加显式 tier 标签 + scraped-source 警告规则）
- **能力 2**：**新建** preset（strict-citation-audit），复用 CitationNetwork 基础设施 + 加 5 级分类 + 身份证据规则
- **能力 3**：**新建** verification 模块（ReferenceMetadataVerifier），扩展 MetadataVerifier 到 8 字段 + 接 Crossref/IEEE API + 加 3 级严重度
- **能力 4**：**增强** literature-scan（加 Topic gate 维度 + coarse-filter 阶段）+ **新建** delivery 模块（受架构限制，或仅生成 digest note 不推送）+ **新建** note-template preset
- **能力 5**：**新建** reader-preset（编排 PdfMarkdownConverter + translate-text + figure-caption-extractor → 生成 paper.md/source_map.json），**工程量大但组件已有**

---

## 置信度声明

| 能力 | 置信度 | 依据 |
|---|---|---|
| 1. 多源检索 | ✅已确认 | 源码逐行（SearchPipeline.ts:112, academic-search/sources.ts）+ nature 源文件双源 |
| 2. 严格他引 | ✅已确认 | grep 0 命中（`strict.*(other\|self).*(citation\|cite)\|他引`）+ CitationNetwork.ts 源码核对 |
| 3. 参考文献验证 | ✅已确认 | MetadataVerifier.ts:90-167 字段逐行 + ClaimSourceVerifier 性质甄别 |
| 4. 每日推送 | ✅已确认 | academic-scorer.ts:1-12 维度逐行 + grep feishu/telegram 仅无关命中 + gap-analysis.ts:192-198 报告结构 |
| 5. 双语阅读器 | ✅已确认 | grep `source_map\|paper\.md\|S001` 仅 soul 命中（无代码生成）+ PdfMarkdownConverter/figure-caption-extractor 性质甄别（提取 ≠ 编排） |

**审计局限**：
- nature 的 MCP server Python 代码（`mcp-server/sources/*.py`）未逐行审计（本次聚焦 SKILL.md/manifest/references 方法论密度），但工具表（tools.md）已读，provider 覆盖以文档声明为准。
- Leadero 的 `addon/content/souls/*.md` 作为运行时 prompt 注入，其对 AI 行为的实际影响未动态验证（静态审计 only）。
- 未跨组对比（如 nature-reader 的 terminology-ledger 是否在 nature-writing 复用）— 本组内闭环。
