# Coding Agent Harness vs Academic Agent Harness：根本性异同深度分析

> 基于四个独立专家角色（系统架构师、AI Agent 研究员、学术工作流专家、产品设计师）的并行深度分析，综合而成。分析对象包括 Claude Code、Cursor、Aider（Coding Agent）和 Leadero（Academic Agent）的实际实现。

---

## Executive Summary

两种 Agent Harness 的表面架构相似——都是 LLM + Tool Calling + Context Management + ReAct Loop。但深入分析后，它们在**认识论层面**存在根本性分野：

- **Coding Agent Harness** 的核心抽象是 **"执行直到收敛"** — 演绎问题求解的工程化。环境（编译器/测试）是免费的、确定性的 oracle，harness 设计追求**效率**。
- **Academic Agent Harness** 的核心抽象是 **"建立可靠的证据链并形成可信结论"** — 归纳知识建构的工程化。没有外部 oracle，必须自建认知可信度，harness 设计追求**可信度**。

这一分野不是设计偏好，而是**认识论使然**。演绎推理天然有 oracle（编译器），归纳推理天然没有（真理需要共同体裁定）。这一不对称性派生出所有下游的架构差异。

---

## 一、执行模型：收敛性闭环 vs 发散-收敛混合循环

### 1.1 Coding Agent：单调收敛的短周期闭环

```
Spec → Decompose → Edit → Compile/Test → Diagnose → Patch → Converge
```

**核心特征**：
- **目标态先验存在**：编译通过、测试通过——这些 ground truth 在 agent 启动前已定义。agent 的任务是**减少当前状态与目标态的距离**，本质是演绎推理下的搜索问题。
- **每步都有 oracle**：编译器/解释器是天然的、确定性的、即时的外部裁判。LLM 不需要"自洽性检查"，环境直接告诉它对错。
- **回滚廉价**：`git diff`、`git reset` 让 agent 低成本撤销任何尝试，鼓励激进探索。
- **任务边界清晰**：PR 描述、issue 文本就是终止条件，"完成"是二值判断。
- **典型周期**：秒级到分钟级。一个 bug 通常 3-10 轮迭代即可收敛。

### 1.2 Academic Agent：广度优先 + 深度可变的长周期探索

```
Question → Survey → Hypothesize → Gather Evidence → Synthesize → Argue → Review
```

**核心特征**：
- **目标态是涌现的**：研究问题开始时往往模糊（"transformer 在医学影像中的应用"），其"答案"在 agent 完成之前并不预先存在。agent 同时在**发现问题和解决问题**。
- **没有外部 oracle**：验证器只能检查**形式正确性**（引用 ID 存在、claim 与 evidence 文本相似度），不能检查**实质正确性**（claim 是否真的被论文支持）。
- **回滚昂贵**：一旦综述包含错误论证，"撤回"意味着重新调研，不是 `git reset`。
- **终止条件模糊**：`qualityGate` 只是启发式警告，不是硬性通过条件。"足够好"是连续光谱，不是二值判断。
- **典型周期**：小时到天到周级。跨会话、跨重启的中断恢复是必须的。

### 1.3 ReAct 循环的信号差异

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| **Observe 信号强度** | 强且确定性（编译错误含行号和类型） | 弱且概率性（搜索结果列表不直接指示对错） |
| **Act 后的反馈延迟** | 毫秒级（编译/测试） | 秒到分钟级（搜索+解析+分析） |
| **状态空间** | 有限且结构化（受影响的文件） | 无限且非结构化（可能的文献集合） |
| **循环终止** | tests pass（二值） | evidence sufficient + coverage adequate（模糊多维） |
| **广度-深度权衡** | 深度优先（聚焦 bug 修复） | 广度+深度混合（维度并行探索） |
| **探索哲学** | "做最少必要的事" | "主动扩展探索"（信息不完备性使然） |

---

## 二、认知架构：演绎闭环 vs 归纳开环

### 2.1 认知拓扑的根本差异

**Coding Agent 的认知拓扑**是**强反馈闭环**——每一步都有外部裁判即时纠正。LLM 的角色是"策略选择器"，不需要承担"真值判定"职责。错误 CoT 的代价低——下次迭代会被编译器纠正。

