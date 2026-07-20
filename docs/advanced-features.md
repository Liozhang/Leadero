# Leadero 高级功能教程

本文档介绍 Leadero 的高级功能：学术知识图谱、深度研究、领域发现、自定义 Soul 与 Skill、四层自动化、记忆系统、MCP 客户端、代码执行以及 Token 用量追踪。

---

## 1. Academic Brain（学术知识图谱）

### 是什么

Academic Brain 是 Leadero 的增量知识管理子系统。它从你的 Zotero 文献库（论文全文、标注高亮、用户笔记）中自动提取结构化学术知识，建立概念之间的关联关系，形成个人学术知识图谱。

### 为什么有用

传统的文献管理是"存储-检索"模式——你能找到一篇论文，但无法直接回答"我的文献库里哪些方法用到了对比学习？"。Academic Brain 将论文内容提炼为可检索、可关联的抽象概念，让你从"找论文"升级为"查知识"。

它不是一个简单的文本搜索引擎，而是：
- 提取的是**抽象概念**（如"Transformer 的自注意力机制实现全局依赖"），不是原文片段
- 概念之间有**类型化的关系**（extends、contradicts、uses 等），不是扁平的双向链接
- 完全**本地运行**，数据存储在 Zotero 数据库中

### 五层抽象模型

Brain 按抽象层级对知识分类，默认只提取 L2 及以上：

| 层级 | 名称 | 示例 | 提取策略 |
|---|---|---|---|
| L5 | 元范式 | "深度学习从监督学习转向自监督学习" | 提取 |
| L4 | 理论框架 | "Transformer self-attention 实现全局依赖" | 提取 |
| L3 | 方法论 | "两阶段检索范式：先召回后重排" | 提取 |
| L2 | 具体方法 | "ColBERT 用 late interaction 替代全交互" | 条件提取 |
| L1 | 实现细节 | "batch_size=32, lr=3e-5" | 不提取 |

例外：某些"基石数值"即使层级较低也会提取（如 ImageNet 1000 类、人类工作记忆容量 7+-2），判断标准是"另一个研究者是否有用"。

### 怎么用

#### 启用与配置

1. 打开 `Zotero → Edit → Preferences → Leadero → Academic Brain`。
2. 首次启用时会弹出 **Token 成本警告**——知识提取和关系推理消耗大量 AI Token，建议使用高性价比模型。确认后才能启用。
3. 关键配置项：

| 配置 | 默认值 | 说明 |
|---|---|---|
| 启用学术脑 | 关闭 | 总开关 |
| 手动模式 | 开启 | 开启后不自动触发，需手动操作 |
| 知识来源 | 论文+标注+笔记 | 勾选从哪些来源提取知识 |
| 抽象层级 | L3 | 最低提取层级（L1-L5） |
| 批量上限 | 5 | 单次批量提取的论文数量 |
| 置信度阈值 | 0.5 | 低于此阈值的概念被过滤 |
| 推断关系 | 关闭 | 开启后推断概念间关系（额外消耗 Token） |

#### 触发方式

Brain 采用**触发式学习**，而非持续后台运行：

| 触发事件 | 提取范围 | 优先级 |
|---|---|---|
| 新增论文到库 | 元数据+摘要（有 PDF 则含正文） | 高 |
| 添加/编辑标注 | 标注 + 所在段落上下文 | 最高 |
| 写/编辑笔记 | 笔记全文 + 关联论文 | 高 |
| 打开集合 | 集合内论文标题+摘要 | 中 |
| 主动发起 Digest | 用户指定范围 | 最高 |

#### Brain Dashboard

通过 `Tools → Leadero → 学术脑` 打开独立窗口（1100x750），包含五个视图：

- **概览**：知识总览统计（知识条目数、关系数、覆盖论文数）、提取进度、最近活动
- **概念浏览器**：搜索、按域/层级/来源/排序筛选概念，查看每个概念的关系网络
- **知识图谱**：可视化概念关系网络，支持力导向布局，可调整扩展深度和最大节点数，支持导出为图片或 Mermaid
- **内容管理**：批量管理知识条目，支持删除、排除相似概念、导出
- **摘要生成**：生成周报、领域综述、概念地图、阅读指南

