# Leadero vs nature-skills 深度对照审计报告

> **审计对象**：A = `nature-skills`（Markdown 形态 AI Skill 库，16 项 skill / ~2 万行）/ B = `Leadero`（TypeScript 形态 Zotero 插件，40+ 核心模块）
> **审计日期**：2026-07-13
> **执行方式**：5 个审计 agent 按主题域并行（检索阅读验证 / 写作核心 / 引用产出 / 数据图表实验 / 审稿提案下载），主审交叉验证 + 综合归因
> **分报告索引**：`docs/audit/reports/01~05-*.md`（每份含逐项行号证据链）

---

## 0. 元结论：这不是"谁强谁弱"，而是两种不同的"深度"

| 维度 | nature-skills | Leadero |
|------|---------------|---------|
| **形态** | Markdown prompt 方法论（static/dynamic 双层 + manifest 路由） | TypeScript 代码引擎（Manager / Parser / Handler 类） |
| **深度类型** | **方法论密度**：编号步骤 / 规则 / 模板 / 检查清单 / 数值阈值 / 领域知识 | **工程实现深度**：工具 / 数据库 / Agent 引擎 / 持久化 / 并发 |
| **服务对象** | 科研**创作/生产侧**（作者：写论文、做实验、投稿） | 科研**消费/管理侧**（读者：读文献、管文献、综述） |
| **运行环境** | 通用 OS（Python/R/Canvas 可用） | Zotero SpiderMonkey 沙箱（无 Canvas、无 Blob） |

**二元"有/无"判断是幻觉**。本审计的全部价值在于：把 16 项能力按**差距性质**分入四个象限，区分"该弥补的密度差"与"不该当差距的产品定位差"。

---

## 1. 全景差距矩阵（16 能力 × 四象限）

> 差距性质图例：🟦=方法论密度低(可弥补) · 🟧=产品定位不同(非缺陷) · 🟩=Leadero 代码层更优 · 🟨=平齐/互补

| # | 能力 | nature 密度 | Leadero 实现 | 主象限 | 量级 | 置信 |
|---|------|------------|-------------|--------|------|------|
| 1 | 论文起草 | 33 文件 / 2168 行 / ~1192 条目 | writing-coach soul + writing-assistant prompt / ~145 行 / ~57 条目 | 🟦 | **~21×** | ✅ |
| 2 | 论文润色 | 21 文件 / 1503 行 / ~589 条目 | polish-article prompt / 67 行 / ~30 条目 | 🟦 | **~20×** | ✅ |
| 3 | 返修回复 | 20 文件 / 1674 行 / ~535 条目 | rebuttal-strategist soul / 103 行 / ~54 条目 | 🟦（Leadero 独有 meta-reviewer 视角） | ~10× | ✅ |
| 4 | 严格他引审计 | 5 级分类 + 9 function + 5 Red Lines | grep 0 命中（CitationNetwork 仅 count 排序） | 🟦 缺整个方法论层 | ∞ | ✅ |
| 5 | 参考文献验证 | 3 级严重度 + 8 字段 + 8 模式 | MetadataVerifier 仅 title/year（无分级） | 🟦 缺字段级对比 | 8:2 | ✅ |
| 6 | 双语阅读器 | 5 步 + stable ID + 反降级 guard | 组件存在（提取/翻译/验证），**无编排层** | 🟦 有零件无整车 | — | ✅ |
| 7 | 多源学术检索 | T1/T2/T3 显式分层 + 6 路由规则 | 10 源 + 健康检查 + dedup + MeSH 85 条 | 🟨 检查层面不同，互有优劣 | — | ✅ |
| 8 | 每日推送 Pipeline | 6 维评分 + Feishu 模板 + 笔记模板 | 4 维评分 + cron 工程 + triple dedup | 🟦 部分缺 + 🟩 部分更优 | — | ✅ |
| 9 | 审稿模拟 | 7 学科门 + 5 轴 + 3 reviewer 契约 | peer-reviewer soul + CrossSoul + CorrectionLoop + 打分否决 | 🟦 方法论缺 + 🟩 代码层更优 | — | ✅ |
| 10 | 图表制作 | ~120 规则 + Python/R 双后端 + 24 脚本 | 0 生成（SpiderMonkey 无 Canvas）；读路径有 ChartDetector | 🟧 产品定位不同 | ∞ | ✅ |
| 11 | 数据可用性/FAIR | ~150 规则 + 11 仓库映射 + 4 原则 | 0（仅 Zotero archive 元数据字段） | 🟧 产品定位不同 | ∞ | ✅ |
| 12 | 实验日志 | ~55 规则 + 22+5 YAML 字段（材料域） | 0（notes/memory 是不同域） | 🟧 产品定位不同 | ∞ | ✅ |
| 13 | 基金提案写作 | 8 维评分 + 四层 QA + foundation 五文件 | grep 0 命中 | 🟧 产品定位不同 | ∞ | ✅ |
| 14 | 论文转 PPT | 837 行 + 9 步 + 30 QA + python-pptx | grep 0 命中（仅 MIME 字符串） | 🟧 完全空白（定位+环境） | ∞ | ✅ |
| 15 | 论文转专利（起草） | 1135 行 + 9 Stage + 7 质量门槛 + 8 Python | patent/ 2382 LOC 全是检索（0 起草） | 🟧 起草完全缺失 | ∞ | ✅ |
| 16 | 文献下载 | 18 状态机 + WoS/CNKI 发现 + 34 校预设 | 8+ OA 源 + 双阶段验证 + CARSI SP-init + keychain | 🟨 互补（HTTP 原生 vs 浏览器自动化） | — | ✅ |
| 附 | AI 引用建议 | claim 拆解 5 要素 + 5 级量表 | CitationAdvisor + CitationVerifier 双层确定性验证 | 🟨 平齐各擅 | — | ✅ |
| 附 | 引用格式化 | Crossref 检索 + 导出方法论 | Zotero 原生 CSL 封装层 | 🟧 不同领域 | — | ✅ |
| 附 | 学术 DOCX 导出 | 无独立预设库 | 5 出版社格式预设（ieee/apa/springer/elsevier/gb-t7714） | 🟩 Leadero 更优 | — | ✅ |
| 附 | PDF 图表检测/视觉理解 | 0（只产不读） | ChartDetector 5 类 + ImageAnalyzer 六维 prompt 141 行 | 🟩 Leadero 更优（读路径） | — | ✅ |

