# Verification

Leadero 不信任 AI 输出：在交付结果前后，多个验证层会核查引用有效性、声明溯源、元数据真实性与整体论证质量。验证按场景启用——**普通对话**走完整三层 + 交叉灵魂审核；**深度研究（Deep Research）**走简化路径（pipeline 自有的引用校验 + 元数据校验 + 交叉灵魂审核）。

## 为什么需要验证

LLM 会产生幻觉：编造不存在的论文、歪曲源文含义、捏造作者和年份。在学术场景中，这类错误不仅无用，而且有害——一条编造的引用可能毁掉整篇综述的可信度。

Leadero 的验证系统在设计上不信任 AI 输出，每层独立核查。前三层是机械化自动核查（引用 / 声明 / 元数据），第四层是基于不同认知立场的语义审核。

## 按场景启用

```
普通对话（Chat）
  ↓
CitationVerifier    — 这些论文真的在你的文献库里吗？
  ↓
ClaimSourceVerifier — 这句话真的与源文本一致吗？
  ↓
MetadataVerifier    — AI 是否捏造了标题或年份？
  ↓
CrossSoulValidator  — 换一个认知立场，这份回答站得住吗？

深度研究（Deep Research，5 阶段管线）
  ↓
pipeline verifyCitations — 三级引用校验（无效 / 未读 / 低相似度）
  ↓
MetadataVerifier         — 标题/年份真实性（review 阶段运行）
  ↓
CrossSoulValidator       — peer-reviewer 灵魂审核整份报告
  ↓
CorrectionLoop           — 审核结果转为修订建议（以 warning 呈现）
```

> **注意**：深度研究不复用 AgentEngine 的 CitationVerifier / ClaimSourceVerifier，因为 pipeline 在 `buildResult` 阶段运行自己更贴合管线的 `verifyCitations`（三级：无效 itemId / 未读源 / 低相似度）。MetadataVerifier 是同步、只读、零 LLM 成本的，因此即使在深度研究中也始终运行——它是唯一能拏捏造标题/年份的机制。

---

## Layer 1: CitationVerifier — 引用有效性

**验证内容**：输出中的引用是否指向文献库中真实存在的论文。

**两阶段验证**：

### 阶段一：`[[itemId:N]]` 格式验证
Leadero 使用 `[[itemId:N]]` 格式的内部引用。CitationVerifier 直接查询 Zotero 数据库，确认每个 `itemId` 对应的条目确实存在且未被删除。

### 阶段二：(Author, Year) 格式解析
当引用以人类可读的 (Author, Year) 格式出现时，CitationVerifier 将其与文献库中的实际条目进行匹配解析。无法匹配到任何条目的引用将被标记为"未验证"。

**失败处理**：标记为 `[INVALID]`（条目不存在）或记录为 `unverified` 警告（条目存在但未被工具检索过）。

---

## Layer 2: ClaimSourceVerifier — 声明溯源

**验证内容**：AI 生成的每条声明是否与它所引用的源文本一致。

**工作机制**：

1. 找到输出中每条声明关联的引用（来自 Layer 1）
2. 从缓存的阅读工具结果中检索对应论文的源文本
3. 计算声明文本与源文本的 **Jaccard 相似度**
4. 相似度 ≥ 0.25 → 通过；< 0.25 → 标记为"可能与源文不一致"

**为什么是 Jaccard 相似度**：
Jaccard（交集/并集）测量词级别重叠，对 AI 改写/摘要具有合理容忍度——它不要求逐字匹配，但能有效捕获语义漂移。阈值 0.25 经实践校准：过低无法过滤幻觉，过高会将合理的改写误判为问题。

警告类型：`unverified_claim`（声明与源文本不匹配）、`unread_source`（引用的条目未被阅读工具实际读取过）。

---

## Layer 3: MetadataVerifier — 元数据交叉校验

**验证内容**：AI 输出中提及的论文标题、作者、年份等元数据是否与文献库中的实际记录一致。

**核心检查项**：

| 检查项 | 方法 | 阈值 |
|---|---|---|
| **标题匹配** | Trigram 字符相似度 | 需达合理匹配 |
| **年份匹配** | 直接比较 | 必须一致 |
| **作者匹配** | 姓名归一化后比较 | 重要作者需匹配 |

**Trigram 标题比较**：
将标题拆分为连续三字符组（trigram），计算 AI 输出标题与数据库标题的 trigram 重叠率。这种方法对微小拼写差异和词序变化有一定容忍度，同时能有效检测完全捏造的标题。

**失败处理**：标记为 `metadata:mismatch`，显示 AI 声称的元数据 vs 数据库中实际的元数据。

---

## Layer 4: CrossSoulValidator — 交叉灵魂审核

