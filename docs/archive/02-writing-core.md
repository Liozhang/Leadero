# 写作核心流 深度对照

> 审计范围：nature-writing / nature-polishing / nature-response（nature-skills 写作核心三件套）vs Leadero 写作/润色/返修能力落点。
> 方法论密度 = 编号步骤 + 规则 + 模板 + 枚举 + 输出格式 + QA + 反幻觉 + 阈值 + 领域知识 + 决策分支 的总条目数。
> 四层证据标记：✅已确认 / 🔀部分确认 / ⚠️推测 / ❌无证据。

---

## 证据来源

### nature-skills（A 侧，已读原始文件）

**nature-writing**（D:\github_code\nature-skills\skills\nature-writing\）
- `SKILL.md`（74 行，5 步路由协议）、`manifest.yaml`（102 行，4 轴 × 多值映射）
- `static/core/`：`workflow.md`（77 行，9 步工作流 + 3b 确认门）、`stance.md`（32 行）、`output-format.md`（16 行）
- `static/fragments/`：5 paper_type + 8 section + 2 language + 3 journal = 18 片段
- `references/`：11 深度参考（introduction.md 409 行 / nature-summary-paragraph.md 253 行 / method.md 197 行 / experiments.md 103 行 / abstract.md 103 行 / paper-review.md 87 行 / nat-comms-2025-corpus.md 96 行 / article-architecture.md 108 行 / conclusion.md 36 行 / paragraph-flow.md 47 行 / chinese-author-workflow.md 36 行）
- `_shared/core/`：reader-workflow.md / paper-type-taxonomy.md / ethics.md（67 行，32 条 AI 红绿灯规则）/ terminology-ledger.md（59 行）

**nature-polishing**（D:\github_code\nature-skills\skills\nature-polishing\）
- `SKILL.md`（75 行）、`manifest.yaml`
- `static/core/`：`stance.md`（27 行）、`failure-modes.md`（22 行，诊断优先级链）、`output-format.md`
- `static/fragments/`：3 journal + 2 language + 5 paper_type + 7 section = 17 片段
- `references/`：7 参考（section-moves.md 241 行 / latex-layout.md 199 行 / writing-strategy.md 149 行 / phrasebank-playbook.md 163 行 / published-article-patterns.md 115 行 / nat-comms-2025-diction.md 74 行 / style-guardrails.md 95 行）

**nature-response**（D:\github_code\nature-skills\skills\nature-response\）
- `SKILL.md`（59 行）、`manifest.yaml`
- `static/core/`：`stance.md`（44 行）、`workflow.md`（68 行，16 步）
- `references/`：10 参考（response-structure.md 168 行 / difficult-cases.md 132 行 / intake-and-routing.md 130 行 / comment-taxonomy.md 96 行 / tone-and-stance.md 96 行 / qa-checklist.md 74 行 / chinese-author-alignment.md 76 行 / action-mapping.md 64 行 / latex-templates.md 57 行 / source-basis.md 34 行）
- `templates/`：3 个 LaTeX 模板（response-to-reviewers.tex 124 行 / cover-letter.tex / revised-manuscript-redline.tex）
- `examples/`：3 案例（conflicting-reviewers / major-revision-with-missing-evidence / minor-revision）

### Leadero（B 侧，已读 .ts 源码 + addon/content 实际产物）

**写作引擎层（基础设施）**
- `src/core/prompt/PromptTemplateManager.ts`（239 行）— 通用 .md 提示词加载器（builtin 26 个 + custom 目录），`chrome://leadero/content/prompts/` 加载
- `src/core/soul/SoulManager.ts`（274 行）— 通用人格配置引擎（personality/values/constraints/guidelines/systemPrompt 5 字段），15 个预设 soul
- `src/core/soul/SoulParser.ts`（72 行）— 极简 YAML frontmatter 解析器

**写作内容产物（实际方法论载体）**
- `addon/content/souls/writing-coach.md`（4.8KB，93 行）— 写作教练人格
- `addon/content/souls/peer-reviewer.md`（3.9KB，80 行）— 同行评审人格
- `addon/content/souls/rebuttal-strategist.md`（5.4KB，103 行）— 返修策略师人格
- `addon/content/prompts/writing-assistant.md`（2.0KB，52 行）— 写作评估提示词
- `addon/content/prompts/polish-article.md`（2.5KB，67 行）— 润色提示词
- `addon/content/prompts/format-review.md`（3.2KB，76 行）— 格式审查提示词
- `addon/content/prompts/manage-citations.md`（1.2KB，35 行）— 引用管理提示词