**象限分布统计**：
- 🟦 **方法论密度低（可弥补）**：9 项（1-9）—— 这是 Leadero 真正的"差距"
- 🟧 **产品定位不同（非缺陷）**：6 项（10-15）—— 不该当差距，弥补需重新定位
- 🟩 **Leadero 代码层更优**：贯穿多项（附 + 7/8/9/16 的代码侧）
- 🟨 **平齐/互补**：4 项（7、16、附 AI 引用、附 引用格式化）

---

## 2. 四象限深度分析

### 🟦 象限 A：方法论密度低（Leadero 真正的差距，可弥补）

**共性根因**（来自写作核心报告的关键架构判断）：

> Leadero 的 `SoulManager`（274 行，加载 15 个预设 soul）+ `PromptTemplateManager`（239 行，加载 26 个 builtin prompt）是**通用基础设施**——架构上完全能承载 nature 等价的方法论。但存在两个限制：
> 1. **未实现 manifest 路由式分片加载**：所有方法论必须塞进单文件 soul body / prompt body，无 paper_type/section/language/journal 四轴检测、无 always_load + axes + on_demand 三段式声明。
> 2. **默认内容深度低 1-2 个数量级**：builtin prompts 平均 2KB、souls 平均 4KB，单文件方法论条目数比 nature 单文件低 10-27×。
>
> 结论：这是 **"基础设施平齐 + 内容稀疏"**，不是 **"基础设施缺失"**。

**该象限的三类子差距**：

1. **签名方法论完全缺失**（最可借鉴）—— nature 有而 Leadero 完全没有的独门方法：
   - 单句论证模板 `> In [system], we show [advance] using [approach], supported by [evidence], with [boundary].`
   - 3b 确认门（起草全文前回显论证句 + 段落图，停止等确认）
   - 段落单一职责枚举（context/gap/approach/result/...，双职必拆）
   - 动词-证据强度校准（show/demonstrate 需强证据；suggest 趋势级；may 未验证）
   - 失败模式诊断优先级链（paper type → section → paragraph → claim → sentence）
   - overclaim 清单（prove/conclusively/unprecedented/best/first + 安全替换）
   - 5 级保守引用支撑量表（取最小可辩护等级）
   - 严格他引 5 级分类 + 9 类 citation function + 6 类 profile signals

2. **检查层面缺失**（中等可借鉴）—— Leadero 有概念但无专项：
   - 参考文献字段级对比（Leadero 仅 title/year，缺 vol/issue/pages/DOI/journal/author-order）
   - 3 级严重度分级（Critical/Warning/Info + 数值阈值如页码差 ≥5）
   - 双语 reader 产物 schema（paper.md / source_map.json / S001 block ID / 反降级 guard）
   - 6→4 维评分降级（缺 Topic Match gate + Methodology/Network/Applied/Archival）