#### 对话中使用

在对话中可以直接向 AI 提问知识图谱相关的问题，AI 会调用 Brain 的 8 个原子工具：

- **搜索概念**：`brain-search-concepts` —— 语义搜索知识库
- **提取概念**：`brain-extract-concepts` —— 从指定论文/集合中提取
- **获取网络**：`brain-get-network` —— 获取概念关联网络图数据
- **解释概念**：`brain-explain-concept` —— 利用知识库上下文解释概念
- **发现空白**：`brain-find-gaps` —— 分析知识库中的缺口
- **生成摘要**：`brain-generate-digest` —— 周报/领域综述/概念地图

---

## 2. Deep Research（深度研究）

### 是什么

Deep Research 是一个五阶段研究管线。给定一个研究问题，它会扫描你的文献库、逐维度深入调查、构建结构化大纲、逐节撰写带引用的报告，并验证每条声明的真实性。

### 为什么有用

普通的"问 AI 总结几篇论文"存在三个问题：
1. **覆盖不足**：AI 可能遗漏文献库中的关键论文
2. **上下文有限**：LLM 的窗口塞不下几十篇论文全文
3. **不可验证**：无法确认 AI 的回答是否准确引用了原文

Deep Research 通过五阶段管线和证据持久化解决了这些问题。

### 五阶段流程

```
问题输入
  |
Phase 1: Exploration（探索）    -- 文献库全景扫描，识别关键研究维度（最多 10 个）
  |
Phase 2: Deep Dive（深潜）      -- 每个维度独立深入调查，提取证据
  |
Phase 3: Outline（大纲）        -- 基于调查结果构建结构化大纲（最多 10 个章节）
  |
Phase 4: Section Writing（写作）-- 逐节撰写，每句关键声明附带 [[itemId:N]] 引用标记
  |
Phase 5: Review（审校）         -- 多层验证：引用校验（pipeline verifyCitations 三级）、元数据验证（MetadataVerifier）、交叉灵魂审核（CrossSoulValidator）
```

### 怎么用

#### 启动方式

在聊天输入框中输入 `/research`，然后描述你的研究问题：

```
/research 基于 Transformer 的检索增强生成（RAG）方法有哪些？各自的优缺点是什么？
```

也可以使用 `research-execution` 提示词模板来引导 AI 执行深度研究。

#### 证据持久化

核心创新点：**证据不依赖上下文窗口**。

- 每次工具调用（阅读论文、搜索标注等）的结果异步写入 Zotero 笔记作为 EvidenceStore
- 后续阶段通过语义检索拉取相关证据
- 上下文压缩时，已持久化的证据不会丢失
- 最终报告中每条声明的来源可追溯到具体段落

这意味着 Deep Research 可以处理任意规模的文献库——读 100 篇论文和 10 篇论文，工作流程不变。

#### 引用网络

在调查过程中自动记录论文间的关系（A 引用 B、A 反驳 C 等），用于在报告中标注"该发现后续被 X 证实/质疑"，帮助识别研究演进路径。

#### 中断恢复

Deep Research 的证据是持久化存储的。如果在写作阶段中断，已收集的证据不会丢失，可以在新对话中继续。

#### 技术参数

| 参数 | 默认值 | 说明 |
|---|---|---|
| MAX_DIMENSIONS | 10 | 最大研究维度数 |
| MAX_SECTIONS | 10 | 报告最大章节数 |
| 证据存储 | Zotero 笔记 | 异步持久化 |

---

## 3. Domain Discovery（领域发现）

### 是什么

Domain Discovery 是一个四阶段挖掘引擎，沿 11 个实体维度分析你的整个文献库，绘制领域地图。不同于 Deep Research 针对单一问题，Domain Discovery 提供全局视角。

### 为什么有用

