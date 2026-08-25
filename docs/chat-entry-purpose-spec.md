# Chat 入口目的分工规范

> 范围：定义 leadero 两个 chat 入口（**侧边栏** 与 **独立窗口**）各自服务的产品目的、能力边界、交互范式。
> 关系：本文聚焦"目的如何分配到入口"。完整的 18 项目的全景见 [`docs/archive/hub-design-spec.md` §2](./archive/hub-design-spec.md)；角色定义见 [`souls.md`](./souls.md)。
> 依据：leadero 现有约 180 个内置工具（定义见 `src/core/tool/builtin/definitions/`，不含工作流/MCP 动态工具）、15 个角色（souls）、reader-copilot 路由配置（`src/core/routing/AgentRouter.ts`）。
> 日期：2026-07-31

---

## 一、核心定位

leadero chat 不是单一界面，而是**两个服务于不同目的的子系统**，共享底层 agent 引擎，但面向不同的使用场景与心智模型。

| 维度               | 侧边栏（Reader Copilot）                    | 独立窗口（Research Workbench）       |
| ------------------ | ------------------------------------------- | ------------------------------------ |
| **一句话定位**     | 读这篇文献时的 AI 副驾                      | 脱离单篇的通用科研工作台             |
| **服务的核心动作** | 选区→提问→就地沉淀                          | 多文献/跨阶段任务执行                |
| **对象**           | 单篇 PDF（强绑定）                          | 整个文库 + 外部资源 + 数据源         |
| **交互节奏**       | 线性、短问答、高频                          | 非线性、长任务、需追踪               |
| **默认角色**       | 锁定 reader-copilot（priority 20 自动路由） | default 兜底，8+ 角色可手动切换      |
| **与文献的关系**   | 必须知道在读哪篇（注入 itemId）             | 刻意解耦（不绑特定文献）             |
| **写操作特征**     | 少量、就地（存笔记到当前文献）              | 批量、需审批（merge/delete/dry-run） |

---

## 二、为什么是两个系统，而不是一个

两个入口的**目的、对象、交互节奏根本不同**。用同一套 UI 会两头不讨好：

- **侧边栏若套用工作台范式**：角色切换器、操作面板、任务列表会挤占本就狭窄的阅读空间，打断"边读边问"的线性流。
- **独立窗口若套用阅读范式**：裸 chat 会让约 180 个内置工具、8 个可切换角色、批量审批、定时任务**全部藏在用户视线之外**——用户永远发现不了 agent 能做这么多事。

**结论：目的不同 → 范式必须不同。** 这是产品定位的有意设计，不是实现不一致的缺陷。

---

## 三、侧边栏：阅读副驾系统（Reader Copilot）

### 3.1 服务的目的

侧边栏专门服务于**单篇文献的阅读与理解**。对应 [`docs/archive/hub-design-spec.md` §2 的 B 类（理解）](./archive/hub-design-spec.md) 及部分 A 类（发现）：

| 目的              | 用户真实表述                         | 当前能力支撑                                                           |
| ----------------- | ------------------------------------ | ---------------------------------------------------------------------- |
| **速读判断**      | "这篇值不值得读？3 句话告诉我"       | First Pass 策略（reader-copilot.md 内置）                              |
| **理解难段/术语** | "这段方法论啥意思？这个术语怎么用？" | `explain-text`（选区解释）                                             |
| **逐章精读**      | "这节的核心论断和证据是什么？"       | Deep Reading 策略（每章抽 claim/evidence/question）                    |
| **对比阅读**      | "这篇和那篇的方法差异？"             | Comparison Reading 策略（找共同问题并比方法）                          |
| **结构化抽取**    | "把这张表/图/参考文献提出来"         | `extract-pdf-tables`/`extract-paper-images`/`extract-paper-references` |
| **标注辅助**      | "帮我把关键句划出来加批注"           | `auto-annotate-sections`/`batch-annotate-comments`                     |
| **笔记沉淀**      | "把这段理解存成笔记"                 | `create-note`（需修：必须挂到当前文献 parentId）                       |
| **翻译辅助**      | "这段英文翻一下"                     | `translate-text`                                                       |