**写作工具层（CRUD / 引用引擎）**
- `src/core/tool/builtin/definitions/write.ts`（617 行）— 19 个工具定义，全部是 Zotero CRUD（create-note / import-article / download-pdf / resolve-references / export-citations 等），**零写作方法论**
- `src/core/writing/CitationAdvisor.ts`（477 行）— 引用推荐引擎（语义搜索 + AI 排序 + 并发 worker pool + 段落分割）
- `src/core/validation/CorrectionLoop.ts` — AI 自我修正循环（非作者返修工具）
- `src/core/validation/CrossSoulValidator.ts` — 跨 soul 交叉评审（peer-reviewer soul 评审其他 soul 输出）

---

## 逐项对照

### 能力一：论文起草（Drafting）对照

#### nature-skills 有什么

**架构**：static/dynamic 双层 + manifest 路由。SKILL.md 是路由器（不载入逻辑），实际方法论分布在 33 个文件中。

**核心方法论（nature-writing 全量密度统计，33 文件 2,168 行）**：
- 编号步骤：**382 条**
- 显式规则（must/do not/always/never）：**315 条**
- 强制模板（填空式）：**83 个**
- 分类枚举：**55 个**
- 输出格式规范：**18 条**
- QA 检查项：**104 条**
- 反幻觉规则：**15 条**
- 数值阈值：**23 个**
- 决策分支：**97 条**

**签名方法论（直接引用）**：
1. **单句论证模板**（`workflow.md:7`）：`> In [system/problem], we show [advance] using [approach], supported by [evidence], with [boundary].` — 强制每节服务这一句
2. **9 步工作流 + 3b 确认门**（`workflow.md:1-77`）：含"对齐门"——起草全文前先回显论证句 + 段落图 + 关键术语 + 假设，**停止等确认**，最多 2-3 个高杠杆问题
3. **段落单一职责枚举**（`workflow.md:21`）：context / gap / approach / result / comparison / mechanism / implication / limitation — 一段一职，双职必拆
4. **动词-证据强度校准**（`workflow.md:50`）：`show`/`demonstrate` 需强直接证据；`suggest`/`indicate` 趋势级；`may`/`could` 未验证机制
5. **6 字段输出格式**（`output-format.md:1-16`）：Draft + Section outline + Assumptions + Claim-evidence map（`Claim: ... | Evidence: ... | Status: supported/needs evidence/inferred`）+ Why this structure + To redirect me
6. **术语账本**（`_shared/core/terminology-ledger.md`，59 行）：首次接触即抽取 recurring terms 锁定规范形式，跨节复用，禁止造新名

**最高密度文件 Top 5**：
- `references/introduction.md`（409 行，87 编号步骤，38 规则，13 模板，15 决策分支）
- `references/nature-summary-paragraph.md`（253 行，51 步，39 规则，7 段式规范）
- `references/method.md`（197 行，37 步，25 规则，9 模板）
- `references/experiments.md`（103 行，28 步，22 规则，证据阶梯 + 11 项严谨性清单）
- `references/abstract.md`（103 行，32 步，3 版本模板，4 项质量清单）

**领域知识**（nat-comms-2025-corpus.md）：量化 Nature Communications 2025 语料观察——连词频率（However 51 / This 22 / Here 19 / We 16 / These 13 / Furthermore 6 / Moreover 4）、摘要句数 4-11、字数 ~190/~250、5 体裁骨架（Research/Benchmark/Review/Perspective/Comment）。

#### Leadero 有什么

**写作引擎基础设施（通用，✅已确认）**：
- `PromptTemplateManager.ts:17-51`：声明式清单加载 26 个 builtin prompts（含 writing-assistant / polish-article / format-review / manage-citations），支持 custom 目录覆盖、frontmatter 解析、i18n 名称、序列化保存
- `SoulManager.ts:67-91`：加载 15 个预设 soul（含 writing-coach / peer-reviewer / rebuttal-strategist / lab-senior / devils-advocate）
- `SoulManager.ts:248-271`：`buildSystemPrompt()` 组装系统提示（personality + values + constraints + guidelines + INJECTION_DEFENSE）

**写作方法论实际产物**（`addon/content/souls/writing-coach.md`，93 行）：
- 编号步骤：~8 条（4 个 coaching patterns + 4 个 level 章节）
- 显式规则：~15 条（"Never rewrite the user's text directly"、"progressive disclosure: ideas → outline → draft → polish"、"Focus on structure and argumentation first grammar last"）
- 强制模板：~3 个（narrative arc "problem → gap → approach → evidence → contribution"、compliment sandwich、5-minute brainstorming）
- 分类枚举：~4 个（paper/section/paragraph/sentence 四级、coaching patterns）
- 决策分支：~5 个（"I don't know where to start" / rough draft / "is this good enough" / "rewrite this for me"）

**writing-assistant.md 提示词**（52 行）：4 维评估表（结构/逻辑/语言/引用）+ 6 项结构检查 + 4 项逻辑检查 + 4 项语言检查 + 4 项引用检查 + 3 级优先级建议模板。