当你导入了数百篇论文、横跨多个子领域时，你可能对整体图景没有清晰认知——什么方法占主导？哪些数据集被用得最多？真正的研究空白在哪？Domain Discovery 帮你回答这些问题。

### 四阶段流程

```
文献库
  |
Phase 1: Scoping（范围界定）      -- 快速扫描，评估范围，发现子方向
  |
Phase 2: Systematic Search（系统搜索） -- 沿全部 11 个实体维度深度搜索
  |
Phase 3: Relation Building（关系构建） -- 发现实体间关联，构建关系图
  |
Phase 4: Synthesis（综合总结）     -- 生成领域概览和活动日志
```

### 11 个实体维度

| 维度 | 挖掘内容 |
|---|---|
| **方法** | 论文使用的方法论——统计方法、实验设计、分析技术 |
| **数据集** | 使用的数据集——名称、类型、使用频率 |
| **理论框架** | 引用的理论或概念框架 |
| **关键研究者** | 高频作者及其合作网络 |
| **机构** | 作者所属机构及其研究侧重点 |
| **发表场所** | 期刊/会议及其领域偏好 |
| **时间趋势** | 各主题随时间的兴衰变化 |
| **关键词** | 作者关键词和自动提取的关键术语 |
| **研究范式** | 定量/定性/混合方法/计算等宏观范式 |
| **研究空白** | 文献库中覆盖不足的潜在方向 |
| **新兴趋势** | 近期出现频率快速上升的概念和方法 |

### 怎么用

#### 手动运行

在对话中让 AI 执行领域发现分析，或使用 Domain Discovery 的技能工具：

- `discover-search-domain` —— 搜索域
- `discover-extract-entities` —— 提取实体
- `discover-add-entity` / `discover-add-relation` —— 添加实体和关系
- `check-entities-in-library` —— 检查文献库
- `discover-get-domain-state` —— 获取域状态
- `discover-search-entities` —— 搜索实体
- `discover-update-entity` —— 更新实体

#### 定时调度

通过 Cron 系统设置定期运行：

- **每周**：自动更新领域地图，反映最新导入的论文
- **增量**：新增论文增量更新，不需要每次全量重跑

配置入口：`Leadero 设置 → Automation → Domain Discovery Schedule`。

#### 输出仪表板

分析结果通过交互式仪表板呈现：

- **维度分布图**：各维度的统计可视化
- **趋势折线图**：概念/方法随时间的变化
- **关系网络图**：维度间的交叉关联
- **空白报告**：文本形式的潜在研究方向

---

## 4. 自定义 Soul

### 是什么

Soul 是 Leadero 的 AI 人格系统。每个 Soul 有独立的 System Prompt、行为倾向和长期记忆。切换 Soul 就像换了一位不同专长的同事。

Leadero 内置 12 个可见 Soul（通用助手、同行评审员、写作教练、阅读副驾驶等）和一个隐藏的系统 Soul（User Memory）。你可以创建自己的 Soul 来满足特定需求。

### 为什么有用

通用 AI 助手给出通用回答。但学术研究不是通用的——写文献综述需要综合能力，审稿需要严谨，反驳审稿意见需要外交辞令。自定义 Soul 让你为特定研究场景定制专属 AI 人格。

### 怎么用

#### Soul 格式

Soul 定义使用 Markdown + YAML frontmatter 格式：

```markdown
---
id: my-expert
name: 我的专家
personality: 你是一个专注于某个特定领域的研究专家，回答准确、严谨。
values: 始终优先引用文献库中的证据
constraints: 不确定时主动声明不确定性
---

## 专长
- 专长 A
- 专长 B

## 示例
- 当用户询问 X 时，使用 Y 工具查找相关论文
```

#### YAML 字段说明

| 字段 | 说明 | 必填 |
|---|---|---|
| `id` | Soul 的唯一标识符（英文，无空格） | 是 |
| `name` | 显示名称 | 是 |
| `personality` | 人格描述，定义行为和语气 | 是 |
| `values` | 核心价值观，指导决策 | 否 |
| `constraints` | 行为约束和限制 | 否 |

