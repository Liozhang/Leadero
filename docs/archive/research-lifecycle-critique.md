# Leadero 批判性分析：合理性、科学性、可用性、健壮性

> **文档定位**：超越"代码是否与文档一致"的核验，深入批判设计本身的合理性。回答四个问题：算法是否合理？方法是否科学？用户能否真正使用？系统是否健壮？
> **审计方法**：4 个并行子代理深入代码 + 学术文献调研 + 实际数值复现验证。每个发现附 `file:line` 证据或学术引用。
> **状态**：V1，2026-08-01
> **配套文档**：`archive/research-lifecycle-audit.md`（事实核验）、`research-lifecycle-implementation-guide.md`（原始指南）

---

## 目录

1. [核心结论：统一性失败模式](#1-核心结论统一性失败模式)
2. [算法合理性批判](#2-算法合理性批判)
3. [科学性批判](#3-科学性批判)
4. [可用性批判](#4-可用性批判)
5. [健壮性批判](#5-健壮性批判)
6. [严重性汇总与修复优先级](#6-严重性汇总与修复优先级)
7. [对产品定位的根本性反思](#7-对产品定位的根本性反思)

---

## 1. 核心结论：统一性失败模式

在对算法、科学性、可用性、健壮性四个维度的独立分析后，浮现出一个**贯穿全局的统一性失败模式**：

> **Leadero 的验证体系反复用 LLM 自己的输出来验证 LLM 自己的输出，然后在验证链断裂时静默降级为"通过"。**

具体表现：

| 维度 | 表现 |
|------|------|
| **跨灵魂审核** | 用同一个模型、同一个 provider，仅换系统提示词（"peer-reviewer 人格"）来审核输出。学术文献明确指出：人格切换不提供独立性，模型共享同样的盲点。 |
| **矛盾检测** | EvidenceChain 的 supports/contradicts 关系标签由 LLM 自己 emit，无任何 ground-truth 校验。LLM 把反驳证据标为 supports，系统就报告"无矛盾"。 |
| **声明溯源** | Jaccard/embedding 是词袋/主题相似度，无法检测语义反转（否定翻转、量化错误）。"X 增加 Y" 与 "X 减少 Y" 的 Jaccard = 0.846（实测）。 |
| **失败处理** | 每个边界都是 `catch {}` / `return []` / `return 0`。验证降级时用户看到绿色 ✓，无从知道验证实际未运行。 |

**这个组合的最危险后果**：系统可以在学术上最重要的失败模式（误读有效文献、选择性引用、语义反转）上**制造高置信度的错误答案**，而这些恰恰是验证体系声称要防御的。

---

## 2. 算法合理性批判

### 2.1 ❌ CRITICAL：Jaccard 0.25 阈值数学上不可达

**文件**：`src/core/verification/ClaimSourceVerifier.ts:35,148-189,251-268`

**问题**：对称 Jaccard 相似度 `J(A,B) = |A∩B| / |A∪B|` 有上界 `≤ min(|A|,|B|) / max(|A|,|B|)`。当一个 ~600 字符的声明窗口（~50-100 个 unique token）对比 8000 字符的缓存源文本（~500-700 token），理论上限是 ~0.10-0.15——**低于 0.25 的阈值**。

**实测验证**（用本文档自己的文本复现）：
```
600 字符逐字引用 vs 8000 字符源文本  → J = 0.106  (|A|=64,  |B|=601)
1000 字符逐字引用 vs 8000 字符源文本 → J = 0.161  (|A|=97,  |B|=601)
```

**逐字复制源文本都无法通过 Layer 1**。注释 `:33-34` 的"0.25 要求有意义的词汇重叠"完全错误——0.25 是近乎完全阻断。

**正确指标**：非对称 containment coefficient `|A∩B| / min(|A|,|B|)`，或逐句最大 Jaccard，而非句子-文档的对称集合 Jaccard。

### 2.2 ✅ RESOLVED (2026-08 audit)：embedding fallback 默认不可用

> **Resolution**: `@huggingface/transformers@^4.2.0` is now a regular dependency (not optional/peer). Default embedding mode is `"local"` (`addon/prefs.js:220`, `defaults.ts:36`). Layer 1 threshold changed from unreachable Jaccard 0.25 to containment 0.5 (`ClaimSourceVerifier.ts:66`). When embedding is unavailable (model download failure/offline/ONNX error), the degradation is surfaced via `embeddingUsed: false` → `degraded: ["claim-embedding-unavailable"]` → yellow warning in `VerificationPanel`. The stale comment in `LocalEmbeddingProvider.ts:9` ("ApiEmbeddingProvider is the default") has been corrected.

**文件**：`src/core/verification/ClaimSourceVerifier.ts:281-330`；`src/core/ai/LocalEmbeddingProvider.ts`

因为 Layer 1 总是失败，Layer 2（embedding cosine ≥ 0.55）成为**唯一裁决**。但 `runEmbeddingRecheck` 依赖 `LocalEmbeddingProvider`，其头部声明：*"Optional peer dependency: @xenova/transformers. **Not installed by default**"*。

**默认安装下的实际行为**：embedding 失败 → catch at `:323-329` 对每个 pending claim 返回 0 → 与 0.55 比较 → 全部标记 `[UNVERIFIED_CLAIM]` → `confidence ≈ 0`。

**后果**：在 chat 路径（默认三层全开）下，**每个引用了已读论文的声明都被标记为未验证**。这产生告警疲劳——用户学会忽略标记，而标记承载的信息为零，反而**移除了对真正阳性案例的保护**。

### 2.3 ❌ CRITICAL：max-over-all-sources 破坏归因

**文件**：`src/core/verification/ClaimSourceVerifier.ts:91-103,170-177`

`registerToolResult` 忽略 `key` 参数，赋予匿名 id `result_${counter++}`，**从不记录文本来自哪个 itemId**。`verify()` 对所有缓存文本取 max 相似度。

**致命后果（误归因不可检测）**：agent 读论文 A（小鼠模型）和论文 B（人类 RCT），写"在人类中，药物 X 降低 5 年死亡率 30% [[itemId:A]]"。声明窗口与 B 的缓存文本词汇/语义接近 → `bestSimilarity` 高 → 对 A 的引用被标记为"已验证"。

验证器回答的是"这个声明像不像我读过的**任何东西**？"，而非"这个声明是否来自它引用的**那篇论文**？"。对于引用验证器，聚合算子完全错误——必须按 itemId 分组比对。

### 2.4 ❌ CRITICAL：词袋方法对极性/量化盲视

**文件**：`ClaimSourceVerifier.ts:252-258`（tokenizer），实测：

```
"二甲双胍显著增加总生存率 (HR 0.72)"
vs "二甲双胍显著降低总生存率 (HR 1.72)"   → J = 0.846  ← 极性翻转

"治疗组观察到 50% 死亡率"
vs "治疗组观察到 5% 死亡率"              → J = 0.875  ← 10 倍量化错误
```

两者都轻松通过 0.25（且因近似改写，也通过 0.55 embedding——MiniLM 对否定对的 cosine 通常 >0.9）。

**tokenizer 缺陷**：
- `w.length >= 2` 丢弃所有单字符 token——中文否定词 `不`/`无` 被静默丢弃
- 无停用词过滤，无否定处理，无数值规范化
- `%` 被 split 正则剥离，所以 `5` 和 `5%` 是相同 token
- 中文无分词，整句变成少量无 n-gram 的连续段——中文文本的 Jaccard 近乎无意义

### 2.5 ❌ HIGH：MetadataVerifier 的 0.1-0.7 标记带与风险倒置

**文件**：`src/core/verification/MetadataVerifier.ts:105,125`；实测：

```
完全不同论文: "深度残差学习" vs "量子计算综述"        → 0.026 → 不标记（<0.1，视为"无关"）
合法逐字引用 vs 标题                              → 0.163 → 标记为捏造（误报）
短标题不同论文: "肿瘤免疫治疗" vs "肿瘤免疫学"      → 0.500 → 标记（噪声）
```

**风险倒置**：
- **纯捏造被豁免**：<0.1 的标题不标记。测试文件甚至把这点声明为预期行为（`tests/.../MetadataVerifier.test.ts:14`："totally unrelated quoted title (<0.1) → NOT flagged"）。最高严重度的元数据幻觉——凭空捏造标题——按设计不被报告。
- **合法引用被惩罚**：引号正则 `/"([^"]{10,})"/g` 匹配 ±300 字符窗口内任何 ≥10 字符引文，与标题比较。直接引用源文是好的学术实践，但产生 0.1-0.3 的分数触发标记带。系统**惩罚应奖励的行为**。
- **覆盖近乎为零**：LLM 通常用斜体、纯文本或标题大小写渲染标题，而非 ASCII 双引号。Unicode 分支 `:117` 用 `[\u201C\u201D]` 字符类接受不匹配引号，且遗漏 CJK 引号 `「」`/`『』`。

### 2.6 ❌ HIGH：作者验证完全缺失；解析器反而是幻觉来源

**文件**：`MetadataVerifier.ts:4`（field 联合仅 `"title" | "year"`），`CitationVerifier.ts:260-300,318-327`

**验证层无任何作者检查**。`CitationVerifier.resolveAuthorYearCitations` 是解析器（resolver）而非验证器，且**制造幻觉**：
- 匹配 `(Smith, 2023)` → 查 `lastname_year` → 命中后用 `entries[0]`（第一个任意匹配）重写为 `[[itemId:N]]`
- 同一第一作者同年的两篇论文（极常见）→ 静默附加错误引用，记录为 `type: "resolved"`，`additionalValid++`——**验证组件因制造归因而自我奖励**
- `entries.length > 1` 时无歧义警告
- 正则要求 ASCII 大写首字符 → `(王, 2023)` 永不匹配，CJK 作者-年份引用不可见

### 2.7 ❌ HIGH：verifyCitations R10 阈值是停用词检测器

**文件**：`src/core/pipeline/presets/research-task/citation-verification.ts:35-53,114-145,130-131`

**实测**（±50 字符窗口 vs 200-300 字符 excerpt，0.1 阈值）：
```
声明: "肠道微生物组已被证明可调节黑色素瘤免疫检查点阻断的反应"
摘录: "量子纠错；拓扑量子比特综述；超导电路容错阈值；近期进展受限于退相干"
→ J = 0.135 ≥ 0.1 → 通过
```

两个完全不相关领域的文本通过检查。`|A|` ≈ 15 token，0.1 仅需 ~5 个共享 token，而无停用词过滤意味着 the/of/and/in/for 供应了基本任何英文散文对的 5 个匹配。

**加剧问题**：excerpt 常常是**拼接的标题列表**而非论文内容（`EvidenceStore.ts:458,594,987`：`group.slice(0,5).map(p => p.title).join("; ")`）。R10 实际在问"这个声明与五个标题的分号分隔列表共享 5 个停用词吗？"

### 2.8 ❌ HIGH：_readNoteIds 检查在最坏情况下失效（fail-open）

**文件**：`citation-verification.ts:97,104-108`；`writing-hooks.ts:209-221`

`:97` 在 `readNoteIds.size > 0` 时才执行 P1（未读检查）。测试甚至命名了这点：*"P1: skipped entirely when `_readNoteIds` is empty (cannot prove unread)"*。

**这意味着检查在最坏情况下被禁用**——agent 什么都没读 → 无 note id → 无引用可标记为未读。

**`_readNoteIds` 仅从一条窄路径填充**：`toolName === "get-item-notes" && result 是含 numeric note.id 的 JSON 数组`。通过 `get-pdf-text`/`qa-paper-fulltext`/`read-section`/`get-annotations` 读取的论文**积累零个 read-note id**。

**双向错误**：
- 通过非 notes 工具读取的引用被错误移除（假阴性 → 有效引用被静默删除）
- async note-save 失败（noteId 缺失）→ `:104` 的 `if (noteId && ...)` fail-open → 引用被保留但无读取证据

### 2.9 ❌ HIGH：claimIdHash 声称 64 位实为 ~31 位；200 字符截断导致必然碰撞

**文件**：`src/core/research/claimIdHash.ts:14-29`

声称"dual djb2 variant 产生 ~64 位熵"——**数学上错误**。两个 hash 用相同递推、相同字符，仅初始值不同：`h₂ − h₁ = (52711 − 5381)·33ⁿ mod 2³²`——仅长度的函数。实测：
```
"abc"/"xyz"/"q1w"/"aaa"/"bbb"/"zzz" → h2-h1 全部 = 1700898210
```
第二 hash 不携带首 hash 之外的信息。有效熵 ~31 位。

**更大的问题——200 字符截断**（`ClaimEvidenceLinkParser.ts:25,108`）：两个共享 200 字符前缀的不同声明**按构造碰撞**。对于长学术声明，共享前缀（"多项 2015-2022 年在 2 型糖尿病成人群体中进行的随机对照试验已证明…"）完全合理。这比 hash 碰撞可能大若干数量级。

**声明文本被丢弃**：仅存 hash，所以 `detectContradictions` 输出 `Claim "1a2b3c-9xyz" is both supported...`——矛盾**不可审计**，用户和下游工具都无法恢复它指哪个声明。

### 2.10 ❌ HIGH：claim-evidence 链是 LLM 自报告，无任何校验

**文件**：`ClaimEvidenceLinkParser.ts:62-86,93-139`；`shared-helpers.ts:98-113`；`EvidenceChain.ts:45-46`

LLM emit 一个 `<!-- claim-evidence-links -->` JSON 块声明 `{claim, evidenceItemId, relation}`。pipeline 直接 `linkClaimToEvidence`，`source` 默认 `'agent'`，`strength` 默认 **0.5**。

**无任何校验**：
- 不检查 `evidenceItemId` 是否在引用宇宙/证据库中（`buildCitationUniverse` 就在旁边 `shared-helpers.ts:60-72`，有有效 id 集合，却不用）
- 不检查 `claim` 字符串是否真的出现在报告中
- 不检查 claim 与 evidence excerpt 的相似度
- `source: 'verification'` 路径**从未被任何代码设置**（`EvidenceChain.ts:10` 列为"future integration"）

**后果**：`getConfidenceForClaim` 在**模型自己编造的数字**上计算 `(supports − contradicts)/n`；`detectContradictions` 仅当同一模型把同一声明同时标为 supports 和 contradicts 时才触发——这是元数据块的自一致性检查，不是论文间矛盾检测。总是写 `"relation": "supports"` 的模型**永远零矛盾、最高置信度**。

### 2.11 静默解析失败 → 空链 → 与"干净"不可区分

返回 `[]` 且**无日志无警告**的失败模式：
- 标记缺失（`:63-64`，最可能的 LLM 偏差）——唯一 `Zotero.debug` 在 `JSON.parse` 失败时
- 标记在但无 ```json fence 且无 `{…}`（`:85`）
- `links` 非数组，或裸数组而非 `{links:[...]}`（`:96`）
- relation 词汇漂移（`"supported"`/`"support"`/`"refutes"`）逐项丢弃无计数（`:124`）
- 多块（每节一个）→ 仅解析第一个（`extractFirstBlock`，`:62-69`）
- 贪婪 fallback `/\{[\s\S]*\}/`（`:84`）从首 `{` 到末 `}` → 无效 JSON → `[]`

`linkClaimsToEvidence` 全部包在 `catch (_e) {}`（`:110-112`，"Non-blocking"）。然后 `research-task.ts:1092-1099`：空链 → `contradictions = []` → **无警告**。**空链与完全校验过的干净链产生字节相同的用户可见输出**。没有"links parsed: 0"遥测。

---

## 3. 科学性批判

### 3.1 Jaccard/embedding 作为幻觉检测器：学术共识认为不足

**学术文献判定**：

| 来源 | 结论 |
|------|------|
| **Janiak et al. 2025 (EMNLP-main)** — [Re-evaluating Hallucination Detection](https://aclanthology.org/2025.emnlp-main.1761.pdf) | 词汇重叠指标（ROUGE 家族）"与人类判断不一致"，"导致高估当前方法的有效性"。直接指控 Layer 1。 |
| **Marturi et al. 2025** — [Hallucination Detection in Scientific Text](https://ceur-ws.org/Vol-4038/paper_356.pdf) | 启发式词汇/n-gram 方法"难以捕获语义不一致"——且专门针对**科学**文本（Leadero 的确切领域）。 |
| **Farquhar et al. 2024 (Nature)** — [Semantic uncertainty](https://www.nature.com/articles/s41586-024-07421-0) | SOTA 使用语义不确定性估计，而非词袋重叠。 |
| **arXiv:2506.05243** — [Entailment Reasoning for Hallucination Detection](https://arxiv.org/html/2506.05243v1) | SOTA 使用 NLI/entailment 分类器。 |
| 实践共识（[brenndoerfer.com](https://mbrenndoerfer.com/writing/hallucination-detection)） | "从 n-gram 重叠开始快速原型，如果假阴性率不可接受再升级到 NLI"——即 Jaccard 明确是**原型级**。 |

**Leadero 的定位应该是**：Jaccard+embedding 是廉价的初筛，捕获粗制滥造的捏造和粗制滥造的非蕴含；它**不是**学术意义上的幻觉检测器，不应如此描述。当前 `verification.md` 过度声明（"Leadero 不信任 AI 输出…每层独立核查"）。

### 3.2 CrossSoulValidator 独立性：近乎为零

**文件**：`src/types/soul.ts:2-13`（SoulConfig 无 model/provider 字段）；`CrossSoulValidator.ts:62-79`

"跨灵魂"审核员是**新的 AgentEngine 实例，soulId: 'peer-reviewer'**——同模型家族、同 provider、同权重、同训练先验，仅系统提示词不同。

**学术文献判定**：

| 来源 | 结论 |
|------|------|
| **arXiv:2311.10054** — [Personas in System Prompts Do Not Improve LLM Performance](https://arxiv.org/html/2311.10054v2) | 用人格提示"无效果甚至小幅负面"。不同灵魂/人格**不是**不同能力。 |
| **arXiv:2607.08065** — [When LLMs Agree, Are They Right?](https://arxiv.org/html/2607.08065v2) | 同模型一致性是正确性的**差**代理；模型有**相关的系统性盲点**——作者和审核员都会错过同样的领域特定偏见。 |
| **TACL** — [Self-Consistency Falls Short](https://direct.mit.edu/tacl/article/doi/10.1162/TACL.a.625/136156/) | 位置/措辞偏见意味着重新提示的同模型审核员的裁决部分是措辞产物，非独立分析。 |

**审核员只获得 `getManifestSummary(3000)`**（3000 字符的 100-300 字符 excerpt，即书目摘要，非全文）。它**可以**通过 `REVIEWER_TOOLS` 重读，但无任何机制**要求**它这么做，无工具调用下限，无逐声明检查清单强制它访问每个引用。

**F8——回路是开的**：`research-task.ts:451-487`：`revise`/`reject` 产生 `_revisionInstructions`，仅作为**警告**呈现。代码注释 `:455-461` 明确：*"onPhaseComplete 在 review agent 的最终 execute() 之后运行（无后续 agent 步骤消费指令），附加到报告体无纠正效果。"* **被 reject 的报告原样交付用户**，附一个备注。

### 3.3 EvidenceChain 矛盾检测：依赖 LLM 自标注立场

`detectContradictions` 机制上合理，但 `relation`（supports/contradicts/qualifies）由 LLM 自己 emit，无 ground-truth 校验。如果 LLM 把反驳证据误标为 supports（对细腻或双重否定的学术散文很常见）：
- `detectContradictions()` 看不到冲突 → 报告 0 矛盾
- 报告可以自信地断言一个声明被证据支撑，而该证据实际反驳它，Evidence Map 显示干净的 ✓ 链接

立场检测（relevant subfield）的学术文献明确：零样本 LLM 立场标注有不可忽视的错误率，尤其对 `qualifies` 和对冲学术声明。此处无召回/精度测量。

### 3.4 trigram 标题匹配：对引用精度任务用了错工具

学术引用准确性是**高精度**任务——参考文献列表中的错误标题是严重的声誉损害错误。正确方法是**精确标识符解析**（DOI、arXiv ID、PMID）对权威源，回退到精确字符串标题匹配。模糊 trigram 匹配**容忍**了应该被**标记**的错误。

0.1-0.7 窗口是启发式猜测（"足够相关以有关联，足够不同以有错"），代码库中无校准证据。

### 3.5 "Deep Research 报告"作为研究产物：科学定位

**诚实问题**：博士生把 Leadero 生成的文献综述交给委员会，委员问"你怎么知道这些引用准确？"——可辩护的答案是什么？

**Leadero 能合理声称已捕获的**：
1. 指向不存在 Zotero 条目的引用（CitationVerifier——确定性，强）
2. 与任何已读源文本无词汇/embedding 重叠的声明（ClaimSourceVerifier——弱到中；漏掉关系翻转和共享盲点错误）
3. 引用附近的捏造/乱码标题和错误年份（MetadataVerifier——中等；漏掉 <0.1 地板的批发捏造，无 DOI 解析）
4. 同模型戴审核员帽子的论点级弱点判断（CrossSoulValidator——非独立，弱）

**Leadero 不能捕获的——这些是高风险学术失败模式**：
- **误读有效文献**（正确引用，错误解读论文发现）——重叠指标不可检测；同模型审核员共享误读
- **选择性引用**（仅引用支持性论文，库中反驳证据被忽略）——同模型审核员有同样盲点。这可能是 AI 文献综述误导的**最常见**方式
- **过时证据当现行**（引用被取代的结果而不注明更新）——无新近性检查
- **合理但错误的机制声明**（LLM 自己的虚构恰好词汇匹配源文本）——Jaccard/embedding 通过
- **关系反转**（源反驳，报告说支持）

**可辩护的诚实定位**：*"AI 辅助草稿，需专家验证——引用已检查存在性和元数据完整性；声明已检查词汇接地；草稿**未**独立验证解读正确性、平衡性或时效性。每个声明在依赖或发表前必须由领域专家对照源文核对。"*

**不可辩护的定位**（当前文档/营销倾向）："verified research output"、"完整报告"、"引用可验证"。"verified" 一词承载过重：学术用法中它暗示独立确认正确性，而 Layer 1-3 不提供，Layer 4（同模型）不能。

---

## 4. 可用性批判

### 4.1 ❌ S1：发现性危机——9/14 灵魂不可达

`AgentRouter.resolve()`（`AgentRouter.ts:332`）零生产调用方。实际消息路径 `sendMessage.ts:874` 从不调用 `resolve()`。意味着：
- 命令路由（synthesis/digest/organization）**从不触发**
- 集合上下文路由**从不触发**
- 唯一自动路由：带 item 的侧边栏 → reader-copilot

**9 个灵魂除手动选择外不可达**：peer-reviewer、writing-coach、rebuttal-strategist、devils-advocate、design-advisor、lab-senior、translation-bridge、interrogator、datasource-manager。

`AgentRail.tsx:4` 的头部注释承认：*"把 8+ 个无自动路由的 preset 角色…显式列出"*——代码库**知道**路由是死的，通过强迫用户手动路由来补偿。

**PI 的真实点击路径（TOP 3 任务）**：

| 任务 | 实际路径 | 步骤 | 需要的先验知识 |
|------|---------|------|--------------|
| 写文献综述 | Hub → 行动 → 新建研究 → 输入问题 → 启动 → 等待 → 读报告 → （要成文）手动开 Chat → 手动切 writing-coach | 6-8 | 必须知道"Deep Research"=综述工具；必须知道 writing-coach 存在及位置 |
| 回复审稿人 | 开 Chat → 开灵魂选择器（工具栏手风琴）→ 在 13 个灵魂中找 rebuttal-strategist → 选择 → 粘贴审稿意见 | 4-5 | 必须知道灵魂叫 rebuttal-strategist 且是对的那个 |
| 追踪学者 | Hub → 行动 → 追踪 Feed（如已设置）或设置 → 自定义追踪器 → 构造 OpenAlex/URL resolver | 3-7 | 必须知道"resolver"、"OpenAlex ID"、低置信度 toast 含义 |

**personas 文档（`research-personas-and-needs.md:541-553`）甚至设计了"你是… → 推荐 Soul 组合"映射**——但代码中**未实现**。这正是缺失的发现层。

### 4.2 ❌ S1：静默失败模式——信任杀手

系统可以**显式工作但产生错误/空结果**的地方：

| 位置 | 失败模式 | 后果 |
|------|---------|------|
| `CrossSoulValidator.ts:105-107` | 任何错误返回 `[]`（空警告），仅 `Zotero.debug` | 超时/解析失败/审核员返回 approve → 绿色 ✓，从未实际审核 |
| `ClaimSourceVerifier.ts:323-329` | embedding 失败返回 0 | 默认安装下每个引用标记为未验证（告警疲劳） |
| `CorrectionLoop.ts:97-108` | 仅英文关键词 | 中文 findings 全部降级为 general，用户不知被误分类 |
| `shared-helpers.ts:110-112` | `catch (_e) {}` | LLM 省略 JSON 块 → 空链 → "0 矛盾"作为正面信号 |
| `ClaimEvidenceLinkParser.ts:48-54` | 畸形 JSON 返回 `[]` | 同上 |

**模式**：Leadero 的主导失败哲学是"永不抛异常，优雅降级"。对于**验证**系统，这是**错误**的默认。静默降级为"通过"的验证层比无验证更糟，因为它制造虚假信心。每个验证路径中的 `catch { /* non-blocking */ }` 应该改为发出用户可见的 "⚠ 验证已降级：X" 标记。

**最关键**：**没有"验证层实际执行了/链接解析了/条目检查了"的遥测**。在 confidence 旁边加一行"layers actually executed / links parsed / items checked"可以零成本修复大部分可解释性问题。

### 4.3 ❌ S1："第二大脑"承诺 vs 现实

**承诺**（`hub-design-spec.md:54,60`）：*"研究者的第二大脑…Academic Brain 记住一切。"*

**真实的**：EvidenceStore 持久化、CitationNetwork、ResearchGraphTracker、PipelineProgressManager、ghost-session 恢复、CognitiveResumeBuilder。

**营销多于机制的**：
1. **`HypothesisTree.fork()` 零调用方**。grep 全代码库无任何 `.fork(` 调用。`deep-research.md:96-104` 承诺"Agent 主动维护假设分支树…fork：分叉新研究方向"——**不发生**。
2. **`BeliefRevisor` 从不修订信念**。头部声明："Basic version only DETECT and FLAG…Resolving requires P4"。即使检测也仅在 EvidenceChain 被填充时触发，而后者（§4.2）在 LLM 省略 JSON 块时静默 no-op。
3. **Facts 记忆是全局的**。`souls.md:65-70` 承诺"每个 Soul 完全独立记忆…Peer Reviewer 不会记住综述偏好"——**对 Facts（第二大脑基底）为假**。仅对 session History（聊天日志）为真。

**net**："认知 agent"框架（假设树、信念修订、分叉探索）目前**营销多于机制**。文档与代码的差距是产品最大的信任风险：读文档的用户会形成系统无法满足的期望，而静默失败意味着他们直到损害发生才会发现差距。

### 4.4 ❌ S2：成本不透明

`NewResearchForm.tsx`（整个启动对话框）含：主题名、问题、关键词、领域、范围、集合、启动按钮。**无模型选择器、无 token 估算、无时长警告、无"将处理 N 篇论文"预测**。用户输入"综述扩散模型文献"对抗 1000 篇库，点击启动，完全不知道将花费 50k-200k token、数小时、多 agent。

Brain 概念提取同样在后台运行无成本展示。Usage 仪表盘存在但是回顾性记账，非预算。

---

## 5. 健壮性批判

### 5.1 ❌ CRITICAL：EvidenceStore saveNote 吞没所有错误 → 幻影证据

**文件**：`src/core/research/EvidenceStore.ts:1041-1058,748-770`

`saveNote` 把整个 `new Zotero.Item("note") … saveTx()` 包在 `try { … } catch { return null }`。**永不 reject**。`trackSave`（748-770）中本应在持久化失败时移除内存条目的 `.catch()` 清理对 note 路径是**死代码**。条目留在 `this.entries` 带 `noteId: null`，dedup key 留在 `archivedKeys`。

**触发**：任何 DB 写失败——磁盘满、`SQLITE_BUSY`、父条目在捕获与保存间被删、Zotero 关闭中。

**后果**：**静默腐败**。agent 上下文仍显示证据，`[[itemId:N]]` 引用仍"验证"通过，但磁盘上无任何东西。最终交付物引用用户无法打开的证据。重跑不修复，因为 dedup key 已标记 archived。

### 5.2 ❌ CRITICAL：archivedKeys 持久化 → 崩溃后未写证据永远不可重归档

**文件**：`EvidenceStore.ts:88-157`

`serialize`/`deserialize` 持久化 `archivedKeys`，包括 note 写入仍 pending（或静默失败）的 key。Zotero 崩溃并 resume 后，存储认为这些条目已归档，`archiveIfNeeded` 永远 short-circuit。

**后果**：该会话受影响证据的**永久数据丢失**；不可通过 resume 恢复，只能新建会话。

### 5.3 ❌ CRITICAL：merged note 竞态 + append lost update

**文件**：`EvidenceStore.ts:892-960`

`archiveAcademicSearch` 用 `mergedAcademicNoteId === 0` 作"无合并 note"哨兵。两个并发归档都观察 `0`，都创建合并 note；第二次赋值胜出，第一次 note 被孤儿化。append 路径 `note.setNote(note.getNote() + sectionHtml)` 是对活跃 Zotero 条目的读-改-写无锁——两个交错 append **丢失整个 section**。

**触发**：两个学术搜索在同一 tick 内完成——多子任务研究阶段的常态。

### 5.4 ❌ CRITICAL：Pipeline 错误路径 checkpoint 索引是启发式 → resume 静默跳过子任务

**文件**：`PipelineEngine.ts:232-245,753,1307`

catch 路径重建 resume 点为 `Object.keys(state.phaseOutputs).length` + `subIndexTracker.value`。`subIndexTracker.value` 在 `:1307` 赋值且**阶段间从不重置**，所以阶段 N+1 早期的失败带着阶段 N 的陈旧子索引 resume。

**后果**：resume 从 `resumeFromSub` 开始，**跳过该阶段前 `startSub` 个子任务**。这些子任务从不执行，但阶段被标记完成 → **静默腐败**：研究报告缺少整个子问题，无错误呈现。

### 5.5 ❌ CRITICAL：already_running 门控无 TTL/心跳/所有权 → 功能锁死直到重启

**文件**：`PipelineEngine.ts:114,302,288-292,462-466,506-524`

全局门控是 `runningSessions.size > 0`。清理仅在 `finally` 块。`initialize()` 仅在启动时做 ghost 恢复。**无租约/心跳/TTL**。

**触发**：任何永不 resolve 且永不 throw 的 hang——无超时的 LLM 流 `await`、永不 settle 的 `Zotero.HTTP` promise、运行中 bridge teardown。关键：`HubWindowBridge.ts` `destroy()` 清除 UI 守卫但**不调用 `cancel()`**，所以关闭 Hub 窗口留下运行注册。

**后果**：研究永久不可用——每个 start 返回 `already_running`——直到 Zotero 完全重启。非数据丢失，但**硬功能锁死**，无用户可见原因。

### 5.6 ❌ CRITICAL：OpenAlex 失败 ≡ "无新论文"，无重试无退避无信号

**文件**：`src/core/tool/builtin/handlers/academic-search/sources.ts:268-299`；`_shared/http.ts:41-68`；`AcademicIncrementalBackends.ts`

`searchOpenAlexByAuthor` 在 `!result.ok` **和**异常处理器中都返回 `{ articles: [], total: 0 }`。transport 硬设 `errorDelayMax: 0` 注释"agent loop owns retry policy"——但追踪调度器不是 agent loop，**无任何重试**。每个 backend 的 `catch { return null }` 同样。

**后果**：中断看起来像健康的"无新内容"。`TrackingScheduler.ts:213-218,255-266` 的失败计数**永不达到**，实体永不标记不健康，用户永不被告知追踪坏了。**静默、无限期丢失追踪覆盖**。

### 5.7 ❌ CRITICAL：游标在事件写入前持久化 → 永久事件丢失

**文件**：`TrackingScheduler.ts:177-251`（cursor at `:220`，events at `:232-243`）

游标在 line 220 持久化，然后 line 232-243 调用 `recordEvent`。如果进程在两点间死亡，或 `recordEvent`/`EventStore.add` throw，游标已推进过从未存储的事件。

**后果**：那些更新**永不再见**——下次轮询从它们之后开始。不可恢复除非手动回退游标。正确顺序是先写事件后推进游标。

### 5.8 ❌ CRITICAL：injectIncrementalEvidence 60s 超时 → digested-before-checkpoint + 孤儿条目

**文件**：`research-task.ts:597-628`；`injectIncrementalEvidence.ts:52-86,96-114`

三个缺陷：
1. 输的 promise**不取消**——`injectIncrementalEvidence` 继续运行，`createItemForEvent` 继续调 `saveTx`，产生归因于无物的**孤儿 Zotero 条目**
2. `archiveTrackingEvidence` 是纯内存（`noteId: 0`），但 `markInjected` 立即提交 DB，而首个 `savePhaseState` 直到 `PipelineEngine.ts:216` 才发生——崩溃窗口内丢失证据且事件已标记 digested → **永久不可恢复**
3. 超时时 `advanceThemeCursor` 仍可能推进

### 5.9 ❌ HIGH：isCritical 绕过让后台 session 覆盖前台 UI

**文件**：`src/react/hooks/useProgressEvents.ts:62-69,215-270`

sessionId 过滤对 `execution_end` 和 `error` 故意绕过。这些处理器重置 `isExecutingAtom`、`progressStepsAtom`、`streamingContentAtom`、`executionStateAtom` 并 `reloadMessages`——即修改**当前查看** session 的状态。

**触发**：后台 session（研究管线或用户导航离开的旧 chat）在前台用户流式传输中完成或出错。

**后果**：活动 session 的 spinner 被杀、累积进度步骤被清、在途流式缓冲被清、消息从磁盘重载——**用户可见的在途助手响应消失**。后台错误还可能呈现归属错误对话的 toast。

### 5.10 ❌ HIGH：deleteSession 抹除 Zotero 集合 → 不可逆用户数据丢失

**文件**：`PipelinePersistence.ts:124-145`

`deleteSession` 不仅删 session 行；对运行的 Zotero 集合调 `eraseTx`。任何删 session 记录的代码路径（或用户动作）因此**销毁用户可见的库内容**，包括用户手动归入该集合的条目。

### 5.11 ❌ HIGH：全局 Facts 污染 + 无验证门

**文件**：`MemoryManager.ts:35,43,58,73,88,95,101,128,165,175`；`fact-manager.ts:22-25,52-71`

一切写入 `GLOBAL_SOUL_ID`。管线子 agent 调用 `remember-fact` 一次，就通过 `ContextBuilder.buildProfileBlock`（358-403）注入到**每个**后续**每个**灵魂的对话。

**验证门不对称**：`addRule` 有注入模式门 + `RULES_SOFT_LIMIT = 30`；`addFact` **两者皆无**——无模式检查、无上限。规则路径（172-250）跑 `sanitizeExternalContent`；profile/facts 路径（358-403）仅 `sanitizeForXml`——XML 转义，**非**指令注入防御。所以**未验证的通道也是较少消毒的通道**。

### 5.12 ❌ HIGH：clearSoulMemory 是死的 no-op；clearAllMemory 销毁管线 checkpoint

**文件**：`MemoryStore.ts:308-321`

`clearSoulMemory` 删 `WHERE soul_id = ?`。因一切写入 `__global__`，用真实灵魂 id 调用它**删无**并返回成功。用户的"清此灵魂记忆"动作是谎言。

唯一有效的是 `clearAllMemory`，抹整表——包括用作 resume checkpoint 的 `pipeline-sessions` 行。用户想清一个灵魂要么无效要么核爆所有在途研究 session 的 resume 状态。

### 5.13 系统性反模式

三个反模式解释了几乎所有 critical 发现：

| 反模式 | 表现 | 实例 |
|--------|------|------|
| **empty-result-on-error** | 失败返回 `[]`/`null`/`{ok:true}`，击败下游重试和健康机制 | `sources.ts:286-298`、`EvidenceStore.ts:1041-1058`、每个 backend 的 `catch { return null }` |
| **commit-before-durable** | 游标推进/事件标记 digested 在数据写入前 | `TrackingScheduler.ts:220`、`research-task.ts:607-628`、`EvidenceStore.ts:88-107` |
| **snapshot read-modify-write** | 共享状态上无版本/原子更新的快照读写 | `PipelinePersistence.ts:20-43`、`EntityStore.ts:156-176`、`sendMessage.ts:84-86`、`EvidenceStore.ts:892-960` |

---

## 6. 严重性汇总与修复优先级

### 6.1 全部发现按严重性

#### S0 / Critical（阻断级，必须立即修）

| # | 发现 | 维度 | 修复方向 |
|---|------|------|---------|
| 2.1 | Jaccard 0.25 数学不可达 | 算法 | 改非对称 containment 或逐句 max；经验重校准阈值 |
| 2.2 | embedding fallback 默认不可用 | 算法 | 默认安装 embedding 或修正降级行为为 fail-closed |
| 2.3 | max-over-all-sources 破坏归因 | 算法 | 按 itemId 键控 resultTexts，逐引用比对 |
| 2.4 | 词袋对极性/量化盲视 | 算法 | 加确定性数值/单位/否定/方向检查 |
| 2.10 | claim-evidence 链无校验 | 算法 | 校验 itemId∈universe、claim∈report、claim↔excerpt 相似度 |
| 5.1 | EvidenceStore saveNote 吞错误 | 健壮 | saveNote 应 reject；trackSave 清理应生效 |
| 5.4 | Pipeline checkpoint 索引启发式 | 健壮 | 正确跟踪 phase/sub 索引；阶段间重置 |
| 5.5 | already_running 无 TTL | 健壮 | 加租约/心跳；关闭窗口时 cancel |
| 5.6 | OpenAlex 失败≡无新论文 | 健壮 | 区分错误与空；加重试+退避+健康标记 |
| 5.7 | 游标先于事件持久化 | 健壮 | 反转顺序：先写事件后推进游标 |
| 5.8 | inject 超时 digested-before-checkpoint | 健壮 | 先 checkpoint 后 markDigested；取消输的 promise |

#### S1 / Critical（严重，尽快修）

| # | 发现 | 维度 |
|---|------|------|
| 2.5 | MetadataVerifier 风险倒置 | 算法 |
| 2.6 | 作者验证缺失；resolver 制造幻觉 | 算法 |
| 2.7 | verifyCitations R10 停用词检测器 | 算法 |
| 2.8 | _readNoteIds fail-open | 算法 |
| 2.9 | claimIdHash ~31 位 + 200 字符截断碰撞 | 算法 |
| 2.11 | 空链与干净不可区分 | 算法 |
| 3.1-3.5 | 学术方法不足（NLI/跨模型/ground-truth 缺失） | 科学 |
| 4.1 | 9/14 灵魂不可达 | 可用 |
| 4.2 | 静默失败信任杀手 | 可用 |
| 4.3 | 第二大脑营销-现实差距 | 可用 |
| 5.9 | isCritical 跨 session UI 覆盖 | 健壮 |
| 5.10 | deleteSession 销毁 Zotero 集合 | 健壮 |
| 5.11 | 全局 Facts 污染 + 无验证门 | 健壮 |
| 5.12 | clearSoulMemory 谎言 / clearAllMemory 过删 | 健壮 |

#### S2 / Major（重要）

| # | 发现 | 维度 |
|---|------|------|
| 4.4 | 成本不透明 | 可用 |
| 5.2 | archivedKeys 持久化阻塞重归档 | 健壮 |
| 5.3 | merged note 竞态 | 健壮 |

### 6.2 修复优先级（最高杠杆优先）

**第一优先级——语言 + 可见性（非算法，最高杠杆）**：

1. **停止称输出"verified"**。改为"citation-checked and source-grounded, expert review required"。每份 Deep Research 报告加持久 caveat banner，明确管线保证和不保证的。
2. **让每个验证降级路径用户可见**。每个验证路径的 `catch { /* non-blocking */ }` 改为发出可见的 "⚠ 验证已降级：X" 标记。在 confidence 旁加"layers actually executed / links parsed / items checked"遥测。
3. **实现 role-to-soul 推荐器**（personas 文档已设计但未实现），让 9 个不可达灵魂可发现。

**第二优先级——算法正确性（S0 critical）**：

4. **F2.3（按 itemId 键控）**——最小改动最大正确性回报，让误归因变得可检测。
5. **F2.1/F2.2（替换 Jaccard 为非对称度量 + 修死工具 id + 加缺失读取器）**——否则 chat 路径声明验证器比无用更糟。
6. **F2.4（确定性数值/单位/否定/方向检查）**——便宜、无需 LLM、针对科学写作中真正重要的错误类。
7. **F2.10/F2.11（校验声明链接 + 呈现解析失败计数）**——让空链可见区别于干净。

**第三优先级——健壮性 S0**：

8. **F5.1（saveNote 应 reject）**；**F5.4（checkpoint 索引）**；**F5.5（already_running TTL）**；**F5.6/F5.7（追踪错误处理 + 游标顺序）**；**F5.8（inject 检查点顺序）**。
9. **F5.10（deleteSession 不销毁集合）**；**F5.12（clearSoulMemory 实际清除或诚实标注）**。

**第四优先级——科学方法升级**：

10. **F3.1（NLI/entailment 替代 Jaccard）**；**F3.2（审核员用不同模型家族 + reject 阻断）**；**F3.4（DOI 解析优先于 trigram）**。

---

## 7. 对产品定位的根本性反思

### 7.1 核心张力

Leadero 面临一个根本张力：**验证体系的营销承诺（"不信任 AI 输出"、"引用可验证"）远超其技术实现（词袋重叠 + 同模型自审）**。

这不仅是 bug——是**架构选择**。用 LLM 验证 LLM、用词袋捕获语义、用静默降级保证"永不崩溃"——每个都是合理的工程取舍，但**组合**起来产生一个能在学术最重要失败模式上制造高置信错误答案的系统。

### 7.2 两条路径

**路径 A——补强验证（技术路径）**：
- 引入 NLI/entailment 模型做声明-源文蕴含判定
- 跨模型家族审核（作者=GPT 级，审核员=Claude 级）
- 确定性数值/否定/方向检查
- DOI/标识符解析优先
- 校准集 + 测量 FPR/FNR
- 阻断式 reject 门

**路径 B——诚实定位（语言路径）**：
- 降级"verified"为"citation-checked, expert review required"
- 每个报告加 caveat banner 明确边界
- 验证降级可见化
- 把"第二大脑"重新定位为"AI 辅助研究草稿工具"而非"能思考的研究引擎"

**建议**：路径 B 是前提，路径 A 是目标。在验证体系真正达到学术级可信前，过度承诺的文档和静默通过的行为模式正在**主动损害用户信任**——而信任是学术工具的唯一货币。

### 7.3 最重要的一句话

> 一个在用户最需要它可靠的场景（学术写作中的细微语义错误）上静默通过的验证系统，比没有验证系统更危险——因为它禁用了读者本应有的适当怀疑。

---

## 附录 A：学术文献引用

| 引用 | 论点 |
|------|------|
| [Janiak et al. 2025 (EMNLP)](https://aclanthology.org/2025.emnlp-main.1761.pdf) | 词汇重叠与人类判断不一致，高估方法有效性 |
| [Marturi et al. 2025](https://ceur-ws.org/Vol-4038/paper_356.pdf) | 启发式词汇方法难以捕获科学文本语义不一致 |
| [Farquhar et al. 2024 (Nature)](https://www.nature.com/articles/s41586-024-07421-0) | SOTA 用语义不确定性检测幻觉 |
| [arXiv:2506.05243](https://arxiv.org/html/2506.05243v1) | SOTA 用 NLI/entailment 检测幻觉 |
| [arXiv:2311.10054](https://arxiv.org/html/2311.10054v2) | 人格提示不改善 LLM 性能 |
| [arXiv:2607.08065](https://arxiv.org/html/2607.08065v2) | 同模型一致性是正确性的差代理 |
| [TACL Self-Consistency](https://direct.mit.edu/tacl/article/doi/10.1162/TACL.a.625/136156/) | 位置偏见使同模型重审裁决部分是措辞产物 |
| [Hallucination overview](https://mbrenndoerfer.com/writing/hallucination-detection) | N-gram 重叠是原型级，应升级 NLI |

## 附录 B：关键代码位置索引

| 主题 | 文件:行 |
|------|---------|
| Jaccard 阈值 0.25（不可达） | `ClaimSourceVerifier.ts:35,251-268` |
| embedding fallback（默认不可用） | `ClaimSourceVerifier.ts:281-330`；`LocalEmbeddingProvider.ts` |
| max-over-all-sources（破坏归因） | `ClaimSourceVerifier.ts:91-103,170-177` |
| tokenizer（极性/量化盲视） | `ClaimSourceVerifier.ts:252-258` |
| trigram 标记带（风险倒置） | `MetadataVerifier.ts:95,105,117,125` |
| 作者验证缺失 + resolver 幻觉 | `MetadataVerifier.ts:4`；`CitationVerifier.ts:260-300,318-327` |
| verifyCitations R10 停用词检测器 | `citation-verification.ts:35-53,114-145,130-131` |
| _readNoteIds fail-open | `citation-verification.ts:97,104-108`；`writing-hooks.ts:209-221` |
| claimIdHash ~31 位 | `claimIdHash.ts:14-29` |
| claim-evidence 链无校验 | `ClaimEvidenceLinkParser.ts:62-86`；`shared-helpers.ts:98-113`；`EvidenceChain.ts:45-46` |
| AgentRouter.resolve() 死代码 | `AgentRouter.ts:332`；`sendMessage.ts:874` |
| HypothesisTree.fork() 零调用 | `HypothesisTree.ts:106`（全库无调用） |
| BeliefRevisor 只检测不降级 | `BeliefRevisor.ts:11-15,102,126,142` |
| Facts 全局（非 per-soul） | `MemoryManager.ts:35,43,58,73,88,95,101,128,165,175` |
| CrossSoulValidator 同模型 | `CrossSoulValidator.ts:62-79`；`types/soul.ts:2-13` |
| CorrectionLoop 仅英文关键词 | `CorrectionLoop.ts:97-108` |
| EvidenceStore saveNote 吞错误 | `EvidenceStore.ts:1041-1058,748-770` |
| Pipeline checkpoint 启发式 | `PipelineEngine.ts:232-245,753,1307` |
| already_running 无 TTL | `PipelineEngine.ts:114,302`；`HubWindowBridge.ts:182-201` |
| OpenAlex 失败≡空 | `sources.ts:268-299`；`_shared/http.ts:41-68` |
| 游标先于事件持久化 | `TrackingScheduler.ts:220,232-243` |
| inject 超时 digested-before-checkpoint | `research-task.ts:597-628` |
| deleteSession 销毁集合 | `PipelinePersistence.ts:124-145` |
| isCritical 跨 session 覆盖 | `useProgressEvents.ts:62-69,215-270` |
| clearSoulMemory no-op | `MemoryStore.ts:308-321` |
