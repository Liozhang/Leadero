# Leadero 竞品格局与市场定位

> 本文档基于五份竞品调研整合而成，覆盖文献发现、PDF 对话、学术写作、知识图谱、垂直场景五大类别共 30+ 产品。
>
> **文档定位**：作为产品战略与功能优先级决策的市场依据。与 `docs/empirical-foundation.md`（研究者真实需要什么）互补——本文档回答"竞品已提供什么 + Leadero 真实定位"。
>
> **核心价值**：实证空白 × 竞品空白的双重验证。`empirical-foundation.md` 识别的七个实证空白中，六个在竞品中也是空白——这是真实且未被满足的需求，不是产品推理。

---

## 一、方法论

| 原则 | 说明 |
|---|---|
| 一手优先 | 产品官网、定价页、功能页 > 二手评测 |
| 多源对照 | 官方声明 + G2/Capterra 评测 + 学术独立研究 + Reddit/社区 |
| 找反证 | 主动找产品已死/衰退/被批评的证据 |
| 标注分歧 | 厂商自评 vs 独立评测不一致时明确标注 |
| 与 Leadero 实际能力对照 | 不空想，对照已探索的架构能力 |

---

## 二、核心结论摘要

### 五个核心判断

1. **五个赛道已是红海**——文献发现（Elicit/Consensus/SciSpace）、PDF 对话（NotebookLM/ChatPDF）、学术语言修正（Writefull/Trinka）、文献计量可视化（VOSviewer/CiteSpace）、通用知识管理（Obsidian/Notion）。Leadero 在这些赛道正面对抗必败。

2. **七个蓝海 Leadero 独有或领先**——其中五个是"实证空白 + 竞品空白"的双重独有：模拟评审委员会、多受众版本生成、审稿训练、Lab Compact、证据网络。

3. **Leadero 的护城河是组合而非单点**——Zotero 库原生 + 12 Soul 多角色 + Brain 五层概念 + 本地隐私模型 + rebuttal-strategist 独家。任何单点都有竞品，组合无竞品。

4. **垂直工具存活率风险印证 Leadero 定位正确**——Publons Academy 2022 被并购下线、Roam 流失 90% 用户、ImpactStory 半死状态。**嵌入 Zotero 工作流**比独立垂直站点更可持续。

5. **隐私是 Leadero 的天然 marketing 主轴**——本地 Zotero + 自带 API key + 稿件不出本机，是 ChatPDF/NotebookLM/Humata 都无法声称的卖点，对标 Trinka 的 Confidential Data Plan。

---

## 三、红海赛道（Leadero 不该正面对抗）

### 3.1 AI 文献发现与综述

**成熟竞品**：

| 产品 | 定价 | 核心能力 | 差异化 |
|---|---|---|---|
| **Elicit** | $12-169/月 | 1.38 亿论文、PRISMA 2020 合规、99.4% 抽取准确率 | 工业化精度，可审计数据 |
| **Consensus** | $8.99-10.99/月 | 2 亿论文、Consensus Meter（yes/no 共识量化） | 共识度可视化 UI |
| **SciSpace** | $12/月起 | 2.8 亿论文、Agent Gallery（用户自建 agent） | 平台化、印度/亚洲市场强 |
| **Scite.ai** | $20-50/月 | 16 亿+ Smart Citations（supporting/contrasting/mentioning） | 引用语境分类独家 |
| **Connected Papers** | $6/月 | 单 seed → 相似度图、Prior/Derivative Works | 视觉设计、双向 seminal |
| **Research Rabbit** | $8/月高级 | 多 seed + Zotero 双向同步 | 持续推送式推荐 |
| **Inciteful** | 永久免费 | 引用网络可视化 | 完全免费 + 开放 |
| **Lens.org** | 核心免费 | 1.11 亿专利 + 学术-专利 join | 数据基础设施 |

**Leadero 在此赛道的差距**：缺工业化精度与可审计准确率数据、缺 PRISMA 合规工作流、缺 Smart Citation 立场分类、缺多 seed 力导向图交互可视化。

**判断**：不在文献发现赛道拼工业化精度——Elicit/Scite 有 16 亿引用级数据壁垒，追不上。Leadero 的反制点是 Zotero 库原生 + Brain 概念级图谱（竞品都是论文级）。

### 3.2 PDF 阅读与对话

**成熟竞品**：

