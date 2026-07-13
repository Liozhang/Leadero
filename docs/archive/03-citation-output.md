# 引用 / 产出格式流 深度对照

> 审计对象：A（nature-skills，Markdown 形态 AI Skill）vs B（Leadero，TypeScript 形态 Zotero 插件）
> 审计范围：引用（citation）/ 论文转 PPT（paper2ppt）/ 论文转专利（paper-to-patent）/ 导出（export）

## 证据来源

### nature-skills（A）— 已读原始文件
- `nature-citation/`：SKILL.md(71) + manifest.yaml(34) + README.md(95) + static/core/{principles(43),chinese-mode(9),workflow(88)} + references/{script-usage(57),search-strategy(63),journal-scope(66),ris-endnote(78)} + scripts/nature_citation.py(2012) + evals/evals.json(30)
- `nature-paper2ppt/`：SKILL.md(71) + manifest.yaml(51) + static/core/{principles(53),toolchain(31),workflow(46),output-and-quality(60)} + references/{design-and-layout(142),figure-assets(55),self-review(96)} + static/fragments/paper_type/{discovery,methods,resource,clinical,materials,review}.md
- `nature-paper-to-patent/`：SKILL.md(89) + manifest.yaml(67) + static/core/{principles(19),workflow(113),output-contract(59)} + references/{cn-patent-drafting-guide(192),draft-schema(276),patent-figure-guide(77),corpus-derived-patterns(63),corpus-pair-audit} + static/fragments/{source×4,task×4,invention×4}.md + scripts/{render_patent_docx,render_flowchart_svg,validate_patent_draft,audit_claims,build_patent_package,extract_pdf_text,init_patent_project,math_to_omml}.py(1632) + tests/test_validation.py

### Leadero（B）— 已读 .ts 源码（跳过 .d.ts）
- `src/core/citation/`：CiteManager.ts(808) + CitationResolver.ts(388) + CitationGraphBuilder.ts(12KB) + DOIIndex.ts(156) + InlineCitationFormatter.ts(79) + PendingRefStore.ts(9621B) + PendingRefMatcher.ts(5433B) + ReferenceExtractor.ts(4063B) + CitationCountFetcher.ts(4332B)
- `src/core/writing/`：**仅 CitationAdvisor.ts(478)** — 该目录唯一文件
- `src/core/export/`：AcademicDocConverter.ts(651) + MarkdownToDocConverter.ts(391)
- `src/core/patent/`：PatentArticle.ts(74) + PatentNumberNormalizer.ts(81) + PatentDeduplicator.ts(114) + EpoOAuthClient.ts(128)
- `src/core/tool/builtin/handlers/patent-search/`：index.ts(193) + sources.ts(821) + details.ts(259) + citations.ts(454) + utils.ts(66)
- `src/core/tool/builtin/handlers/export.ts`(196) + definitions/{export(140),patent(192)}.ts
- `src/core/verification/`：CitationVerifier.ts(382) + ClaimSourceVerifier.ts + MetadataVerifier.ts（佐证，非本审计主对象）

---

## 逐项对照

### 能力 1：引用格式化 / Bibliography 生成

#### nature-skills 有什么（nature-citation）
**定位**：nature-citation 不是"引用格式化器"，而是"从论文段落→Nature/CNS 系列引用候选→文献管理器导入文件"的**检索+导出工作流**。格式化只是其末端环节。

**方法论密度**（Markdown/YAML 层 ~544 行）：
- 编号步骤：~20 组（4 步路由协议 SKILL.md:32-57；7 步核心工作流 workflow.md:5-64；5 步长文策略 script-usage.md:39-56）
- 强制规则：18 条（"必须/禁止/Do not/Never"，SKILL.md:26,54 + principles.md:18,33,35,37 + workflow.md:51,57,87 + ris-endnote.md:34,77 等）
- 强制模板：4 个（最终报告模板 workflow.md:67-85；RIS 标签模板 14 标签 ris-endnote.md:11-27；Zotero RDF XML 骨架 ris-endnote.md:56-70；Evidence note 模板 search-strategy.md:36-43）
- 分类枚举：8 组（期刊范围 4 档、claim 类型 8 类、支撑等级 5 级、claim 拆解 5 要素、检索层级 3 级、来源层级 4 级、长文策略 3 档、scope 命令行 5 值）
- 反幻觉规则：**11 条**（四层纵深：SKILL.md 路由层 → core 常驻层 → references 按需层 → Python 代码层。代码层每条记录硬编码 `support_grade: "metadata-only candidate"` nature_citation.py:261 + RIS 记录写入警示行 `N1 - Metadata-only candidate` nature_citation.py:709）
- 数值阈值：12 个（候选数 3-8 principles.md:33；段落上限 700 字符 workflow.md:13 + 代码 :564；batch 默认 10；max-candidates 默认 80；检索词上限 26 词 等）
- 领域知识：~90 条（Nature Portfolio 白名单 52 刊 nature_citation.py:43-95 + Science 6 刊 + Cell 24 刊 + Cell Trends 16 刊 + Crossref REST 字段 + DOI 日期解析 4 键优先级）
- 决策分支：~25 处（in_scope() 5 路 :432-445；journal_family() 3 路 + 前缀匹配；导出格式 3 路 enw/ris/zotero-rdf :1980-1985）