### 3.2 设计原则

1. **选区即指令**：用户在 PDF 选中最重要的高频动作，"选中→提问"必须零跳转。当前链路（复制→切chat→引用→发送）过长。
2. **AI 回复锚定选区**：回答时左侧 PDF 应定位到被问的段落，视觉上"AI 在解释我正看的东西"。
3. **角色锁定**：用户不该在阅读时被要求选角色。侧边栏固定 reader-copilot（已由 `AgentRouter.ts:562-570` 的 priority 20 路由保证）。
4. **笔记就地沉淀**：AI 答案的"存为笔记"必须挂到当前文献（用会话 `context.itemId`）。当前 saveAsNote 三套实现都不传 parentId，需修复。
5. **无历史侧栏**：阅读时不需要会话列表。当前文献的对话随文献打开而恢复（`findLatestSessionByItemId`）、关闭而休眠。

### 3.3 reader-copilot 的能力边界

`reader-copilot.md` + `AgentRouter.ts:273-298` 定义了**17 个工具的白名单**：

- 内容读取：`read-section`/`get-pdf-text`/`get-pdf-body-text`/`parse-pdf-to-markdown`
- 元数据与标注：`get-item`/`get-annotations`/`get-item-notes`/`get-note-sections`
- 文本操作：`explain-text`/`summarize-section`/`translate-text`
- 视觉分析：`extract-paper-images`/`extract-pdf-tables`/`analyze-paper-figures`
- 理解：`extract-paper-keywords`
- 写入与进度：`create-note`/`set-reading-status`

**约束**（reader-copilot.md）：

- `never impose your own interpretation`——摘要不得夹带自己的解读。
- 不评审、不批判、不写作——工具白名单没有 `score-paper`/`format-review`/`find-research-gaps`。
- 唯二的写操作（`create-note`/`set-reading-status`）**不在 autoApprove 名单**，必须用户确认。

### 3.4 边界——侧边栏不该做什么

- ❌ 文库批量运维（查重合并、批量改元数据）——这是独立窗口的事。
- ❌ 跨文献综合（综述草稿、研究空白）——需要 synthesis-agent，属独立窗口。
- ❌ 数据源管理（JCR/掠夺期刊写入）——需要 datasource-manager，属独立窗口。
- ❌ 角色切换——阅读场景不该出现 8 个无关角色。

---

## 四、独立窗口：科研工作台系统（Research Workbench）

### 4.1 服务的目的

独立窗口服务于**脱离单篇文献的、项目级/文库级的通用科研工作**。覆盖 [`docs/archive/hub-design-spec.md` §2](./archive/hub-design-spec.md) 的 A/C/D/E/F 类及部分 B 类：

| 目的簇         | 具体目的                                             | 涉及角色                                                 | 涉及工具域                                                       |
| -------------- | ---------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------- |
| **文库运维**   | 查重合并、批量改元数据、标签治理、附件整理、撤稿扫描 | organization-master                                      | maintenance(10) + batch(9) + collections(7)                      |
| **检索发现**   | 搜本地文库、找相关、追引文链、发现新文献、专利检索   | default / synthesis-agent                                | search(13) + discovery(12) + patent(6)                           |
| **跨文献综合** | 对比、综述、找研究空白、标注聚类                     | synthesis-agent / digest-agent                           | synthesis(6) + brain(9)                                          |
| **分析评估**   | 论文打分、期刊推荐、投稿契合度、格式审查             | peer-reviewer                                            | analysis(23)                                                     |
| **写作辅助**   | 写笔记、引文管理、返修回复、翻译                     | writing-coach / rebuttal-strategist / translation-bridge | write(19) + export(6)                                            |
| **追踪监控**   | 订阅 RSS、监控条目变更、定时跑任务                   | default                                                  | tracking(5) + feeds(7) + cron(5)                                 |
| **数据治理**   | 管理期刊质量数据源、训练数据准备                     | datasource-manager                                       | datasource-write(39) + datasource-query(4) + datasource-files(4) |
| **知识沉淀**   | 概念库、用户画像、跨会话记忆                         | default                                                  | brain(9) + memory(12)                                            |

