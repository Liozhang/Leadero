# 审稿 / 提案 / 下载流 深度对照

## 证据来源

### nature-skills（A 侧，方法论形态）
- `D:\github_code\nature-skills\skills\nature-reviewer\SKILL.md`（130 行）
- `D:\github_code\nature-skills\skills\nature-reviewer\references\` 8 份：review-axes.md（59 行）、domain-specific-review-gates.md（197 行）、report-structure.md（67 行）、qa-checklist.md（40 行）、role-boundaries.md（50 行）、reviewer-workflow.md（57 行）、source-basis.md（78 行）、`editorial criteria and processes.md`（未细读，作引用）
- `D:\github_code\nature-skills\skills\nature-proposal-writer\SKILL.md`（136 行）—— 实际 name 为 `researchwrite`
- `...\nature-proposal-writer\references\` 4 份：evaluation-rubric.md（108 行）、stopping-rules.md（21 行）、foundation-files.md（41 行）、validation-checklist.md（58 行）
- `...\nature-proposal-writer\templates\` 8 份空模板（合计 ~124 行）+ `scripts\build_proposal_docx.py`（231 行）
- `D:\github_code\nature-skills\skills\nature-downloader\SKILL.md`（525 行）
- `...\nature-downloader\manifest.yaml`、`scripts\batch_download.mjs`（439 行）、`scripts\browser_pdf_downloader.mjs`（167 行）、`scripts\lib\*.mjs` 6 份、`src\*.py` 5 份（含 wizard.py 585 行）、`data\schools.yaml`（333 行，34 所高校）、`data\school.schema.json`

### Leadero（B 侧，代码形态）
- `src\core\metadata\PDFFinder.ts`（574 行）、`PDFFinderPublishers.ts`（220 行，18 出版商）、`PDFFinderAdditionalSources.ts`（75 行）、`PDFFinderInstitutional.ts`（492 行，SSO/CARSI/EZProxy + keychain 持久化）、`publisherCarsiConfig.ts`（87 行，8 出版商 CARSI）、`CrossrefClient.ts`、`ElsevierTDMClient.ts`、`WileyTDMClient.ts`、`PubMedCentralClient.ts`、`PDFCache.ts`
- `src\core\validation\` reviewPrompt.ts（85 行）、parseReview.ts（136 行）、CrossSoulValidator.ts（108 行）、CorrectionLoop.ts（145 行）、types.ts（46 行）
- `src\core\tool\builtin\atomic\paper-quality-scorer.ts`（412 行）
- `src\core\tool\builtin\definitions\write.ts`（含 `download-and-attach-pdf`、`download-pdf-from-url` 工具定义）
- `src\core\writing\CitationAdvisor.ts`（477 行）
- `addon\content\souls\peer-reviewer.md`（79 行）、`writing-coach.md`（92 行）、`rebuttal-strategist.md`（102 行）
- `src\core\pipeline\presets\research-task.ts`（含 review phase + CrossSoul + CorrectionLoop 接入）

---

## 逐项对照

### 能力一：审稿模拟（Mock Peer Review）

#### nature-skills 有什么（方法论密度）

**架构**：单 reviewer 视角 skill，强制输出 `3 reviewer reports + 1 cross-review synthesis`。

**密度计数**（nature-reviewer/SKILL.md + 8 份 references）：
- **评估轴（5 条，源基化）**：originality / scientific importance / interdisciplinary readership / technical soundness / readability for nonspecialists（review-axes.md:5-19）—— 每条配 axis-specific prompts（review-axes.md:23-38）
- **领域专属 stress-test 门（7 个学科）**：Chemistry / Engineering / Materials Science / Atmospheric Science / Climate Ecology / Hydrology / Remote Sensing（domain-specific-review-gates.md:27-196）—— 每学科 5-6 条 stress-test + 典型 revision direction
- **输出契约（6 段固定结构）**：Review setup → Reviewer 1/2/3 → Cross-review synthesis → Risk/unsupported claims（report-structure.md:5-11）
- **每 reviewer 骨架（7 字段）**：Overall / Who-would-be-interested / Major strengths / Major concerns / Technical failings / Nature-criteria assessment / Recommendation posture（report-structure.md:24-31）
- **三 reviewer 加权差异**：R1 重 technical、R2 重 originality+significance、R3 重 readership+readability（review-axes.md:40-44）
- **红线（6 条反幻觉）**：禁造 reviewer 身份/专长/选择史；禁造实验/对照/引用/行号；禁转成 rebuttal；禁伪装 editorial decision；禁声称 fit to Nature；禁隐瞒技术缺陷（SKILL.md:99-106）
- **QA checklist（5 类 ~20 项）**：grounding / coverage / boundary / non-invention / consistency（qa-checklist.md）
- **角色边界**：reviewer vs editor 严格分离；emphasis 是 working lens 非身份（role-boundaries.md:22-39）
- **源层级（4 级）**：editorial criteria.md > 手稿事实 > source-basis.md > domain-gates.md（SKILL.md:122-128）
- **missing-evidence 标记**：`AUTHOR_INPUT_NEEDED` / `Not assessable` / `Evidence not shown`（review-axes.md:48-53）
- **major/minor 判据**：major = 影响核心贡献或证据链信心（domain-specific-review-gates.md:23-25）

**方法论密度评分**：高。7 学科 stress-test + 5 源基化轴 + 反幻觉红线 + 固定输出契约，是可复用的审稿心智模型。

#### Leadero 有什么（代码工程深度）

Leadero 无独立的"审稿模拟"产品功能，但有**可组装的审稿能力栈**：

1. **peer-reviewer soul（addon/content/souls/peer-reviewer.md，79 行）**：
   - 4 维评分框架：Soundness / Originality / Clarity / Significance（1-5 分，每维度段落论证）—— **3 维与 nature 的轴重合，缺 interdisciplinary readership**
   - 5 段逐节审查模板：Introduction / Methodology / Results / Discussion / Writing Quality，每段 3-4 条检查点（peer-reviewer.md:36-61）
   - Major/Minor concerns 二分类（peer-reviewer.md:32-34）—— 与 nature 的 major/minor 判据对齐
   - "Reviewer question prediction"（3-5 个预判问题）
   - 自适应深度：quick check / full review / section focus

2. **CrossSoulValidator（src/core/validation/CrossSoulValidator.ts，108 行）**：
   - 架构：用 peer-reviewer soul 审查主 pipeline 产出的报告（"cross-soul" = 不同认知立场）
   - 只读工具白名单（8 个：get-item-notes/get-pdf-text/qa-paper-fulltext/search-library 等）（CrossSoulValidator.ts:17-26）
   - 5 分钟超时 + Promise.race + finally 清理 reviewer（CrossSoulValidator.ts:29, 61-84, 101-106）

3. **结构化 ReviewResult schema（types.ts:40-45）**：
   - FindingType 枚举 6 类：logical_gap / evidence_weak / claim_unsupported / confirmation_bias / structural_issue / citation_problem
   - Severity 三档：critical / major / minor
   - ClaimCritique：well_supported / partially_supported / unsupported / contradicted

4. **parseReview.ts（136 行）三层降级解析**：JSON.parse → 正则抽 JSON → raw text fallback（parseReview.ts:18-56），永不抛错

5. **CorrectionLoop.ts（145 行）**：ReviewResult → RevisionPlan（6 类 action：strengthen/add_evidence/restructure/clarify/remove_claim/general），keyword 路由（CorrectionLoop.ts:93-109）

6. **paper-quality-scorer.ts（412 行）**：6 因子加权启发式打分（citation 20% / recency 15% / venue 15% / abstract 10% / OA 10% / journal impact 30%）+ JCR IF/Beall's list/warning list 三重否决 + AI 打分 fallback

7. **research-task preset 接入**：review phase 调 CrossSoulValidator → CorrectionLoop（research-task.ts:805-834），修订指令 append 到 review 输出

#### 差距矩阵

| 维度 | nature-reviewer | Leadero | 差距性质 |
|---|---|---|---|
| 审稿输出结构 | 3 reviewer + cross-synthesis（6 段固定契约） | 1 reviewer（peer-reviewer soul）+ RevisionPlan | **方法论缺失**（多 reviewer 加权） |
| 评估轴 | 5 源基化轴（含 interdisciplinary readership） | 4 维（缺 readership） | 🔀部分确认（4/5 重合） |
| 领域专属门 | 7 学科 stress-test（Chem/Eng/Mat/Atmos/Climate/Hydro/RS） | 通用逐节检查（无学科分支） | **方法论缺失**（学科特化） |
| finding 分类 | major/minor + unsupported 标记 | 6 类 FindingType + 3 档 severity | ✅ Leadero 更细（代码层枚举） |
| 反幻觉红线 | 6 条显式红线 + missing-evidence 标记 | injection defense（SoulManager 通用）+ ClaimCritique schema | 🔀部分确认（机制不同） |
| reviewer/editor 边界 | 显式分离（禁伪装 editorial decision） | 无此约束 | ⚠️ Leadero 未显式建模 |
| 结构化解析 | N/A（Markdown 输出） | 三层降级 JSON 解析 + 永不抛错 | ✅ Leadero 代码层更优 |
| 修订闭环 | N/A（纯审稿，不修订） | ReviewResult → RevisionPlan → append 到输出 | ✅ Leadero 多一层（但无 AI 回退） |
| 论文打分 | N/A | 6 因子启发式 + AI + JCR/Beall/warning 否决 | ✅ Leadero 独有（代码层） |
| 工具集成 | N/A（纯 prompt） | 8 只读工具白名单 + parse-pdf-structure/score-paper/check-citations | ✅ Leadero 独有 |

#### 排除的替代解释

- **Leadero 不是"少做了"**：Leadero 的审稿是**研究 pipeline 的自检环节**（research-task 的 review phase），不是独立产品。peer-reviewer soul 服务于"我写完综述后让另一 soul 审"，而非"用户给一篇外部论文让我模拟审稿"。
- **学科特化差距真实存在**：nature 的 7 学科门是其方法论核心竞争力；Leadero 的逐节检查是通用的，无材料/化学/水文等分支。
- **多 reviewer 差距是设计差异**：nature 强制 3 reviewer 模拟审稿多样性；Leadero 单 reviewer + cross-soul（不同 soul 而非同 soul 多实例）。

#### 结论

**差距性质**：方法论缺失（学科特化门 + 多 reviewer 契约 + reviewer/editor 边界）+ Leadero 代码层更优（结构化解析 + 修订闭环 + 打分否决）并存。非二元"有/无"。

**置信度**：✅已确认（两侧行号交叉核对）

---

### 能力二：基金提案 / 科研写作（Proposal-First Writing Pipeline）

#### nature-skills 有什么（方法论密度）

**架构**：三模式（compose/revise/hybrid）状态机 + 四层 QA pipeline + 8 维评分。

**密度计数**（nature-proposal-writer/SKILL.md + README.md + 4 references + templates）：
- **9 条核心原则**：证据先于文字 / 论证先于章节 / 契约先于段落 / 范围先于完备 / 动态专家 / 内容先于语言 / 不自动升级事实 / 删除胜于解释 / 该停就停（SKILL.md:18-29）
- **3 模式分派**：compose（从零）/ revise（已有段落）/ hybrid（草稿+扩写）（SKILL.md:32-38）
- **foundation 五文件**：00_scope / 01_research_canon（硬事实+禁用声明）/ 02_evidence_table（claim→evidence 映射，4 档 status）/ 03_argument_map（科学张力+中心论题+反论）/ 04_section_contracts（每节 purpose/allowed claims/forbidden claims）/ 05_style_guide（SKILL.md:42-59，foundation-files.md）
- **四挡位阈值**：paper 7.0 / proposal 7.0 / internal 5.0 / quick 无（SKILL.md:93-97）
- **8 维 × 4 锚点评分体系**（evaluation-rubric.md）：
  - 8 维：研究问题清晰度 / 科学张力 / 证据匹配 / 逻辑链 / 方法可行性 / 创新性 / 风险边界 / 语言质量
  - 每维 4 锚点（3/5/7/9 分）+ common fix/red flag
  - 阈值：<6.0 重构 / 6-7 内部草稿 / 7-8 可给导师看 / >8 正式打磨（evaluation-rubric.md:92-107）
- **四层 QA pipeline**（SKILL.md:98-118）：
  - Gate 2（内容层）：professor 专家审查 —— 论文→方法论+领域专家；proposal→可行性+创新性专家；综述→覆盖面+批判深度专家
  - Gate 1（语言层）：avoid-ai-writing detect-only（仅英文）
  - Gate 3（格式层）：auto-validation（citation/可复现/编号）
  - Gate 4（阈值层）：分维度打分，<阈值定向回退 ≤3 轮
  - **Gate 2 在 Gate 1 前**（避免改句子后被专家打回）
- **stopping rules（5 条）**：max 3 轮 / 连续两次改进 <0.5 / 关键证据缺失 / 专家冲突不可解 / 达到目标（stopping-rules.md）
- **validation-checklist（6 类 ~25 项）**：引用完整性 / 方法可复现性 / 术语定义 / 逻辑链 / 图表 / 格式 + 中英文差异项
- **evidence_table status 枚举**：evidence-backed / plausible-inference / hypothesis / unsupported（foundation-files.md:22-28）
- **4 类 claim 评估**：well_supported / partially_supported / unsupported / contradicted（与 Leadero ClaimCritique 同枚举）
- **scripts**：build_proposal_docx.py（231 行，.md→.docx 导出）

**方法论密度评分**：极高。8 维锚点评分 + 四层 QA + foundation 五文件 + stopping rules，是完整的科研写作状态机。⚠️ 注：README.md:108 明示"完整 reference（compose/revise/hybrid 模式详解、专家分派等 12 份）未含在公开版本"，公开版仅 4/16 reference。

#### Leadero 有什么（代码工程深度）

**❌ 无对应的提案/基金写作 pipeline。**

grep 验证（src/core/，排除 .d.ts）：
- `grant`：仅 OAuth grant_type（CodexAuth.ts:169/221, CopilotAuth.ts:126）+ entity 类型（funding_agency/grant，IncrementalAnalyzer.ts:40）
- `proposal`：仅工具描述里 "research article" 泛指，无基金提案写作器
- `fund`：仅 entity tracking（funding）
- `section_contract / argument_map / evidence_table / research_canon / foundation_file / stopping_rule / score_rubric`：**0 命中**

**Leadero 的写作相关能力（窄得多）**：
1. **CitationAdvisor.ts（477 行）**：checkCitations（AI 找缺引用）+ suggestCitations（向量检索候选）+ inline citations —— 是 citation 层工具，非写作 pipeline
2. **writing-coach.md soul（92 行）**：通用写作辅导 soul
3. **research-task / research-project preset**：5 相研究 pipeline（exploration→investigation→outline→writing→review），产出是**综述报告**（literature review），非基金提案/研究计划
4. **gap-analysis.ts / citation-trace.ts / literature-scan.ts preset**：文献层面的 gap 分析，非"研究方案 gap"

#### 差距矩阵

| 维度 | nature-proposal-writer | Leadero | 差距性质 |
|---|---|---|---|
| 写作模式 | 3 模式（compose/revise/hybrid） | ❌ 无 | 产品定位不同 |
| foundation 五文件 | scope/canon/evidence_table/argument_map/section_contracts | ❌ 无 | 产品定位不同 |
| 评分体系 | 8 维 × 4 锚点 + 4 挡位阈值 | ❌ 无（paper-quality-scorer 是评"别人的论文"非"自己的草稿"） | 产品定位不同 |
| QA pipeline | 4 层（专家/语言/格式/阈值） | ❌ 无（CrossSoul 是单层 reviewer） | 产品定位不同 |
| 动态专家 | professor 按失败模式召唤 | ❌ 无 | 产品定位不同 |
| stopping rules | 5 条显式 | ❌ 无 | 产品定位不同 |
| evidence_table status | 4 档枚举 | ClaimCritique 4 档（claim 层，非 evidence 层） | 🔀部分确认（枚举同，层级不同） |
| docx 导出 | build_proposal_docx.py | export-citations（CSL 格式化，非 docx 生成） | ❌无对应 |
| citation 检查 | validation-checklist 引用完整性项 | CitationAdvisor.checkCitations（AI） | 🔀部分确认（Leadero 单点工具） |

#### 排除的替代解释

- **这不是 Leadero 的功能缺口，是产品定位差异**：Leadero 是 Zotero 插件（文献管理 + AI 对话 + 综述生成），不是科研写作 IDE。基金提案写作是独立产品域（如 researchwrite 依赖 brainstorm/professor/avoid-ai-writing/docx 四个外部 skill）。
- **evidence 枚举重合是巧合**：ClaimCritique 的 4 档（well/partially/unsupported/contradicted）与 evidence_table status 4 档名称相近但语义不同（claim 评估 vs evidence 强度）。
- **research-task preset 不可替代**：它产出综述，不产出研究方案（research canon/argument map/section contracts）。

#### 结论

**差距性质**：产品定位不同（非缺陷）。Leadero 作为 Zotero 文献管理插件，不承载科研写作 pipeline 是合理的。nature-proposal-writer 的 8 维评分 + 四层 QA + foundation 五文件是该垂直域的深度方法论，迁移到 Leadero 需新增整个写作子系统。

**置信度**：✅已确认（grep 三类关键词 0 命中 + README 明示公开版仅 4/16 reference）

---

### 能力三：文献下载（PDF Download）

#### nature-skills 有什么（方法论密度 + 代码）

**架构**：用户已登录 Chrome 会话复用 + CDP 代理 + Web of Science 发现 + 多路 PDF 获取 + 状态机分类。

**密度计数**（nature-downloader/SKILL.md 525 行 + manifest.yaml + scripts/ + src/）：
- **访问模型原则（4 条顶置）**：先问图书馆资源链接（非校名）→ URL 分类路由 → 复用登录态 → 中文默认 CNKI（SKILL.md:14-23）
- **URL 分类路由表（7 类）**：cas/sso / shibboleth/carsi / ezproxy / webvpn / metaersp 资源门户 / webofscience/sciencedirect / 数据库详情页（SKILL.md:71-78）
- **18 状态分类枚举**（SKILL.md:156-174，status-codes.mjs 冻结实现）：
  - 成功 5 类：downloaded / downloaded_with_si / open_access_downloaded / full_text_html_available / available_not_downloaded
  - 用户交接 5 类：carsi_waiting_user / carsi_resolved_retry_needed / publisher_verification_waiting_user / sciencedirect_robot_check / retry_after_user_verification
  - 不重试 2 类：do_not_auto_retry / url_needs_repair
  - 无权限 4 类：library_no_permission / no_full_text_link / publisher_blocked_waiting_user / no_authorized_pdf_found
  - 失败 5 类：pdf_fetch_failed / pdf_corrupt / pdf_too_short / pdf_too_large / si_fetch_failed / failed_after_retry
- **边界（6 条）**：只用合法机构访问 / 不绕 paywall/CAPTCHA/Cloudflare/2FA / 小批量 / 不收密码 / saved-login 单击确认例外 / 不导出 cookie（SKILL.md:98-106）
- **批量限制**：normal 5-10 / upper 15-20（SKILL.md:146-150）
- **publisher_verification.tsv / carsi_retry.tsv 模板**（examples/）
- **WoS 工作流 10 步**（SKILL.md:259-275）+ ScienceDirect 验证 6 步（SKILL.md:281-297）+ 机构认证交接 10 步（SKILL.md:319-330）+ safe auto-confirm 5 条件（SKILL.md:336-342）
- **PDF 验证清单 6 项**：%PDF 魔数 / 页数 / 标题摘要匹配 / SI 默认不下（SKILL.md:435-442）
- **命名约定 + 项目目录结构**（SKILL.md:450-465）
- **代码**：batch_download.mjs（439 行，topic/title/doi/pdf-url/cnki 五路）+ browser_pdf_downloader.mjs（167 行）+ configure_school.py（127 行）+ extract_pdf_text.py（87 行）+ wizard.py（585 行，5 类 wizard）+ schools.yaml（34 所高校，含 C9）
- **18 出版商 OA/订阅标注**：与 Leadero 同量级

#### Leadero 有什么（代码工程深度）

Leadero 有**独立的 PDF 下载子系统**（src/core/metadata/，~1600 行），是 Leadero 强项（记忆 `pdf-download-extension` 提到 SSO 检测/cookie 注入）。

**PDFFinder.ts（574 行）—— 多源 OA 发现**：
- 源（8+）：Unpaywall / OpenAlex / Semantic Scholar / arXiv / bioRxiv / CORE / EuropePMC / PubMedCentral
- 三阶段并行+串行：Phase 1（OpenAlex+arXiv+bioRxiv 并行无 key）→ Phase 2（CORE+EuropePMC）→ Phase 3（Publisher Direct + cookie 注入）→ Unpaywall → Semantic Scholar → Sci-Hub（末路，多镜像轮转）（PDFFinder.ts:434-572）
- `verifyPdfUrl` 双阶段验证：HEAD（Content-Type）→ GET Range（%PDF- 魔数）（PDFFinder.ts:38-99）
- PDFCache 缓存 + 登录态变更清缓存

**PDFFinderPublishers.ts（220 行）—— 18 出版商路由**：
- 18 出版商 profile（PLOS/Frontiers/MDPI OA_only + Nature/Science/IEEE/Wiley/Elsevier/ACS/RSC/IOP/APS/ACM/AIP subscription_only + Springer/Oxford/PNAS/RoyalSociety mixed）
- OA/订阅/mixed 三档标注 + pdfUrlTemplates（4 占位符：{doi}/{doi_quoted}/{doi_suffix}/{arnumber}）
- IEEE 专用 arnumber 解析（doi.org 重定向提取）（PDFFinderPublishers.ts:165-182）

**PDFFinderInstitutional.ts（492 行）—— 机构登录（核心强项）**：
- 三类登录：webvpn / carsi / ezproxy（PDFFinderInstitutional.ts:3）
- **SP-init CARSI**：按 DOI prefix 查 8 出版商 loginUrl（publisherCarsiConfig.ts，Elsevier/Springer/Wiley/IEEE/T&F/ASCE/Nature/SAGE）
- **buildLoginUrl**：webvpn→`webvpn.{school}.edu.cn` / ezproxy→`{url}` 模板替换 / carsi→出版商 institutional-login 端点（PDFFinderInstitutional.ts:76-94）
- **detectLoginSuccess**（三类型独立 _detect，非全局闸门）：webvpn 看 host+`wengine_vpn_ticket*` cookie；carsi 看 on_publisher && !on_login；ezproxy 看 !libproxy && !login（PDFFinderInstitutional.ts:133-161）—— 注释明确"scansci 团队踩坑后统一用反向 URL 检测"
- **newCookieContext + webProgress.onLocationChange**：Zotero 原生 cookie 隔离容器（PDFFinderInstitutional.ts:248, 330-348）
- **keychain 持久化**：OSKeyStore.encrypt → nsILoginInfo 存储 → 重启 restoreFromKeychain（11 参 nsICookieManager.add，修正过的签名）（PDFFinderInstitutional.ts:376-417, 452-491）
- 用户关窗检测（wmListener.onCloseWindow）+ 超时 + finally cleanup（PDFFinderInstitutional.ts:296-352）

**TDM 客户端**：ElsevierTDMClient / WileyTDMClient（出版商官方 API）

**工具定义（write.ts）**：
- `download-and-attach-pdf`：支持 itemId/collectionId/itemIds 三模式 + force + batchMode（sequential/smart/parallel）+ concurrency + includeSciHub
- `download-pdf-from-url`：直接 URL 下载

#### 差距矩阵

| 维度 | nature-downloader | Leadero | 差距性质 |
|---|---|---|---|
| OA 源数量 | 4（PMC/arXiv/publisher OA/DOI landing） | 8+（Unpaywall/OpenAlex/S2/arXiv/bioRxiv/CORE/EuropePMC/PMC） | ✅ Leadero 更多（代码层） |
| 出版商路由表 | 18 OA/订阅标注 | 18 profile + pdfUrlTemplates + arnumber 解析 | ✅ 平齐（Leadero 有 URL 构造） |
| 机构登录类型 | 7 类 URL 分类（cas/carsi/ezproxy/webvpn/portal...） | 3 类（webvpn/carsi/ezproxy）+ 8 出版商 CARSI SP-init | 🔀部分确认（Leadero 类型少但 CARSI 更深） |
| CARSI 实现 | URL 分类 + 用户 Chrome 会话复用（CDP） | SP-init 出版商表 + newCookieContext + webProgress + detectLoginSuccess | ✅ Leadero 代码层更优（自动化更深） |
| EZProxy 实现 | `{url}` 模板替换 + 用户登录 | 同（PDFFinderInstitutional.ts:80-84） | ✅ 平齐 |
| cookie 持久化 | 禁止导出 cookie（用浏览器原生会话） | OSKeyStore.encrypt + nsILoginInfo + 重启续登 | ⚠️ 方向不同（nature 不持久化，Leadero 加密持久化） |
| 状态分类 | 18 类（success/user-handoff/do-not-retry/no-access/failure） | 无显式状态枚举（verifyPdfUrl 返回 bool + source 字符串） | **方法论缺失**（Leadero 无状态机） |
| 批量限制 | normal 5-10 / upper 15-20 显式 | concurrency 参数（默认 2）+ batchMode | 🔀部分确认（机制不同） |
| WoS 发现工作流 | 10 步 + shadow DOM 穿透 + 虚拟列表滚动 | ❌ 无 WoS 集成 | **方法论缺失**（发现层） |
| CNKI 中文文献 | 默认 CNKI 路由 + CAJ/PDF 区分 + cnki.mjs（8208 字节） | ❌ 无 CNKI | **方法论缺失**（中文域） |
| ScienceDirect 反爬 | sciencedirect_robot_check 状态 + 单篇处理 + 6 步策略 | ❌ 无显式反爬处理 | **方法论缺失**（运营层） |
| SI（补充材料） | 默认不下 + si_status 标记 + ACS fallback URL 模式 | ❌ 无 SI 处理 | **方法论缺失** |
| publisher_verification.tsv | 模板 + 6 个 next_action | ❌ 无审计 trail | 🔀部分确认（Leadero 无批量 trail） |
| PDF 验证 | %PDF 魔数 + 页数 + 标题匹配 | verifyPdfUrl 双阶段（HEAD + GET Range 魔数） | ✅ Leadero 代码层更优（双阶段） |
| 安全边界 | 6 条显式（不绕 paywall/不收密码/不导 cookie） | 隐式（cookie context 隔离 + keychain 加密） | 🔀部分确认（机制不同） |
| 学校预设 | 34 所（schools.yaml，含 C9） | ❌ 无预设（需用户手配 school/idp/url） | **方法论缺失**（开箱即用度） |

#### 排除的替代解释

- **Leadero 不是"少做了下载"**：Leadero 的 OA 发现源（8+）和 PDF URL 验证（双阶段）反而比 nature 更多更深。差距在**发现层（WoS/CNKI）+ 运营层（反爬/状态机/批量 trail）+ 开箱预设**。
- **状态分类差距真实且重要**：nature 的 18 状态机（尤其 carsi_waiting_user / publisher_verification_waiting_user / library_no_permission 区分"用户交接"vs"无权限"vs"失败"）是可观测运维的核心；Leadero 的 bool+source 无法区分这些，用户无法知道"为什么没下到"。
- **WoS/CNKI 缺失是架构差异**：nature 依赖外部 CDP 代理 + 用户 Chrome 会话（浏览器自动化范式）；Leadero 走 Zotero HTTP 原生（无浏览器），因此无法做 WoS shadow DOM 穿透和 CNKI CAJ 处理。这是**宿主环境差异**，非纯方法论缺失。
- **cookie 持久化方向相反**：nature 明令"不导出 cookie"（安全保守，依赖浏览器会话）；Leadero 加密持久化到 keychain（便利优先，重启续登）。两者哲学不同，非差距。

#### 结论

**差距性质**：Leadero 代码层更优（OA 源数 + PDF 验证 + CARSI SP-init 自动化 + cookie context 隔离）+ nature 方法论更密（18 状态机 + WoS/CNKI 发现层 + 反爬运营层 + 34 校预设）。**互补关系，非单方领先**。核心张力在于：nature 是浏览器自动化范式（CDP + 用户会话），Leadero 是 HTTP 原生范式（Zotero.HTTP + cookie context），各有不可跨越的宿主约束。

**置信度**：✅已确认（双侧核心文件全读 + 行号核对）

---

## 该组总差距矩阵

| 能力 | nature 方法论密度 | Leadero 代码深度 | 净差距性质 | 置信度 |
|---|---|---|---|---|
| 审稿模拟 | 高（7 学科门 + 5 轴 + 3 reviewer 契约 + 红线） | 中（peer-reviewer soul + CrossSoul + CorrectionLoop + 打分否决） | 方法论缺失（学科特化/多 reviewer）+ Leadero 代码层更优（解析/闭环/打分） | ✅已确认 |
| 基金提案 | 极高（8 维评分 + 四层 QA + foundation 五文件 + stopping rules） | ❌ 无对应 | **产品定位不同（非缺陷）** | ✅已确认 |
| 文献下载 | 高（18 状态机 + WoS/CNKI 发现 + 反爬运营 + 34 校预设） | 高（8+ OA 源 + 双阶段验证 + CARSI SP-init + keychain 持久化） | **互补**：Leadero 代码层更优，nature 方法层更密（发现/运营/状态机） | ✅已确认 |

---

## 归因（三问 + 产品定位说明）

### 三问归因

1. **方法论缺失**（nature 有显式规则/枚举/契约，Leadero 无）：
   - 审稿：7 学科 stress-test 门、3 reviewer 加权契约、reviewer/editor 边界
   - 下载：18 状态分类机、WoS 10 步工作流、ScienceDirect 反爬 6 步、SI 处理、批量审计 trail

2. **规则密度低**（Leadero 有类似机制但规则少）：
   - 审稿：Leadero 4 维 vs nature 5 轴（缺 interdisciplinary readership）
   - 下载：Leadero 3 登录类型 vs nature 7 类 URL 分类（但 Leadero CARSI 更深）

3. **检查层面不同 / Leadero 代码层更优**：
   - 审稿：Leadero 三层降级解析 + RevisionPlan 闭环 + paper-quality-scorer 6 因子否决（nature 纯 prompt 无代码）
   - 下载：Leadero verifyPdfUrl 双阶段（HEAD+GET 魔数）+ newCookieContext 隔离 + OSKeyStore 加密（nature 单点验证 + 不持久化）

### 产品定位说明（非缺陷）

- **基金提案写作**：Leadero 是 Zotero 文献管理插件，不承载科研写作 IDE 是合理边界。nature-proposal-writer 依赖 4 个外部 skill（brainstorm/professor/avoid-ai-writing/docx），是独立写作产品域。迁移需新增整个写作子系统（foundation 文件 + 评分 + QA pipeline），与 Leadero 核心定位（文献管理 + 综述）正交。
- **审稿模拟**：Leadero 的审稿是 pipeline 自检（research-task review phase），非独立"给外部论文模拟审稿"产品。peer-reviewer soul + CrossSoulValidator 是**研究综述生成后的质量门**，与 nature-reviewer 的**独立审稿产品**是不同用例。
- **下载宿主差异**：nature 走浏览器自动化（CDP + 用户 Chrome），Leadero 走 Zotero HTTP 原生。WoS shadow DOM 穿透、CNKI CAJ、ScienceDirect 反爬等需要浏览器执行环境的能力，Leadero 架构上不易补齐（非纯方法论问题）。

---

## 置信度声明

| 能力 | 置信度 | 依据强度 |
|---|---|---|
| 审稿模拟 | ✅已确认 | 双侧核心文件全读（SKILL.md + 8 references vs soul + validation/5 文件 + preset），行号交叉核对 |
| 基金提案 | ✅已确认 | grep 三类关键词（grant/proposal/fund + section_contract/argument_map 等）0 命中 + README 明示公开版仅 4/16 reference |
| 文献下载 | ✅已确认 | 双侧 ~1600 行代码 + 525 行 SKILL 全读，18 状态 vs bool、8+ 源 vs 4 源、18 出版商 vs 18 出版商均逐项核对 |

**未覆盖项**（诚实标注）：
- nature-reviewer 的 `editorial criteria and processes.md`（4436 字节）未细读，作引用源处理 —— 不影响结论（它是 Nature 官方编辑准则原文，nature skill 据此派生 5 轴）
- nature-proposal-writer 的 12 份未公开 reference（compose/revise/hybrid/专家分派等）—— README 明示未含在公开版，本审计基于公开 4 份 reference 的密度，实际密度应更高
- Leadero 的 CrossrefClient/ElsevierTDMClient/WileyTDMClient 未逐行读（仅 grep 确认存在）—— 不影响"Leadero OA 源更多"的结论