**核心方法论**：claim 拆解 5 要素 → 3 级检索式 → Crossref 检索 → 期刊白名单硬过滤 → **保守支撑等级量表（5 级，取最小可辩护等级）** → 导出单一 ENW/RIS/RDF。贯穿全程"相关性≠支撑、元数据≠证据"。

#### Leadero 有什么
**落点**：`src/core/citation/CiteManager.ts`(808 LOC) — 唯一的格式化引擎封装层。

**实现深度**：
- **CSL 引擎**：✅但**完全依赖 Zotero 原生**。代码层 5+ 处调用 `zStyle.getCiteProc(locale, 'text', {cache:true})` + `Zotero.Cite.makeFormattedBibliographyOrCitationList(...)`（CiteManager.ts:81,116-119,364,399-402,445-448）。真正的 citeproc-js 渲染由 Zotero 内部完成。
- **手写 fallback 引擎**（CiteManager.ts:659-733）：当 Zotero CSL 不可用时，按 7 种风格（APA/MLA/Chicago/Harvard/Vancouver/IEEE/GB7714-2015）拼字符串。**简化版**，精度远低于原生 CSL。
- **封装层增量**：5 分钟 TTL 缓存（stylesCacheTimestamp:193）、GB/T 7714 中文标签映射（getCustomLabel:255-270）、剪贴板集成（copyCitation/copyBibliography）、自定义 CSL 安装卸载（addCustomStyle/removeCustomStyle 调用 Zotero.Styles.install）。
- **AI 驱动**：❌ CiteManager 纯格式化，无 LLM。
- **反幻觉**：❌ 无（CiteManager 只格式化已知 item，不涉及候选检索/验证）。

**关键区分**：Leadero 的"引用格式化"= Zotero 原生 CSL + Leadero 封装/缓存/中文标签层。**不是 Leadero 的核心能力**。

#### 差距矩阵

| 维度 | nature-citation | Leadero (CiteManager) | 差距比 |
|---|---|---|---|
| 核心定位 | 论文段落→引用候选检索+导出 | 已知 item→格式化字符串 | **不同领域**（检索 vs 格式化） |
| 反幻觉规则 | 11 条（四层纵深） | 0 条 | ∞:0 |
| 期刊白名单 | 98 刊常量 + 5 路过滤 | 无 | ∞:0 |
| 支撑等级量表 | 5 级保守量表 | 无 | ∞:0 |
| 检索管线 | Crossref + 白名单 + 批处理 | 无（依赖 SemanticSearch 另处） | — |
| 导出格式 | ENW/RIS/Zotero RDF + HTML 审查器 | text/html/rtf（via Zotero CSL） | 平齐（不同格式集） |
| 领域知识密度 | ~90 条 | ~10 条（7 风格名 + GB7714 标签） | 9:1 |
| 代码 LOC | 2012（Python） | 808（TS） | 2.5:1 |

#### 排除的替代解释
- **"Leadero 无 CiteManager 反幻觉 = 缺失"是误判**：CiteManager 的职责是格式化已知 item，不涉及"这个候选是否支撑论断"的判断。反幻觉在另一个模块（CitationVerifier + ClaimSourceVerifier，见能力 4）。
- **"nature-citation 比 Leadero 强"是误判**：两者解决的问题不同。nature-citation 是"从论文找引用"的 prompt 方法论；Leadero CiteManager 是"把 Zotero 库的 item 格式化"的工程封装。
- **Zotero 原生 CSL 不应算作 Leadero 能力**：CiteManager.ts 5+ 处 `Zotero.Styles.getCiteProc` 证明核心引擎是 Zotero 的。