| 产品 | 定价 | 核心能力 | 差异化 |
|---|---|---|---|
| **NotebookLM** | 免费 | 多源 grounded QA、Audio Overview、Mind Map、Quiz、Slide Deck | source-grounded + 多形态输出 |
| **ChatPDF** | $14.99-19.99/月 | 单文档 QA + 引用回链 UX | 答案点击即跳原文 |
| **Humata** | $14.99-49/月 | 跨文档对比、企业 RBAC + SSO | 团队协作 + 数据安全 |
| **Scholarcy** | $4.99-9.99/月 | 论文→Flashcard 结构化摘要、Zotero 集成 | **直接竞品**（绕过 Leadero 用它） |
| **Paperpile** | $2.99-4.15/月 | Google Workspace 深度集成 | UI 现代化 |
| **Mendeley/ReadCube** | 免费-$130/年 | 传统文献管理 | 无 AI（在衰落） |

**Leadero 的底座完整度**：MinerU + 表格检测 + reader-copilot + translation-bridge + digest-agent + auto-annotate——**底座在所有竞品中最高**。

**Leadero 的真实差距**：
- **引用回链 UX**（点答案跳原文）—— ChatPDF 教科书级，Leadero 未打磨
- **多文档对话显式产品化** —— NotebookLM 核心壁垒
- **多形态输出**（音频/思维导图/测验/幻灯片）—— NotebookLM 独家
- **OCR 扫描件** —— Humata 有，Leadero 空白
- **Flashcard 结构化摘要** —— Scholarcy 直接威胁

**最大威胁**：NotebookLM（多形态输出 + source-grounded）和 Scholarcy（Zotero 集成 + Flashcard）。

### 3.3 学术写作辅助

**成熟竞品**：

| 产品 | 定价 | 层次覆盖 | 差异化 |
|---|---|---|---|
| **Writefull** | $150/年 | 语言层强 | Overleaf/LaTeX 深度集成 |
| **Trinka** | $6.67-10.41/月 | 语言层 | **on-premise + offline**（保密性最强） |
| **Paperpal** | $8.10-25/月 | 语言+结构+**审稿模拟层（Preflight）** | 唯一打通"写作→模拟审稿→期刊合规" |
| **Grammarly** | $12/月 | 语言层（通用） | 用户基数最大 |
| **AJE** | $38-289/篇 | 全层次（人工） | 唯一真人专家路线 |

**Leadero 的层次定位**：

| 层次 | Leadero | Writefull | Paperpal | 独家性 |
|---|---|---|---|---|
| 语言层（ABC 句法 lint） | 弱 | 强 | 中 | 差距 |
| 结构层（CARS/OCAR） | **强**（writing-coach） | 无 | 中 | Leadero 强 |
| 审稿模拟层 | **强**（peer-reviewer） | 无 | **强**（Preflight） | Paperpal 商业成熟版 |
| **Rebuttal 层** | **强**（rebuttal-strategist） | 无 | 无 | **Leadero 独家** |
| **多受众版本生成** | 未验证 | 无 | 无 | **全行业空白** |
| **模拟评审委员会（NIH 五维）** | 空白 | 无 | 无 | **全行业空白** |
| 本地化/保密 | **天然**（Zotero 插件） | 弱 | 弱 | Leadero 应放大 |

**Leadero 差距**：缺逐句 ABC 句法自动 lint。
**Leadero 独家**：rebuttal-strategist（无任何竞品）。
**全行业空白**：模拟评审委员会、多受众版本生成。

### 3.4 知识图谱与引用网络

**成熟竞品**：

| 产品 | 定价 | 颗粒度 | 差异化 |
|---|---|---|---|
| **VOSviewer** | 免费 | 文献计量宏观 | **学术圈事实标准**、可发表 |
| **CiteSpace** | 免费 | 文献计量宏观 | **时间维度最强**（timeline/timezone） |
| **Semantic Scholar** | 免费 | 论文级 + citation intent | 亿级论文、开放 API |
| **Scite.ai** | $20-50/月 | 论文级 + 引用语境 | 16 亿 Smart Citations |
| **Dimensions** | $10k-30k/年 | 多类型链接 | 专利-论文-数据集-基金全链路 |
| **Lens.org** | 核心免费 | 专利-论文双向 | 免费开放 |
| **Obsidian/Roam/Logseq** | 免费-$15/月 | 笔记级 | 手动建链、本地优先 |
| **Bibliometrix** | 开源 | 统计宏观 | R 可编程 |