**Academic Agent 的认知拓扑**是**弱反馈开环**——LLM 同时承担"策略选择"和"真值判定"双重角色。错误 CoT 的代价极高——错误论证一旦写入报告，后续段落会基于该论证继续推演，形成**幻觉链**（hallucination cascade）。

### 2.2 Soul/人格系统的必要性

Coding Agent 不需要"人格"——编码任务的认知模式相对单一（演绎+工具调用）。即使 Cursor 的 composer agent 有人格，也是装饰性的。

Academic Agent 必须通过**人格注入认知方法论**，因为 LLM 没有内建的学术训练（Ph.D. 训练实际就是在做这件事）：

| Soul | 注入的认知方法论 | 对应的学术角色 |
|------|---------------|--------------|
| `peer-reviewer` | "Observation → Why it matters → Suggested fix" 结构化批判 | 同行审稿人 |
| `devils-advocate` | "Steel-man before attacking" 反 confirmation bias | 反方辩手 |
| `synthesis-agent` | "Clearly distinguish between what papers say vs. your inference" 证据-推断分层 | 综述作者 |
| `writing-coach` | 结构、语气、连贯性指导 | 写作教练 |
| `lab-senior` | 研究方向判断、方法论建议 | 实验室前辈 |

这些 soul 本质上是**用 prompt 注入认知方法论**。它们不是"子任务执行者"，而是**认知立场**——同样的 evidence，不同 soul 看到的东西完全不同。

### 2.3 Chain of Thought 的角色差异

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| CoT 主要作用 | 子任务规划、debug 假设生成 | 假设形成、论证结构、反事实推理 |
| 错误 CoT 的代价 | 低（下次迭代被编译器纠正） | 高（错误论证写入最终报告） |
| CoT 的外部化 | 代码本身是部分 CoT | 必须显式写入报告，成为产出物 |
| CoT 需要注入的方法论 | 无（编码方法论是通用的） | 需要（学术方法论是领域特定的） |

---

## 三、工具系统：操作外部世界 vs 操作知识空间

### 3.1 操作对象的根本差异

| 维度 | Coding Agent 工具 | Academic Agent 工具 |
|------|------------------|-------------------|
| **操作对象** | 外部世界（文件、进程、git） | 知识空间（文献、引用、证据、图谱） |
| **工具输出语义** | 执行结果（success/fail + stdout） | 证据（需归档、需引用、需验证） |
| **幂等性** | 多数幂等（git checkout、文件读写） | 多数非幂等（搜索结果随时变化） |
| **副作用可见性** | 直接（文件变化、进程退出码） | 间接（知识库变化、引用网络变化） |
| **工具可用性** | 静态（几乎总是可用） | 动态（feature-gated + health-aware + provider-dependent） |

### 3.2 工具编排的依赖强度

**Coding Agent**：工具间依赖弱。`read_file` 和 `edit_file` 没有强制顺序约束，agent 自由组合。

**Academic Agent**：工具编排有严格的阶段依赖：
- Phase 1 (Exploration) 只能用搜索工具
- Phase 2 (Investigation) 只能用阅读+验证工具
- Phase 3 (Outline) 只能用量化工具
- Phase 4 (Writing) 只能用引用+写作工具
- Phase 5 (Review) 只能用验证工具

这种 phase-aware 工具白名单在 Coding Agent 中不需要——coding 的工具始终全部可用。

### 3.3 工具调用的验证模式

**Coding Agent（即时编译验证）**：
```
edit_file() → run_tests() → pass? continue : fix
```
工具自身就是验证工具。验证是同步的、确定性的。

**Academic Agent（延迟引用验证）**：
```
search_papers() → archive_to_evidence() → read_pdf() → verify_claim_at_output_time()
```
工具执行时积累证据，最终输出时才验证。这是**延迟验证**。

---

## 四、证据链（Evidence Chain）：学术 Harness 的第一公民

这是学术 harness 与 coding harness **最大的架构性差异**。Coding Agent 没有对应概念。

### 4.1 为什么证据链是第一公民

| 特征 | Coding 的"证据" | Academic 的证据 |
|------|---------------|----------------|
| **获取成本** | 极低（跑测试即可） | 高（PDF 全文获取耗时数十秒，webpage 可能失败） |
| **可重放性** | 完全可重放（测试永远跑同样结果） | 不可重放（webpage link rot，搜索结果变化） |
| **可追溯性** | 无需追溯（代码没有"来源"） | 必须（每个 claim 需回溯到原始来源的精确位置） |
| **可累积性** | 不需要（代码库就是当前状态） | 必须（跨阶段、跨会话需要复用） |
| **可反驳性** | 无（test pass 不会被"推翻"） | 有（新论文可能推翻旧结论） |