#### 结论
**差距性质：不同领域，非可比深度差距**。nature-citation 是检索+导出方法论；Leadero CiteManager 是格式化封装层（依赖 Zotero 原生 CSL）。两者交集仅在"导出文献管理器格式"这一末端，但 nature-citation 面向 Crossref 检索候选、Leadero 面向已入库 item。**若要对比"引用能力"，应看 Leadero 的 CitationAdvisor（能力 4），而非 CiteManager**。
**置信度**：✅已确认（双源：nature-citation SKILL.md + workflow.md；CiteManager.ts 源码 + grep Zotero.Styles 命中）

---

### 能力 2：AI 引用建议 / 段落级引用插入

#### nature-skills 有什么
**nature-citation 的"段落→引用"管线**：用户给一段话 → claim 拆解 5 要素（phenomenon/entity/relationship/context/boundary，search-strategy.md:5-11）→ 3 级检索式（precise/synonym/broad，:15-17）→ Crossref 检索 → 白名单过滤 → 5 级保守支撑等级（strong/partial/background/contradictory-limiting/metadata-only，workflow.md:45-49）→ 导出。**数据源是 Crossref（全网），不是本地库**。

#### Leadero 有什么
**落点**：`src/core/writing/CitationAdvisor.ts`(478 LOC) — **src/core/writing/ 目录唯一文件**。

**实现深度**：
- **AI 驱动**：✅ 核心。
  - `suggestCitations()`(:55-139)：SemanticSearch 本地库检索候选 → AgentEngine.execute 让 LLM 排序+解释"为什么引用"
  - `checkCitations()`(:141-175)：LLM 检查引用完整性，返回 `{sufficient, missing[], overCited[]}`
  - `findInlineCitations()`：段落级编号（[1-3]、[1,3,5] 连续/不连续处理），生成 bibliography
- **数据源**：**本地 Zotero 库**（SemanticSearch.searchByQuery + keywordSearch fallback via Zotero.Search fulltextWord），**非全网**
- **反幻觉**：✅ 瞬时错误重试（isTransientError :467-474 识别 429/timeout/5xx）+ AI 排序失败→返回语义相似度候选（:122-134）+ 段落上限 MAX_PARAGRAPHS=50（:45）
- **配套验证**：CitationVerifier.ts(382) 双层校验 `[[itemId:N]]` 真实性 + ClaimSourceVerifier 两层（Jaccard ≥0.25 同步 / Embedding cosine ≥0.55 异步）— **确定性反幻觉护栏**

#### 差距矩阵

| 维度 | nature-citation（段落→引用） | Leadero (CitationAdvisor) | 差距比 |
|---|---|---|---|
| 数据源 | Crossref 全网 + 白名单 | 本地 Zotero 库（SemanticSearch） | **互补**（外部 vs 内部） |
| AI 驱动 | 否（规则管线 + Python） | 是（LLM 排序 + 解释） | Leadero 代码层更优 |
| 检索方法论 | claim 拆解 5 要素 + 3 级检索式 | SemanticSearch 向量检索 + keyword fallback | nature 方法论更细 |
| 支撑等级评估 | 5 级保守量表（取最小可辩护） | LLM 排序（无显式等级量表） | nature 更严谨 |
| 期刊范围控制 | 98 刊白名单硬过滤 | 无（本地库已天然限定） | 平齐（不同机制） |
| 反幻觉纵深 | 11 条方法论 + 代码层 metadata-only 标签 | CitationVerifier 两层确定性验证 + isTransientError | **各有千秋** |
| 段落级编号 | 无（整段导出） | ✅ InlineCitationFormatter 连续/不连续编号 | Leadero 工程更细 |
| 并发/限流 | batch + 检查点 | SEARCH_CONCURRENCY=3 + MAX_PARAGRAPHS=50 | 平齐 |

#### 排除的替代解释
- **"Leadero 无 5 级支撑量表 = 缺方法论"部分成立**：CitationAdvisor 让 LLM 自由排序，无显式离散量表，理论上 LLM 可能高估关联性。但 CitationVerifier 的两层确定性验证（itemId 校验 + Jaccard/Embedding）提供了**代码层**的反幻觉，比 nature 的"方法论提醒"更可执行。
- **数据源差异不是缺陷**：nature-citation 面向"写综述时找全网文献"，Leadero 面向"基于自己已有的库推荐引用"——是不同场景。

