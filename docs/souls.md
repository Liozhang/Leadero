# Souls

通用 AI 助手给出通用回答。但学术研究不是通用的——写文献综述需要综合能力，审稿需要严谨，反驳审稿意见需要外交辞令。一种性格无法胜任所有任务。

**Soul** 是 Leadero 的 Agent 人格系统：每个 Soul 有独立的 System Prompt、行为倾向和长期记忆，切换 Soul 就像换了一位不同专长的同事。

## 内置 Souls（16 个，其中 2 个为系统 Soul 不在选择器中显示）

### 通用

| Soul ID | 名称 | 专长 |
|---|---|---|
| `default` | Leadero Assistant | 通用研究助手，日常问答、文献探索、笔记整理 |

### 写作与审稿

| Soul ID | 名称 | 专长 |
|---|---|---|
| `peer-reviewer` | Peer Reviewer | 期刊级审稿：对清晰度/可靠性/原创性打分，给出修改建议 |
| `devils-advocate` | Devil's Advocate | 挑战假设：寻找逻辑漏洞，提出反例，检验论证强度 |
| `rebuttal-strategist` | Rebuttal Strategist | 审稿回复：逐条分类审稿意见，撰写外交级回复信 |
| `writing-coach` | Writing Coach | 学术写作优化：改进结构和论证流畅度，保持个人风格 |

### 方法论与组织

| Soul ID | 名称 | 专长 |
|---|---|---|
| `organization-master` | Organization Master | 文献库整理：诊断文献库健康，合并重复，规范化元数据 |

### 阅读与学习

| Soul ID | 名称 | 专长 |
|---|---|---|
| `reader-copilot` | Reader Copilot | 论文阅读理解：PDF 阅读时提供解释、翻译和摘要 |
| `digest-agent` | Digest Agent | 批量文献摘要：快速消化大量新论文，产出结构化摘要 |
| `synthesis-agent` | Synthesis Agent | 跨论文综合：发现多篇论文间的联系、共识与矛盾 |

### 协作与翻译

| Soul ID | 名称 | 专长 |
|---|---|---|
| `lab-senior` | Lab Senior | 实验室管理：协助研究团队的日常协调和知识分享 |
| `translation-bridge` | Translation Bridge | 学术翻译：中英双向学术翻译，术语一致性，学科感知 |

### 数据与搜索

| Soul ID | 名称 | 专长 |
|---|---|---|
| `datasource-manager` | Datasource Manager | JCR/CASS/Bealls/Warning 数据源安全写入与审计 |
| `design-advisor` | Design Advisor | 研究设计审计：estimand-first, 因果结构, 有效性检查 |
| `interrogator` | Interrogator | 结构化压力测试：单轮一问，暴露假设/范围/风险 |

### 系统 Soul（隐藏，不在选择器中显示）

| Soul ID | 名称 | 用途 |
|---|---|---|
| `user-memory` | User Memory | 个人知识管理：记住你的偏好、研究兴趣和工作习惯，供其他 Soul 调用 |
| `discussion-facilitator` | Discussion Facilitator | 讨论室主持人：在多角色学术讨论中开场、引导、总结与收束，不输出内容观点 |

> **说明**：Academic Brain（知识图谱）、Deep Research（深度研究）、Domain Discovery（领域发现）是功能特性而非 Soul，它们通过 `PipelineEngine` 和 `DiscoveryEngine` 实现，调用时使用独立 Agent 实例。详见 [Deep Research](deep-research.md)、[Domain Discovery](domain-discovery.md)、[Academic Agent Harness Architecture](architecture.md#academic-agent-harness)。

## Soul 的记忆

> **2026-08 审计修订**：此前本节描述"每个 Soul 有完全独立的长期记忆"——这不准确。当前实现中，**会话历史（History）是 per-soul 隔离的**，但 **Facts/Rules/Summary/Profile 写入全局空间（`__global__`）**，跨所有 Soul 共享。存储层（`MemoryStore`）本身支持 per-soul 作用域，但应用层（`MemoryManager`）当前硬编码全局。真正的 per-soul Facts 隔离是规划中的改进。

当前的实际行为：

- **会话历史（History）**：per-soul 隔离——切换 Soul 时，对话历史切换到该 Soul 的独立空间。你不会在审稿场景中被综述写作的对话历史干扰。这是真实的。
- **Facts / Rules / Summary / Profile**：全局共享——一个 Soul 写入的事实会被所有 Soul 在后续会话中读取。这是为了跨 Soul 的用户偏好连续性，但也意味着"Peer Reviewer 不会记住你写综述时的偏好"**对 Facts 不成立**（仅对 History 成立）。
- 切换 Soul 时：会话历史切换；System Prompt 和行为倾向立即更新。

如果你需要严格的记忆隔离（如实验中避免交叉污染），请使用不同的 Zotero profile 或手动清理全局 Facts。

## 自定义 Soul

你可以创建自己的 Soul。Soul 定义使用 Markdown + YAML frontmatter 格式：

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

### YAML 前置元数据字段

| 字段 | 说明 | 必填 |
|---|---|---|
| `id` | Soul 的唯一标识符（英文，无空格） | 是 |
| `name` | 显示名称 | 是 |
| `personality` | 人格描述，定义行为和语气 | 是 |
| `values` | 核心价值观，指导决策 | 否 |
| `constraints` | 行为约束和限制 | 否 |

Markdown 正文为自定义指令，会在对话时注入 System Prompt。

自定义 Soul 保存在 Zotero 数据库中，通过聊天界面的 Soul 选择器加载。内置 Soul 优先于同名自定义 Soul。

---

> Soul 系统由 `SoulManager` 和 `SoulParser` 驱动。内置 Soul 定义文件在 `addon/content/souls/` 目录中。Soul 的 YAML 解析使用自研轻量解析器（非外部 YAML 库），仅支持简单 key: value 格式，不支持嵌套和数组。