### 4.2 证据链对 Harness 架构的五个派生需求

1. **Evidence Store 作为持久化层**：不能依赖 context window（会被压缩），必须持久化到外部存储（SQLite/Zotero Notes）
2. **闭式引用宇宙**：写作阶段限制 agent 只能引用 evidence store 中存在的 itemId，防止 hallucination
3. **置信度分级**：PDF 原文 = high，webpage = medium，搜索结果摘要 = low。不是 boolean，是连续光谱
4. **跨会话持久化**：研究中断后恢复，证据链不能丢失
5. **版本化与反驳**：证据一旦归档不应被覆写，只能被新证据反驳（contradiction 链）

### 4.3 Claim-Level 验证

学术引用的验证远比代码引用复杂：

- **代码引用**：`import { foo } from './bar'` — IDE 立即解析，不存在 = 编译错误
- **学术引用**：`[[itemId:N]]` 声称论文 N 支持 claim X — 需要语义级匹配判断

目前能做到的是**词袋匹配**（Jaccard 相似度），更高层的语义验证（claim 是否被原文恰当支持）仍需人工判断。

---

## 五、上下文管理：引用感知 vs 引用无关

### 5.1 上下文可重建性

**Coding Agent 的上下文是可重建的**：重新读文件即可恢复全部理解。丢弃对话历史不影响代码状态。

**Academic Agent 的上下文是不可重建的**：一旦丢失"我为什么认为 X 论文支持 Y 结论"这个推理链，信息就永久丢失了——论文本身还在，但**对论文的解读和推理**只存在于 context 中。

### 5.2 四层上下文架构的必要性

Academic Agent 需要四层上下文管理，Coding Agent 只需要一层：

| 层级 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| **预算分配** | 简单（当前文件 + 对话历史） | 复杂（system prompt → history → per-item budget → output reserve） |
| **渐进截断** | 滑窗（最近 N 轮） | 引用感知（基于 age/size/tool_importance 评分，保留 `[[itemId:N]]`） |
| **应急压缩** | 简单截断 | 三级降级：AI 摘要 → 引用恢复 → 硬截断 |
| **会话压缩** | 不需要 | 必须（保留 8 个维度，强制保留所有 `[[itemId:N]]`） |

### 5.3 引用恢复机制

Academic Agent 特有的需求——context 压缩后必须恢复论文引用信息：

```
原始消息: "根据 Smith 2023 的研究，transformer 在 X 任务上比 CNN 提升 15% [[itemId:42]]"
  ↓ 压缩
摘要: "已读 3 篇论文，覆盖 transformer 和 CNN 对比"
  ↓ 引用恢复
恢复后: "已读 3 篇论文 [[itemId:42]] [[itemId:55]] [[itemId:61]]，覆盖 transformer 和 CNN 对比"
```

Coding Agent 不需要这种机制——代码不需要"引用恢复"。

---

## 六、验证系统：内嵌于循环 vs 外挂于循环

### 6.1 验证的内嵌性差异

**Coding Agent 的验证是内嵌于执行循环的**：
```
edit → compile → pass? → next | fail → inject error → retry
```
验证失败立即改变执行路径。验证是驱动循环的核心。

**Academic Agent 的验证目前是外挂于执行循环的**：
```
tool → archive → ... → final output → verify → annotate warnings
```
验证失败只标注，不影响已完成的执行路径。验证不参与循环控制。

这是两个 harness **最大的架构分水岭之一**。改进方向是分层嵌入：
- Tier 1 Runtime：每轮工具调用后轻量检查
- Tier 2 Phase：phase 完成时结构检查（qualityGate）
- Tier 3 Final：最终输出时语义检查（当前已有）

### 6.2 验证信号的强度差异

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| **验证主体** | 机器（编译器、测试套件） | 混合（机器做形式检查，人类做学术判断） |
| **验证时机** | 即时 | 延迟 |
| **验证结果** | boolean（pass/fail） | continuous（confidence score）+ warnings |
| **验证粒度** | 文件/函数/行级 | claim 级（但当前只有 citation 级） |
| **错误代价** | 低（重试即可） | 高（需要重新推理、重写下游论证） |