#### 结论
**差距性质：方法论密度 nature 略高，工程严谨度 Leadero 略高，整体平齐（不同场景）**。nature-citation 的 claim 拆解 + 5 级量表是 Leadero 可借鉴的 prompt 方法论；Leadero 的 CitationVerifier 确定性验证是 nature 缺少的代码层护栏。
**置信度**：✅已确认（CitationAdvisor.ts 源码 + InlineCitationFormatter.ts + CitationVerifier.ts）

---

### 能力 3：论文转 PPT / 幻灯片生成

#### nature-skills 有什么（nature-paper2ppt，~837 行 Markdown/YAML + 无独立 Python，用 python-pptx）
**定位**：论文→完整中文 PPTX 演示文稿，含图表插入、演讲者备注、自审循环。

**方法论密度**：
- 编号步骤：**9 步主工作流**（workflow.md Step 1-9：Read/Classify/Plan/Select figures/Extract assets/Write content/Build PPTX/Self-review/Verify）+ 5 步路由协议 + 7 步 fast path（toolchain.md:20-30）
- 强制规则：~25 条（principles.md "Do/Avoid by default" 各 7 条 + output-and-quality.md "Do not" 12 条 + design-and-layout.md anti-template 规则）
- 强制模板：**slide archetype 默认 7 种**（design-and-layout.md:58-67 Cover/Background/Workflow/Result/Comparison/Model/Conclusion）+ archetype recipes 5 种（:136-141）
- 分类枚举：6 组（paper_type 6 类 → 6 种 narrative arc：discovery/methods/resource/clinical/materials/review，manifest.yaml:33-40；composition types 5 种 design-and-layout.md:10-15；severity 3 级 high/medium/low self-review.md:42-64）
- 输出格式规范：4 个默认产物（output-and-quality.md：final_presentation_cn.pptx + qa_report.md + assets/figures/ + asset_manifest.md）+ 4 个可选产物
- QA 检查项：**~30 项**（self-review.md 自审清单 18 条 + figure-crop self-check 6 条 figure-assets.md:45-53 + programmatic python-pptx checks 9 项 self-review.md:68-80）
- 反幻觉规则：5 条（"Do not fabricate results, methods, numbers, or figure details" principles.md + output-and-quality.md:42 + workflow.md:9 "Do not invent missing numbers"）
- 数值阈值：~12 个（12-16 slides 默认 workflow.md:17；4-8 figure assets figure-assets.md:31；title 1 行；bullet ≤18 中文字符 design-and-layout.md:24；title 24-32pt body 12-16pt caption 7-9pt :113；hero visual 55-75% slide area :122）
- 领域知识：**视觉设计知识密集**（anti-template 规则、evidence hierarchy、figure-text coordination、page fullness rule、typography system 三级层次、asymmetric layout、Nature-style composition）
- 决策分支：paper_type 6 路 + layout adaptation 5 路（design-and-layout.md:39-46）

**技术实现路径**：python-pptx（slide authoring）+ PyMuPDF（PDF extraction/render）+ Pillow（figure crops）。**跨平台 Python-first**（toolchain.md:5-10）。明确禁用 Keynote/PowerPoint automation/AppleScript。

#### Leadero 有什么
**❌ 完全无 PPT/幻灯片生成能力**。

**证据**（grep 精确验证）：
- `grep -i "pptx|powerpoint|reveal\.js|slide-deck|generate.*slide|python-pptx"` 全 src/ → **仅 1 命中**：`src/core/tool/builtin/handlers/items/crud.ts:217` 的 MIME 类型字符串 `"application/vnd.ms-powerpoint"`（用于检测附件类型，非生成）
- `grep -i "slide"` → 全部 false positive（GraphFilterDialog 图过滤器 "slide" 动画、ThreadListView UI 滑动、semantic search "slide" 过渡）
- `src/core/export/` 目录仅 2 文件：AcademicDocConverter.ts(651) + MarkdownToDocConverter.ts(391)，**只做 Markdown→DOCX，无任何 .pptx 生成、无 reveal.js、无 slide 模板**
- `src/core/writing/` 目录仅 CitationAdvisor.ts，**无 slide/draft 模块**

#### 差距矩阵