**Leadero Brain 的差异化**：
1. **五层概念层级**（L4 范式→L1 实例）——竞品无一做到这种深度本体
2. **AI 自动构建**（RelationBuilder/Discovery）——Obsidian/Roam 全手动，VOSviewer/CiteSpace 需手动配数据
3. **细粒度关系类型**（extends/uses/contradicts/alternative_to/prerequisite）——比 S2 intent、Scite 三分类更学术化
4. **与 Zotero 库绑定**——竞品都要手动导出/导入

**Leadero Brain 的差距**：
- **可视化交互成熟度**远不及 VOSviewer（Google Maps 式缩放）
- **时间维度缺失**（CiteSpace timeline/timezone 是确认差距）
- **数据规模**（仅用户库 vs 亿级全网）
- **学术圈认可度/可发表性**（VOSviewer/CiteSpace 是文献计量论文标配）

**判断**：不与 VOSviewer/CiteSpace 在文献计量可视化上正面竞争（红海且需学术认可）。强化"个人研究者的 AI 概念图谱"定位——补概念演化时间轴（有成熟范式可参考）、论文级引用语境（对齐 Scite 但聚焦用户库）、专利链接做 Lens 集成而非自建。

### 3.5 通用知识管理（非学术专用）

Obsidian/Notion/Roam/Logseq 等通用 PKM 工具不是 Leadero 直接竞品，但其图谱功能的失败提供重要警示（见第七章）。

---

## 四、蓝海赛道（Leadero 独有空间）

### 4.1 AI 模拟评审委员会（NIH 五维）—— 完全独有

**实证支持**：NIH 五维（Significance/Investigators/Innovation/Approach/Environment）、NSF 双标准（IM+BI）、ERC 三维（ground-breaking/ambition/feasibility）。

**竞品现状**：**完全空白**。Paperpal Preflight 最接近，但只做"reviewer-style comment"，不是结构化五维打分。GrantCopilot 等 grant 工具做 NIH/NSF 模拟但**不是写作工具**。Virginia Tech 已开设"AI Mock Peer-Review"课程，ScienceDirect 2025 研究评估 ChatGPT 模拟 peer review 的可用性——**已被学术界接受为合法用例但尚无标准化产品**。

**Leadero 落点**：基于 NIH 五维 / NSF 双标准 / ERC 三维真实评审 rubric，输入草稿 → AI 模拟小同行/大同行/Program Officer/对立阵营评审者 → 结构化打分 + critique。

### 4.2 多受众版本生成（同行/公众/记者）—— 完全独有

**实证支持**：COMPASS Message Box、NSF Broader Impacts、Alan Alda Center、NIH"reviewers are your audience"。

**竞品现状**：**几乎全空白**。仅 Maria Ciência（JMIR Infodemiology 2026 评估的研究项目，未产品化）、COMPASS Message Box（PDF 框架，非软件）、Karolinska 用 Copilot 做科研新闻化（DIY 模式）。**没有学术写作工具内置"同行版/公众版/记者版"切换**。

**Leadero 落点**：基于 ABT/Message Box 模板，从用户论文生成多受众版本。所有内容显式标注受众（Message Box 方法论精髓）。

### 4.3 审稿训练（co-review mentor）—— 完全独有

**实证支持**：COPE 承认审稿人未训练就上岗、ICML 强制首次审稿人指定位 mentor、PLOS ONE 鼓励 co-reviewing。

**竞品现状**：**Publons Academy 2022 被并购下线**（关键警示）。其余全是工作坊（Sense About Science、EMBO ECR Initiative）或线下 mock study section（Harvard Catalyst、UT Southwestern）。**没有 AI 驱动的审稿训练软件**。

**Leadero 落点**：用户选库内论文 + 目标 venue → 加载真实 reviewer guidelines → 用户按 August-Brouwer 三阶段审稿 → AI mentor 反馈（NeurIPS 四维 + Confidence 评分）。

### 4.4 Lab Compact AI 协作流程 —— 完全独有

**实证支持**：CIMER 六维导师胜任力、MCA-21 量表、Moss & Mahmoudi 数据（84% abusive supervision）、Lab Compact 实证降低冲突。

**竞品现状**：**完全空白**。仅有 CIMER PDF 模板库、各大学 mentorship handbook、Reddit 社区分享。**没有 AI 驱动的 lab compact 生成/追踪/调整工具**。

**Leadero 落点**：双方独立填期望 → 差异可视化 → 协商 → 留档 → 周期复查。MCA-21 自评 + 学生匿名评对比。

### 4.5 证据网络（可复现性追溯）—— 完全独有

**实证支持**：RP:P 39% 复制率、RP:CB 46% 复制率、效应量缩水 85%、NIH 2023 DMSP 强制、FAIR 原则。