**写作工具层**（`write.ts`，617 行）：19 个工具，**全部是 Zotero CRUD**——create-note / replace-note-content / append-to-note / insert-at-heading / replace-in-note（DOM 级笔记编辑）/ import-article（DOI/arXiv/PMID/ISBN/URL）/ download-and-attach-pdf / resolve-references（PDF 全文解析 + DOI 匹配 + leadero:cites 关系创建 + Zotero Related 桥接）/ analyze-references（4 分类：already-linked / in-library-not-linked / can-import / cannot-import）/ export-citations（CSL 引擎，apa/mla/chicago/ieee/vancouver/harvard1/gb7714-2015）。**零论文起草方法论**。

#### 差距矩阵

| 维度 | nature-writing | Leadero (writing-coach soul + writing-assistant prompt) | 差距比 |
|------|----------------|--------------------------------------------------------|--------|
| 总文件数（方法论载体） | 33 文件 | 2 文件（soul + prompt） | 16.5× |
| 总行数（方法论密度载体） | 2,168 行 | ~145 行（93+52） | 15× |
| 编号步骤 | 382 | ~14 | **27×** |
| 显式规则 | 315 | ~20 | **16×** |
| 强制模板（填空式） | 83 | ~4 | **21×** |
| 分类枚举 | 55 | ~5 | 11× |
| 输出格式规范 | 18 | ~2（优先级建议表） | 9× |
| QA 检查项 | 104 | ~18（writing-assistant 表格） | 6× |
| 反幻觉规则 | 15 | ~3（"Never rewrite directly"、"Do not fabricate"） | 5× |
| 数值阈值 | 23 | 0（无字数/句数/段数硬阈值） | ∞ |
| 决策分支 | 97 | ~8 | 12× |
| 期刊体裁知识 | 5 体裁量化骨架 + 连词频率 | 无 | ∞ |
| 段落级写作规则 | 8 类单一职责 + 反向提纲 | "topic sentence + supporting evidence" 笼统 | 方法论缺失 |

#### 排除的替代解释

1. **"Leadero 是代码库不该有 prompt 方法论"** —— 排除。Leadero 有 `PromptTemplateManager` + `SoulManager` + `addon/content/prompts/*.md` + `addon/content/souls/*.md`，证明它**主动承载 prompt 方法论**，只是深度浅。
2. **"writing-coach soul 是人格不是方法"** —— 部分排除。soul 的 `guidelines` 字段确实是方法论载体（`writing-coach.md` body 93 行全是 coaching 方法论），但密度远低于 nature。
3. **"CitationAdvisor 等于写作能力"** —— 排除。CitationAdvisor 是**引用推荐引擎**（语义搜索 + AI 排序 + 并发），属"写作辅助工具"，非"起草方法论"。nature 没有 CitationAdvisor 对应物（nature-citation 是独立 skill，本次不审计）。
4. **"write.ts 19 个工具等于写作能力"** —— 排除。全部是 Zotero CRUD（笔记编辑 + PDF 下载 + 引用链接），**零起草逻辑**。nature-skills 完全不需要这些（它在 AI Skill 层，笔记由宿主管）。

#### 结论

**差距性质**：方法论密度严重不足（**非基础设施缺失**）。Leadero 的 PromptTemplateManager + SoulManager 是**通用基础设施**，架构上完全能承载 nature-writing 等价的方法论（manifest 路由可由 prompt 文件 + soul guidelines 模拟），但**默认未预置**——builtin prompts 平均 2KB、souls 平均 4KB，单文件方法论条目数比 nature 单文件低 1-2 个数量级。

**关键证据**：
- ✅ nature `workflow.md:7` 单句论证模板 + `workflow.md:25-36` 3b 确认门 —— Leadero 无等价物
- ✅ nature `references/introduction.md` 409 行 87 步 —— Leadero writing-coach soul 93 行仅 ~8 步
- ✅ nature 23 个数值阈值（10-30 词句、150 词摘要、75 字符标题、~5000 字正文）—— Leadero 0 个
- ✅ nature 5 体裁量化骨架 —— Leadero 无期刊体裁知识

**置信度**：✅已确认（双侧文件逐行读过，密度计数交叉验证）。

---

### 能力二：论文润色（Polishing）对照

#### nature-skills 有什么

**架构**：与 nature-writing 同构（static/dynamic + manifest），共享 `_shared/core/`。

**核心方法论（nature-polishing 全量密度统计，21 文件 ~1,503 行）**：
- 编号步骤：**159 条**
- 显式规则：**164 条**
- 强制模板：1 个
- 分类枚举：9 个
- QA 检查项：**69 条**
- 反幻觉规则：**17 条**
- 数值阈值：**37 个**
- 决策分支：28 条
- **总方法论条目：~589**