**验证内容**：前三层只检查"事实对不对"——引用是否存在、声明是否能溯源、元数据是否一致。但一份报告可能引用全部真实、声明全部能溯源，**整体论证仍然是薄弱的**：过度概括、证据选择性偏倚、忽略对立观点、逻辑跳跃。

Layer 4 用一个**与作者截然不同的灵魂**重新审核整份报告。Leadero 默认使用 `peer-reviewer` 灵魂——其认知立场是怀疑、挑刺、寻找漏洞，而非协助完成。

**工作机制**：

1. **CrossSoulValidator** 派发独立子 Agent，加载 `peer-reviewer` 灵魂
2. 审核 Agent 只能调用**只读工具**：`get-item-notes`、`get-pdf-text`、`search-items`、`semantic-search` 等读取类工具，不能修改、写入、删除任何数据
3. 审核 Agent 阅读完整报告 + 抽样原始证据，对照源文判断
4. 产出结构化审核结果：
   - **findings**：发现的问题列表（每条带位置、类型、严重程度）
   - **overallAssessment**：整体质量评估
   - **claimCritiques**：针对具体声明的批评（哪条声明、问题是什么、应如何处理）

**与前三层的关键区别**：前三层是机械化字符串/相似度匹配（确定性强但机械），Layer 4 是基于语义与领域理解的整体判断——它能识别前三层无法发现的问题，例如"该结论只在特定数据集上成立却被写成普适规律"。

---

## CorrectionLoop — 审核结果转修订建议

Layer 4 产出的审核结果被转化为结构化修订建议，以 warning 形式呈现给用户作为人工修订参考。

> **重要**：当前实现中，修订建议**不会自动回送写作 Agent 执行**，也不会触发再一轮验证。这是一个有意的工程取舍——自动修订闭环会显著增加 Phase 5 的成本（额外一轮 agent.execute，30k–100k tokens）与复杂度（resume 重入、截断处理），而当前的基础版本已能将审核发现完整、结构化地呈现给用户。后续如需真正的自动修订闭环，会在 review phase 后引入受控的迭代机制（受 `maxIterations` 约束）。

**工作机制**：

1. **CorrectionLoop** 接收 Layer 4 的结构化审核结果（`ReviewResult`）
2. 对每条 finding，基于**关键词匹配**（非 AI 调用）分类为修订操作
3. 生成结构化修订指令（`RevisionPlan`），渲染为人类可读的 markdown
4. 该 markdown 作为 warning 推入报告的 warnings 列表，用户在完成态报告的 warnings 面板中可见

**六种修订操作**：

| 操作 | 触发关键词（示例） | 行为 |
|---|---|---|
| `add_evidence` | "证据不足"、"需要更多支撑"、"缺乏引用" | 建议补充支撑证据 |
| `restructure` | "结构问题"、"段落顺序"、"重组" | 建议重组段落结构 |
| `clarify` | "表述不清"、"含义模糊"、"歧义" | 建议澄清表述 |
| `remove_claim` | "无支撑"、"删除"、"无法验证" | 建议删除无支撑声明 |
| `strengthen` | "论证薄弱"、"加强"、"强化" | 建议强化论证链 |
| `general` | 不匹配以上模式 | 一般修订，由用户自行判断 |

**为什么用关键词匹配而非 AI**：审核结果已经是结构化的，分类逻辑确定性强。再用一次 AI 调用既慢又不可靠（可能给出无法解析的操作），关键词匹配更快、更可控、更便宜。

---

## 验证结果呈现

验证结果在聊天界面与深度研究报告中以不同形式呈现：

- **绿色 ✓**：所有启用的验证层通过
- **黄色 ⚠**：部分声明未验证到源文（可能翻译/改写导致匹配失败），或 Layer 4 发现需修订但非致命问题，或元数据存在轻微不一致
- **红色 ✗**：引用无效或元数据捏造（确定性问题，需修正）

在深度研究报告中，所有 warnings（含 metadata mismatch、cross-soul findings、修订建议、停滞/质量警告）都聚合在完成态报告的 warnings 面板中。

---

> 验证由多个独立模块执行：`CitationVerifier`（引用有效性，对话模式）、`ClaimSourceVerifier`（声明溯源，对话模式，支持双向链接与矛盾检测）、`MetadataVerifier`（元数据交叉校验，对话 + 深度研究均运行）、`CrossSoulValidator`（交叉灵魂审核，使用 `peer-reviewer` 灵魂 + `parseReview`/`reviewPrompt` 产出结构化结果）。深度研究另运行 pipeline 自有的 `verifyCitations`（三级引用校验）。审核结果由 `CorrectionLoop` 基于关键词匹配转化为六种修订建议，作为 warning 呈现。对话模式集成在 `AgentEngine` 执行循环中；深度研究在 pipeline 的 review phase 与 buildResult 中运行。