### 6.3 Hallucination 的不对称性

Coding Agent 的 hallucination 通常是**自纠错的**：编造的 API 会导致编译错误，下一轮被环境强制纠正。

Academic Agent 的 hallucination 是**自我强化的**：基于幻觉论文写出论证后，后续段落基于该论证推演，形成**幻觉链**。验证只能检测明显的不匹配（Jaccard 阈值），无法发现"原文说了这个，但被剥离了关键限定条件"的微妙扭曲。

---

## 七、记忆与知识持久化

### 7.1 记忆模型的根本差异

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| **主要持久状态** | 代码库（外部、结构化、可重建） | Evidence chain（需主动维护、不可丢弃） |
| **工作记忆** | 当前任务上下文（可丢弃） | 研究意图 + 已建立的证据图（不可丢弃） |
| **跨会话记忆** | CLAUDE.md（声明式配置） | Profile + Experience + Brain（学习型记忆） |
| **知识时效性** | 强（git 版本化，单调演化） | 弱（论文可能被撤稿、被新研究推翻） |

### 7.2 代码即状态 vs 知识即状态

Coding Agent 的"记忆"由三层构成：
1. 代码库本身（所有知识都在代码里，重新读即可恢复）
2. 会话上下文（可压缩、可丢弃）
3. CLAUDE.md（声明式项目配置）

Academic Agent 的"记忆"是内化的、不可重建的：
- "已读过的论文"、"已形成的假设"、"已否定的方向"——这些是 agent 的认知轨迹
- 论文本身在 Zotero 库中，但**对论文的解读**只存在于 context 或 evidence store
- 用户的认知画像需要长期建模（研究域偏好、方法论倾向）

### 7.3 信念修订（Belief Revision）

代码版本是**单调演化**的。研究知识是**辩证演化**的——新论文可能推翻旧共识。

这要求 Academic Agent 具备 Coding Agent 不需要的能力：**信念修订**。当新证据与已建立的事实矛盾时，harness 需要：
- 检测矛盾（Contradiction Detection）
- 评估矛盾强度（是补充修正还是根本推翻）
- 更新证据链（标记被推翻的结论，保留推理历史）

---

## 八、多 Agent 协作：分治 vs 正交

### 8.1 协作哲学的根本差异

**Coding Agent：分治模式（Divide and Conquer）**
- 主 agent 分析任务 → 分派子 agent 做独立子任务
- 子 agent 完成后返回结果给主 agent
- 子 agent 之间通常不直接通信
- 关系是**平等的、分工的**

**Academic Agent：正交模式（Orthogonal Perspectives）**
- 不是"分派子任务"，而是"对同一问题施加不同认知视角"
- peer-reviewer 看到的是漏洞，synthesis-agent 看到的是联系，devils-advocate 看到的是反例
- 关系是**对立的、交叉验证的**
- 对应学术界"同行评审"的本质——不是分工，而是不同视角的交叉检验

### 8.2 交叉验证作为架构组件

学术质量保证的核心是"异见者检验"。一个 soul 写的草稿，由**另一个认知立场对立**的 soul 检验，才能发现深层问题。

当前 Leadero 的 phase loop 是同 soul 自审（`shouldContinue` 由同一个 soul 判断），效果有限。真正的 cross-validation 需要：
- 写作 soul 产出 → peer-reviewer soul 审查 → 收集 review → writing-coach soul 修订
- 这需要 soul 之间的**结构化通信协议**（当前 soul 只是 system prompt，没有 IO 接口）

### 8.3 角色非对称性

Coding Agent 的子 agent 之间是平等的——每个子 agent 完成自己的子任务即可。

Academic Agent 的 soul 之间存在**否决层级**：peer-reviewer 可以否决 writing-coach 的输出，但反过来不行。这种非对称性在 coding agent 中不存在。

---

## 九、研究非线性：Hypothesis Tree 与认知迷路

### 9.1 方向级非线性

研究者读三篇 survey 后可能彻底放弃原假设，重写整个研究问题。这在 coding 中几乎没有对应物——程序员不会写完三个模块后决定"其实应该做另一个产品"。

### 9.2 维度级非线性