| 维度 | nature-paper2ppt | Leadero | 差距比 |
|---|---|---|---|
| 核心能力 | 论文→完整 PPTX | **不存在** | ∞:0 |
| 方法论密度 | ~837 行 + 9 步 + 30 QA 项 | 0 | ∞:0 |
| 技术实现 | python-pptx + PyMuPDF | 无 | ∞:0 |
| 视觉设计知识 | anti-template + archetype + typography | 无 | ∞:0 |
| 图表处理 | 选择/裁剪/插入 + self-check | 无 | ∞:0 |
| 自审循环 | severity 分级 + 程序化检查 | 无 | ∞:0 |

#### 排除的替代解释
- **"Leadero 有 AcademicDocConverter 能导出 DOCX，差 PPT"非替代**：DOCX 和 PPTX 是完全不同的产出格式，AcademicDocConverter 用 `docx` 库，不能生成 slide。
- **"Zotero 原生能导出 PPT"错误**：Zotero 原生导出是 RTF/CSL-JSON/BibTeX，无 PPT。

#### 结论
**差距性质：完全缺失（Leadero 无任何对应能力）**。这是 nature-skills 有而 Leadero 完全空白的最大缺口之一。
**置信度**：✅已确认（grep 精确命中 0 + 目录列举 + crud.ts:217 MIME 字符串非生成）

---

### 能力 4：论文转专利 / 专利文书起草

#### nature-skills 有什么（nature-paper-to-patent，最深的 skill：~1135 行 Markdown + 1632 行 Python）
**定位**：论文/代码/图表→**中国发明专利草稿**（权利要求书/说明书/说明书摘要/摘要附图，分开的中文 DOCX）+ 结构化 JSON + SVG/PNG 流程图 + 验证报告。

**方法论密度**（最复杂的一个）：
- 编号步骤：**9 个 Stage（Stage 0-8，每 Stage 有 Gate 门控）** workflow.md + 5 步路由协议 SKILL.md + cn-patent-drafting-guide 8 节
- 强制规则：~30 条（principles.md 10 条核心原则 + output-contract.md formal-document rules 6 条 + draft-schema.md Rules 20 条 + cn-patent-drafting-guide "Avoid" 多组）
- 强制模板：**结构化 JSON schema（draft-schema.md，276 行，~15 个顶层字段）** — source_map/terminology_ledger/formula_inventory/figure_inventory/evidence_ledger/claims/claim_feature_map/figures/specification/quality_assessment 等，**每个字段有类型约束和取值约束**
- 分类枚举：10+ 组（source_format 4 类 pdf-text/scanned-pdf/pasted-text/mixed-project；task_mode 4 类 full-draft/claim-set/disclosure-analysis/paper-patent-audit；invention_type 4 类 algorithm-software/apparatus-system/process-material/mixed；support_status 4 值 explicit/inherent/needs-confirmation/unsupported；audit 对比 6 值 same/narrower-in-patent/broader-in-patent/renamed/patent-only/paper-only；source ID 4 前缀 P/E/F/C；figure type flowchart/methodology；orientation vertical/horizontal；quality 7 维度）
- 输出格式规范：**9 个产物**（output-contract.md：权利要求书.docx + 说明书.docx + 说明书摘要.docx + 摘要附图.docx + 完整审阅稿.docx + 结构化草稿.json + 权利要求检查.txt + 草稿验证报告.txt + SVG/PNG）
- QA 检查项：**Stage Gate 9 个**（每 Stage 有显式 gate 条件 workflow.md）+ cn-patent-drafting-guide 7-final-audit 13 项 + quality rubric 7 维度 × 1-5 分
- 反幻觉规则：**~8 条**（principles.md:7 "Preserve uncertainty. Mark gaps rather than filling them"；SKILL.md:37-41 "Never infer inventorship, ownership, unpublished implementation details, publication dates, prior-art conclusions, or legal sufficiency"；draft-schema support_status 强制排除 `unsupported`；cn-patent-drafting-guide:24 "Exclude the third"；`[TO CONFIRM]` marker 机制；paper-patent-audit "Do not infer patent-only matter is supported by the paper"）
- 数值阈值：**7 个质量门槛**（output-contract.md:43-49：evidence_support≥4 / claim_architecture≥4 / terminology_consistency≥4 / enablement_detail≥3 / technical_effect≥3 / formula_coverage≥4 / figure_alignment≥4；validate_patent_draft.py QUALITY_THRESHOLDS 字典硬编码同样阈值）
- **专利领域知识：~50 条深度知识**（权利要求撰写规则：独立权利要求 input-operation-output 闭环、从属权利要求每条加技术限制、result-only wording 禁止、observable operations over labels；说明书 5 部分撰写规则：Technical Field/Background/Invention Content/Figures/Detailed Embodiments；公式处理：连续编号、符号定义、technical role、source 定位、editable Office Math；算法发明：tie to technical context、不依赖 accuracy claims；corpus-derived patterns：5 个 paired 例子提炼的 8 类 recurring transformation + 5 个 problem-solution patterns）
- 决策分支：source_format 4 路 + task_mode 4 路 + invention_type 4 路 + Stage gate 9 路 + quality threshold 7 路