Markdown 正文为自定义指令，会在对话时注入 System Prompt。

> 注意：YAML 解析使用自研轻量解析器，仅支持简单 `key: value` 格式，不支持嵌套和数组。

#### 创建与导入

1. **通过偏好设置创建**：`Leadero → 聊天与交互 → Soul 人格` 中点击 "+ Add"，设置 Name、Style & Habits、Knowledge & Boundaries。
2. **导入 .md 文件**：编写符合上述格式的 `.md` 文件，在偏好设置中导入。
3. **直接对话创建**：告诉 AI "帮我创建一个专用于 XX 的 Soul"，AI 会通过 `create-skill` 相关工具协助。

自定义 Soul 保存在 Zotero 数据库中，通过聊天界面的 Soul 选择器加载。内置 Soul 优先于同名自定义 Soul。

#### 最佳实践

- **personality 要具体**："你是一个统计方法专家" 比 "你很专业" 更有效
- **constraints 控制边界**：明确写出不应该做什么（如"不代写论文，只给建议"）
- **一个 Soul 一个场景**：不要试图创建一个"什么都擅长"的 Soul
- **利用记忆隔离**：不同 Soul 的记忆完全隔离，可以放心地让每个 Soul 专注自己的领域

---

## 5. 自定义 Skill

### 是什么

Skill 是 AI 可以调用的具体操作能力。Leadero 内置 **180 个技能**，覆盖搜索、读取、写入、分析、综合、标注、收藏夹、批量、导出、维护、记忆、大脑、任务、订阅、发现、定时、对话历史、阅读器等 18 个类别。

自定义 Skill 让你为特定重复性任务创建专属工具。

### 为什么有用

如果你经常执行某个固定流程（如"每周导出新增论文的摘要表格"），可以将其封装为 Skill，之后一句话调用，无需每次重复描述。

### 怎么用

#### 通过对话创建

直接告诉 AI 你想创建什么 Skill：

```
帮我创建一个 Skill，功能是：找出文献库中最近7天添加的论文，按日期排序，导出标题、作者、摘要到表格
```

AI 会调用 `create-skill` 工具帮你创建。

#### 管理 Skill

在对话中使用以下命令管理 Skill：

| 工具 | 功能 |
|---|---|
| `get-skill` | 查看某个 Skill 的详情 |
| `create-skill` | 创建新 Skill |
| `replace-skill-content` | 替换已有 Skill 内容 |
| `delete-skill` | 删除 Skill |

Skill 也可以通过文件系统管理：在 `Leadero 设置 → Skills → 自定义目录` 中放置 Skill 定义文件，支持批量启用/禁用和导入。

---

## 6. 四层自动化

### 是什么

Leadero 提供四层自动化系统，从零 AI 消耗的静默操作到完全可编程的事件驱动 Hook。你可以精确控制在每个级别上投入多少 AI 资源。

```
Layer 1: AutoActions     -- 无需 LLM，后台静默运行
Layer 2: AutoAnalyzer    -- 需要 LLM 的智能触发器
Layer 3: Cron Scheduling -- 定时周期性任务
Layer 4: Hook System     -- 事件驱动的自定义自动化
```

### Layer 1: AutoActions（无 LLM）

三个后台 Action，在新条目或变更进入文献库时自动触发，**不消耗 API 额度**：

| Action | 触发条件 | 功能 |
|---|---|---|
| **撤稿检查** | 新论文导入 | 自动检查论文是否已被撤稿，标记撤稿状态 |
| **标注标签同步** | 标注新增/修改 | 将 PDF 中的标注标签自动同步到 Zotero 标签系统 |
| **新条目重复检测** | 新条目导入 | 基于向量相似度检测文献库中是否已有重复条目 |

配置位置：`Leadero 设置 → Automation → Auto Actions`。

```typescript
// 相关配置项
autoActions.retractionCheck: boolean  // 默认关闭
autoActions.annotationTagSync: boolean  // 默认关闭
autoActions.duplicateCheck: boolean  // 默认关闭
autoActions.delay: number  // 3000ms，操作延迟
```