Phase 1 完成后才动态发现维度，这些维度对 Phase 1 已积累的搜索结果做**回溯性归属**。这种"先有数据后有分类法"的回填在 coding agent 中不存在。

### 9.3 结论级非线性

Phase 4 写作时发现证据矛盾，需要回到 Phase 2 重新调查。当前 PipelineEngine 不支持跨阶段回退（no phase rollback）——这是架构硬约束。

### 9.4 认知迷路检测

研究者"卡住"的信号是"连续 N 次搜索结果无新 learnings"。这需要：
- stagnation 检测（已有初步实现）
- 方向重定向建议（缺失）
- Hypothesis Tree 作为可分支、可版本化的数据结构（缺失）

---

## 十、用户交互与信任模型

### 10.1 信任模型的根本差异

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| **用户验证成本** | 低（运行代码即可） | 高（需查原文、核对引用） |
| **验证方式** | 机械自动化 | 半人工 |
| **信任门槛** | 低，输出即可执行 | 高，输出需二次校验 |
| **错误容忍度** | 高（编译器兜底） | 低（错误结论可能影响学术判断） |

### 10.2 干预粒度

**Coding Agent**：Tool-level 干预（用户决定是否运行命令），高频微调。

**Academic Agent**：Phase-level 干预（用户在方向性决策点审查），低频战略性。Tool-level 审批在学术场景会导致用户疲劳——一次性批准整个 pipeline 的工具集更合理。

### 10.3 进度可视化

**Coding Agent**：机械可计量——文件变更数、测试通过率、diff 行数。

**Academic Agent**：语义化、主观——"证据充分度"、"维度覆盖度"、"论证连贯性"。Phase 进度条只是起点，真正需要的是：
- Evidence Map（哪些 evidence 支撑哪些 claim）
- Gap Analysis（"还没覆盖什么"比"已覆盖什么"更重要）
- Confidence Dashboard（每个 claim 的支撑强度）

### 10.4 结果交付

**Coding Agent**：代码即最终交付物，merge 即可使用。

**Academic Agent**：报告是**半成品**——需要学者加上自己的批判性分析、调整措辞、校对引用格式。Harness 必须支持：
- 结构化导出（Markdown、Bibliography）
- Claim-level 编辑（逐条调整论证强度）
- Evidence 导航（点击引用直达原文）

---

## 十一、学科差异与领域可扩展性

### 11.1 统一性 vs 发散性

**Coding Agent 的统一性**：编程语言有共同范式（变量、函数、类型、控制流），一套 tool 协议（read/write/edit/bash）就能覆盖大部分语言。

**学术研究的发散性**：
- 实验科学：protocol、reproducibility、statistical significance
- 理论科学：proof、lemma、theorem
- 人文社科：hermeneutics、discourse analysis、archival research
- 跨学科：ML(实验) + 伦理学(论证)

一个 harness 不能硬编码其中一种方法论的验证标准和输出格式。

### 11.2 Dimension Registry 作为领域扩展点

把"研究对象的类型"作为一等公民（person、organization、venue、work、method、funding、policy），让领域专家贡献 dimension 配置，类似 VS Code 的 language extension。每个 dimension 类型有自己的 tool chain、validation 标准、output schema。

---

## 十二、时间尺度与可中断研究

### 12.1 时间尺度的数量级差异

| 维度 | Coding Agent | Academic Agent |
|------|-------------|----------------|
| **典型任务时长** | 分钟到小时 | 小时到天到周 |
| **中断恢复** | 重新开始通常可接受 | 必须从断点恢复 |
| **中间状态价值** | 低（可重建） | 高（证据链不可丢失） |
| **并发需求** | 通常单任务 | 多研究线程并行 |

### 12.2 可中断研究的 UX

不只是技术上的 checkpoint，而是用户**主动选择**中断——"今天先到这里，明天继续"。这要求：
- 在任意 sub-task 边界优雅暂停
- Resume 时重建认知上下文（上次到了哪里、得出了什么临时结论、还有什么待办）
- Evidence 的 freshness 检查（一周前抓取的网页可能已更新）

---

## 十三、LLM 能力天花板的边界划分

### 13.1 随 LLM 能力改进可消除的差异

