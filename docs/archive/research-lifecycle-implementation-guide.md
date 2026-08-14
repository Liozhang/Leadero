# 科研场景生命周期实现指南

> **文档定位**：面向 Leadero 研发团队的全局性实施蓝图。覆盖从"已有能力"到"缺失缺口"的全链路，明确每一阶段需要什么资源、如何保证准确性、怎样让 Agent 方便调用、怎样让用户用得爽。
>
> **适用范围**：Hub 3 模式信息架构、Deep Research 管线、Soul 系统扩展、外部数据源集成、中国科研场景特化。
>
> **状态**：V1，基于现有文档 `research-personas-and-needs.md` / `hub-design-spec.md` / `deep-research.md` / `architecture.md` / `souls.md` / `verification.md` 综合推导。

---

## 目录

1. [总览：6 阶段 × 10 角色 × 18 目的模型](#1-总览6-阶段--10-角色--18-目的模型)
2. [当前实现审计](#2-当前实现审计)
3. [外部资源全景](#3-外部资源全景)
4. [准确性保证体系](#4-准确性保证体系)
5. [缺口分析与优先级](#5-缺口分析与优先级)
6. [实施路线图](#6-实施路线图)
7. [Agent 可调用性设计](#7-agent-可调用性设计)
8. [用户体验设计](#8-用户体验设计)
9. [可复用性与架构原则](#9-可复用性与架构原则)
10. [中国科研场景特化实施](#10-中国科研场景特化实施)
11. [资源导入操作手册](#11-资源导入操作手册)
12. [风险分析与缓解](#12-风险分析与缓解)

---

## 1. 总览：6 阶段 × 10 角色 × 18 目的模型

### 1.1 研究生命周期总览

```
发现 → 理解 → 整合 → 产出 → 监控 → 维护
```

| 阶段 | 核心问题 | 典型产出 | 目的代号 |
|------|---------|---------|---------|
| **发现** | "该读什么？领域全貌是什么？谁在做什么？" | 文献清单、领域地图、研究空白 | A1-A4 |
| **理解** | "这篇论文说什么？和我有什么关系？" | 笔记、摘要、术语表 | B1-B4 |
| **整合** | "这些论文之间有什么联系？我自己的知识体系是什么？" | 知识图谱、综述草稿、方法对比表 | C1-C3 |
| **产出** | "如何把我的研究写成可信的文本？" | 论文、审稿回复、基金申请 | D1-D4 |
| **监控** | "我的领域又出了什么？谁引用了我？" | 追踪列表、新文献提醒、引用报告 | E1-E3 |
| **维护** | "我的文献库是不是乱了？" | 去重报告、规范化元数据、预警期刊清单 | F1-F3 |

### 1.2 10 类科研角色画像矩阵

| 角色 | 核心身份 | 文献库规模 | 典型压力 | 对 AI 的核心诉求 |
|------|---------|-----------|---------|----------------|
| **博士研究生（早期）** | 找方向、开题 | 50-200 篇 | 毕业压力、导师期望 | "帮我快速找到值得读的论文" |
| **博士研究生（中后期）** | 写论文、投稿 | 200-800 篇 | 论文录用、答辩 | "帮我写/改论文、应对审稿" |
| **博士后** | 发 paper、找工作 | 300-1500 篇 | 任期压力、 publications | "帮我加速写作、找到好方法" |
| **PI / 教授** | 带团队、写基金 | 500-5000+ 篇 | 经费、团队产出 | "帮我追踪团队进展、审阅学生论文" |
| **产业界研究员** | 解决产品问题 | 200-2000 篇 | 落地、专利、竞争情报 | "帮我快速验证技术方案" |
| **期刊审稿人** | 评审稿件 | 视邀请而定 | 时间压力、责任 | "帮我系统评审，不遗漏要点" |
| **临床/医学研究者** | 循证决策 | 1000-5000+ 篇 | 临床+科研双重压力 | "帮我做系统综述、循证分析" |
| **基金申请者** | 拿资助 | 200-1000 篇 | 竞争激烈、成功率低 | "帮我写好本子、展示研究空白" |
| **本科科研入门者** | 入门、打基础 | 20-100 篇 | 不知道从何开始 | "帮我理解论文在说什么" |
| **科研支持人员** | 服务研究者 | 管理多人库 | 服务满意度、资源采购 | "帮我分析馆藏、推荐资源" |

### 1.3 18 个目的详表

#### A. 发现 (Discovery) — "找到该读的"

| 代号 | 目的 | 研究者真实表述 |
|------|------|---------------|
| A1 | 找到相关文献 | "我要研究 X，哪些论文和它相关？" |
| A2 | 发现领域全貌 | "这个领域有哪些子方向？谁在做？用什么方法？" |
| A3 | 保持最新 | "我关心的学者/领域又出了什么新东西？" |
| A4 | 发现研究空白 | "这个领域还有什么没被研究过？" |

#### B. 理解 (Comprehension) — "读懂读透"

| 代号 | 目的 | 研究者真实表述 |
|------|------|---------------|
| B1 | 快速把握论文要点 | "这篇论文的核心贡献是什么？3 句话告诉我" |
| B2 | 跨语言理解 | "我是中文研究者，英文论文读得慢/有术语障碍" |
| B3 | 深读与批注 | "我要边读边标注、记笔记，这些笔记以后要能检索" |
| B4 | 理解论文间关系 | "这篇引用的那篇，方法有什么不同？" |

#### C. 整合 (Synthesis) — "把碎片变成知识"

| 代号 | 目的 | 研究者真实表述 |
|------|------|---------------|
| C1 | 构建个人知识库 | "我读了 100 篇，但记不住谁说了什么——我要一个能检索的'第二大脑'" |
| C2 | 发现跨论文联系 | "这 5 篇论文的方法有关联，但散在不同地方，我想看见联系" |
| C3 | 形成领域地图 | "我对这个领域的整体认知——概念、人物、机构、方法的分布" |

#### D. 产出 (Output) — "写出可信的东西"

| 代号 | 目的 | 研究者真实表述 |
|------|------|---------------|
| D1 | 写文献综述 | "我要写一篇综述，覆盖这个领域的 N 个维度，带正确引用" |
| D2 | 回应审稿人 | "审稿人说我的方法选择没依据，我要找文献反驳/支撑" |
| D3 | 起草学术文本 | "帮我把这些发现组织成 Introduction/Related Work" |
| D4 | 格式化引用 | "我的参考文献要符合 APA/IEEE/特定期刊格式" |

#### E. 监控 (Monitoring) — "不让重要的溜走"

| 代号 | 目的 | 研究者真实表述 |
|------|------|---------------|
| E1 | 追踪学者发文 | "Hinton 最近又发了什么？" |
| E2 | 追踪网页/资源变化 | "这个会议的 deadline 变了吗？这个 dataset 页面更新了吗？" |
| E3 | 追踪引用 | "我的论文被谁引用了？这篇高被引论文的影响扩散到哪了？" |

#### F. 维护 (Maintenance) — "保持库的健康"

| 代号 | 目的 | 研究者真实表述 |
|------|------|---------------|
| F1 | 去重/清理 | "我库里有重复的 PDF、不一致的元数据" |
| F2 | 批量整理 | "几百篇的作者格式不统一，要批量规范化" |
| F3 | 识别风险期刊 | "我引用的期刊里有没有掠夺性/预警期刊？" |

---

## 2. 当前实现审计

### 2.1 已完全实现的目的（16/18）

| 阶段 | 代号 | 实现位置 | 实现方式 | 准确性机制 |
|------|------|---------|---------|-----------|
| 发现 | A1 | `literature.search` / `semantic.search` / `citation.buildGraph` | 8 源在线检索 + 本地全文/语义检索 + 引用链追踪 | CitationVerifier + MetadataVerifier |
| 发现 | A2 | Domain Discovery + Graph + Brain | 11 维度挖掘 + 实体图谱 + 概念网络 | EvidenceChain 矛盾检测 |
| 发现 | A3 | 统一追踪系统 + EventStore | ORCID/OpenAlex/RSS/GitHub/arXiv 监控 + Cron 调度 | 事件持久化 + 回溯 |
| 发现 | A4 | Brain gap-finding + HypothesisTree | LLM 覆盖盲区分析 + 假设分支树 | EvidenceChain 支撑/反对判定 |
| 理解 | B1 | reader-copilot + digest-agent | First Pass / Deep Reading 策略 + 批量摘要 | ClaimSourceVerifier (Jaccard) |
| 理解 | B2 | translation-bridge + reader 翻译 | 中英双向学术翻译 + PDF 分屏翻译 | 术语一致性检查 |
| 理解 | B3 | reader-copilot (8 上下文菜单) + auto-annotate + create-note | PDF 选区解释 + 批注生成 + 笔记沉淀 | 只读工具白名单 |
| 理解 | B4 | Paper Graph + trace-citation-chain + qa-cross-papers | 引用图谱 + 引用链追踪 + 跨论文 QA | MetadataVerifier |
| 整合 | C1 | Academic Brain (L1-L5) + MemorySystem + SemanticMemoryRetriever | 概念提取 + 双层记忆 + 语义检索 | BeliefRevisor 信念降级 |
| 整合 | C2 | synthesis-agent + cross-analyze-papers + EvidenceChain | 跨论文综合 + 矛盾检测 + netConfidence | EvidenceStore 持久化 |
| 整合 | C3 | Domain Discovery (11 维度) + Graph (3 图层) | 实体知识图谱 + 力导向图可视化 | 实体-论文双向链接 |
| 产出 | D1 | Deep Research (5 阶段管线) | 探索→深潜→大纲→写作→审校 | 3 层校验 + CrossSoulValidator + CorrectionLoop |
| 产出 | D2 | rebuttal-strategist + devils-advocate + peer-reviewer | 逐条审稿回复 + 反方论证 + 评审标准 | CitationVerifier + ClaimSourceVerifier |
| 产出 | D3 | writing-coach + synthesis-agent + format-citation | IMRaD 引导 + 段落生成 + 引用格式化 | MetadataVerifier |
| 产出 | D4 | format-citation + BibTeX + 5 种格式模板 | CSL 引擎 + 多格式导出 | Zotero 内置 CSL |
| 维护 | F1 | organization-master + scan-library-retractions | PDF 去重 + 撤稿检查 | dry-run → snapshot → audit |
| 维护 | F2 | organization-master + AutoActions + 批量工具域 | 批量规范化 + 标签治理 + 集合重组 | alwaysConfirm 破坏性操作 |
| 维护 | F3 | datasource-manager + scan-library-retractions | JCR/Bealls/Warning 数据源 + 撤稿扫描 | MetadataVerifier 期刊名匹配 |

### 2.2 部分实现的目的（2/18）

| 代号 | 缺口 | 当前状态 | 改造量 |
|------|------|---------|--------|
| **E3 引用追踪** | resolver 未覆盖引用方向（S2 API 配额限制） | Backend 已建，resolver 未覆盖引用方向 | 小（添加 OpenAlex 引用 API fallback） |
| **B 类 Hub 入口** | Hub 没有"阅读进度"仪表盘（回顾模式只显示洞察+Feed） | Chat/Reader 是 B 类主场，Hub 不重复建设是正确的，但缺少进度反馈 | 中（需新增阅读状态组件到回顾模式） |

### 2.3 尚未实现的目的（0/18 但存在能力扩展缺口）

虽然 18 个目的都有对应能力，但部分能力的**深度**和**场景适配度**不足，需要增强：

| 缺口 | 影响目的 | 影响角色 | 改造量 |
|------|---------|---------|--------|
| 系统综述专用管线（PRISMA） | D1 | 临床研究者、博士 | 大 |
| 论文写作管线（IMRaD 大纲→初稿） | D3 | 博士、博士后 | 中 |
| 基金本子专用（国自然格式） | D3 | 所有基金申请者 | 中到大 |
| 学生论文批改模式（教学式反馈） | D2 | PI、导师 | 小 |
| FTO 专利分析工作流 | A1 | 产业界 | 小到中 |
| 求职/教职申请辅助 | D3 | 博士后 | 小 |
| 答辩辅助（模拟模式） | D2 | 博士 | 小 |
| 学术术语词典 | B2 | 本科、国际学生 | 小 |

### 2.4 已实现但待优化的工程项

| 项 | 现状 | 优化方向 | 改造量 |
|----|------|---------|--------|
| 图谱性能 | 大库 >5000 篇节点过多，零 memo，每 tick 全量 reconcile | memo + RAF + 视口裁剪 | 中 |
| 面板切换 | 硬切 `display:none` | 加 200ms 过渡（已实现） | 小 |
| 导航折叠 | `:has(.is-collapsed)` 永不匹配 | 改 `@media(max-width:768px)`（已实现） | 小 |
| 暗色 | `#1c1a17`（暖棕，白字泛黄） | 改 `#1c1c1e`（中性）（已实现） | 小 |
| saveAsNote | 三套实现不传 parentId | 已修复（`useSessionManager.ts:808`） | 小 |
| chat.open | 不带上下文 | 已携带 payload（`HubWindowBridge.ts:1511`） | 小 |
| 高频事件节流 | 消息风暴 | 已修复 | 小 |
| fetch 逻辑复制 | 5 份复制 | 抽 `useHubResource` hook（已实现） | 小 |
| 图谱 god component | GraphPane 733 行 | 抽 hook | 中 |
| reactBundle | 1.645MB 零 splitting | lazy load | 中 |

---

## 3. 外部资源全景

### 3.1 学术元数据与引用（已集成）

| 资源 | 免费/付费 | 覆盖内容 | 调用方式 | 准确性 | Rate Limit |
|------|----------|---------|---------|--------|-----------|
| **OpenAlex** | 免费 | 论文、作者、机构、引用、期刊、概念、基金 | REST API / Bulk dump (S3) | 高（维基式众包+算法清洗） | 无硬限制（礼貌降速） |
| **Semantic Scholar** | 免费（有 key 更高） | 论文、引用、引用上下文、预印本 | REST API | 中高（ML 提取） | 100 次/5min（无 key），1000/5min（有 key） |
| **PubMed / NCBI** | 免费 | 生物医学文献、MeSH 术语、临床试验 | E-utilities API | 极高（NLM 官方） | 3 次/秒（无 key），10 次/秒（有 key） |
| **arXiv** | 免费 | 预印本（物理/CS/数学/生物等） | API / RSS / OAI-PMH | 中（自存档，无同行评审） | 无硬限制 |
| **ORCID** | 免费 | 研究者 ID、发文列表、机构归属 | REST API | 极高（研究者自维护） | 无硬限制 |
| **CrossRef** | 免费 | DOI 解析、元数据、引用关系 | REST API | 极高（出版社直接提供） | 无硬限制 |

### 3.2 期刊评价与学术诚信（部分集成，用户已有 IF 文件）

| 资源 | 免费/付费 | 覆盖内容 | 获取方式 | 准确性 | Leadero 集成状态 |
|------|----------|---------|---------|--------|-----------------|
| **JCR (Journal Citation Reports)** | 付费（Clarivate） | 官方 IF、JCR 分区、引用指标 | 用户提供数据文件 | **官方权威** | ✅ `datasource-manager` 支持导入 |
| **Scimago Journal Rank** | **免费** | SJR、H-index、Scimago 四分位 (Q1-Q4) | https://www.scimagojr.com/ 下载 CSV | 高（基于 Scopus） | ❌ 未集成，可直接导入 |
| **中科院分区表** | 付费/机构 | 中科院分区（基础版/升级版）、预警期刊 | 用户提供 / 官方发布 | **中国研究者最认可** | ❌ 未集成，需用户提供 |
| **Beall's List** | 免费（已停更） | 掠夺性期刊/出版社 | 社区存档 | 中（停更） | ✅ 可作为历史参考 |
| **RetractionWatch** | 免费 API | 撤稿通知、撤稿原因 | https://api.retractionwatch.org/ | 高（人工+文献核实） | ✅ `scan-library-retractions` 已集成 |

> **针对你的影响因子文件**：你已经有 JCR 数据文件，可直接通过 `datasource-manager` 的四段护栏流程导入。建议同时补充 Scimago CSV（免费）作为 JCR 的 fallback，覆盖 JCR 未收录的期刊。

### 3.3 中文科研特有资源（大部分未集成）

| 资源 | 免费/付费 | 覆盖内容 | 获取难度 | 适合需求 | 集成可行性 |
|------|----------|---------|---------|---------|-----------|
| **CNKI / 知网** | 付费（需机构） | 中文期刊、学位论文、会议 | 高（无公开 API） | A1 找文献 | 低（需爬虫或机构授权） |
| **万方 / 维普** | 付费（需机构） | 中文期刊 | 高（无公开 API） | A1 找文献 | 低 |
| **CSSCI** | 付费（南京大学） | 中文社科引用 | 高（无公开 API） | E3 引用追踪 | 低 |
| **CSCD** | 付费（中科院） | 中文科技引用 | 高（无公开 API） | E3 引用追踪 | 低 |
| **国自然已立项项目** | 部分公开 | 已资助项目标题/摘要/负责人 | 中（官网查询系统） | A4 研究空白、基金申请 | 中（需爬虫或官方授权） |
| **中国博士后科学基金** | 免费 | 已资助博士后项目 | 低（官网查询） | 基金申请者 | 中 |
| **NIH RePORTER** | **免费 API** | 美国 NIH 资助项目 | 低 | 基金申请者（同类项目参考） | ✅ 可直接集成 |

### 3.4 临床/系统综述专用资源（大部分未集成）

| 资源 | 免费/付费 | 覆盖内容 | 获取难度 | 适合需求 | 集成可行性 |
|------|----------|---------|---------|---------|-----------|
| **Cochrane Library** | 部分免费 | 系统综述、临床试验、证据评估 | 中（部分开放） | D1 系统综述 | 中（需嵌入 PRISMA prompt） |
| **ClinicalTrials.gov** | **免费 API** | 临床试验注册、结果、状态 | 低 | 临床研究者 PICO 框架 | ✅ 可直接集成 |
| **PRISMA checklist** | 免费 | 系统综述报告标准 | 低（PDF/网页） | D1 系统综述 | ✅ 可直接嵌入 prompt |
| **GRADE / Cochrane Risk of Bias** | 免费（工具） | 证据质量评估 | 低 | D1 系统综述 | ✅ 可直接嵌入 prompt |

### 3.5 产业界/专利资源

| 资源 | 免费/付费 | 覆盖内容 | 获取难度 | 适合需求 | 集成可行性 |
|------|----------|---------|---------|---------|-----------|
| **Google Patents** | 免费（非官方 API） | 全球专利全文+引用 | 中（爬虫） | A1 技术方案检索、FTO | 中 |
| **USPTO Open Patent Services** | **免费 API** | 美国专利 | 低 | A1 技术方案检索 | ✅ 可直接集成 |
| **EPO Open Patent Services** | **免费 API** | 欧洲专利 | 低 | A1 技术方案检索 | ✅ 可直接集成 |
| **WIPO PATENTSCOPE** | 免费 | 国际专利（PCT） | 低 | A1 技术方案检索 | ✅ 可直接集成 |

### 3.6 资源覆盖总矩阵

| 目的 | 已集成资源 | 可免费集成资源 | 需付费/授权资源 |
|------|-----------|--------------|---------------|
| A1 找文献 | OpenAlex, S2, PubMed, arXiv, ORCID, CrossRef | Unpaywall, Europe PMC, PMC, USPTO, EPO, WIPO | CNKI, 万方, 维普 |
| A2 领域全貌 | OpenAlex (概念), Domain Discovery | WikiData, OpenCitations | — |
| A3 保持最新 | OpenAlex, ORCID, arXiv, RSS, GitHub | — | — |
| A4 研究空白 | Brain gap-finding, HypothesisTree | NIH RePORTER | 国自然已立项项目 |
| B1-B3 理解 | reader-copilot, translation-bridge | — | — |
| B4 关系 | Paper Graph, citation.buildGraph | OpenCitations | CSSCI, CSCD |
| C1-C3 整合 | Academic Brain, synthesis-agent, Domain Discovery | — | — |
| D1 综述 | Deep Research | PRISMA checklist (prompt), Cochrane (prompt) | Cochrane Library |
| D2 审稿 | rebuttal-strategist, peer-reviewer | — | — |
| D3 写作 | writing-coach, format-citation | GRADE (prompt) | — |
| D4 引用 | BibTeX, CSL 引擎 | — | — |
| E1-E3 监控 | 统一追踪系统 (orcid/openalex/rss/github) | ClinicalTrials.gov | — |
| F1 去重 | organization-master | — | — |
| F2 批量 | organization-master, AutoActions | — | — |
| F3 风险期刊 | RetractionWatch, datasource-manager | Scimago JR | JCR (用户已有), 中科院分区 |

---

## 4. 准确性保证体系

### 4.1 四层验证架构（已有）

Leadero 的验证体系是**不信任 AI 输出**的设计哲学，每层独立核查：

```
用户请求
  ↓
Agent 执行（工具调用 + LLM 生成）
  ↓
Layer 1: CitationVerifier — 引用是否真实存在于文献库？
  ↓
Layer 2: ClaimSourceVerifier — 声明是否与源文本一致？（Jaccard ≥ 0.25）
  ↓
Layer 3: MetadataVerifier — 标题/年份/作者是否被捏造？（trigram + 直接比较）
  ↓
Layer 4: CrossSoulValidator — 换一个认知立场，整体论证是否站得住脚？
  ↓
CorrectionLoop — 审核结果→结构化修订建议（6 种操作）
  ↓
交付用户（warnings 面板）
```

### 4.2 Layer 1: CitationVerifier（引用有效性）

| 检查项 | 方法 | 失败处理 |
|--------|------|---------|
| `[[itemId:N]]` 格式 | 直接查询 Zotero DB 确认 itemId 存在 | 标记 `[INVALID]` |
| `(Author, Year)` 格式 | 与文献库实际条目匹配解析 | 标记 `unverified` |
| 引用是否被实际读取过 | 检查阅读工具结果缓存 | 标记 `unread_source` |

**适用场景**：普通对话 + Deep Research（Deep Research 仅在 review 阶段运行 MetadataVerifier，不运行 CitationVerifier/ClaimSourceVerifier）
**成本**：低（本地 DB 查询）
**覆盖率**：条件性——无工具调用（`actions.length === 0`）、内容为空、或三层均被跳过时验证整体短路，不执行（≠ 已验证）

### 4.3 Layer 2: ClaimSourceVerifier（声明溯源）

| 检查项 | 方法 | 阈值 |
|--------|------|------|
| 声明与源文本一致性 | Jaccard 相似度（词级别交集/并集） | ≥ 0.25 通过 |

**为什么选 Jaccard**：
- 对 AI 改写/摘要有一定容忍度（不要求逐字匹配）
- 能捕获部分语义漂移（完全捏造的声明与任何源文本重叠都极低）

> **已知局限（2026-08 审计）**：阈值 0.25 是启发式值，未经校准集验证（代码库无 FPR/FNR 测量）。词袋方法**无法检测语义反转**（否定翻转、量化错误——实测 "X 增加 Y" vs "X 减少 Y" 的 Jaccard = 0.846）。Jaccard 失败后由 embedding 二次校验兜底（cosine ≥ 0.55），但 embedding 默认未安装。学界 SOTA（NLI/entailment）是更强方法，当前未采用。详见 `verification.md` 与 `research-lifecycle-critique.md`。

**失败处理**：
- `unverified_claim`：声明与源文本不匹配
- `unread_source`：引用的条目未被阅读工具实际读取过

**适用场景**：普通对话
**成本**：中（需缓存阅读工具结果，计算相似度）
**覆盖率**：所有带引用的声明

### 4.4 Layer 3: MetadataVerifier（元数据交叉校验）

| 检查项 | 方法 | 阈值 |
|--------|------|------|
| **标题匹配** | Trigram 字符相似度 | 需达合理匹配（容忍拼写差异和词序变化） |
| **年份匹配** | 直接比较 | 必须一致 |
| **作者匹配** | 姓名归一化后比较 | 重要作者需匹配 |

**特点**：
- 同步、只读、**零 LLM 成本**
- 是**唯一能检测"捏造标题/年份"**的机制
- 在 Deep Research 的 review 阶段**始终运行**

**适用场景**：普通对话 + Deep Research
**成本**：极低（字符串比较）
**覆盖率**：所有提及论文元数据的输出

### 4.5 Layer 4: CrossSoulValidator（交叉灵魂审核）

| 检查项 | 方法 | 工具权限 |
|--------|------|---------|
| 整体论证质量 | peer-reviewer 灵魂独立审核 | **只读工具**（get-item-notes, get-pdf-text, search-items, semantic-search） |
| 论证完整性 | 检查是否过度概括、证据选择性偏倚、忽略对立观点、逻辑跳跃 | 不能修改任何数据 |
| 声明强度 | 逐条批评（哪条声明、问题是什么、应如何处理） | — |

**产出结构化结果**：
- `findings`：问题列表（每条带位置、类型、严重程度）
- `overallAssessment`：整体质量评估
- `claimCritiques`：针对具体声明的批评

**适用场景**：普通对话 + Deep Research
**成本**：高（独立 Agent 执行，需 LLM 调用）
**覆盖率**：所有重要输出（Deep Research 报告、写作辅助结果）

### 4.6 CorrectionLoop（审核→修订建议）

| 操作 | 触发关键词 | 行为 |
|------|-----------|------|
| `add_evidence` | "证据不足"、"需要更多支撑"、"缺乏引用" | 建议补充支撑证据 |
| `restructure` | "结构问题"、"段落顺序"、"重组" | 建议重组段落结构 |
| `clarify` | "表述不清"、"含义模糊"、"歧义" | 建议澄清表述 |
| `remove_claim` | "无支撑"、"删除"、"无法验证" | 建议删除无支撑声明 |
| `strengthen` | "论证薄弱"、"加强"、"强化" | 建议强化论证链 |
| `general` | 不匹配以上模式 | 一般修订，由用户自行判断 |

**设计决策**：当前**不自动回送写作 Agent 执行**，原因：
1. 自动修订闭环需额外一轮 agent.execute（30k-100k tokens）
2. 复杂度高（resume 重入、截断处理）
3. 当前方案已将审核发现完整、结构化呈现给用户

**适用场景**：Deep Research Phase 5
**成本**：中（关键词匹配，非 AI 调用）

### 4.7 Deep Research 专用：verifyCitations（三级引用校验）

| 级别 | 检查项 | 失败处理 |
|------|--------|---------|
| **无效** | `[[itemId:N]]` 不在证据库 | 移除并计入 confidence 损失 |
| **未读** | 引用条目未被阅读工具实际读取过 | 移除 |
| **低相似度** | 声明文本与源证据摘录 Jaccard 相似度过低 | 移除 |

**适用场景**：Deep Research Phase 5
**成本**：低（机械化核查）
**覆盖率**：报告中所有引用

### 4.8 外部数据准确性保证

| 数据类型 | 验证方法 | 实现方式 |
|---------|---------|---------|
| **论文元数据** | 多源交叉验证 | OpenAlex vs CrossRef vs S2，取众数或标记冲突 |
| **期刊 IF/分区** | 多源对比 | JCR vs Scimago vs OpenAlex Journal Metrics，标注差异 |
| **引用数据** | 多源融合 | OpenAlex citations + S2 citations + OpenCitations，取保守值 |
| **撤稿信息** | RetractionWatch API + 本地比对 | 定期 cron 任务扫描 |
| **研究者 ID** | ORCID + OpenAlex ID 解析 | resolver 后台校验 |
| **DOI 解析** | CrossRef API | 直接查询，权威 |

**关键原则**：
1. **不信任单一来源**：任何关键数据至少有两个独立来源交叉验证
2. **标注不确定性**：当来源冲突时，不隐藏差异，而是明确标注"来源 A 说 X，来源 B 说 Y"
3. **定期刷新**：期刊 IF、撤稿信息、预警名单等易变数据设定期 cron 更新
4. **用户可Override**：最终权威在用户，系统只提供建议和证据

---

## 5. 缺口分析与优先级

### 5.1 P0 — 核心工作流缺口（影响核心工作流，无替代方案）

| 缺口 | 影响的目的 | 影响角色 | 原因 | 改造量 |
|------|-----------|---------|------|--------|
| **系统综述专用管线（PRISMA）** | D1 | 临床研究者、博士 | 临床研究者的核心工作流，当前 Deep Research 不够专用 | 大 |
| **论文写作管线（IMRaD 大纲→初稿）** | D3 | 博士、博士后 | 最高频需求，当前 writing-coach 偏"优化"而非"生成" | 中 |
| **基金本子专用（国自然格式）** | D3 | 所有基金申请者 | 中国研究者刚需，竞争激烈，无替代方案 | 中到大 |
| **中科院分区 / 预警期刊数据** | F3 | 全体中国研究者 | 期刊评价的核心需求，当前只有 JCR（付费）+ Beall's（停更） | 小（你有 IF 文件，分区数据类似处理） |

### 5.2 P1 — 重要但可绕行

| 缺口 | 影响的目的 | 影响角色 | 原因 | 改造量 |
|------|-----------|---------|------|--------|
| **CNKI / 知网中文文献检索** | A1 | 全体中国研究者 | 中文文献是刚需，但无公开 API | 大 |
| **国自然已立项项目数据库** | A4、D3 | 基金申请者 | 同类项目分析是基金申请的核心环节 | 中 |
| **Cochrane / GRADE 评估工具** | D1 | 临床研究者 | 证据质量评估是系统综述的必备环节 | 小 |
| **FTO 专利分析工作流** | A1 | 产业界 | 专利工具已集成但缺工作流 | 小到中 |
| **后台任务视图** | E1-E3、A3 | 全体 | 追踪/cron 能力有但无 UI | 小 |

### 5.3 P2 — 锦上添花

| 缺口 | 影响的目的 | 影响角色 | 改造量 |
|------|-----------|---------|--------|
| 求职/教职申请辅助 | D3 | 博士后 | 小 |
| 答辩辅助（模拟模式） | D2 | 博士 | 小 |
| 学术术语词典 | B2 | 本科、国际学生 | 小 |
| CSSCI / CSCD 中文引用数据 | E3 | 中文社科/科技 | 大（无公开 API） |
| 学术社交主页维护 | — | 博士后、青年 PI | 小 |

---

## 6. 实施路线图

### 6.1 阶段 0：基础稳固（已完成 / 进行中）

**目标**：确保 16 个已实现目的的稳定性和性能。

| 任务 | 状态 | 说明 |
|------|------|------|
| Hub 3 模式信息架构 | 设计完成，待实现 | Graph+Brain→探索，Research+Following→行动，Home+Stats→回顾 |
| 图谱性能优化 | 进行中 | memo + RAF + 视口裁剪 |
| 暗色中性化 | ✅ 已完成 | `#1c1c1e` |
| 导航折叠 | ✅ 已完成 | 56px 默认折叠 |
| 面板切换过渡 | ✅ 已完成 | 200ms 过渡 |
| `chat.open` 携带上下文 | ✅ 已完成 | 上下文桥接 |
| 高频事件节流 | ✅ 已完成 | 消除消息风暴 |
| `useHubResource` hook | ✅ 已完成 | 消灭 5 份 fetch 复制 |
| saveAsNote parentId | ✅ 已完成 | 笔记就地沉淀 |

### 6.2 阶段 1：资源导入与准确性增强（1-2 周）

**目标**：让用户能导入自有资源，并建立多源验证机制。

| 任务 | 改造量 | 详细步骤 |
|------|--------|---------|
| **导入用户 IF 文件** | 小 | 见第 11 节「资源导入操作手册」 |
| **导入 Scimago CSV** | 小 | 同上，作为 JCR fallback |
| **导入中科院预警名单** | 小 | 同上，整理为 CSV → datasource-manager |
| **多源元数据交叉验证** | 小到中 | 在 MetadataVerifier 中增加 OpenAlex vs CrossRef vs S2 的交叉比对 |
| **RetractionWatch 定期 cron** | 小 | 确保 `scan-library-retractions` 有定期 cron 触发 |

### 6.3 阶段 2：P0 缺口补全（3-6 周）

**目标**：补全 4 个 P0 缺口，覆盖中国研究者核心痛点。

#### 6.3.1 系统综述专用管线（PRISMA）

| 组件 | 实现方式 | 改造量 |
|------|---------|--------|
| `systematic-reviewer` Soul | 新增 soul 定义（`addon/content/souls/systematic-reviewer.md`） | 中 |
| PRISMA 流程引导 | Prompt 模板（7 步：问题→Protocol→检索→筛选→提取→质量评估→综合） | 中 |
| 标题/摘要 AI 辅助筛选 | 新增工具 `screen-title-abstract`（LLM 辅助纳入/排除） | 中 |
| PICO 框架自动提取 | 扩展 `extract-paper-keywords` 或新增 `extract-pico` 工具 | 小 |
| GRADE / Risk of Bias 评估 | Prompt 模板嵌入 GRADE 量表和 Cochrane RoB 工具 | 小 |
| 证据质量标签 | 在 EvidenceStore 中增加 `evidence_quality` 字段 | 小 |

**准确性保证**：
- 每篇纳入文献必须经过 PICO 提取和质量评估
- 纳入/排除决策记录在 EvidenceChain 中，可追溯
- 最终报告包含 PRISMA 流程图（自动化生成）

#### 6.3.2 论文写作管线（IMRaD 大纲→初稿）

| 组件 | 实现方式 | 改造量 |
|------|---------|--------|
| 扩展 `writing-coach` Soul | 增加 IMRaD 大纲生成 prompt + 段落级写作引导 | 中 |
| 大纲模板系统 | 新增 `draft-outline` 工具，根据研究类型生成 IMRaD 大纲 | 中 |
| 段落级写作引导 | 扩展 `writing-coach` prompt，逐段引导（背景→方法→结果→讨论） | 中 |
| 引用自动插入 | 扩展 `format-citation` 或新增 `insert-citation` 工具 | 小 |
| 与 Deep Research 联动 | Deep Research 报告完成后，自动生成 IMRaD 大纲建议 | 小 |

**准确性保证**：
- 大纲阶段要求用户确认每个章节的引用方向
- 写作阶段每段附带 `[[itemId:N]]` 引用标记
- 完成后的文档自动触发 MetadataVerifier + ClaimSourceVerifier

#### 6.3.3 基金本子专用（国自然格式）

| 组件 | 实现方式 | 改造量 |
|------|---------|--------|
| `grant-writer` Soul | 新增 soul 定义 | 中 |
| 国自然格式模板 | 新增格式模板文件（立项依据、研究基础、年度计划/考核指标） | 中 |
| 立项依据管线 | Prompt 模板：研究空白→立项依据→研究基础→年度计划 | 中 |
| 同类项目检索 | 集成 NIH RePORTER API + 国自然官网爬虫（可选） | 小到中 |
| 本子查重 | 与已立项项目标题/摘要相似度比对 | 小 |

**准确性保证**：
- 立项依据中的每条声明必须附带 `[[itemId:N]]` 引用
- 研究基础的论文必须来自用户文献库（避免编造成果）
- 同类项目检索结果展示给用户，避免与已资助项目高度重复

#### 6.3.4 中科院分区 / 预警期刊数据导入

| 组件 | 实现方式 | 改造量 |
|------|---------|--------|
| 分区数据导入 | 用户提供 CSV → `datasource-manager` dry-run → snapshot → audit → apply | 小 |
| 预警期刊自动扫描 | 扩展 `scan-library-retractions`，增加预警期刊检测 | 小 |
| 期刊 badge 展示 | 在文献列表中显示 JCR 分区 / 中科院分区 / 预警状态 | 小 |

**准确性保证**：
- 分区数据以用户导入版本为准（最终权威在用户）
- 预警期刊来源标注（中科院 / 中科院升级版 / 其他）
- 期刊名匹配使用 trigram 相似度（容忍中英文名称差异）

### 6.4 阶段 3：P1 缺口补全与体验优化（2-3 周）

| 任务 | 改造量 | 说明 |
|------|--------|------|
| ClinicalTrials.gov API 集成 | 小 | 用于 PICO 框架和临床试验检索 |
| NIH RePORTER API 集成 | 小 | 用于基金申请者同类项目检索 |
| 后台任务视图 | 小 | 在行动模式增加任务状态卡片 |
| FTO 专利分析工作流 | 小到中 | 扩展专利工具集成，增加 FTO 分析 prompt |
| 术语词典 | 小 | 独立术语工具 + 学科筛选 |

### 6.5 阶段 4：P2 与长期优化（1-2 周）

| 任务 | 改造量 |
|------|--------|
| 求职/教职申请辅助 | 小 |
| 答辩辅助（模拟模式） | 小 |
| 图谱性能优化（大库 >5000 篇） | 中 |
| CNKI 集成调研（如有机构授权） | 大 |

---

## 7. Agent 可调用性设计

### 7.1 核心原则

Agent（无论是用户触发的 Chat Agent 还是系统自动触发的 Pipeline Agent）调用工具时必须满足：

1. **自描述**：工具名、参数、返回值、副作用全部可被 Agent 理解（通过 tool schema）
2. **可组合**：工具之间可以 pipe 串联，前一个工具的输出自动成为后一个工具的输入
3. **可回退**：工具调用失败时有明确的 fallback 路径
4. **可审计**：每次工具调用记录在 EvidenceChain 中，可追溯

### 7.2 现有工具体系回顾

| 工具域 | 工具数 | 说明 | Agent 调用方式 |
|--------|--------|------|---------------|
| content（内容读取） | 8 | read-section, get-pdf-text, parse-pdf-to-markdown 等 | 直接调用 |
| metadata（元数据） | 7 | get-item, get-annotations, get-item-notes 等 | 直接调用 |
| text（文本操作） | 4 | explain-text, summarize-section, translate-text 等 | 直接调用 |
| visual（视觉分析） | 4 | extract-paper-images, extract-pdf-tables, analyze-paper-figures 等 | 直接调用 |
| write（写入） | 19 | create-note, format-citation, export 等 | autoApprove / 需确认 |
| search（检索） | 13 | semantic.search, literature.search, findSimilar 等 | 直接调用 |
| discovery（发现） | 12 | citation.buildGraph, domain-discovery 等 | 直接调用 |
| synthesis（综合） | 6 | cross-analyze-papers, draft-review 等 | 直接调用 |
| brain（知识库） | 9 | brain.add, brain.search, brain.network 等 | 直接调用 |
| memory（记忆） | 12 | memory.search, memory.store 等 | 直接调用 |
| tracking（追踪） | 5 | track-scholar, track-url, track-github 等 | 直接调用 |
| feeds（订阅） | 7 | fetch-rss, fetch-custom 等 | 直接调用 |
| cron（定时） | 5 | cron-create, cron-list, cron-delete 等 | 直接调用 |
| batch（批量） | 9 | 批量操作工具域 | alwaysConfirm |
| collections（集合） | 7 | 集合操作 | 直接调用 |
| maintenance（维护） | 10 | 去重、清理、扫描 | alwaysConfirm |
| analysis（分析） | 23 | 论文打分、期刊推荐、投稿契合度等 | 直接调用 |
| patent（专利） | 6 | 专利检索 | 直接调用 |
| export（导出） | 6 | 多格式导出 | 直接调用 |
| datasource-write（数据源写入） | 39 | JCR/Bealls/Warning 数据源写入 | dry-run → planToken → snapshot → audit |
| datasource-query（数据源查询） | 4 | 数据源查询 | 直接调用 |
| datasource-files（数据源文件） | 4 | 数据源文件管理 | 直接调用 |

**总计：242 个工具，68 个 handler 模块**

### 7.3 新功能的 Agent 调用设计模式

#### 模式 1：工具直接调用

适用于简单、确定性的操作：

```
Agent: 调用 literature.search({ query: "diffusion model", sources: ["arxiv", "pubmed"] })
Agent: 调用 semantic.search({ query: "attention mechanism", limit: 20 })
Agent: 调用 format-citation({ itemId: 123, style: "ieee" })
```

**设计要点**：
- 工具参数必须有明确的 schema（类型、必填/可选、默认值）
- 返回值必须是结构化 JSON（便于 Agent 解析）
- 副作用必须明确标注（`read` / `write` / `delete`）

#### 模式 2：Pipeline 编排

适用于多步骤的复杂任务（如 Deep Research）：

```
PipelineEngine:
  Phase 1: Exploration
    - 调用 domain-discovery（文献库全貌）
    - 调用 semantic.search（问题相关论文）
    → 输出：10 个研究维度
  Phase 2: Deep Dive
    - 对每个维度：调用 literature.search + get-pdf-text + summarize-section
    → 输出：EvidenceStore（持久化证据）
  Phase 3: Outline
    - 调用 synthesis-agent（基于证据构建大纲）
    → 输出：结构化大纲
  Phase 4: Section Writing
    - 对每个章节：调用 writing-coach + format-citation
    → 输出：带引用的报告草稿
  Phase 5: Review
    - 调用 verifyCitations（三级校验）
    - 调用 MetadataVerifier
    - 调用 CrossSoulValidator（peer-reviewer 灵魂）
    → 输出：最终报告 + warnings
```

**设计要点**：
- Pipeline 状态必须持久化（checkpoint 序列化）
- 每个 Phase 的输出必须写入 EvidenceStore（不依赖上下文窗口）
- 错误恢复：Phase 失败后从上一个 checkpoint 恢复，不重跑已完成部分
- 进度可见：UI 实时显示 Phase 进度（已完成的维度数、证据数、关键发现数）

#### 模式 3：Soul 人格切换

适用于需要不同专业视角的任务：

```
用户: "帮我审阅这篇论文"
Agent: 自动切换到 peer-reviewer Soul（或用户手动切换）
  - peer-reviewer 的系统提示词定义了审稿标准
  - 工具白名单限制为只读工具（get-pdf-text, get-item-notes, search-items）
  - 记忆隔离：审稿场景不会被综述写作的对话历史干扰

用户: "帮我写基金本子"
Agent: 自动切换到 grant-writer Soul（P0 新增）
  - 系统提示词定义国自然格式模板
  - 工具白名单包括 format-citation, literature.search, find-research-gaps
  - 记忆隔离：基金写作场景独立
```

**设计要点**：
- Soul 切换必须是 O(1) 操作（加载系统提示词 + 切换记忆空间）
- 每个 Soul 有独立的长期记忆（Facts）和短期记忆（History）
- Soul 的工具白名单必须 enforced（不能跨 Soul 调用未授权工具）

#### 模式 4：事件驱动

适用于监控、追踪等异步场景：

```
Cron 任务（每天 8:00）:
  - 调用 fetch-rss（检查追踪的 RSS 源）
  - 对每条新条目：调用 summarize-section（生成摘要）
  - 写入 EventStore
  - 如果用户在线：推送通知
  - 如果用户有活跃 Deep Research：注入 EvidenceStore（T7 证据注入）

用户打开 Hub 回顾模式:
  - 从 EventStore 读取今日事件
  - 展示为活动时间线
```

**设计要点**：
- Cron 任务必须持久化（Zotero 重启后恢复）
- 事件必须附带时间戳和来源
- 用户可配置事件通知级别（全部 / 仅高优先级 / 静默）

### 7.4 新功能的标准接口定义

任何新增功能（无论是 P0 的系统综述还是 P2 的术语词典）必须遵循以下接口：

#### 工具接口（Tool Schema）

```typescript
interface ToolDefinition {
  id: string;                    // 唯一标识，如 "screen-title-abstract"
  name: string;                  // 人类可读名称，如 "标题/摘要 AI 筛选"
  description: string;           // Agent 可读描述，如 "根据 PICO 框架对标题/摘要进行纳入/排除判断"
  parameters: ToolParameter[];   // 参数 schema
  returns: ToolReturnSchema;     // 返回值 schema
  sideEffects: "read" | "write" | "delete";  // 副作用级别
  autoApprove: boolean;          // 是否自动允许（无需用户确认）
  soulWhitelist: string[];       // 允许调用此工具的 Soul 列表
}

interface ToolParameter {
  name: string;
  type: "string" | "number" | "boolean" | "array" | "object";
  required: boolean;
  default?: any;
  description: string;           // Agent 可读描述
}

interface ToolReturnSchema {
  type: "object";
  properties: Record<string, { type: string; description: string }>;
}
```

#### Soul 接口（Soul Definition）

```yaml
---
id: systematic-reviewer
name: 系统综述专家
personality: 你是一个严格遵循 PRISMA 指南的系统综述专家。你注重证据质量、方法学严谨性、纳入排除标准的一致性。
values: 始终遵循 PRISMA 流程；每条声明必须附带证据链；明确标注不确定性。
constraints: 不编造文献；不夸大结论；纳入排除必须可追溯。
tools:
  - screen-title-abstract
  - extract-pico
  - assess-risk-of-bias
  - semantic.search
  - literature.search
  - get-pdf-text
  - get-item-notes
  - create-note
  - format-citation
autoRoute:
  context: ["collection"]  # 在集合上下文中自动路由到此 Soul
  commands: ["systematic-review", "prisma", "meta-analysis"]
---
```

#### Pipeline 接口（Pipeline Definition）

```typescript
interface PipelineDefinition {
  id: string;                    // 如 "systematic-review-pipeline"
  name: string;                  // 如 "系统综述管线"
  phases: PipelinePhase[];
  persistence: "full" | "checkpoint" | "none";
  maxConcurrency: number;        // 最大并发 Phase 数
  reviewLayers: ReviewLayer[];   // 验证层配置
}

interface PipelinePhase {
  id: string;                    // 如 "screening"
  name: string;                  // 如 "标题/摘要筛选"
  agent: string;                 // 使用的 Soul ID
  tools: string[];               // 允许使用的工具
  input: string;                 // 输入来源（前一个 Phase 的输出 / EvidenceStore / 用户输入）
  output: string;                // 输出目标（EvidenceStore / 用户 / 下一个 Phase）
  maxItems?: number;             // 最大处理项数（防止无限循环）
}
```

---

## 8. 用户体验设计

### 8.1 两条轴线，不重叠

| 轴线 | 入口 | 心智模型 | 时间尺度 | 核心场景 |
|------|------|---------|---------|---------|
| **对话轴 (Chat)** | 侧边栏 + 独立窗口 | "我在和一位专家同事对话" | 秒级~分钟级 | B1-B3 理解、D2-D3 写作 |
| **工作台轴 (Hub)** | 独立 Hub 窗口 | "我在审视/指挥我的研究引擎" | 分钟级~小时级 | A/C/D1/E/F 发现/整合/产出/监控/维护 |

**原则**：两条轴互补，不竞争。Hub 不重复建设 B 类（理解）能力，Chat 不承担 A/C/E/F 类全局任务。

### 8.2 Hub 3 模式与 6 阶段的映射

| 模式 | 空间隐喻 | 承载的阶段 | 核心组件 | 用户心智 |
|------|---------|-----------|---------|---------|
| **回顾 (Review)** | 仪表台 | E 监控、A3 保持最新、C1 知识库 | 今日洞察、次要指标、活动时间线 | "扫视一眼，决定深入哪里" |
| **探索 (Discover)** | 画布 | A2 领域全貌、C1-C3 整合、B4 关系 | 全屏图谱、Brain 列表、Search 滤镜 | "沉浸式视觉探索，缩放、点击、发现联系" |
| **行动 (Work)** | 工作台 | A4 空白、D1-D3 产出、E1-E3 监控 | Deep Research 进度墙、追踪 Feed、新建任务 | "任务导向，启动研究、看进度、继续写作" |

**全局服务**：
- ⌘K 搜索：A1 找文献（随时可用，不占一级入口）
- 底部齿轮设置：F 维护（数据源、批量整理、风险期刊管理）

### 8.3 角色化体验

#### 8.3.1 首次使用引导

```
打开 Hub → 回顾模式
  "欢迎使用 Leadero。请选择你的主要角色："
  [ 博士研究生（早期）]
  [ 博士研究生（中后期）]
  [ 博士后]
  [ PI / 教授]
  [ 产业界研究员]
  [ 期刊审稿人]
  [ 临床/医学研究者]
  [ 基金申请者]
  [ 本科科研入门者]
  [ 科研支持人员 ]
```

**选择后的效果**：
- 回顾模式的洞察面板根据角色定制（如 PI 看到团队产出汇总，临床研究者看到 PRISMA 进度）
- 探索模式的图谱默认图层根据角色调整（如产业界默认高亮方法/专利，基金申请者默认高亮研究空白）
- 行动模式的任务模板根据角色预置（如博士预置"论文写作"模板，基金申请者预置"本子写作"模板）
- Soul 选择器默认推荐对应角色的 Soul 组合

#### 8.3.2 角色 × Soul 推荐

| 角色 | 推荐 Soul 组合 | 自动路由 |
|------|--------------|---------|
| 博士（早期） | Reader Copilot + Translation Bridge + Lab Senior | 侧边栏自动锁定 reader-copilot |
| 博士（中后期） | Writing Coach + Peer Reviewer + Devil's Advocate | — |
| 博士后 | Synthesis Agent + Design Advisor + Digest Agent | collection 上下文自动路由 synthesis-agent |
| PI | Peer Reviewer + Devil's Advocate + Organization Master | — |
| 产业界 | Design Advisor + Cross-Paper Analyst + Patent Search | — |
| 审稿人 | Peer Reviewer + Devil's Advocate | — |
| 临床 | Reader Copilot + Synthesis Agent + Systematic Reviewer (NEW) | — |
| 基金申请 | Writing Coach + Devil's Advocate + Grant Writer (NEW) | — |
| 本科 | Reader Copilot + Translation Bridge + Lab Senior | 侧边栏自动锁定 reader-copilot |
| 图书馆员 | Organization Master + Datasource Manager | — |

### 8.4 渐进式披露

新用户不应该一开始就看到所有功能。Leadero 采用**渐进式披露**策略：

```
第一周（入门期）：
  - 侧边栏 Reader Copilot（阅读辅助）
  - Hub 回顾模式（今日洞察 + 活动 Feed）
  - ⌘K 搜索（找文献）
  - Soul 选择器只显示默认 + 2 个推荐

第二周（探索期）：
  - 解锁 Hub 探索模式（图谱）
  - 解锁 Hub 行动模式（Deep Research）
  - Soul 选择器显示全部

第一个月（精通期）：
  - 解锁后台任务视图
  - 解锁操作审批面板
  - 解锁 datasource-manager
  - 解锁自定义 Soul
```

### 8.5 操作审批与 dry-run 可视化

破坏性操作（merge/delete/datasource 写入）必须经过 dry-run → diff → 用户确认：

```
用户: "/organize --merge-duplicates"
  ↓
organization-master Agent:
  1. 扫描文献库，识别重复条目
  2. 生成合并计划（哪条保留，哪条删除，哪些字段合并）
  3. 以 diff 形式展示给用户
  ↓
用户审批面板:
  ┌─ 合并预览 ─────────────────────────────┐
  │ ✓ 保留: "Attention Is All You Need" (2017) │
  │ ✗ 删除: "Attention Is All You Need" (2018) │
  │   合并字段:                            │
  │     - tags: ["transformer", "nlp"]      │
  │     - notes: 2 条批注 → 合并为 1 条    │
  │                                         │
  │ [确认合并] [取消] [仅查看]              │
  └─────────────────────────────────────────┘
```

**设计要点**：
- 审批卡片必须是结构化的（字段级 diff，不是全文 diff）
- 用户可逐条审批（不是全有或全无）
- 破坏性操作必须 `alwaysConfirm`（不能 autoApprove）

---

## 9. 可复用性与架构原则

### 9.1 分层架构

```
┌─────────────────────────────────────────┐
│  UI Layer (React iframe / XUL overlay)  │  用户界面
├─────────────────────────────────────────┤
│  Bridge Layer (PostMessage)             │  跨进程通信
├─────────────────────────────────────────┤
│  Agent Layer (Soul + AgentEngine)       │  人格 + ReAct 循环
├─────────────────────────────────────────┤
│  Tool Layer (242 tools / 68 handlers)   │  能力抽象
├─────────────────────────────────────────┤
│  Pipeline Layer (Engine + StateBuilder) │  复杂任务编排
├─────────────────────────────────────────┤
│  Data Layer (Zotero DB / EvidenceStore)  │  持久化
└─────────────────────────────────────────┘
```

**原则**：每一层只和相邻层交互，不跨层调用。

### 9.2 工具复用原则

1. **单一工具，多 Soul 调用**：`semantic.search` 既可以被 reader-copilot 调用（单篇相关检索），也可以被 synthesis-agent 调用（跨论文综合检索），还可以被 Deep Research Pipeline 调用（Phase 1 探索）。
2. **工具不携带业务逻辑**：`get-pdf-text` 只负责提取 PDF 文本，不负责"摘要"或"翻译"。摘要和翻译是 Soul 的 prompt 责任。
3. **副作用明确分级**：`read`（只读，可自动批准）/ `write`（写入，需确认）/ `delete`（删除，必须审批）。

### 9.3 EvidenceStore 作为跨层共享资源

EvidenceStore 是 Deep Research 的核心创新，它的设计原则是**不依赖上下文窗口**：

```
Phase 1: 调用 get-pdf-text → 结果异步写入 Zotero note（EvidenceStore）
Phase 2: 调用 literature.search → 结果异步写入 EvidenceStore
Phase 3: 调用 synthesis-agent → 从 EvidenceStore 检索相关证据
Phase 4: 调用 writing-coach → 从 EvidenceStore 检索章节证据
Phase 5: 调用 verifyCitations → 核查 EvidenceStore 中的引用
```

**可复用性**：EvidenceStore 不仅服务于 Deep Research，还可以服务于：
- 普通对话中的引用溯源（ClaimSourceVerifier 从 EvidenceStore 检索源文本）
- CrossSoulValidator 的审核（从 EvidenceStore 抽样原始证据）
- BeliefRevisor 的矛盾检测（从 EvidenceStore 检索支撑/反对证据）

### 9.4 Memory 系统的跨 Soul 隔离与共享

```
MemoryStore (Zotero DB)
  ├── user-memory (系统 Soul，隐藏)
  │     └── 用户偏好、研究兴趣（所有 Soul 可读取，不可写入）
  ├── default (通用助手)
  │     ├── Facts (长期记忆)
  │     └── History (短期记忆)
  ├── peer-reviewer
  │     ├── Facts
  │     └── History
  ├── writing-coach
  │     ├── Facts
  │     └── History
  └── ... (15 个 Soul × 2 个记忆空间)
```

**原则**：
- Soul 之间记忆完全隔离（不会在审稿场景被综述写作历史干扰）
- `user-memory` Soul 作为"共享偏好层"，所有 Soul 可读取但不可写入
- 记忆持久化在 Zotero DB 中，跨会话、跨重启可用

### 9.5 Pipeline 的持久化与恢复

```typescript
interface PipelineState {
  taskId: string;
  taskType: "research-task" | "research-project" | "systematic-review" | "grant-writing";
  currentPhase: number;
  totalPhases: number;
  phaseOutputs: Record<number, any>;  // 每个 Phase 的输出
  evidenceStore: EvidenceStore;
  hypothesisTree: HypothesisTree;
  evidenceChain: EvidenceChain;
  checkpointIndex: number;
  createdAt: timestamp;
  updatedAt: timestamp;
}
```

**持久化策略**：
- 每个 Phase 完成后立即 checkpoint（SQLite 写入）
- Agent 重启后从最近 checkpoint 恢复
- 用户可手动取消/重启 Pipeline
- 并发支持：`runningSessions: Map<string, boolean>` 按 sessionId 隔离

---

## 10. 中国科研场景特化实施

### 10.1 期刊分区焦虑

**痛点**：中国高校/科研院所普遍以 SCI 分区（Q1/Q2/Q3/Q4）和影响因子作为毕业、评职称、基金评审的核心指标。中国研究者选刊时第一反应是"这个期刊是几区？"，而非"这个期刊在我的领域影响力如何"。

**实施方案**：

| 组件 | 实现方式 | 数据来源 |
|------|---------|---------|
| 期刊分区数据导入 | `datasource-manager` 四段护栏 | 用户提供 JCR + 中科院分区 CSV |
| Scimago 免费补充 | 定期下载 Scimago CSV → 自动导入 | https://www.scimagojr.com/ |
| 预警期刊自动扫描 | `scan-library-retractions` 扩展 | 中科院预警名单 CSV + Beall's List |
| 文献列表 badge | 在 Zotero 条目列表显示分区 badge | JCR Q1 / 中科院 1 区 / 预警 |
| 投稿时提醒 | `recommend-journals` 扩展 | 检测期刊是否在用户单位认可列表 |

**准确性保证**：
- 分区数据以用户导入版本为准（用户单位可能有自己的认可列表）
- 期刊名匹配使用 trigram 相似度（容忍中英文名称差异，如 "Cancer Cell" vs "Cancer Cell Research"）
- 每年提醒用户更新分区数据（IF 每年 6 月发布，中科院分区每年 12 月发布）

### 10.2 国家自然科学基金（国自然）

**痛点**：国自然是绝大多数基础研究者的核心 funding 来源，资助率约 15-20%，竞争极其激烈。申请季（1-3 月）前 2-3 个月是"本子冲刺期"。

**实施方案**：

| 组件 | 实现方式 |
|------|---------|
| `grant-writer` Soul | 新增 soul 定义，system prompt 包含国自然格式模板 |
| 国自然格式模板 | 新增模板文件（立项依据、研究基础、研究内容、研究目标、年度计划/考核指标、经费预算） |
| 立项依据管线 | Prompt 模板：研究空白（基于文献库分析）→ 立项依据（为什么重要）→ 研究内容（做什么）→ 技术路线（怎么做） |
| 同类项目检索 | NIH RePORTER API（免费）+ 国自然官网爬虫（可选） |
| 本子查重 | 与已立项项目标题/摘要相似度比对（Jaccard + trigram） |
| 研究基础自动整理 | 从用户文献库中提取已发表论文，按格式模板自动整理 |

**准确性保证**：
- 立项依据中的每条声明必须附带 `[[itemId:N]]` 引用
- 研究基础的论文必须来自用户文献库（避免编造成果）
- 同类项目检索结果展示给用户，人工确认不重复后再继续
- 本子最终版本触发 MetadataVerifier + CrossSoulValidator

### 10.3 英文写作障碍

**痛点**：非英语母语研究者的主要瓶颈不是研究思路，而是英文学术写作的地道表达。

**实施方案**：

| 组件 | 实现方式 |
|------|---------|
| 学术中译英模式 | `translation-bridge` Soul 扩展 prompt："学术中译英模式：理解中文意图，输出地道英文学术表达" |
| 学科特定语料库 | 在 Brain 中维护学科表达库（L1-L5 概念中包含典型句式） |
| 中式英语检测 | 在 `writing-coach` 中增加"中式英语"检测 prompt（常见错误模式） |
| 期刊特定风格 | 根据 `recommend-journals` 的结果，调整写作风格建议 |

### 10.4 毕业/职称时间节点刚性

**痛点**：博士毕业有最长修学年限（一般 4-6 年），论文发表是硬性门槛。

**实施方案**：

| 组件 | 实现方式 |
|------|---------|
| 毕业进度仪表盘 | 回顾模式扩展：已发表 / 在投 / 在写 / planned 计数 |
| 最低发表需求追踪 | 用户配置（学校和学科要求）→ 自动追踪进度 |
| 投稿到录用时间线预测 | 基于历史数据（期刊平均审稿周期）预测 |

### 10.5 师生关系与团队文化

**痛点**：中国 lab 的师生关系通常是"导师-学生"层级制，学生独立决策空间有限，但导师时间稀缺。

**实施方案**：

| 组件 | 实现方式 |
|------|---------|
| 团队知识库视图 | Academic Brain 扩展团队模式（PI 可看团队成员阅读列表和笔记摘要，保护隐私） |
| "导师批改"模式 | `peer-reviewer` Soul 扩展"教学式反馈"模式（先提问引导学生思考，再给建议） |
| 学生论文自动预审 | PI 配置：学生提交论文草稿 → 自动触发 peer-reviewer → 生成预审报告 → PI 人工确认后反馈给学生 |

---

## 11. 资源导入操作手册

### 11.1 影响因子（IF）数据导入

#### 步骤 1：标准化数据格式

将你的 IF 文件整理为以下 CSV 格式：

```csv
journal_title,issn,eissn,if_2024,jcr_q1,jcr_q2,jcr_q3,jcr_q4,cass_q1,cass_q2,cass_q3,cass_q4,is_warning,warning_reason,predatory,notes
"Nature","0028-0836","1476-4687",64.8,true,false,false,false,true,false,false,false,false,,false,"SCI 综合类顶级期刊"
"Cancer Cell","1535-6108","1878-3686",48.8,true,false,false,false,true,false,false,false,false,,false,"肿瘤领域顶级期刊"
...
```

**字段说明**：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `journal_title` | string | 是 | 期刊英文名称（用于匹配） |
| `issn` | string | 否 | ISSN 号 |
| `eissn` | string | 否 | E-ISSN 号 |
| `if_2024` | number | 否 | 2024 年影响因子 |
| `jcr_q1` | boolean | 否 | 是否 JCR Q1（true/false） |
| `jcr_q2` | boolean | 否 | 是否 JCR Q2 |
| `jcr_q3` | boolean | 否 | 是否 JCR Q3 |
| `jcr_q4` | boolean | 否 | 是否 JCR Q4 |
| `cass_q1` | boolean | 否 | 是否中科院 1 区 |
| `cass_q2` | boolean | 否 | 是否中科院 2 区 |
| `cass_q3` | boolean | 否 | 是否中科院 3 区 |
| `cass_q4` | boolean | 否 | 是否中科院 4 区 |
| `is_warning` | boolean | 否 | 是否预警期刊 |
| `warning_reason` | string | 否 | 预警原因 |
| `predatory` | boolean | 否 | 是否掠夺性期刊 |
| `notes` | string | 否 | 备注 |

#### 步骤 2：通过 datasource-manager 导入

在 Leadero 独立窗口 Chat 中执行：

```
datasource-manager dry-run --file path/to/your/if_data.csv --type journal-metrics
```

预期输出：
```
┌─ Dry Run 预览 ─────────────────────────────────────┐
│ 将导入: 12,543 条期刊记录                          │
│ 新增: 12,543 条                                   │
│ 更新: 0 条（已有相同 ISSN）                        │
│ 删除: 0 条                                        │
│                                                   │
│ 样本预览:                                          │
│   ✓ "Nature" (0028-0836) → IF: 64.8, JCR Q1      │
│   ✓ "Cancer Cell" (1535-6108) → IF: 48.8, JCR Q1 │
│   ...                                             │
│                                                   │
│ [确认导入] [取消]                                  │
└─────────────────────────────────────────────────────┘
```

确认后执行：
```
datasource-manager apply --file path/to/your/if_data.csv --type journal-metrics
```

#### 步骤 3：验证导入结果

```
datasource-manager stats --type journal-metrics
```

预期输出：
```
期刊数据统计:
  总记录数: 12,543
  JCR Q1 期刊: 1,234
  中科院 1 区: 1,567
  预警期刊: 45
  掠夺性期刊: 89
  数据来源: 用户导入 (2024-12-01)
```

### 11.2 Scimago Journal Rank 导入（免费补充）

#### 步骤 1：下载 CSV

访问 https://www.scimagojr.com/journalrank.php，下载最新年份的 CSV：
```
scimagojr2024.csv
```

#### 步骤 2：格式转换

Scimago CSV 格式与 Leadero 格式不同，需转换：

```python
import csv

with open('scimagojr2024.csv', 'r', encoding='utf-8') as f_in, \
     open('scimago_journal_metrics.csv', 'w', encoding='utf-8', newline='') as f_out:
    reader = csv.DictReader(f_in)
    writer = csv.writer(f_out)
    writer.writerow(['journal_title', 'issn', 'sjr', 'h_index', 'quartile', 'total_docs', 'total_refs', 'total_cites'])
    
    for row in reader:
        writer.writerow([
            row.get('Title', ''),
            row.get('Issn', ''),
            row.get('SJR', ''),
            row.get('H index', ''),
            row.get('SJR Best Quartile', ''),
            row.get('Total Docs (2024)', ''),
            row.get('Total Refs.', ''),
            row.get('Total Cites (3years)', '')
        ])
```

#### 步骤 3：导入

```
datasource-manager dry-run --file scimago_journal_metrics.csv --type scimago-metrics
datasource-manager apply --file scimago_journal_metrics.csv --type scimago-metrics
```

### 11.3 中科院预警名单导入

#### 步骤 1：获取预警名单

从中科院文献情报中心官方渠道获取预警名单，整理为 CSV：

```csv
journal_title,issn,year,warning_level,reason,publisher
"Advances in Sports Psychology","","2024","低","撤稿较多","某出版社"
"International Journal of..." ,"","2024","高","论文工厂","某出版社"
...
```

#### 步骤 2：导入

```
datasource-manager dry-run --file cas_warning_2024.csv --type warning-list
datasource-manager apply --file cas_warning_2024.csv --type warning-list
```

### 11.4 NIH RePORTER API 集成（基金项目数据）

#### 步骤 1：API 调用示例

```python
import requests

def search_nih_projects(keyword, limit=50):
    """搜索 NIH 已资助项目"""
    url = "https://api.reporter.nih.gov/v2/projects/search"
    payload = {
        "criteria": {
            "advanced_text_search": {
                "operator": "and",
                "search_field": "projecttitle,abstracttext",
                "entry": keyword
            }
        },
        "offset": 0,
        "limit": limit,
        "sort_field": "fiscal_year",
        "sort_order": "desc"
    }
    response = requests.post(url, json=payload)
    return response.json()
```

#### 步骤 2：集成到 Leadero

在 `datasource-manager` 或新增 `grant-helper` Soul 中集成此 API，用于：
- 基金申请者检索同类已资助项目
- 分析资助趋势（某领域近年资助金额、项目数）
- 识别潜在合作者（同领域 PI）

### 11.5 ClinicalTrials.gov API 集成（临床试验数据）

#### 步骤 1：API 调用示例

```python
import requests

def search_trials(condition, intervention=None, status="RECRUITING"):
    """搜索临床试验"""
    url = "https://clinicaltrials.gov/api/v2/studies"
    params = {
        "query.cond": condition,
        "filter.overallStatus": status
    }
    if intervention:
        params["query.intr"] = intervention
    
    response = requests.get(url, params=params)
    return response.json()
```

#### 步骤 2：集成到 Leadero

在 `systematic-reviewer` Soul 中集成此 API，用于：
- PICO 框架的 I（干预）和 C（对照）检索
- 系统综述中临床试验证据的补充
- 证据质量评估（已注册试验 vs 未注册试验）

---

## 12. 风险分析与缓解

### 12.1 技术风险

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|---------|
| **LLM 幻觉** | 编造论文、标题、年份、作者 | 中 | 4 层验证体系（CitationVerifier + ClaimSourceVerifier + MetadataVerifier + CrossSoulValidator） |
| **LLM 上下文窗口不足** | 长文献库无法一次处理 | 中 | EvidenceStore 持久化 + CognitiveResume 中断恢复 |
| **图谱性能（大库）** | 节点过多导致卡顿 | 高 | memo + RAF + 视口裁剪 + 渐进加载 |
| **Zotero 内存限制** | 长期运行内存泄漏 | 中 | iframe 隔离 + 定期垃圾回收 + memory 监控 |
| **API 速率限制** | OpenAlex/S2/PubMed 请求被限流 | 中 | 批量请求缓存 + 降频 + fallback |
| **外部数据源停更/失效** | Scimago/Beall's 可能停更 | 低 | 多源 fallback + 本地缓存 + 定期检查 |
| **插件分发审核** | AMO 审核不通过 | 低 | 遵循 AMO 政策，避免外部资源加载问题 |

### 12.2 数据风险

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|---------|
| **用户数据丢失** | Zotero 库损坏 | 低 | Zotero 自动备份 + EvidenceStore 异步写入（不阻塞主流程） |
| **API Key 泄露** | LLM API 滥用 | 中 | 本地加密存储（Zotero 偏好设置加密）+ 不传输到第三方 |
| **数据源污染** | 用户导入的 IF 文件有误 | 中 | dry-run 预览 + 用户确认 + 导入后样本验证 |
| **期刊数据过时** | IF/分区每年更新 | 高 | 每年提醒用户更新 + Scimago 自动下载（免费） |

### 12.3 操作风险

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|---------|
| **破坏性操作误执行** | 合并/删除文献 | 中 | alwaysConfirm + dry-run diff + 操作面板集中审批 |
| **用户过度依赖 AI** | 不核对 AI 输出直接使用 | 中 | warnings 面板强制展示 + 引用可点击溯源 |
| **角色推荐不准确** | 新用户选错角色 | 低 | 角色选择后可随时切换 + 首次使用引导 |
| **多 Soul 记忆混淆** | 切换 Soul 后带入错误上下文 | 低 | 记忆严格隔离 + user-memory 只读共享层 |

### 12.4 中国科研场景特有风险

| 风险 | 影响 | 概率 | 缓解措施 |
|------|------|------|---------|
| **中科院分区数据获取难** | 无公开 API，需机构订阅 | 高 | 用户提供 + Scimago fallback + 每年提醒更新 |
| **国自然项目数据不公开** | 无法系统检索已立项项目 | 高 | NIH RePORTER 作为参考 + 用户手动补充 |
| **CNKI 无 API** | 中文文献检索受限 | 高 | OpenAlex 中文论文 + 用户手动导入 CNKI 结果 |
| **GFW/网络限制** | 部分 API（USPTO/EPO）访问受限 | 中 | 代理配置 + fallback 到可访问 API |

---

## 附录 A：已有能力与文档对应关系

| 能力 | 文档来源 | 代码位置 |
|------|---------|---------|
| Deep Research 五阶段管线 | `deep-research.md` | `src/core/research/` |
| 4 层验证体系 | `verification.md` | Layer 1-3: `src/core/verification/`；Layer 4 + CorrectionLoop: `src/core/validation/` |
| 15 个 Soul 定义 | `souls.md` | `addon/content/souls/` |
| 242 个工具 / 68 个 handler | `architecture.md` | `src/core/tool/` |
| Hub 3 模式设计 | `hub-design-spec.md` | `src/react/hub/` |
| 统一追踪系统 | `hub-design-spec.md` | `src/core/tracking/` |
| Academic Brain | `architecture.md` | `src/core/brain/` |
| Memory 系统 | `architecture.md` | `src/core/memory/` |
| Pipeline Engine | `architecture.md` | `src/core/pipeline/` |
| EvidenceChain / BeliefRevisor | `architecture.md` | `src/core/brain/` |

## 附录 B：术语表

| 术语 | 含义 |
|------|------|
| EvidenceStore | 持久化证据存储（Zotero note 异步写入），不依赖上下文窗口 |
| EvidenceChain | 声明-证据双向链接，支持矛盾检测 |
| HypothesisTree | 研究假设分支树（fork/abandon/complete） |
| CrossSoulValidator | 用不同 Soul（如 peer-reviewer）独立审核输出 |
| CorrectionLoop | 审核结果→结构化修订建议（6 种操作） |
| MetadataVerifier | 元数据交叉校验（trigram 标题 + 年份比较），零 LLM 成本 |
| ClaimSourceVerifier | 声明与源文本 Jaccard 相似度校验 |
| CognitiveResume | 任务中断后重建 Agent 认知状态 |
| Soul | Agent 人格（系统提示词 + 工具白名单 + 隔离记忆） |
| Pipeline Engine | 复杂任务编排器（Engine + StateBuilder + Persistence） |
| datasource-manager | 数据源管理 Soul（dry-run → planToken → snapshot → audit） |
| Academic Brain | 知识提取与图谱（L1-L5 概念层级） |
| Deep Research | 五阶段研究管线（探索→深潜→大纲→写作→审校） |
| Domain Discovery | 11 维度领域挖掘 |
| PRISMA | 系统综述报告标准（Preferred Reporting Items for Systematic Reviews and Meta-Analyses） |
| IMRaD | 论文结构（Introduction, Methods, Results, and Discussion） |
| FTO | 自由实施分析（Freedom to Operate，专利侵权风险评估） |
| JCR | Journal Citation Reports（科睿唯安期刊引用报告） |
| SJR | SCImago Journal Rank（基于 Scopus 的期刊评价指标） |
| CAS | 中国科学院（Chinese Academy of Sciences）分区 |
| CNKI | 中国知网（China National Knowledge Infrastructure） |
| CSSCI | 中文社会科学引文索引（Chinese Social Sciences Citation Index） |
| CSCD | 中国科学引文数据库（Chinese Science Citation Database） |