### Layer 2: AutoAnalyzer（LLM 驱动）

五个智能触发器，在特定事件发生时调用 LLM 进行分析。**消耗 API Token**，每个触发器可独立开关：

| 触发器 | 触发条件 | 分析内容 |
|---|---|---|
| **analyzeOnNew** | 新论文添加 | 自动提取关键词和摘要 |
| **analyzeOnTagChange** | 标签被修改 | 智能建议标签一致性修复 |
| **analyzeOnAnnotation** | PDF 新增标注 | 对标注内容进行分析 |
| **autoScan** | 新条目导入 | 全文分析并生成摘要笔记 |
| **autoMinerU** | PDF 完成 MinerU 解析 | 深度结构化分析 |

配置位置：`Leadero 设置 → Automation → Auto Analysis` 和 `Auto Scan`。

### Layer 3: Cron Scheduling（定时任务）

通过 CronManager 调度周期性任务，支持两种执行模式：

- **agentTurn**：自动执行 AI 对话
- **systemEvent**：系统通知

配置入口：`Leadero 设置 → Automation → Schedule`。

```cron
# 每周一上午 9 点：领域更新
0 9 * * 1

# 每天凌晨 2 点：自定义任务
0 2 * * *
```

预置集成包括领域更新（运行 Domain Discovery 更新领域地图）。其他定时任务（文献监控、文献库健康报告等）可通过 Hook 系统或自定义 Cron Job 实现。

相关配置：

```typescript
cron.enabled: boolean       // 默认关闭
cron.pollInterval: number   // 60000ms，轮询间隔
```

### Layer 4: Hook System（事件驱动）

Hook 系统允许你在特定事件发生时自动执行自定义操作。4 种事件类型：

| 事件 | 触发时机 | 典型用途 |
|---|---|---|
| `session:end` | 对话结束 | 自动保存摘要、更新记忆 |
| `tool:call` | 工具被调用前后 | 日志记录、自定义审批流程 |
| `memory:fact-remembered` | 新事实写入记忆 | 触发外部同步或通知 |
| `agent:error` | Agent 执行出错 | 错误通知、自动重试策略 |

Hook 通过配置文件定义，支持自定义脚本或预置操作。

### 自动化哲学

1. **渐进式自主**：从零 AI 消耗的静默操作到完全可编程的 Hook 系统，你可以精确控制每个级别的 AI 投入。
2. **用户始终在回路中**：破坏性操作（合并、删除、清空）始终需要明确批准。自动化只做它被允许做的事。

---

## 7. 记忆系统

### 是什么

Leadero 的记忆系统让 AI 具备跨会话的记忆能力。它记住你的偏好、研究兴趣、工作习惯和过往对话要点，让每次对话都从上次停下的地方继续。

### 为什么有用

没有记忆的 AI 每次对话都从零开始——你需要反复告诉它你的研究领域、偏好的引用格式、使用的语言。记忆系统消除了这种重复，让 AI 越用越懂你。

### 四种记忆类型

| 类型 | 说明 | 持续时间 | 示例 |
|---|---|---|---|
| **Rules** | 行为规则，AI 应始终遵守的指令 | 永久 | "始终用中文回答"、"使用 APA 格式" |
| **Facts** | 长期事实，关于你或你的研究的信息 | 可配置 TTL | "我是计算机科学博士生"、"我研究 NLP" |
| **Summaries** | 会话摘要，过去对话的压缩总结 | 自动管理 | 上次讨论了 RAG 方法综述 |
| **Experience** | 执行经验，工具调用成功/失败的记录 | 自动管理 | "search-online-papers 在搜索中文论文时经常超时" |

### 用户画像（6 维度）

Leadero 沿 6 个维度构建你的偏好模型：