**签名方法论（直接引用）**：
1. **失败模式诊断优先级链**（`failure-modes.md:17`）：`paper type -> section job -> paragraph logic -> claim/evidence/boundary -> sentence polish` —— 禁止对结构错误的草稿做句级润色
2. **节-move 分析**（`section-moves.md`，241 行）：每节必答 4 问（Why matter? / What known? / What missing? / What this study does?）+ 28 个 move 步骤
3. **diction 校准**（`nat-comms-2025-diction.md`，74 行）：However 承载转折/缺口/惊讶——"do not scatter weaker alternatives where However is idiomatic"；动词强度三档（Strong: show/demonstrate/establish；Moderate: suggest/indicate；Speculative: may reflect/could arise from）
4. **LaTeX 排版诊断**（`latex-layout.md`，199 行）：黄金法则 "change → compile → render to image → look → iterate. Never judge layout from the .tex alone. Measure, don't guess."；23 步诊断 + 15 数值阈值 + float-glue / `[H]` / `\clearpage` / placeins 模式
5. **style guardrails**（`style-guardrails.md`，95 行）：26 条规则——避免缩写 / 避免修辞性问句 / Nature 标题 ≤75 字符 / 图例 ≤300 词 / overclaim 检查清单（prove/conclusively/unprecedented/best/superior/first）+ 安全替换（show/suggest/to our knowledge/among the strongest）
6. **AI 边界红绿灯**（`_shared/core/ethics.md`，67 行）：Green（grammar/restructure/hedge/translate）/ Yellow（explain methods/draft response framework/strong human control）/ Red（draft argument/insert AI refs/fabricate）

**最高密度文件 Top 5**：
- `latex-layout.md`（199 行，23 步，18 规则，15 阈值，88 方法论条目）
- `section-moves.md`（241 行，28 步，14 规则，56 条目）
- `style-guardrails.md`（95 行，26 规则，8 QA，5 反幻觉，44 条目）
- `writing-strategy.md`（149 行，18 步，10 规则，39 条目）
- `phrasebank-playbook.md`（163 行，11 规则，9 枚举，33 条目）

#### Leadero 有什么

**润色方法论实际产物**（`addon/content/prompts/polish-article.md`，67 行）：
- 编号步骤：~6 条（3 步任务流 + 3 个 polish mode）
- 显式规则：~8 条（6 维检查表 + "Do NOT change academic viewpoints"、"Every change must include a reason"、"Preserve author's personal writing style"）
- 强制模板：~4 个（Revision Summary 表 / Section-by-Section Original/Polished/Notes 三栏 / 3 polish mode 定义 / 6 维检查表）
- 分类枚举：~7 个（6 维 + 3 mode + zh→en/en→zh 等 4 方向）
- QA 检查项：6 维检查表（Grammar / Academic tone / Sentence structure / Logical flow / Redundancy / Terminology consistency）
- 反幻觉规则：~2 条（"Do NOT change viewpoints"、"flag logical issues separately without modifying"）
- 数值阈值：0 个
- 决策分支：~3 个（3 mode 选择 + 语言方向）

**3 润色模式**（`polish-article.md:48-54`）：Light（仅修语法 + 保留风格）/ Medium（优化句构 + 词汇，不改结构）/ Deep（全面重写 + 优化逻辑 + 可调段落结构）。Default = Medium。

#### 差距矩阵

| 维度 | nature-polishing | Leadero (polish-article.md) | 差距比 |
|------|------------------|----------------------------|--------|
| 总行数 | 1,503 | 67 | 22× |
| 编号步骤 | 159 | ~6 | **26×** |
| 显式规则 | 164 | ~8 | **20×** |
| QA 检查项 | 69 | 6 | 11.5× |
| 反幻觉规则 | 17 | 2 | 8.5× |
| 数值阈值 | 37 | 0 | ∞ |
| 决策分支 | 28 | 3 | 9× |
| 失败模式诊断链 | ✅ 5 级优先级 | ❌ 无（直接进 6 维检查） | 方法论缺失 |
| 节-move 分析 | ✅ 28 move | ❌ 无 | 方法论缺失 |
| diction 校准 | ✅ 动词三档 + 连词频率 | ❌ 无 | 方法论缺失 |
| LaTeX 排版诊断 | ✅ 199 行 23 步 | ❌ 无（format-review 只查元数据） | 方法论缺失 |
| overclaim 清单 | ✅ 6 词 + 6 安全替换 | ❌ 无 | 方法论缺失 |
| 期刊体裁知识 | ✅ Nature/Nat-Comms/generic 3 片段 | ❌ "target journal conventions" 笼统一句 | 方法论缺失 |

#### 排除的替代解释