**竞品现状**：**学术框架无产品**。ProvCaRe、PROB、URSPRUNG、DataONE 都是学术论文/框架，未产品化。OSF + protocols.io + AsPredicted 提供"仓库"但不提供"证据链可视化"。

**Leadero 落点**：把"引用网络"扩展为"证据网络"——一个条目不仅知道被谁引用，还知道被复制/被专利化/被质疑的结果。**文献管理工具未被开发的差异化能力**。

### 4.6 AI 对话式 IDP（品类重定义）

**实证支持**：NIH 2014 强制要求 IDP、CIMER 框架、myIDP 10万+用户。

**竞品现状**：myIDP/ChemIDP 合规驱动但**活跃度低**（2014 调查仅 19% 博后实际使用 IDP、其中 71% 觉得有用）。**用户接受度低、活跃度差**——传统 IDP 工具做得不好。

**Leadero 落点**：从被动填表升级为 AI 驱动的持续对话。**品类重定义而非改良**。

### 4.7 学术 PI 基金辅助 —— 被忽视的蓝海

**实证支持**：NIH/NSF/ERC 评审标准、HHMI Making the Right Moves、Shane 学术创业框架。

**竞品现状**：**Grantable/GrantBoost/Instrumentl 全部面向非营利组织**，不是学术研究者。学术 PI 申请 R01/U01 这类机制**没有专用 AI 工具**。

**Leadero 落点**：学术 PI 视角的 NIH/NSF/ERC 申请辅助，与 writing-coach Soul 协同。

---

## 五、Leadero 护城河 vs 差距

### 5.1 护城河（竞品都没有的组合）

| 护城河 | 实证/竞品支持 |
|---|---|
| **Zotero 库原生** | 竞品多无个人库概念（Elicit/Consensus 是开放语料；ChatPDF 上传即用） |
| **12 Soul 多角色协作** | 所有竞品都是单一人格助手，没人做多角色 |
| **Brain 五层概念图谱** | 竞品做论文级图谱（Connected Papers/RR），Leadero 做概念级 |
| **本地 + 自带 API key 隐私模型** | Trinka 是唯一对标（on-prem + offline），但 Leadero 天然具备 |
| **rebuttal-strategist** | **独家**，无任何竞品 |
| **Discovery 领域实体挖掘** | 竞品只发现"相关论文"，Leadero 发现"实体/概念" |

### 5.2 差距（需补强）

| 差距 | 对标竞品 | 优先级 |
|---|---|---|
| 逐句 ABC 句法 lint | Writefull/Trinka | 高 |
| 引用回链 UX（点答案跳原文） | ChatPDF/NotebookLM | 高 |
| 多文档对话显式产品化 | NotebookLM | 高 |
| 思维导图/Audio Overview/Flashcard | NotebookLM/Scholarcy | 中 |
| 可审计准确率数据 | Elicit/Scite | 中 |
| Smart Citation 立场分类 | Scite.ai | 中 |
| 概念演化时间轴 | CiteSpace | 中 |
| OCR 扫描件 | Humata | 低 |
| 文献计量可视化成熟度 | VOSviewer | 低（不正面竞争） |

---

## 六、实证空白 × 竞品空白的双重验证（核心）

这是本文档最重要的产出。`empirical-foundation.md` 识别了七个实证空白，本次调研显示其中六个在竞品中也是空白——**双重验证**：

| 实证空白 | 实证支持 | 竞品现状 | 双重判断 | 优先级 |
|---|---|---|---|---|
| **审稿训练（co-review mentor）** | COPE/ICML 强支持 | Publons Academy 已死，其余是工作坊 | 🎯 **双重独有** | 🔴 P0 |
| **模拟评审委员会（NIH 五维）** | NIH/ERC 标准 | 无结构化产品 | 🎯 **双重独有** | 🔴 P0 |
| **多受众版本生成** | COMPASS/NSF BI | 仅未产品化研究项目 | 🎯 **双重独有** | 🔴 P0 |
| **导师工具（Lab Compact）** | CIMER/Moss 数据 | 无专用工具 | 🎯 **双重独有** | 🟡 P1 |
| **证据网络（可复现性追溯）** | RP:P/RP:CB 数据 | 学术框架无产品 | 🎯 **双重独有** | 🟡 P1 |
| **跨学科概念演化** | PNAS 2024 延迟承认 | CiteSpace 有时间轴但非概念级 | ⚠️ **部分独有** | 🟢 P2 |
| **产业工作流（竞品/白皮书）** | AUTM/Shane | 部分覆盖但非学术向 | ⚠️ **部分独有** | 🟢 P2 |
| AI 对话式 IDP | NIH 强制 + CIMER | myIDP 合规驱动活跃度低 | 🔄 **品类重定义** | 🟡 P1 |
| 学术 PI 基金辅助 | NIH/NSF/ERC | Grantable 等全面向非营利 | 🌊 **被忽视蓝海** | 🟢 P2 |