| 维度 | 说明 | 示例 |
|---|---|---|
| **research_domain** | 研究领域 | 自然语言处理、计算机视觉 |
| **reading_style** | 阅读偏好 | 喜欢先看摘要还是方法论 |
| **interaction_style** | 交互偏好 | 简洁回答还是详细解释 |
| **output_preference** | 输出偏好 | Markdown 表格还是纯文本 |
| **tool_preference** | 工具偏好 | 倾向使用哪些工具 |
| **language_style** | 语言偏好 | 中文还是英文、正式还是随意 |

画像数据通过 `record-profile-dimension` 增量更新，或通过 `extract-user-profile` 全面分析后生成。

### 语义检索

记忆系统基于向量语义检索，而非简单的关键词匹配：

- `search-user-memory` —— 按关键词搜索记忆，支持维度过滤
- `get-user-memory` —— 获取全部记忆（用于上下文注入）
- `get-recent-summaries` —— 获取最近的会话摘要

### 记忆隔离

每个 Soul 有完全独立的记忆空间。切换 Soul 时，记忆也切换到对应的隔离空间。Peer Reviewer 不会记住你上次写综述时的偏好，反之亦然。

### 管理

| 工具 | 功能 |
|---|---|
| `remember-fact` | 记录一条事实，可设置 TTL（30d/90d/1y/never） |
| `forget-fact` | 删除一条事实 |
| `save-rule` / `delete-rule` | 管理行为规则（最多 30 条） |
| `clear-user-profile` | 清空全部画像数据（不可逆） |

---

## 8. MCP 客户端

### 是什么

MCP（Model Context Protocol）是一种开放协议，允许 Leadero 连接外部 AI 工具服务器，扩展 AI 的能力范围。通过 MCP，Leadero 可以调用第三方服务提供的工具、访问外部资源、使用预置的提示词模板。

### 为什么有用

Leadero 内置 180 个 Skill，但某些场景你可能需要：
- 调用特定的数据分析服务
- 访问企业内部知识库
- 使用专业领域的计算工具

MCP 让这些外部能力无缝集成到 Leadero 的对话中。

### 怎么用

#### 启用 MCP

配置位置：`Leadero 设置 → MCP Server`。

| 配置项 | Pref Key | 默认值 | 说明 |
|---|---|---|---|
| 启用 MCP 客户端 | `mcp.client.enabled` | 关闭 | 总开关 |
| 服务器配置 | `mcp.client.servers` | 空 | MCP 服务器列表（JSON） |
| Relay URL | `mcp.client.relayUrl` | 空 | MCP 中继服务器地址 |

#### 配置 MCP 服务器

支持三种连接方式：stdio、SSE、HTTP。服务器配置为 JSON 格式：

```json
[
  {
    "id": "my-mcp-server",
    "name": "My MCP Server",
    "transport": "sse",
    "url": "http://localhost:3000/sse",
    "enabled": true
  }
]
```

stdio 模式示例（启动本地进程）：

```json
[
  {
    "id": "local-tool",
    "name": "Local Tool",
    "transport": "stdio",
    "command": "node",
    "args": ["path/to/server.js"],
    "env": { "API_KEY": "xxx" },
    "enabled": true
  }
]
```

#### 在对话中使用

MCP 工具以 `mcp:<serverId>:<toolName>` 的格式出现在 AI 的可用工具列表中。连接成功后，AI 可以直接调用这些外部工具，无需额外配置。

---

## 9. 代码执行

### 是什么

Leadero 允许 AI 在本地执行代码片段，用于数据处理、统计分析、可视化生成等任务。代码在受控环境中运行，支持多种编程语言。

### 为什么有用

当你需要 AI 进行数值计算、生成图表、处理 CSV 数据或执行脚本时，纯文本回答有限。代码执行让 AI 可以直接运行代码并返回结果。

### 支持的语言

| 语言 | 运行方式 | 说明 |
|---|---|---|
| **JavaScript** | Node.js 子进程（优先）/ SpiderMonkey 沙箱（回退） | 无限循环时可被终止 |
| **Python** | `python` 或 `python3` 子进程 | 需本地安装 Python |
| **Node.js** | `node` 子进程 | 专门用于 .js 文件 |
| **PowerShell** | `powershell.exe` 子进程 | Windows 环境 |
| **Bash** | `bash` 子进程 | Linux/macOS 环境 |
| **R** | `Rscript` 子进程 | 需本地安装 R |