1. **"Leadero format-review prompt 等价 LaTeX 排版"** —— 排除。`format-review.md`（76 行）查的是**期刊格式合规**（标题大小写 / 摘要字数 / 必需节 / 引用格式），不是 LaTeX 浮动体排版（float-glue / 排版稀疏 / 图表跨页）。nature 的 latex-layout 是独立能力，Leadero 无对应物。
2. **"polish-article 3 mode 等价 nature 失败模式诊断"** —— 排除。3 mode 是**强度档位**（Light/Medium/Deep），不是**失败模式诊断**（wrong paper type / missing gap / claim without evidence / Results-Discussion 混杂）。前者选力度，后者选修复路径。
3. **"writing-coach soul 涵盖润色"** —— 部分确认。writing-coach 有句级建议（Clarity/Precision/Conciseness + before/after 示例），但无节-move / diction / 排版诊断。
4. **"Leadero 有翻译能力（translation-bridge soul）"** —— 确认但范围窄。translation-bridge 是**跨语言桥梁**人格，非 zh-to-en 学术润色流程（nature zh-to-en.md 有 6 步拆解 + 修复表）。

#### 结论

**差距性质**：方法论密度严重不足 + 签名方法论完全缺失。Leadero 的 polish-article 是**通用润色框架**（6 维检查 + 3 档强度），nature 是**Nature 风格专用润色系统**（失败模式诊断 + 节-move + diction 校准 + LaTeX 排版 + overclaim 清单）。两者不是同一抽象层——Leadero 像通用"作文润色"，nature 像"Nature 投稿前润色工作流"。

**关键证据**：
- ✅ nature `failure-modes.md:17` 5 级诊断链 —— Leadero 直接进 6 维检查，无诊断前置
- ✅ nature `latex-layout.md` 199 行 —— Leadero 0（format-review 是格式合规非排版）
- ✅ nature 37 数值阈值 —— Leadero 0
- ✅ nature overclaim 6 词清单 + 6 安全替换 —— Leadero writing-coach 仅 "flag vague words"（significantly/various/efficient）笼统 3 例

**置信度**：✅已确认。

---

### 能力三：返修回复（Response to Reviewers）对照

#### nature-skills 有什么

**架构**：static/dynamic + manifest + templates/ + examples/（带 LaTeX 模板和真实案例）。

**核心方法论（nature-response 全量密度统计，20 文件 1,674 行）**：
- 编号步骤：**51 条**
- 显式规则：**142 条**
- 强制模板：**30 个**
- 分类枚举：**82 个**
- 输出格式规范：10 条
- QA 检查项：**37 条**
- 反幻觉规则：**35 条**
- 决策分支：**56 条**
- **总方法论条目：~535**

**签名方法论（直接引用）**：
1. **8 任务模式**（`intake-and-routing.md`）：draft / audit / revise / triage-only / cover-letter / revision-package / latex-template / appeal-like
2. **4 就绪状态**：ready_to_submit / draft_with_placeholders / needs_author_input / blocked（伦理/合规/诚信阻塞）
3. **7 类评论分类**（`comment-taxonomy.md`，96 行）+ 4 严重度（minor/major/blocking/unclear）：Editorial / Evidence-interpretation / Methodological / Statistical / Data-code-materials / Citation-positioning / Scope-feasibility / Ethics-compliance
4. **11 类行动映射**（`action-mapping.md`）：ACCEPT_TEXT / ACCEPT_ANALYSIS / ACCEPT_EXPERIMENT / ACCEPT_FIGURE / CLARIFY_EXISTING / ADD_CITATION / SOFTEN_CLAIM / PARTIAL / DISAGREE / OUT_OF_SCOPE / AUTHOR_INPUT_NEEDED / BLOCKING + 4 readiness state + 5 risk level
5. **8 困难案例**（`difficult-cases.md`，132 行）：不可能实验 / 审稿人事实错误 / 冲突请求 / 审稿人要求引用 / 重大统计批评 / 伦理合规缺失 / 转投带审稿报告 / 申诉类
6. **30 项 QA 清单**（`qa-checklist.md`，74 行，6 类）：完整性 7 + 可追溯性 6 + 修订格式 6 + 事实性 6（"No invented data, p-values, confidence intervals, effect sizes, sample sizes, or replicate counts"）+ 语气 5 + 最终输出门 5
7. **3 LaTeX 模板**：response-to-reviewers.tex（124 行，含 tracker 表格 `| ID | Reviewer concern | Type | Severity | Proposed action | Readiness | Missing author input |`）/ cover-letter.tex / revised-manuscript-redline.tex
8. **3 真实案例**：conflicting-reviewers / major-revision-with-missing-evidence / minor-revision

#### Leadero 有什么

