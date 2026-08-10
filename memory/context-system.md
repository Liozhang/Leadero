# Context Management 详细架构

> 系统提示组装 + 四层上下文压缩 + 向量搜索。（2026-07-10 核验更新）

## 系统提示构建 (ContextBuilder.buildPromptBlocks)

```
┌─ Stable Zone (cache_control: ephemeral for Anthropic) ─┐
│ 1. Soul prompt (SoulManager.buildSystemPrompt)          │
│ 2. Adaptive Response 指令                               │
│ 3. Memory Tools Reminder                               │
│ 4. Direct Response 指导                                 │
│ 5. <user-rules> (MemoryManager.buildRulesContext, ≤30)  │
├─ Dynamic Zone (每次请求变化) ───────────────────────────┤
│ 6. 当前日期                                             │
│ 7. 引用格式 [[itemId:N]] (仅 agent 模式)                │
│ 8. <recent-sessions> (动态数量)                         │
│ 9. <recent-experience> (工具使用统计/错误)               │
│ 10. 工具分类摘要 (按 category 分组)                     │
│ 11. 多步技能工作流                                      │
│ 12. 自定义指令                                          │
└─────────────────────────────────────────────────────────┘
```

## 四层上下文压缩

| 层 | 触发 | 方法 | 文件 |
|----|------|------|------|
| L1 | 每次工具执行 | 字符截断 (`TOOL_RESULT_LIMIT = 12000` chars，高价值工具更高) | toolExecutor.ts |
| L3 | 累计工具 > 120000 chars (~40K tokens) | ContextTruncator (分数: 年龄+大小+工具重要性) | ContextTruncator.ts |
| L4 | 上下文 ≥ 85% (`contextLimit * 0.85`) | summarizeConversation (AI Zod 结构化摘要) | errorRecovery.ts |
| 紧急 | ≥ 95% (`contextLimit * 0.95`) | 注入最终指令 + 禁用工具强制输出 | AgentEngine.ts |
| 溢出 | API 返回溢出错误 | 硬截断保留最近 6 条 | errorRecovery.ts |

## 关键文件

| 文件 | 职责 |
|------|------|
| `src/core/agent/AgentEngine.ts` | 执行引擎: 工具循环、压缩、摘要 |
| `src/core/agent/ContextBuilder.ts` | 系统提示组装 (stable/dynamic 两区) |
| `src/core/agent/ContextTruncator.ts` | 基于分数的工具结果截断 (L3 压缩) |
| `src/core/agent/errorRecovery.ts` | 紧急压缩 + 摘要 + 溢出处理 (L4/紧急/溢出) |
| `src/core/agent/toolExecutor.ts` | 工具执行 + L1 结果截断 |
| `src/core/agent/ContextBudgetManager.ts` | 多论文上下文预算分配 |
| `src/core/agent/TokenBudgetEstimator.ts` | 自校准 chars/token 比率 (EMA)，被 AgentEngine / ContextBudgetManager / ContextInfo 等 4 文件引用 |
| `src/core/soul/SoulManager.ts` | Soul CRUD、切换、提示生成 |
| `src/core/routing/AgentRouter.ts` | 上下文路由 (soul + skills + permissions) |
| `src/core/routing/types.ts` | AgentConfig (soulId / skills / temperature / permissions) |

> 旧文档列的 `MemoryPrefetcher.ts` 已不在 `src/core/agent/`（冷启动摘要注入逻辑已并入 ContextBuilder）。

## Schema 迁移模式

每个 Store 独立管理版本号，无统一框架：
- ChatHistoryStore: `chatSchemaVersion` = v2
- MemoryStore: `memorySchemaVersion` = v3
- AgentSessionStore: `agentSchemaVersion` = v2
- 其他 8 个 Store: 纯 CREATE TABLE IF NOT EXISTS，无版本追踪

迁移模式: Zotero.Prefs 读取版本 → PRAGMA table_info 检查列 → ALTER TABLE ADD COLUMN → 写入新版本

## 向量搜索

- 统一余弦相似度: `src/utils/cosineSimilarity.ts` (所有模块共用)
- EmbeddingStore: SQLite BLOB (Float32Array), 分批查询 (每批 ≤900)
- scanLibraryForDuplicates: 分批加载 (batchSize=200) + 滑动窗口比较，避免 N 次 SQL 查询
- SemanticMemoryRetriever: 两阶段 (关键词 Jaccard + embedding cosine 0.3/0.7 混合)
