# Automation

Leadero 提供四层自动化，从无需 LLM 的后台静默操作到完全可编程的事件驱动 Hook 系统。

## 自动化层次

```
Layer 1: AutoActions     — 无需 LLM，后台静默运行
Layer 2: AutoAnalyzer    — 需要 LLM 的智能触发器
Layer 3: Cron Scheduling — 定时周期性任务
Layer 4: Hook System     — 事件驱动的自定义自动化
```

---

## Layer 1: AutoActions（无 LLM）

三个后台 Action，在新条目或变更进入文献库时自动触发，不消耗 API 额度：

| Action | 触发条件 | 功能 |
|---|---|---|
| **撤稿检查** | 新论文导入 | 自动检查论文是否已被撤稿，标记撤稿状态 |
| **标注标签同步** | 标注新增/修改 | 将 PDF 中的标注标签自动同步到 Zotero 标签系统 |
| **新条目重复检测** | 新条目导入 | 基于向量相似度检测文献库中是否已有重复条目 |

这些操作完全本地运行，不需要调用 AI，安静地在后台保持文献库质量。

---

## Layer 2: AutoAnalyzer（LLM 驱动）

五个智能触发器，在特定事件发生时调用 LLM 进行分析：

| 触发器 | 触发条件 | 分析内容 |
|---|---|---|
| **analyzeOnNew** | 新论文添加到文献库 | 基于标题/摘要/作者自动提取关键词和摘要 |
| **analyzeOnTagChange** | 条目标签被修改 | 根据内容智能建议标签一致性修复 |
| **analyzeOnAnnotation** | PDF 新增标注 | 对标注内容进行分析 |
| **autoScan** | 新条目导入 | 对新增论文的 PDF 全文内容自动分析并生成摘要笔记 |
| **autoMinerU** | PDF 完成 MinerU 解析 | 对结构化提取后的论文内容进行深度分析 |

每个触发器可在设置中独立开关，按需控制 API 消耗。

---

## Layer 3: Cron Scheduling（定时任务）

通过 `CronManager` 调度周期性任务，用户可配置 cron 表达式：

```cron
# 每周一上午 9 点：领域更新
0 9 * * 1

# 每天凌晨 2 点：自定义任务
0 2 * * *
```

用户可通过 Cron 系统配置任意定时任务（两种执行模式：`agentTurn` 自动执行 AI 对话 或 `systemEvent` 系统通知）。

预置集成：

| 任务 | 说明 |
|---|---|
| **领域更新** | 运行 Domain Discovery 更新领域地图（通过 `DiscoveryCronManager`） |

其他定时任务（如文献监控、文献库健康报告）可通过 Hook 系统或自定义 Cron Job 实现。

配置入口：Leadero 设置 → Automation → Schedule。

---

## Layer 4: Hook System（事件驱动）

Hook 系统允许你在特定事件发生时自动执行自定义操作。4 种事件类型：

| 事件 | 触发时机 | 典型用途 |
|---|---|---|
| `session:end` | 对话结束 | 自动保存摘要、更新记忆 |
| `tool:call` | 工具被调用前后 | 日志记录、自定义审批流程 |
| `memory:fact-remembered` | 新事实写入记忆 | 触发外部同步或通知 |
| `agent:error` | Agent 执行出错 | 错误通知、自动重试策略 |

Hook 通过配置文件定义，支持自定义脚本或预置操作。

---

## 自动化哲学

Leadero 的自动化设计遵循两个原则：

1. **渐进式自主**：从零 AI 消耗的静默操作开始，逐步到需要 LLM 的智能分析，最后到完全可编程的 Hook 系统。你可以精确控制在每个级别上投入多少 AI 资源。

2. **用户始终在回路中**：破坏性操作（合并、删除、清空）始终需要明确批准。自动化只做它被允许做的事。详见 [Security →](security.md)

---

> 代码入口：`AutoActions.ts`（无 LLM）、`AutoAnalyzer.ts`（LLM 驱动）、`HookManager.ts`（事件驱动）、`tools/cron.ts`（定时调度）。