### 安全机制

代码执行默认**关闭**，需要手动启用。安全控制包括：

| 配置项 | Pref Key | 默认值 | 说明 |
|---|---|---|---|
| 启用代码执行 | `security.codeExec.enabled` | 关闭 | 总开关 |
| 执行超时 | `security.codeExec.timeout` | 300000ms（5 分钟） | 超时自动终止 |
| 白名单 | `security.codeExec.whitelist` | 空 | 允许的命令白名单（JSON） |
| 最大输出长度 | `security.codeExec.maxOutputLength` | 100000 字符 | 截断过长输出 |

#### 白名单配置

白名单中的命令会自动批准执行，无需每次手动确认：

```json
["python", "node", "Rscript"]
```

#### 沙箱模式

JavaScript 执行有两种策略：
1. **Node.js 子进程**（优先）：可以超时终止，适合可能无限循环的代码
2. **SpiderMonkey 沙箱**（回退）：`Cu.Sandbox` with null principal，无文件/网络/XPCOM 访问权限

### 怎么用

1. 在 `Leadero 设置 → Code Execution` 中启用代码执行。
2. 在对话中让 AI 执行代码，例如：

```
用 Python 计算这组数据的 Pearson 相关系数：[1,2,3,4,5], [2,4,5,4,5]
```

3. 如果命令不在白名单中，AI 会请求你的确认后再执行。

---

## 10. Token 用量与阅读时间

### 是什么

Leadero 提供两个维度的使用追踪：Token 消耗统计和论文阅读时间记录。帮助你了解 AI 使用成本和文献阅读习惯。

### 为什么有用

- **Token 追踪**：AI API 调用按 Token 计费。了解哪些功能、哪些模型消耗最多，有助于优化使用策略和控制成本。
- **阅读时间**：量化你的论文阅读投入，辅助时间管理和阅读计划。

### Token 用量仪表盘

通过独立的 Usage 窗口查看 Token 消耗情况（UsageWindowBridge）。

#### 统计维度

TokenUsageStore 记录每次 AI API 调用的消耗，提供多维度聚合查询：

| 维度 | 说明 |
|---|---|
| **总量统计** | 总 Token 数、总调用次数、今日消耗 |
| **按模型** | 每个模型的调用次数、输入/输出 Token、缓存命中 |
| **按功能** | 按 feature 分类（chat、agent、embedding 等）的消耗 |
| **按 Soul** | 各 Soul 的 Token 消耗对比 |
| **按条目** | 每篇论文相关的 AI 调用消耗 |
| **按收藏夹** | 每个收藏夹的 AI 调用消耗 |

#### 热力图

Token 用量按日期聚合，以热力图形式展示每日消耗趋势，直观反映使用模式。

#### 技术细节

- 使用内存缓冲区（buffer）+ 定期刷写（flush），避免阻塞 AI 调用
- 每 30 条记录或每 5 秒自动刷写到 SQLite
- 默认保留 180 天的历史数据
- 记录包括：promptTokens、completionTokens、cacheReadTokens、cacheWriteTokens、reasoningTokens

### 阅读时间追踪

Leadero 自动追踪你在 Zotero PDF 阅读器中阅读每篇论文的时间。

#### 工作原理

- `ReadingTimeTracker` 作为 Zotero Notifier 的观察者，检测阅读器窗口的打开和切换
- 阅读时间按条目记录，在窗口间切换或关闭时自动保存
- 数据通过 `ReadingTimeStore` 持久化到 SQLite

#### 查看阅读统计

在聊天面板中可以看到：
- **总阅读时间**：累计阅读时长
- **今日阅读**：当天的阅读时间

使用 `get-reading-progress` 工具查看特定论文的阅读进度。

---

> 更多功能请参阅 [基础功能教程](basic-features.md)、[技能目录](skills.md)、[配置指南](configuration.md)。