**核心结论**：五个"双重独有"的空白，是 Leadero 真正的差异化空间——既有实证需求，又无竞品覆盖。这比单纯的实证支持更有说服力。

---

## 七、竞品警示（避免踩坑）

### 警示 1：幻觉是 PDF 对话的系统性问题

- Nature 报道 AI 已制造 **15 万+假引用**污染科学文献
- JMIR 实测 LLM 引用幻觉率 **17-33%**
- Stanford 研究：**RAG 不能根除幻觉**，仍需人工验证
- arXiv 2504.09720：NotebookLM 对 PDF 内图表/图形解读准确度明显劣于文本

**对 Leadero 的要求**：digest-agent/reader-copilot 必须做**引用回链 + 用户可一键验证**的 UX。所有 AI 断言可溯源是建立信任的硬要求。

### 警示 2：隐私是真实痛点，Leadero 天然占优

- Stanford 2025 研究：AI 聊天隐私政策"根本性失配"
- 多所大学图书馆（Deakin、UNTHSC、QUB、Syracuse）警告上传授权 PDF 违反许可
- August-Brouwer 明确禁止稿件上传在线工具
- Elicit 自己的隐私政策也承认"无法保证第三方数据安全"

**对 Leadero 的要求**：把"本地 Zotero + 自带 API key + 稿件不出本机"做成 marketing 主轴，对标 Trinka Confidential Data Plan。这是 ChatPDF/NotebookLM/Humata 都无法声称的卖点。

### 警示 3：垂直工具存活率风险

| 已死/衰退产品 | 教训 |
|---|---|
| **Publons Academy** | 2022 被并购后下线——大平台并购后专项培训被砍 |
| **Roam Research** | Reddit 估算流失约 90% 用户——定价 + 创新停滞 + 性能退化 |
| **ImpactStory** | 半活跃，2025 无新功能——单一资助活成半死 |
| **IDP 工具** | 用户因合规而非内驱，活跃度低（仅 19% 博后实际使用） |
| **Explainpaper** | 仍在线但低活跃，无新功能迭代 |
| **Grantable/GrantBoost/Grant Orb** | 激烈同质化（互相镜像功能） |

**模式**：垂直工具要么被大平台并购后砍掉、要么靠单一资助活成半死、要么同质化红海。**纯独立垂直 SaaS 存活率低**。

**对 Leadero 的要求**：**嵌入研究者既有工作流**（Zotero 文献库）比独立垂直站点更可持续。这印证 Leadero 作为 Zotero 插件的定位是正确的。

### 警示 4：图谱不构成护城河

- Obsidian Graph View 长期被社区质疑"好看但没用"——"noise > signal"
- "The Failed Promise of Connected Note-Taking Apps"系统批判图谱可视化制造生产力幻觉
- 网状笔记学习曲线劝退大量用户
- CiteSpace/VOSviewer 日常研究者使用频率低，更多是发综述时的"装饰性分析"

**对 Leadero 的要求**：Brain 知识图谱不能只做可视化，必须**绑定具体研究工作流**（综述写作、跨学科探索、证据追溯、概念演化），否则重蹈 Obsidian Graph View 覆辙。

### 警示 5：AI 写作伦理顾虑

- 多个期刊禁止未披露 AI 生成内容（NIH NOT-OD-23-149、NSF Generative AI in Merit Review）
- **idea plagiarism**（AI 重组他人观点无致谢）是新兴伦理问题
- APA 明确：查重软件无法识别 AI 生成文本
- 多篇同行评审文章（PMC/Springer/MDPI）一致指出署名权、原创性、透明披露义务四大顾虑

**对 Leadero 的要求**：写作类功能定位为"陪练/反馈"而非"代笔"，明确标注 AI 角色，不承诺"代写论文"。

---

## 八、Leadero 战略定位

### 一句话定位

> **Leadero 是 Zotero 库原生的 AI 研究伙伴——不是又一个文献发现工具或 PDF 对话工具，而是用多 Soul 协作 + Brain 概念图谱 + 本地隐私模型，填补研究者从新手到专家路上"审稿训练、基金评审模拟、导师工具、科学传播、证据网络"五个无竞品的真实空白。**