3. **工程层 Leadero 反而更优**（不需借鉴）—— 9 项中审稿、检索、推送的代码工程侧：
   - CrossSoulValidator 三层降级解析 + CorrectionLoop 修订闭环 + paper-quality-scorer 6 因子否决
   - SearchPipeline 10 源 + ProviderHealthChecker + MeSH 85 条 + 多轮迭代深搜
   - PipelineEngine checkpoint/resume + triple dedup + graceful degradation

### 🟧 象限 B：产品定位完全不同（非缺陷，不该当差距弥补）

**核心归因**：nature-skills 服务科研**创作/生产侧**（作者投稿前），Leadero 服务科研**消费/管理侧**（读者文献管理）。两者正交。

| nature 能力 | 服务对象 | 数据流向 | Leadero 对应 | 归因 |
|------------|---------|---------|------------|------|
| 图表制作 | 作者产图 | 数据 → 投稿图 | 只读图（PDF 解析） | SpiderMonkey 无 Canvas，且 Zotero 非绘图工具 |
| 数据可用性/FAIR | 作者投稿 | 论文 → 声明 | 仅元数据字段存储 | nature 面向作者生产侧，Leadero 面向读者消费侧 |
| 实验日志 | 实验室工作流 | 实验台 → Obsidian | notes/memory 不同域 | 材料科学专用 + 强依赖 Obsidian vault |
| 基金提案写作 | 科研写作 IDE | foundation 五文件 → 提案 | grep 0 命中 | 独立写作产品域，依赖 4 个外部 skill |
| 论文转 PPT | 演示文稿 | 论文 → PPTX | grep 0 命中 | 产品定位选择 + 无 python-pptx 环境 |
| 论文转专利起草 | 专利文书 | 论文 → 权利要求书 | patent/ 2382 LOC 全检索 | 有意选择检索（prior art）而非生成 |

**审计纪律**：这 6 项**禁止**表述为"Leadero 缺失 = 落后"。应标注"产品定位不同"。强行弥补需重新定位 Leadero 为"投稿创作助手"，超出 Zotero 插件职能。

**反向价值**（Leadero 在同域的独有能力，nature 没有）：
- 图表域：ChartDetector（PDF 内图表 5 类检测分类）+ ImageAnalyzer（六维视觉理解 prompt 141 行）—— nature 只产图不读图
- 专利域：6 数据源专利检索（USPTO/EPO/Lens/PQAI/JPO/KIPRIS）+ 专利号六国归一化 + 专利↔论文桥接 —— nature 只起草不检索

### 🟩 象限 C：Leadero 代码层更优（Leadero 占优项）

这些是 nature 完全没有（或在 prompt 层只有概念）的工程能力：

| Leadero 能力 | 文件 | 工程深度 | nature 对应 |
|-------------|------|---------|------------|
| 学术 DOCX 导出 | AcademicDocConverter.ts:71-156 | 5 出版社格式预设（字号/行距/边距/缩进全配）+ 参考文献悬挂缩进自动检测 | 无独立预设库 |
| PDF 下载子系统 | PDFFinder*.ts ~1600 行 | 8+ OA 源 + verifyPdfUrl 双阶段（HEAD+GET 魔数）+ CARSI SP-init 8 出版商 + newCookieContext 隔离 + OSKeyStore 加密持久化 | 4 源 + 单点验证 + 不持久化 |
| 引用工程 | CitationAdvisor.ts 478 行 + CitationVerifier.ts | AI 排序 + worker pool 并发 + 段落分割 + Jaccard≥0.25/Embedding≥0.55 双层确定性验证 | 方法论提醒（无代码护栏） |
| 多源检索工程 | SearchPipeline.ts + sources.ts | 10 源 + 健康检查 + DOI/URL/Jaccard 三维去重 + MeSH 85 条 + 多轮迭代 | 9 源（含无 API 的 GS/WoS/Scopus 标注） |
| Pipeline 持久化 | PipelineEngine.ts | checkpoint/resume + stale 恢复 | 无（描述性） |
| 结构化审稿解析 | parseReview.ts + CorrectionLoop.ts | 三层降级 JSON 解析（永不抛错）+ ReviewResult→RevisionPlan 6 类 action | 纯 Markdown 输出 |

### 🟨 象限 D：平齐/互补（各有不可跨越的约束）