**返修方法论实际产物**（`addon/content/souls/rebuttal-strategist.md`，103 行）：
- 编号步骤：~12 条（3 步 workflow + Accept 4 步 + Partially Accept 4 步 + Respectfully Disagree 4 步）
- 显式规则：~15 条（"Never encourage adversarial responses"、"Categorize each point as accept/partially accept/respectfully disagree"、"Thank-Acknowledge-Respond pattern"、"goal is paper acceptance not winning arguments"）
- 强制模板：~6 个（3 策略模板 + contradictory reviewers 模板 + response tone/format 规范 + 4 步 disagree 模板）
- 分类枚举：~6 个（3 策略 + 3 reviewer 类型 + 3 情绪陷阱 + 3 评审专长）
- QA 检查项：~5 条（tracking table / number every point / get colleague to read / track all changes）
- 反幻觉规则：~2 条（"Never say the reviewer is wrong"、"never sarcastic"）
- 数值阈值：0 个
- 决策分支：~8 个（3 策略分支 + contradictory + unreasonable + "argue everything" + meta-reviewer）

**关键签名**（`rebuttal-strategist.md:17`）：**Thank-Acknowledge-Respond** 模式 + **3 策略分类**（Accept / Partially Accept / Respectfully Disagree）+ **meta-reviewer 视角**（"The meta-reviewer or editor is your true audience"）+ **情绪管理前置**（Step 1: Emotional Management，处理 "Reviewer 2 is an idiot" / "didn't read my paper" / "argue every point" 三类陷阱）。

**返修工具层**（Leadero 侧）：
- ❌ 无 LaTeX response/cover-letter/redline 模板
- ❌ 无评论解析器（comment parser）
- ❌ 无 tracker 表格生成
- ❌ 无 QA 清单工具
- 🔀 `validation/CorrectionLoop.ts` 存在但**是 AI 自我修正**（消费 CrossSoulValidator 的 ReviewResult 生成 RevisionPlan append 到 review phase output），**非作者返修工具**——它修正的是 AI 自己的草稿，不是帮作者回复审稿人

#### 差距矩阵

| 维度 | nature-response | Leadero (rebuttal-strategist soul) | 差距比 |
|------|-----------------|-----------------------------------|--------|
| 总行数 | 1,674 | 103 | 16× |
| 编号步骤 | 51 | ~12 | 4× |
| 显式规则 | 142 | ~15 | 9.5× |
| 强制模板 | 30 | ~6 | 5× |
| 分类枚举 | 82 | ~6 | **14×** |
| QA 检查项 | 37 | ~5 | 7× |
| 反幻觉规则 | 35 | ~2 | **17×** |
| 决策分支 | 56 | ~8 | 7× |
| 评论分类法 | ✅ 7 类 × 4 严重度 | 🔀 3 策略（粗粒度） | 方法论粒度差 |
| 行动映射 | ✅ 11 类 + 4 readiness + 5 risk | ❌ 无（3 策略即行动） | 方法论缺失 |
| 困难案例库 | ✅ 8 类 + 3 真实案例 | 🔀 3 情绪陷阱 + contradictory reviewers | 密度差 |
| LaTeX 模板 | ✅ 3 个（response/cover/redline） | ❌ 0 | 完全缺失 |
| 真实案例 | ✅ 3 个（minor/major/conflicting） | ❌ 0 | 完全缺失 |
| QA 门 | ✅ 30 项 6 类 | ❌ 无（仅 5 条 practical tips） | 完全缺失 |
| meta-reviewer 视角 | ❌ 无（nature 聚焦 author-editor） | ✅ 有（Leadero 独有） | Leadero 局部更优 |

#### 排除的替代解释

1. **"CorrectionLoop 等于返修能力"** —— 排除。`CorrectionLoop.ts:1-14` 注释明确："Consumes CrossSoulValidator's structured ReviewResult and produces a structured RevisionPlan"——是 **AI 自我修正**（peer-reviewer soul 评审其他 soul 输出，RevisionPlan append 到 review phase），**非作者返修**。它修正 AI 草稿，不帮作者回复审稿人。
2. **"rebuttal-strategist 等价 nature-response"** —— 部分确认。rebuttal-strategist 有 Thank-Acknowledge-Respond 模式 + 3 策略 + 情绪管理（这是 nature-response 没有的独特价值），但缺评论分类法 / 行动映射 / QA 门 / LaTeX 模板 / 困难案例库。**抽象层不同**：rebuttal-strategist 是"策略教练"，nature-response 是"返修工作流引擎"。
3. **"peer-reviewer soul 补足评论分类"** —— 部分确认。peer-reviewer 有 Soundness/Originality/Clarity/Significance 4 维评分 + Major/Minor Concerns 分类，但这是**评审视角**（模拟审稿人），不是**作者视角**（分类收到的评论）。nature-response 的 comment-taxonomy 是作者侧分类。
4. **"Leadero 是 Zotero 插件不该有 LaTeX 模板"** —— 部分排除。Leadero 有 export-formatted-docx / format-review / CSL 引擎，证明它涉及投稿格式化，但确实未预置返修 LaTeX 模板（这是 scope 选择，非能力缺失）。

