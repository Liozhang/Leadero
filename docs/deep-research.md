# Deep Research

当你给 Leadero 一个研究问题时，它不只是搜几篇论文给个摘要。它执行一个完整的五阶段研究管线，逐维度深入调查，构建结构化大纲，逐节撰写带引用的报告，并验证每条声明是否真实——整个过程证据持久化，不受上下文限制。

> **技术实现细节**：2026-08-19 已发布白盒化报告 [`deep_research_whitebox_report.md`](./archive/deep_research_whitebox_report.md) 与可行性评估 [`deep_research_whitebox_feasibility.md`](./archive/deep_research_whitebox_feasibility.md)，包含用户感知、干预点、系统实现与剩余差距。本文档为产品层管线概述。

## 五阶段管线

```
问题输入
  ↓
Phase 1: Exploration（探索）    — 文献库概览，识别关键研究维度
  ↓
Phase 2: Deep Dive（深潜）      — 每个维度独立深入调查
  ↓
Phase 3: Outline（大纲）        — 基于调查结果构建结构化大纲
  ↓
Phase 4: Section Writing（写作）— 逐节撰写，每句附引用
  ↓
Phase 5: Review（审校）         — 全文验证，交付完整报告
```

### Phase 1: Exploration

Agent 首先对你的文献库进行全景扫描，识别其中与研究问题相关的**关键研究维度**。每个维度代表一个独立的研究方向或争论角度——例如"方法论分歧"、"数据集选择"、"理论框架演变"等。最多识别 10 个维度（`MAX_DIMENSIONS=10`），确保覆盖充分但不失控。

### Phase 2: Deep Dive

对每个已识别的维度，Agent 独立进行深入调查。每个深潜任务包括：
- 检索该维度下最相关的论文
- 提取关键发现、方法、数据和结论
- 记录不同论文之间的共识与分歧
- 将证据持久化到 EvidenceStore，不依赖上下文窗口

### Phase 3: Outline

基于所有维度的调查结果，Agent 构建结构化大纲。大纲层次清晰，每个章节对应一个研究维度或跨维度主题。最多 10 个章节（`MAX_SECTIONS=10`），确保报告聚焦而不冗长。

### Phase 4: Section Writing

逐节撰写报告。每个章节的写作过程：
- Agent 从 EvidenceStore 检索该章节关联的所有证据
- 关键声明附带 `[[itemId:N]]` 格式的引用标记
- 引用关联到你的 Zotero 文献库中的实际条目
- 支持引用网络构建，标注论文间引用关系

> **诚实说明**：并非每句声明都保证附带引用——未通过校验的引用会被移除（声明可能因此无引用）。引用校验确认的是"引用指向真实存在的条目"和"元数据未被捏造"，**不**确认"对该条目发现的解读正确"。

### Phase 5: Review

全文完成后，进入多层验证。深度研究不复用 AgentEngine 的对话级验证器，而是运行 pipeline 自有的简化路径：

1. **引用校验（pipeline `verifyCitations`）**：三级机械化核查——
   - 无效：`[[itemId:N]]` 指向的论文不在证据库中（移除并计入 confidence 损失）
   - 未读：引用的条目未被阅读工具实际读取过（移除）
   - 低相似度：声明文本与源证据摘录的 Jaccard 相似度过低（移除）
2. **元数据验证（`MetadataVerifier`）**：同步、只读、零 LLM 成本。检测 `[[itemId:N]]` 附近的标题/年份是否与 Zotero 记录一致（标题用 trigram 相似度，年份直接比较）。这是唯一能捏造标题/年份的机制，因此在 review 阶段始终运行。
3. **交叉灵魂审核（Cross-Soul Validation）**：使用 `peer-reviewer` 灵魂（与作者截然不同的认知立场）对报告整体质量、论证完整性、声明强度进行审核。审核器只能调用只读工具（`get-item-notes`、`get-pdf-text` 等），不能修改任何数据。

审核完成后，**CrossSoulValidator** 产出结构化结果（findings、overallAssessment、claimCritiques）。审核结果通过 **CorrectionLoop** 转化为结构化修订建议——基于关键词匹配（非 AI 调用），支持六种操作：`add_evidence`（补强证据）、`restructure`（重组段落）、`clarify`（澄清表述）、`remove_claim`（删除无支撑声明）、`strengthen`（强化论证）、`general`（一般修订）。修订建议以 warning 形式呈现给用户作为人工修订参考，当前不会自动回送写作 Agent 执行。

详见 [Verification →](verification.md)

## 证据持久化

深度研究的核心创新在于：**证据不依赖上下文窗口**。

LLM 的上下文窗口有限——一次对话塞不下几十篇论文的全文。Leadero 通过 EvidenceStore 解决了这个问题：