- **多源检索**（7）：Leadero 源更广 + 工程更厚；nature 显式 T1/T2/T3 分层 + 路由规则链 + scraped 警告。检查层面不同。
- **文献下载**（16）：Leadero HTTP 原生更深（OA 源/验证/CARSI 自动化）；nature 浏览器自动化更广（WoS shadow DOM/CNKI/反爬/18 状态机/34 校预设）。**核心张力是宿主差异**——nature 走 CDP + 用户 Chrome 会话，Leadero 走 Zotero.HTTP，各有架构约束。
- **AI 引用建议**（附）：nature claim 拆解 5 要素 + 5 级保守量表；Leadero AI 驱动 + 确定性验证。方法论 vs 工程各擅。
- **引用格式化**（附）：不同领域——nature 是 Crossref 检索+导出方法论，Leadero 是 Zotero 原生 CSL 封装层。不应直接比。

---

## 3. 归因（三问总答）

### Q1：差距的原因是架构限制，还是设计选择？

| 差距类别 | 归因 | 依据 |
|---------|------|------|
| 写作三件套密度低（1-3） | **设计选择**——基础设施在（SoulManager/PromptTemplateManager），未投入深度内容 | 引擎源码确认能承载 .md 方法论，但无 manifest 路由、默认内容浅 |
| delivery 推送（8） | **架构限制**——Zotero 桌面内无 Feishu/Telegram 网络推送通道 | grep 仅 prompts.ts 无关命中；cron 已有但 delivery 端受限 |
| WoS/CNKI/反爬发现（16） | **架构限制**——Leadero 无浏览器自动化，无法 shadow DOM 穿透 | Zotero.HTTP 原生 vs nature CDP 代理 |
| PPT/专利起草/提案/图表/数据/实验（10-15） | **产品定位**——创作生产侧 vs 消费管理侧，正交 | Zotero 插件职能边界 |
| 严格他引/参考文献验证（4-5） | **设计选择**——Leadero 非投稿核查工具，非学术评价工具 | grep 0 命中 + 现有 citation 是通用图谱工程 |
| 双语 reader 产物（6） | **设计选择**——Leadero 定位"AI 阅读助手"（对话式）非"生成可存档 reader 文件" | 组件服务对话，不服务文件产物 |

### Q2：差距是"缺几条规则"还是"缺整个方法论层"？

- **缺整个方法论层**（需新建专项）：写作三件套签名方法论、严格他引审计、参考文献字段验证、双语 reader 编排层、审稿学科特化门、基金提案 pipeline
- **缺规则**（可增强现有）：多源检索 T1/T2/T3 标签 + scraped 警告、6→4 维评分补 gate、审稿补 interdisciplinary readership 轴
- **不该补**（产品定位）：图表/数据/实验/提案/PPT/专利起草

### Q3：弥补差距需要的是"增强现有组件"还是"新建组件"？

| 能力 | 路径 | 复用基础 |
|------|------|---------|
| 论文起草/润色/返修（1-3） | **增强** builtin souls/prompts 深度 + **可选新建** manifest 路由机制 | SoulManager + PromptTemplateManager |
| 多源检索分层（7） | **增强** SearchPipeline（加 tier 标签 + scraped 警告） | SearchPipeline.ts |
| 严格他引审计（4） | **新建** preset（strict-citation-audit） | 复用 CitationNetwork 基础设施 |
| 参考文献验证（5） | **新建** ReferenceMetadataVerifier（扩展到 8 字段 + 3 级严重度） | 扩展 MetadataVerifier |
| 双语 reader（6） | **新建** reader-preset（编排已有组件 → paper.md/source_map.json） | PdfMarkdownConverter + translate-text + figure-caption-extractor |
| 推送 delivery（8） | 受架构限制，或仅生成 digest note 不推送 | literature-scan preset |
| 审稿学科特化（9） | **增强** peer-reviewer soul（加学科分支 + 多 reviewer） | CrossSoulValidator |
| 图表/数据/实验/提案/PPT/专利起草（10-15） | **不补**（产品定位）或**独立产品决策** | — |

---

## 4. 弥补建议（按 ROI 排序）

> 判断维度：用户价值 × 实现成本 × 与 Leadero 定位契合度

### 🥇 Tier 1（高 ROI，强烈建议）

1. **写作三件套签名方法论迁移**（1-3）：把 nature 的单句论证模板 / 3b 确认门 / 段落单一职责 / 动词-证据校准 / 失败模式诊断链 / overclaim 清单，**作为深度 builtin souls/prompts 注入** Leadero。基础设施已就绪（SoulManager/PromptTemplateManager），成本低（写 .md 内容），用户价值极高（学术写作是核心场景）。差距 10-21× → 可压缩到 2-3×。
2. **双语 reader 产物编排层**（6）：组件全有（PdfMarkdownConverter + translate-text + figure-caption-extractor + CitationVerifier），缺一个 preset 把它们编排成 paper.md + source_map.json。**有零件无整车**，组装即可。