### 三个战略层次

**第一层（守护甜蜜区）**：保持学术新手→熟练→专家早期的信息处理密集工作的强支持（找/读/综述/写作/翻译）。这是 Leadero 现有优势。对标竞品时要补**引用回链 UX** 和**逐句 ABC 句法 lint**。

**第二层（抢占蓝海）**：五个"双重独有"空白是真正的差异化——**模拟评审委员会、多受众版本生成、审稿训练、Lab Compact、证据网络**。这是 Leadero 该集中资源的地方。

**第三层（诚实退后）**：专家后期和领头人阶段，承认工具边界。不假装能培养 taste、做战略、整合资源（详见 `empirical-foundation.md` 第八章红线）。

### 优先级矩阵

| 优先级 | 方向 | 双重验证 | 服务阶段 | 落点 |
|---|---|---|---|---|
| 🔴 P0 | AI 模拟评审委员会（NIH 五维） | 实证✅ + 竞品空白✅ | 学术专家 | rebuttal-strategist 扩展 |
| 🔴 P0 | 多受众版本生成（同行/公众/记者） | 实证✅ + 竞品空白✅ | 学术专家 + 产业熟练 | writing 扩展 |
| 🔴 P0 | 审稿训练（co-review mentor） | 实证✅ + 竞品空白✅ | 学术熟练 | peer-reviewer 改造 |
| 🟡 P1 | Lab Compact AI 协作流程 | 实证✅ + 竞品空白✅ | 学术专家 | 新增流程脚手架 |
| 🟡 P1 | 证据网络（可复现性追溯） | 实证✅ + 竞品空白✅ | 学术全阶段 | CitationNetwork 扩展 |
| 🟡 P1 | AI 对话式 IDP | 品类重定义 | 学术全阶段 | 新增 |
| 🟢 P2 | 概念演化时间轴 | 部分独有 | 学术熟练+专家 | Brain 扩展 |
| 🟢 P2 | 引用回链 UX + 逐句 lint | 守护甜蜜区 | 学术新手+熟练 | UX 改造 |
| 🟢 P2 | 学术 PI 基金辅助 | 蓝海 | 学术专家 | writing + Pipeline |
| 🟢 P3 | 产业工作流（竞品/选型/白皮书） | 部分独有 | 产业熟练+专家 | 新增产业 Soul |

### 与功能堆叠的根本区别

| 维度 | 功能堆叠（红海竞品的思路） | 范式统一（Leadero 蓝海方向） |
|---|---|---|
| 设计起点 | "Leadero 缺什么功能" | "用户在什么真实场景练习什么技能" |
| Soul 定位 | 代劳执行者 | 对话伙伴 + 流程脚手架 |
| 用户关系 | 被服务 | 被陪练 |
| 衡量 | 功能数量、覆盖广度 | 真实场景的练习质量 |
| 失败模式 | 功能孤岛、用户每次从零开始 | 跨场景的认知累积 |
| 竞争策略 | 在红海拼工业化精度 | 在蓝海做无竞品的真实空白 |

---

## 九、后续工作的市场锚点

任何功能设计、Soul 扩展、Pipeline 编排，除回答 `empirical-foundation.md` 第十章的五个实证问题外，还应回答以下三个市场问题：

1. **它落在红海还是蓝海？**——红海赛道必须有 10x 改进才能正面对抗；蓝海赛道是Leadero 该集中资源的地方。
2. **它的双重验证如何？**——实证空白 + 竞品空白 = 真实且未被满足的需求。只有实证没有竞品空白，可能是伪需求；只有竞品空白没有实证，可能是没人想做。
3. **它是否踩了竞品警示？**——幻觉未做引用回链、隐私未做本地化、图谱未绑定工作流、写作未标注 AI 角色，都应重新设计。

---

## 附录 A：30+ 产品速查表

### 文献发现与综述类（8 个）
| 产品 | 定价 | 核心能力 | Leadero 关系 |
|---|---|---|---|
| Elicit | $12-169/月 | PRISMA 合规、99.4% 抽取 | 红海（Leadero 缺精度） |
| Consensus | $8.99-10.99/月 | Consensus Meter | 红海 |
| SciSpace | $12/月起 | Agent Gallery | 红海 |
| Research Rabbit | $8/月高级 | Zotero 双向同步 | 直接形态竞品（AI 浅） |
| Connected Papers | $6/月 | Prior/Derivative 视图 | 红海（Brain 概念级更细） |
| Inciteful | 永久免费 | 引用网络可视化 | 被 Leadero 覆盖 |
| Scite.ai | $20-50/月 | Smart Citations | 数据壁垒，难复制 |
| Lens.org | 核心免费 | 1.11 亿专利 + 学术-专利 join | 适合 API 集成 |