- 每次工具调用（阅读论文、搜索标注等）的结果**异步写入 Zotero 笔记**
- 后续阶段通过语义检索从 EvidenceStore 拉取相关证据
- 上下文压缩时，已持久化的证据不会丢失
- 可追溯的声明附引用标记，可还原到发现它的研究过程（未通过校验的引用会被移除，对应声明不再可溯源）

这意味着深度研究可以处理任意规模的文献库——读 100 篇论文和 10 篇论文，Agent 的工作流程不变。

## 引用网络

Deep Research 构建论文间的引用关系图：

- 在调查过程中自动记录 A 引用 B、A 反驳 C 等关系
- 用于在报告中标注"该发现后续被 X 证实/质疑"
- 帮助识别研究演进路径和关键节点论文

## 研究图谱追踪

ResearchGraphTracker 追踪每个维度的贡献：

- 哪些论文为哪个维度提供了证据
- 维度之间的交叉引用和重叠
- 最终报告中每个结论的完整证据链

这确保了报告的**可溯源性**——任何结论都能还原到发现它的研究过程。

## 学术 Agent 能力

Leadero 的研究 Agent 不只是按部就班执行预设流程——它具备认知层能力：维护假设分支、追踪证据矛盾、显示语义进度、中断后恢复认知状态。

### HypothesisTree（研究假设树）

Agent 在探索过程中主动维护研究假设的分支树：

- **fork**：从现有假设分叉出新的研究方向
- **abandon**：放弃被证据证伪的假设（保留记录用于复盘）
- **complete**：标记被证据充分支撑的假设为已完成
- **checkpoint 持久化**：每次状态变更写入 SQLite，不受上下文压缩或会话中断影响

这意味着 Agent 不会陷入"先入为主"——它主动探索多个可能的解释路径，根据证据动态调整探索方向。

### EvidenceChain（证据链）

每条声明与支撑它的证据之间建立双向链接：

- **正向**：声明 → 支撑它的证据条目（含来源段落、 itemId）
- **反向**：证据 → 它支撑的所有声明
- **矛盾检测**：当同一声明出现相互冲突的证据时，系统自动检测两种矛盾类型：
  - `direct`：同一声明的两条证据直接对立
  - `medium_conflict`：证据之间存在间接张力（如不同条件下结论相反）

矛盾被检测后会在报告中显式标注，而非被掩盖或调和。

### 语义进度指示

研究执行期间，UI 实时显示进度方向 hint（不只是百分比）：

- **在轨**：按预期方向推进
- **探索**：正在扩展研究范围
- **收窄**：正在聚焦核心问题
- **卡住**：证据不足或维度间循环
- **转向**：因证据冲突调整研究方向

同时实时显示关键 metrics：已收集的证据数、覆盖的维度数、识别的关键发现数。用户随时知道 Agent 在做什么、为什么这么做。

### CognitiveResume（认知恢复）

研究任务被中断后（用户切换、Zotero 重启、错误退出），重启时 **CognitiveResumeBuilder** 自动重建 Agent 的认知状态：

- 已完成的维度及其关键发现
- 当前正在调查的维度与已收集的证据状态
- HypothesisTree 的当前分支结构
- EvidenceChain 中已建立的声明-证据链接

Agent 从中断点继续，而不是从零开始重新探索整个文献库。

### 证据面板（Evidence Map）

完成态报告新增 **Evidence Map** 标签页：以扁平条目列表形式呈现所有证据条目（标题、类型、摘录、来源），并提供三项统计（条目数 / 已链接条目数 / 矛盾数）。矛盾检测来自 EvidenceChain 的 `detectContradictions` 结果。

> **当前状态（Phase A）**：列表视图，非图谱可视化。声明-证据双向链接数据（EvidenceChain）已在后端建立并用于矛盾检测，但尚未在前端以图谱/力导向图形式呈现。图谱可视化是 Phase B 规划。

## 技术参数

| 参数 | 默认值 | 说明 |
|---|---|---|
| MAX_DIMENSIONS | 10 | 最大研究维度数 |
| MAX_SECTIONS | 10 | 报告最大章节数 |
| 证据存储 | Zotero 笔记 | 异步、持久化 |

---

> 深度研究由 `PipelineEngine` 编排，各组件协同：`EvidenceStore`（证据持久化）、`CitationNetwork`（引用图谱）、`ResearchGraphTracker`（维度归因追踪）、`CrossSoulValidator`（交叉灵魂审核）、`CorrectionLoop`（审核结果转修订指令）、`EvidenceChain`（声明-证据双向链接与矛盾检测）、`HypothesisTree`（假设分支树）、`PipelineProgressManager`（语义进度指示）、`CognitiveResumeBuilder`（中断认知恢复）。