### 4.2 设计原则

1. **角色即能力入口**：reader-copilot 是唯一带自动路由的 soul（sidebar 场景 priority 20 自动锁定）。其余 9 个 soul（peer-reviewer / writing-coach / rebuttal-strategist / translation-bridge / lab-senior / devils-advocate / design-advisor / datasource-manager / interrogator）**无自动路由，用户无法发现**。独立窗口必须把 soul 显式列出——点"⚖️审稿人"即知 agent 会用审稿标准评估。**角色 = 能力的可见化。**
2. **操作可审批**：写操作（merge/delete/create-note/datasource 写入）需要确认。datasource-manager 的 dry-run→snapshot→audit 四段护栏要求 UI 能展示 diff。当前审批卡片散在消息流里，需集中到操作面板。
3. **结构化输入**：`/命令`触发任务（/organize /digest /track）、`@文献`指定对象、`📂集合`批量操作——让结构化任务可被显式触发。
4. **后台任务可见**：tracking/feeds/cron 是"运行中"的能力，需要一个"运行中任务"视图（定时任务状态、RSS 新条目、监控的变更），当前这些能力完全没有 UI 入口。
5. **产出可追踪**：本轮对话改了多少条目、生成多少笔记——让"文库运维"的产出可见。

### 4.3 边界——独立窗口不该做什么

- ❌ PDF 选区交互——独立窗口定位就是"脱离文献"，不接 PDF 选区（`useReaderTextSelection` 只在 `location === 'reader'` 启用，是有意设计）。
- ❌ 强制绑定当前文献——独立窗口的会话 context 刻意不带 itemId，`loadSessionContext` 只在 sidebar 模式注入（`sendMessage.ts:252`）。
- ❌ 扮演阅读副驾——如果用户想在 PDF 旁边问，应该用侧边栏。

---

## 五、目的 × 入口 分工矩阵

将 [`docs/archive/hub-design-spec.md` §2 的 18 个目的](./archive/hub-design-spec.md) 映射到两个入口：

| 目的（引用 hub-design-spec 编号）    | 主入口     | 理由                                                |
| ------------------------------------ | ---------- | --------------------------------------------------- |
| **A1 找到相关文献**                  | 独立窗口   | 跨文献检索，需 search/discovery 工具集              |
| **A2 发现领域全貌**                  | 独立窗口   | 需 discovery 图谱构建 + brain 概念库                |
| **A3 保持最新**                      | 独立窗口   | 后台追踪任务（tracking/feeds/cron）                 |
| **A4 发现研究空白**                  | 独立窗口   | 需 synthesis-agent 的 `find-research-gaps`          |
| **B1 快速把握论文要点**              | **侧边栏** | 单篇速读，reader-copilot First Pass                 |
| **B2 跨语言理解**                    | **侧边栏** | 选区翻译，`translate-text`                          |
| **B3 深读与批注**                    | **侧边栏** | 逐章精读 + 标注，reader-copilot 核心场景            |
| **B4 理解论文间关系**                | 独立窗口   | 跨文献，需 `trace-citation-chain`/`qa-cross-papers` |
| **C1 构建个人知识库**                | 独立窗口   | brain 概念库 + memory                               |
| **C2 发现跨论文联系**                | 独立窗口   | synthesis-agent 的 `cross-analyze-papers`           |
| **C3 形成领域地图**                  | 独立窗口   | discovery 领域图谱                                  |
| **D1 写文献综述**                    | 独立窗口   | synthesis-agent 的 `draft-review`                   |
| **D2 回应审稿人**                    | 独立窗口   | rebuttal-strategist 角色                            |
| **D3 起草学术文本**                  | 独立窗口   | writing-coach 角色                                  |
| **D4 格式化引用**                    | 独立窗口   | export 工具域                                       |
| **E1-E3 追踪（学者/网页/引用）**     | 独立窗口   | tracking/feeds 后台任务                             |
| **F1-F3 维护（去重/批量/风险期刊）** | 独立窗口   | organization-master + maintenance/batch/datasource  |