### PDF 阅读与对话类（8 个）
| 产品 | 定价 | 核心能力 | Leadero 关系 |
|---|---|---|---|
| NotebookLM | 免费 | 多源 grounded + 多形态输出 | **最大威胁** |
| ChatPDF | $14.99-19.99/月 | 引用回链 UX | 红海（UX 借鉴） |
| Humata | $14.99-49/月 | 团队协作 + 企业安全 | 不同维度（团队） |
| Scholarcy | $4.99-9.99/月 | Flashcard + Zotero 集成 | **直接竞品** |
| Explainpaper | freemium | highlight-to-explain | 低活跃，Leadero 已超越 |
| Mendeley | 免费基础 | 传统文献管理（无 AI） | 在衰落 |
| ReadCube Papers | $3-130/年 | 传统文献管理（无 AI） | 在衰落 |
| Paperpile | $2.99-4.15/月 | Google Workspace 集成 | 直接竞品（无 AI） |

### 学术写作辅助类（7 个）
| 产品 | 定价 | 层次覆盖 | Leadero 关系 |
|---|---|---|---|
| Writefull | $150/年 | 语言层（LaTeX 强） | 红海（Leadero 缺逐句 lint） |
| Trinka | $6.67-10.41/月 | 语言层（on-premise） | 红海（Leadero 本地天然） |
| Paperpal | $8.10-25/月 | 语言+结构+审稿模拟（Preflight） | 部分红海 |
| Grammarly | $12/月 | 语言层（通用） | 不同维度 |
| AJE | $38-289/篇 | 全层次（人工） | 不同维度（互补） |
| Jasper/Copy.ai | $20-50/月 | 通用营销 | 非学术（反面教材） |
| GrantCopilot | 定制 | NIH/NSF grant 写作 | 部分蓝海 |

### 知识图谱与引用网络类（9 个）
| 产品 | 定价 | 颗粒度 | Leadero 关系 |
|---|---|---|---|
| VOSviewer | 免费 | 文献计量宏观（学术标准） | 红海（不正面竞争） |
| CiteSpace | 免费 | 时间维度最强 | 红海（时间轴可借鉴） |
| Semantic Scholar | 免费 | 论文级 + citation intent | 数据源可集成 |
| Scite.ai | $20-50/月 | 论文级 + 引用语境 | 数据壁垒 |
| Dimensions | $10k-30k/年 | 多类型链接 | 不同维度 |
| Lens.org | 核心免费 | 专利-论文双向 | 适合 API 集成 |
| Obsidian | 核心免费 | 笔记级（手动） | 不同维度 |
| Roam Research | $15/月 | 笔记级（流失 90%） | 衰退警示 |
| Bibliometrix | 开源 | 统计宏观 | 不同维度 |

### 垂直场景专用类（11 个）
| 产品 | 定价 | 场景 | Leadero 关系 |
|---|---|---|---|
| Grantable | $24-60/月 | 基金（非营利） | 蓝海（学术 PI 空白） |
| GrantBoost | $24.99/月 | 基金（非营利） | 蓝海 |
| Instrumentl | $299/月起 | 基金发现+管理 | 不同维度 |
| OSF | 免费 | 开放科学平台 | 可做 AI 前端集成 |
| protocols.io | 免费/付费 | 协议共享 | 可集成 |
| AsPredicted | 免费 | 预注册 | 可集成 |
| ChemIDP | 免费 | 化学 IDP | 品类重定义机会 |
| myIDP | 免费 | 通用 IDP（10万+用户） | **品类重定义** |
| Publons Academy | **已死（2022）** | 审稿培训 | 警示 + 蓝海 |
| COMPASS Message Box | 免费 PDF | 科学传播框架 | 蓝海（多受众生成） |
| Maria Ciência | 研究项目 | 多受众版本 | 未产品化（蓝海） |
| altmetric.com | 付费机构 | 替代性指标 | 个人免费+AI 解读空白 |
| PlumX | 付费机构 | 整合指标 | 不同维度 |
| ImpactStory | 免费（半死） | 研究者 profile | 衰退警示 |

---

## 附录 B：关键来源索引