**技术实现路径**（8 个 Python 脚本，1632 行）：
- `render_patent_docx.py`(292)：python-docx 生成中文 DOCX，宋体 12pt，LaTeX→OMML（editable Office Math）
- `render_flowchart_svg.py`(378)：从 claim 步骤生成黑白 SVG 流程图，正则 `STEP_PATTERN = re.compile(r"\bS\s*(\d+)\b")`，校验 ASCII ID + 拒绝 vague final result（`VAGUE_FINAL_RESULT = re.compile(r"(技术结果|处理结果|最终结果)")`）
- `validate_patent_draft.py`(311)：source ID 正则 `SOURCE_ID = re.compile(r"^[PEFC]\d{3,}$")` + placeholder 检测 + QUALITY_THRESHOLDS 阈值检查
- `math_to_omml.py`(156)：LaTeX → Office Math ML
- `audit_claims.py`(155) + `build_patent_package.py`(169) + `extract_pdf_text.py`(78) + `init_patent_project.py`(93)

#### Leadero 有什么
**专利子系统存在，但完全是检索/分析，无任何起草/生成**。

**落点**：`src/core/patent/`(4 文件) + `src/core/tool/builtin/handlers/patent-search/`(5 文件) + definitions/patent.ts — **~2382 LOC 核心（不含 .d.ts）**

**实现深度**（检索能力，非生成）：
- 6 个工具（definitions/patent.ts）：search-patents / get-patent-details / get-patent-family / get-patent-legal-status / trace-patent-citations / link-patents-to-papers —— **全部 category: "search"**
- 6 个数据源（sources.ts:821）：USPTO ODP / EPO OPS / Lens.org / PQAI / JPO(stub) / KIPRIS
- 专利号归一化（PatentNumberNormalizer.ts:81）：US/EP/WO/CN/JP/KR 六国格式正则
- 多源去重合并（PatentDeduplicator.ts:114）：title/abstract 取更长、inventors/IPC/CPC union、日期取最早、citationCount 取最大
- EPO OAuth2 client_credentials flow + token 缓存（EpoOAuthClient.ts:128）
- 专利↔论文桥接（sources.ts linkPatentsToPapers）—— 注释自称 "leadero's unique value"
- **AI 驱动**：❌ 无 LLM（纯 API 聚合 + 规则映射）

**关键证据（无起草能力）**：
- grep `draft.{0,15}(patent|claim)|专利.*起草|权利要求.*生成` → **0 命中**（"draft" 命中全在 research/pipeline，指"起草文本/报告"，非专利）
- definitions/patent.ts 6 个工具全部 category: "search"
- patent-search/ 5 文件全部是检索/详情/引用链，无 DOCX/claim/specification 生成
- PatentArticle.ts(74) 只是统一结果类型（interface）

#### 差距矩阵

| 维度 | nature-paper-to-patent | Leadero (patent/) | 差距比 |
|---|---|---|---|
| 核心定位 | 论文→专利草稿（生成） | 专利数据库检索（查询） | **不同领域**（生成 vs 检索） |
| 产物 | 9 个（4 DOCX + JSON + SVG/PNG + 报告） | 检索结果列表（PatentArticle[]） | ∞:0（生成层面） |
| 方法论密度 | ~1135 行 + 9 Stage + 7 质量门槛 | 0（无起草方法论） | ∞:0 |
| 专利领域知识 | ~50 条（权利要求/说明书/公式/算法发明） | ~10 条（专利号格式/法律状态优先级） | 5:1（但领域不同） |
| 反幻觉 | 8 条 + source ID 可追溯 + support_status 排除 | 无（检索不涉及） | — |
| 技术实现 | 8 Python 脚本（DOCX/SVG/OMML/验证） | API 聚合（fetch + map + dedup） | — |
| AI 驱动 | 方法论指导 LLM 起草 | ❌ 无 LLM | — |