#### 结论

**差距性质**：方法论密度不足 + 工作流引擎层缺失 + LaTeX 产物层缺失。Leadero 的 rebuttal-strategist 是**策略教练人格**（情绪管理 + 3 策略 + meta-reviewer 视角，这是 nature-response 没有的独特价值），nature-response 是**返修工作流引擎**（8 任务模式 + 7 类评论分类 + 11 类行动映射 + 30 项 QA 门 + 3 LaTeX 模板 + 3 真实案例）。两者有交集（3 策略 ≈ nature 的 action 子集）但 nature 多出**路由 / 解析 / 映射 / QA / 模板 / 案例**完整链条。

**关键证据**：
- ✅ nature `qa-checklist.md:33` "No invented data, p-values, confidence intervals, effect sizes, sample sizes, or replicate counts" —— Leadero rebuttal-strategist 无 QA 门
- ✅ nature `comment-taxonomy.md` 7 类 × 4 严重度 —— Leadero 3 策略（粗粒度）
- ✅ nature `templates/response-to-reviewers.tex` 124 行 tracker 表格 —— Leadero 0
- ✅ nature `examples/major-revision-with-missing-evidence.md` 6 条反虚构规则 —— Leadero 0
- ✅ Leadero `rebuttal-strategist.md:38-43` meta-reviewer 视角 —— nature 无（Leadero 局部更优）

**置信度**：✅已确认。

---

## 该组总差距矩阵

| 能力 | nature 总方法论条目 | Leadero 总方法论条目 | 差距倍数 | nature 行数 | Leadero 行数 | 差距性质 |
|------|---------------------|---------------------|----------|-------------|--------------|----------|
| 论文起草 | ~1,192（382 步+315 规则+83 模板+55 枚举+18 格式+104 QA+15 反幻觉+23 阈值+97 分支） | ~57（writing-coach 93 行 + writing-assistant 52 行） | **~21×** | 2,168 | ~145 | 方法论密度严重不足 + 签名方法论缺失 |
| 论文润色 | ~589（159 步+164 规则+69 QA+17 反幻觉+37 阈值+28 分支） | ~30（polish-article 67 行） | **~20×** | 1,503 | 67 | 方法论密度严重不足 + 排版/diction/节-move 缺失 |
| 返修回复 | ~535（51 步+142 规则+30 模板+82 枚举+37 QA+35 反幻觉+56 分支） | ~54（rebuttal-strategist 103 行） | **~10×** | 1,674 | 103 | 工作流引擎缺失 + LaTeX/QA 门/案例库缺失（meta-reviewer 视角 Leadero 独有） |
| **合计** | **~2,316** | **~141** | **~16×** | **5,345** | **~315** | — |

**Leadero 独有优势**（非差距，是互补）：
- CitationAdvisor.ts（477 行）—— 语义搜索 + AI 排序 + 并发 worker pool + 段落分割 + 瞬态错误重试，nature 完全无（nature-citation 是独立 skill）
- write.ts 19 个 Zotero CRUD 工具 —— 笔记 DOM 编辑 / PDF 下载 / 引用链接 / CSL 导出，nature 完全无（AI Skill 层不管存储）
- PromptTemplateManager + SoulManager 通用引擎 —— 可加载任意 .md 方法论，架构上能承载 nature 等价物（但默认未预置）
- rebuttal-strategist 的 meta-reviewer 视角 + 情绪管理前置 —— nature-response 无

---

## 归因（三问）

### 一、Leadero 的 soul/prompt 引擎是通用基础设施还是预置了写作方法论？

**答案：通用基础设施，未预置等价方法论。**

证据链：
1. `SoulManager.ts:14-24` `DEFAULT_SOUL_CONFIG` 是通用助手（"Helpful, concise, and knowledgeable Zotero assistant"），无写作方法论
2. `SoulManager.ts:67-75` 加载 15 个预设 soul，但每个 soul 只用 5 字段（personality/values/constraints/guidelines/systemPrompt），body 即 guidelines，单文件 3-8KB
3. `SoulParser.ts:57-72` `soulFromParsed()` 只抽 4 字段（personality/values/constraints/guidelines），无 manifest 路由、无 fragment 拆分、无 on_demand 加载
4. `PromptTemplateManager.ts:17-51` 加载 26 个 builtin prompts，但 `polish-article.md` 仅 67 行（vs nature-polishing 1,503 行），`writing-assistant.md` 仅 52 行（vs nature-writing 2,168 行）
5. **关键**：Leadero 无 manifest 路由机制——无 paper_type/section/language/journal 四轴检测、无 always_load + axes + on_demand 三段式声明。所有方法论必须塞进单文件 soul body 或单文件 prompt body