### 红海赛道核心来源
- [Elicit 官网 + SOC 2 公告](https://elicit.com/)
- [Consensus 2025 评测](https://effortlessacademic.com/consensus-ai-review-for-literature-reviews/)
- [SciSpace vs Elicit Benchmark](https://scispace.com/resources/scispace-vs-elicit-vs-consensus-an-ai-literature-search-benchmark-across-200-queries/)
- [ResearchRabbit + Connected Papers 对比](https://www.sourcely.net/resources/research-rabbit-vs-connected-papers-tool-finds-related-studies)
- [Scite.ai Smart Citations MIT Press 论文](https://direct.mit.edu/qss/article/2/3/882/102990/)
- [Lens.org Scholarly-Patent Linkage](https://about.lens.org/scholarly-search-analysis/)
- [NotebookLM 官网](https://notebooklm.google/)
- [Scholarcy 官网](https://www.scholarcy.com/)
- [Writefull 官网](https://www.writefull.com/)
- [Trinka On-Premise](https://www.trinka.ai/enterprise/on-premise-grammar-checker)
- [Paperpal Preflight](https://paperpal.com/preflight)
- [VOSviewer 官网](https://www.vosviewer.com/)
- [CiteSpace II Paper (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC1560567/)
- [Semantic Scholar API](https://www.semanticscholar.org/product/api)

### 蓝海赛道核心来源
- [NIH Mock Study Section - Harvard Catalyst](https://catalyst.harvard.edu/clinical-and-translational-research-academy/k-grant-writers-corner/mock-study-section-review/)
- [Virginia Tech AI Mock Peer-Review 课程](https://profdev.tlos.vt.edu/browse/higheredplus/courses/higheredplus-15)
- [Comparing AI vs Human Peer Reviews (ScienceDirect 2025)](https://www.sciencedirect.com/science/article/pii/S2468122925001471)
- [Maria Ciência 评估 (JMIR Infodemiology 2026)](https://infodemiology.jmir.org/2026/1/e78843)
- [COMPASS Message Box Workbook](https://www.compassscicomm.org/wp-content/uploads/2020/05/The-Message-Box-Workbook.pdf)
- [What happened to Publons Academy (Web of Science)](https://webofscience.zendesk.com/hc/en-us/articles/25549709019537-What-happened-to-the-Publons-Academy)
- [CIMER Mentorship Agreement Library - Stanford](https://med.stanford.edu/academy/biosciences.html)
- [myIDP About](https://myidp.sciencecareers.org/Home/About)
- [Grantable Official](https://www.grantable.co/)

### 警示与反证
- [Nature: AI 假引用污染科学文献](https://www.facebook.com/cnet/posts/1367978978525291/)
- [JMIR LLM 引用幻觉率研究](https://www.jmir.org/2024/1/e53164/)
- [Stanford 法律 RAG 幻觉](https://dho.stanford.edu/wp-content/uploads/Legal_RAG_Hallucinations.pdf)
- [Stanford 2025 AI 聊天隐私研究](https://news.stanford.edu/stories/2025/10/ai-chatbot-privacy-concerns-risks-research)
- [The Fall of Roam (Medium)](https://medium.com/@bchamberlain951/the-fall-of-roam-16340973eb55)
- [Failed Promise of Connected Note-Taking](https://www.redeemingproductivity.com/)
- [Obsidian Graph View 社区批评 (Reddit)](https://www.reddit.com/r/ObsidianMD/comments/1ax7833/)
- [NIH NOT-OD-23-149 禁止 GenAI 用于 peer review](https://grants.nih.gov/grants/guide/notice-files/NOT-OD-23-149.html)
- [AI 在学术写作的伦理 (Springer)](https://link.springer.com/article/10.1186/s41935-025-00453-1)

---

## 文档维护

- **创建依据**：五份竞品调研（30+ 产品，覆盖五大类别）
- **更新原则**：竞品格局会随市场变化更新；新增产品或竞品功能变化时增补；蓝海变红海时调整优先级
- **关联文档**：
  - `docs/empirical-foundation.md`（研究者真实需要什么——本文档的"需求侧"基础）
  - `docs/industry-academic-bridge-analysis.md`（产业横向，已被 empirical-foundation.md 修正）
  - `docs/user-growth-path-novice-to-leader.md`（成长纵向，已被 empirical-foundation.md 修正）
- **使用方式**：任何功能决策除回答 `empirical-foundation.md` 第十章五个实证问题外，还应回答本文档第九章三个市场问题