#### 排除的替代解释
- **"Leadero 有 patent/ 目录 = 对应能力"是误判**：patent/ 目录全部是检索基础设施（归一化/去重/OAuth），patent-search/ 是检索 handler。没有任何文件涉及"把论文转成专利文书"。
- **"Leadero 的检索能辅助专利起草"成立但非对应**：检索是输入侧，起草是输出侧。nature-paper-to-patent 的 Stage 1（source map）确实需要读论文，但它产出的是专利 DOCX，不是检索结果。
- **两者实际是互补的工作流上下游**：Leadero 的专利检索可以做 prior art search（对应 nature-paper-to-patent 的 Background 撰写输入），但 Leadero 自己不撰写任何专利文本。

#### 结论
**差距性质：不同领域（Leadero 检索 vs nature 生成），Leadero 无任何专利文书起草能力**。Leadero 的专利检索子系统（2382 LOC，6 数据源）是真正的差异化能力，但与 nature-paper-to-patent（起草）解决不同问题。若要 Leadero 具备论文转专利能力，需**从零新建**（现有 patent/ 模块无法复用为生成器）。
**置信度**：✅已确认（definitions/patent.ts 6 工具全 search + grep draft 0 命中 + patent-search/ 5 文件全检索 + nature-paper-to-patent 全文件读取）

---

### 能力 5：学术文档导出（DOCX 格式化）

#### nature-skills 有什么
**nature-paper2ppt 和 nature-paper-to-patent 都产出 DOCX，但无独立的"导出格式化"方法论 skill**。docx 生成分散在各 skill 的 scripts 里（render_patent_docx.py 用 python-docx；paper2ppt 无独立脚本，靠 python-pptx）。**没有独立的学术格式预设库**。

#### Leadero 有什么
**落点**：`src/core/export/AcademicDocConverter.ts`(651) + `MarkdownToDocConverter.ts`(391) + export.ts handler(196)

**实现深度**（这是 Leadero 强项）：
- **5 个学术格式预设**（FORMAT_PRESETS AcademicDocConverter.ts:71-156）：
  - `ieee`：Times New Roman 10pt，单倍行距，0.25in 缩进，0.75/0.625/1/0.625in 边距
  - `apa`：12pt，双倍行距，RUNNING HEAD，参考文献悬挂缩进 0.5in
  - `springer`：10pt，单倍，25mm 边距
  - `elsevier`：12pt，1.5 倍，25mm 边距
  - `gb-t7714`：宋体 + Times New Roman，小四(12pt)，1.5 倍，2 字符首行缩进，28mm 左右边距
- 参考文献段落自动检测（isReferenceParagraph AcademicDocConverter.ts:471-475，识别 `[1]`/`1.`/`[1-3]` 应用悬挂缩进）
- 用 `docx` + `marked` 库，适配 Zotero SpiderMonkey 沙箱（无 Blob/canvas/FileReader）
- **AI 驱动**：❌ 纯确定性格式转换

#### 差距矩阵

| 维度 | nature-skills（分散在 scripts） | Leadero (AcademicDocConverter) | 差距比 |
|---|---|---|---|
| 学术格式预设 | 无独立预设库 | 5 个（ieee/apa/springer/elsevier/gb-t7714） | **Leadero 代码层更优** |
| DOCX 生成 | python-docx（各 skill 自带） | docx + marked（TS，Zotero 沙箱适配） | 平齐（不同栈） |
| 格式精度 | 单一（宋体 12pt 1.5 倍） | 5 种出版社规格（字号/行距/边距/缩进全配） | Leadero 更细 |
| 参考文献 | 无特殊处理 | 悬挂缩进自动检测 | Leadero 更优 |

#### 排除的替代解释
- **"nature 无格式预设库 = 缺失"部分成立**：但 nature 的定位是"方法论指导 LLM"，格式预设是工程实现，LLM 可按需调整。Leadero 把预设固化在代码里，更适合非 LLM 场景（直接导出）。
- **这是 Leadero 明显占优的一项**：5 个出版社规格的格式预设是 nature-skills 完全没有的工程密度。

#### 结论
**差距性质：Leadero 代码层更优（5 学术格式预设 vs nature 无独立预设库）**。这是本审计中 Leadero 唯一明确占优的产出能力。
**置信度**：✅已确认（AcademicDocConverter.ts:71-156 FORMAT_PRESETS 源码）

---

## 该组总差距矩阵