**分布结论**：18 个目的中，**侧边栏主服务 3 个（B1/B2/B3，全部是"理解"类单篇阅读）**，其余 15 个归独立窗口。这印证了分工的必要性——侧边栏是专注的阅读副驾，独立窗口是承载其余科研工作流的通用工作台。

---

## 六、能力 × 入口 路由现状

### 6.1 角色路由（`AgentRouter.ts:561-619`）

| 路由条件                                             | 命中角色            | priority | 入口归属           |
| ---------------------------------------------------- | ------------------- | -------- | ------------------ |
| `context: "reader"`                                  | reader-copilot      | 20       | **侧边栏**（自动） |
| collection 上下文                                    | synthesis-agent     | 15       | 独立窗口           |
| 命令含 `qa\|compare\|cross-paper`                    | synthesis-agent     | 20       | 独立窗口           |
| 命令含 `digest\|synthesize\|cluster`                 | digest-agent        | 20       | 独立窗口           |
| 命令含 `organize\|cleanup\|health\|duplicates\|tags` | organization-master | 20       | 独立窗口           |
| chat 面板（兜底）                                    | default             | 5        | 独立窗口           |

**缺口**：peer-reviewer / writing-coach / rebuttal-strategist / translation-bridge / lab-senior / devils-advocate / design-advisor / datasource-manager / interrogator **无自动路由**，只能手动切换。其中 8 个注册为 preset-level agent（`level: "preset"`），interrogator 仅 soul 定义未注册为 agent。

### 6.2 权限矩阵（影响 UI 审批设计）

- **读操作**：reader-copilot 的 10 个纯读工具 `autoApprove`（无需确认）。
- **写操作**：`create-note`/`set-reading-status` 等需用户确认（不在 autoApprove）。
- **破坏性操作**：organization-master 的 merge/delete 走 `alwaysConfirm`（`AgentRouter.ts:359-362`）。
- **数据源写入**：datasource-manager 强制 dry-run→planToken→snapshot→audit 四段护栏（`datasource-manager.ts`）。

**对 UI 的要求**：独立窗口需要统一的"待确认操作"入口，且能展示 dry-run 的 diff。

---

## 七、与现有实现的对齐说明

本文档描述的是**目的分工的设计意图**。当前实现中，部分行为已与此对齐（有意为之），部分尚未（待改进）：

### 已对齐（有意设计，勿当 bug）

- SidebarBridge 不传 context、独立窗口不接选区：**符合**本文档定位（侧边栏在 sendMessage 时动态注入 itemId，独立窗口刻意解耦）。
- `loadSessionContext` 只在 sidebar 模式注入 item：**符合**（独立窗口不绑文献）。
- 两个入口用不同的 Bridge（SidebarBridge 轻量常驻 vs ChatWindowBridge 完整 iframe lifecycle）：**符合**。

### 待改进（与目的分工相关，尚未实现）

- ❌ 侧边栏选区→提问链路过长（缺选区浮层）：违背"选区即指令"原则。
- ✅ saveAsNote 已传 parentId：已对齐"笔记就地沉淀"原则（`useSessionManager.ts:808`）。
- ❌ 独立窗口无角色列表：违背"角色即能力入口"原则（9 个 soul 不可发现）。
- ❌ 独立窗口无操作面板：违背"操作可审批"原则（dry-run diff 无处展示）。
- ❌ 独立窗口无后台任务视图：违背"后台任务可见"原则（tracking/cron 无入口）。

> 以上待改进项的完整方案见后续设计文档；本文档仅锁定目的分工。

---

## 八、术语表

| 术语               | 含义                                                         |
| ------------------ | ------------------------------------------------------------ |
| Reader Copilot     | 侧边栏的阅读副驾系统，固定使用 reader-copilot 角色           |
| Research Workbench | 独立窗口的科研工作台系统，支持多角色切换                     |
| soul               | agent 的角色人格（系统提示词 + 工具白名单 + 权限），共 15 个 |
| 目的               | 研究者使用工具想达成的事，全景见 docs/archive/hub-design-spec.md §2       |
| dry-run            | 破坏性操作前的预演，产出 diff 供用户审批后再真正执行         |