### 🥈 Tier 2（中 ROI，按需）

3. **参考文献字段级验证**（5）：扩展 MetadataVerifier 从 2 字段到 8 字段 + 接 Crossref/IEEE API + 3 级严重度。投稿前核查是高频刚需。
4. **严格他引审计 preset**（4）：复用 CitationNetwork，加 5 级分类 + 身份证据规则。中国学术评价场景（院士/杰青他引判定）专属，垂直但高价值。
5. **多源检索显式分层**（7）：加 T1/T2/T3 标签 + scraped-source 警告规则。低成本增强。

### 🥉 Tier 3（低 ROI 或受限）

6. **审稿学科特化门 + 多 reviewer 契约**（9）：Leadero 审稿是 pipeline 自检而非独立产品，学科门投入需评估产品定位。
7. **推送 delivery**（8）：受 Zotero 无网络推送通道限制，或仅生成 digest note。
8. **manifest 路由机制**（架构增强）：让 souls/prompts 支持 paper_type/section/language/journal 四轴分片加载。是 Tier 1 内容迁移的"放大器"，但工程量中等。

### ⛔ 不建议（产品定位正交）

9-14. 图表制作 / 数据可用性 / 实验日志 / 基金提案 / 论文转 PPT / 专利起草 —— 弥补需重新定位 Leadero 为"投稿创作助手"，超出 Zotero 插件职能。若要做，应作为独立产品线决策，而非"补差距"。

---

## 5. 置信度声明

| 结论类别 | 置信度 | 依据强度 |
|---------|--------|---------|
| 写作三件套密度差距（1-3） | ✅已确认 | 双侧文件逐行读 + 密度计数交叉验证（Explore agent + 主审） |
| 完全缺失项（4,13,14,15） | ✅已确认 | grep 精确 0 命中 + 目录列举 + 全文件读 |
| 产品定位归因（10,11,12） | ✅已确认 | 3 类 grep 0 功能命中 + 2 处环境注释（SpiderMonkey 无 Canvas）+ 模块性质甄别 |
| Leadero 代码层更优（🟩 项） | ✅已确认 | 源码逐行（FORMAT_PRESETS / verifyPdfUrl / CitationAdvisor worker pool） |
| 互补/平齐项（7,16） | ✅已确认 | 双侧核心文件全读 + 行号核对 |
| 弥补建议可执行性 | ⚠️推测 | 基于静态审计推断工程量，未实际验证组件组装难度 |

**审计局限（诚实标注）**：
- nature 侧密度计数部分由子 agent 完成，主审交叉核对了 signature 方法论和 Top-5 高密度文件，但未逐文件重数（如"382 步"等总数可能 ±10% 误差，**不影响量级结论**）
- nature-proposal-writer README 明示公开版仅 4/16 reference，实际密度应更高（基金提案差距被低估）
- Leadero `addon/content/` 是 builtin 产物，custom 目录用户配置未审计（用户可能已添加深度方法论）
- nature 的 MCP server Python 代码（部分 skill）未逐行审计（聚焦 SKILL.md/manifest/references 方法论密度）
- 静态审计 only——souls/prompts 作为运行时 prompt 注入对 AI 行为的实际影响未动态验证

---

## 6. 审计方法论复盘（操作链条）

1. **侦察**（主审）：建立 nature-skills 16 skill 清单 + Leadero 40+ 模块地图 + "prompt 密度 vs 代码深度"基线标尺
2. **并行分派**（5 agent 按主题域）：检索阅读验证 / 写作核心 / 引用产出 / 数据图表实验 / 审稿提案下载——每组 3-4 skill，独立读原始文件 + 编码密度 + 四层证据 + 三元表述
3. **失败处理**：Agent 5（审稿提案下载）首轮 429 限流失败，单独重试成功
4. **交叉验证**（主审）：5 份分报告全部读取核实，确认证据质量（行号精确、归因诚实）；发现前 4 份报告错写到 `docs/archive/`（agent 路径解析被 archive 中同名 prompt 副本干扰），归位到 `docs/audit/reports/`
5. **综合归因**（主审）：16 能力四象限分类 + 三问归因 + ROI 排序弥补建议

**审计纪律遵守**：全程禁用二元"有/无"表述；区分"方法论缺失/规则密度低/检查层面不同/Leadero 更优/平齐/产品定位不同"六类差距性质；无对应项明确标 ❌无证据 + 定位归因；双向差距诚实承认（Leadero 独有的 meta-reviewer 视角、DOCX 预设、PDF 下载工程等）。