| 能力 | nature-skills 方法论密度 | Leadero 实现深度 | 差距性质 | 置信度 |
|---|---|---|---|---|
| 1. 引用格式化（CiteManager） | 544 行 + 11 反幻觉 + 90 领域知识（检索+导出） | 808 LOC（Zotero 原生 CSL 封装） | **不同领域**（检索 vs 格式化） | ✅已确认 |
| 2. AI 引用建议（段落→引用） | claim 拆解 5 要素 + 5 级量表 | 478 LOC AI 驱动 + CitationVerifier 两层验证 | **平齐**（方法论 vs 工程各擅） | ✅已确认 |
| 3. 论文转 PPT | ~837 行 + 9 步 + 30 QA + 视觉设计知识 | **0（完全不存在）** | **完全缺失** | ✅已确认 |
| 4. 论文转专利（起草） | ~1135 行 + 9 Stage + 7 质量门槛 + 50 领域知识 | 2382 LOC（**检索 only**，0 起草） | **完全缺失（生成层面）** | ✅已确认 |
| 5. 学术 DOCX 导出 | 无独立预设库（分散在 scripts） | 5 出版社格式预设（ieee/apa/springer/elsevier/gb-t7714） | **Leadero 更优** | ✅已确认 |

---

## 归因（三问）

### Q1：架构限制 or 设计选择？
- **PPT 完全缺失 = 设计选择 + 架构限制混合**。Leadero 是 Zotero 插件（SpiderMonkey 沙箱无 python-pptx/PyMuPDF），技术上无法直接复用 nature-paper2ppt 的 Python 栈；但 Docx 库已能用（AcademicDocConverter 证明），理论上可加 slide 库。缺失更多是**产品定位选择**（Leadero 聚焦文献管理+AI 对话，不做演示文稿）。
- **专利起草缺失 = 设计选择**。Leadero 选择了专利**检索**（prior art/FTO 场景）而非专利**生成**（起草场景）。patent/ 子系统 2382 LOC 全是检索基础设施，是有意的方向选择。
- **引用格式化依赖 Zotero 原生 = 架构必然**。Zotero 本身是引用管理器，原生 CSL 引擎是其核心，Leadero 封装是正确分工。

### Q2：缺几条规则 or 缺整个方法论层？
- **PPT：缺整个方法论层 + 整个实现层**（0 vs 837 行方法论 + python-pptx 实现）
- **专利起草：缺整个方法论层 + 整个实现层**（0 起草方法论 vs 1135 行 + 8 Python 脚本）。检索层不缺（Leadero 2382 LOC 反而更厚）
- **引用：不缺**（两者各有方法论和实现，只是解决不同问题）
- **DOCX 导出：Leadero 反而更厚**（5 格式预设 vs nature 无独立预设库）

### Q3：增强现有 or 新建？
- **PPT：必须新建**（无任何可复用基础；AcademicDocConverter 是 DOCX 不能转 PPTX）
- **专利起草：必须新建**（现有 patent/ 是检索，无法复用为生成器；但 patent/ 的检索结果可作为起草的 prior art 输入）
- **AI 引用建议：增强现有 CitationAdvisor**（借鉴 nature 的 claim 拆解 5 要素 + 5 级支撑量表作为 prompt 增强）
- **DOCX 导出：Leadero 已占优，无需增强**

---

## 置信度声明

| 能力 | 置信度 | 关键证据强度 |
|---|---|---|
| 引用格式化对比 | ✅已确认 | 双源（CiteManager.ts 源码 + grep Zotero.Styles 5+ 命中 + nature-citation 全文件） |
| AI 引用建议对比 | ✅已确认 | 三源（CitationAdvisor.ts + InlineCitationFormatter.ts + CitationVerifier.ts + nature-citation search-strategy.md） |
| PPT 缺失 | ✅已确认 | 精确 grep（pptx/powerpoint/reveal.js 0 生成命中）+ 目录列举 + nature-paper2ppt 全文件 |
| 专利起草缺失 | ✅已确认 | definitions/patent.ts 6 工具全 search category + grep draft 0 专利命中 + nature-paper-to-patent 全文件 + 8 Python 脚本行数 |
| DOCX 导出对比 | ✅已确认 | AcademicDocConverter.ts:71-156 FORMAT_PRESETS 源码（5 预设逐字段核对） |

**整体置信度**：✅已确认（所有结论 ≥2 源交叉验证，无单证据推断）。唯一推测成分：nature-paper2ppt 的"~837 行"是基于 Markdown 文件行数累加，未含 _shared/ 目录（terminology-ledger 等共享文件，因属跨 skill 共享层未计入）。