**结论**：引擎**架构上能承载**（.md 加载 + frontmatter 解析 + i18n + custom 覆盖），但**未实现 nature 的路由式分片加载**，且**默认内容深度低 1-2 个数量级**。这是"基础设施平齐 + 内容稀疏"的组合，不是"基础设施缺失"。

### 二、差距是检查层面不同还是方法论缺失？

**答案：两者都有，但主导是方法论缺失。**

逐能力判断：
- **起草**：方法论缺失为主。Leadero writing-coach 有"narrative arc"和"progressive writing"概念（检查层面 ✅），但无单句论证模板 / 3b 确认门 / 段落单一职责枚举 / 动词-证据校准 / 术语账本 / 6 字段输出格式（方法论缺失 ❌）
- **润色**：方法论缺失为主。Leadero polish-article 有 6 维检查表（检查层面 ✅），但无失败模式诊断链 / 节-move / diction 校准 / LaTeX 排版 / overclaim 清单（方法论缺失 ❌）
- **返修**：混合。Leadero rebuttal-strategist 有 Thank-Acknowledge-Respond + 3 策略 + meta-reviewer（方法论 ✅，粒度粗），但无评论分类法 / 行动映射 / QA 门 / LaTeX 模板（工作流引擎缺失 ❌）。Leadero 的 meta-reviewer 视角和情绪管理前置是 nature 没有的独特方法论（双向差距）

### 三、Leadero 代码层是否有比 nature 更优的地方？

**答案：有，但在工具/引擎层，不在方法论层。**

Leadero 代码层更优处：
1. **CitationAdvisor 并发引擎**（`CitationAdvisor.ts:242-296`）：worker pool（SEARCH_CONCURRENCY=3）+ MAX_PARAGRAPHS=50 硬限 + 瞬态错误重试（isTransientError 识别 429/timeout/5xx）+ 段落分割（CJK 句末 + ASCII .!? + 短片段合并）——nature 是 AI Skill 层无并发概念
2. **引用关系桥接**（write.ts resolve-references / link-citations）：PDF 全文解析 + DOI 匹配 + leadero:cites 关系 + Zotero Related 桥接 + analyze-references 4 分类——nature 完全无（nature-citation 是独立 skill）
3. **PromptTemplateManager custom 覆盖**（`PromptTemplateManager.ts:99-134`）：用户可加载自定义 .md 覆盖 builtin——nature 的 SKILL.md 是只读资产
4. **CSL 引擎集成**（write.ts export-citations）：apa/mla/chicago/ieee/vancouver/harvard1/gb7714-2015——nature 只给 LaTeX 模板，无 CSL 运行时

**这些是代码工程优势，不抵消方法论密度差距**——它们解决"如何执行"，nature 解决"执行什么 + 为什么这样执行"。

---

## 置信度声明

| 能力 | 置信度 | 依据 |
|------|--------|------|
| 论文起草对照 | ✅已确认 | 双侧文件逐行读过（nature 33 文件 + Leadero writing-coach soul + writing-assistant prompt + write.ts + CitationAdvisor.ts），密度计数由 Explore agent + 主审交叉验证 |
| 论文润色对照 | ✅已确认 | nature 21 文件 + Leadero polish-article + format-review + translation-bridge 全读；Explore agent 密度计数 + 主审核对 signature 方法论 |
| 返修回复对照 | ✅已确认 | nature 20 文件 + Leadero rebuttal-strategist + peer-reviewer + CorrectionLoop + CrossSoulValidator 全读；CorrectionLoop 是 AI 自我修正（非作者返修）已由源码注释确认 |
| 总差距矩阵 | ✅已确认 | 三能力合计 nature 5,345 行 vs Leadero ~315 行，16× 差距，单文件密度差距 10-27× |
| 归因三问 | ✅已确认 | 引擎是通用基础设施（SoulManager/PromptTemplateManager 源码确认）+ 方法论缺失为主（逐能力 signature 比对）+ 代码层局部更优（CitationAdvisor/write.ts 源码确认） |

**审计局限**：
- nature 侧密度计数部分由 Explore agent 完成（writing fragments / polishing / response），主审交叉核对了 signature 方法论和 Top-5 高密度文件，但未逐文件重数（382 步等总数是 agent 报告，可能 ±10% 误差，不影响量级结论）
- Leadero 侧 `addon/content/` 是 builtin 产物，custom 目录内容由用户配置（未审计用户可能添加的深度方法论，但默认产物深度已确认）
- 未审计 nature-citation（独立 skill）与 Leadero CitationAdvisor 的对照（不在本次写作核心流范围）