| 差异 | 当前状态 | 消除条件 |
|------|---------|---------|
| Claim-Source 验证精度 | Jaccard 词袋匹配 | LLM 可靠做 NLI 级别语义对齐 |
| 每步验证成本过高 | 只做事后验证 | 推理成本下降 2 个数量级 |
| 长上下文遗忘 | 需要 ContextLifecycleManager | 模型有效利用 1M+ token |
| Hallucination 频率 | 需要 3 层验证 | hallucination 率显著下降 |

### 13.2 领域固有差异（不随模型改进改变）

| 差异 | 为什么不可消除 |
|------|--------------|
| 归纳 vs 演绎 | 归纳推理没有外部 oracle 是认识论层面的 |
| 学术正确性无法本地判定 | 真理由共同体裁定，不是算法裁定 |
| 知识的辩证演化 | 新论文推翻旧共识是结构性需求 |
| 研究意图的涌现性 | 研究问题在过程中演化是研究本质 |
| 跨会话认知连续性 | 长周期认知是学术研究的固有需求 |

---

## 十四、核心结论

### 14.1 表面差异（可通过统一抽象解决）

1. **工具 API 格式**：两者都是 `name + parameters + handler`，可统一接口
2. **Provider 路由**：feature-specific vs 单一 provider——只是配置差异
3. **UI 呈现层**：streaming、progress bar、approval card——不影响 harness 内核
4. **Pipeline 抽象**：phase-based 执行可通用化

### 14.2 根本性差异（需要完全不同的 harness 架构）

| # | 差异 | 根本原因 | 派生影响 |
|---|------|---------|---------|
| 1 | **验证的内嵌性** | 归纳推理没有外部 oracle | 控制流根本不同：验证驱动 vs 证据驱动 |
| 2 | **状态持久化的必要性** | 证据链不可丢弃 | 必须是有状态长生命周期实体 |
| 3 | **上下文的引用感知性** | 推理链不可重建 | 截断必须引用感知，不能简单滑窗 |
| 4 | **多 Agent 的语义** | 分治 vs 正交 | 协作协议根本不同 |
| 5 | **知识的辩证演化** | 新证据可推翻旧结论 | 需要信念修订机制 |

### 14.3 最终判断

**在 LLM 能力天花板下，两种 harness 的根本差异不在工程层，而在认识论层。**

随着 LLM 能力提升，两者的"工程实现"会越来越相似（都用 ReAct、都用工具、都有上下文管理）。但**架构哲学不会趋同**——coding agent 永远可以依赖环境作为裁判，academic agent 永远必须构建自己的"认知可信度"。

任何试图用单一 harness 同时覆盖两者的方案，都会在三个点上被迫做出架构选择：
- **验证是内嵌还是外挂？** → 决定控制流
- **状态是持久还是可弃？** → 决定持久化层
- **截断是引用感知还是简单策略？** → 决定上下文管理复杂度

这三个选择一旦做出，harness 就已经偏向某一侧了。这就是为什么 Cursor 不能"加几个学术工具"变成 Academic Agent，Leadero 也不能"加几个 coding 工具"变成 Coding Agent——**harness 的骨架已经由其认识论假设定型**。

---

## 十五、Academic Agent Harness 的五大设计原则

基于以上分析，Academic Agent Harness 应遵循以下五大原则：

### 原则一：Evidence-First（证据优先）

工具只是 evidence 的获取手段，evidence 才是研究的原子单位。EvidenceStore 应与 AgentEngine 同级，不嵌套在 pipeline 内。所有 tool result 在返回 LLM 前先经过 evidence layer 判定。

### 原则二：Verification Embedded（验证内嵌）

验证不应仅在最终输出时触发，而应分层嵌入执行循环：Runtime 轻量检查 → Phase 结构检查 → Final 语义检查。

### 原则三：Resumable Cognition（可恢复认知）

中断后不只是恢复 phase index，而是恢复到某个 hypothesis 节点，重建认知上下文（上次到了哪里、得出了什么临时结论）。

### 原则四：Cross-Soul Validation（异审原则）

默认输出要经过认知立场对立的 soul 检验才可信。禁止自写自审——同一 soul 不能既产出又审核。

### 原则五：Domain Pluggability（领域可插拔）

Phase 定义不硬编码，从 DimensionRegistry 动态组装。学科专家可以贡献 dimension pack，每个 dimension 有自己的 tool chain、validation 标准、output schema。

---

> **下一步**：基于以上分析结论，设计 Zotero 学术 Agent Harness 的完整架构（文档 2）。
