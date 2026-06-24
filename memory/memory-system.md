# Memory System 详细架构

## 数据流

```
创建路径:
  Agent 工具调用 (remember-fact/save-rule/record-profile-dimension)
  → memory-observer.ts (isEphemeralFact 拒绝 → TTL 解析 → 去重/重命名)
  → MemoryManager → MemoryStore → SQLite (leadero_memory)

  会话结束 → SessionSummarizer (AI 结构化摘要, Zod schema)
  → MemoryManager.addSummary() → tier="summary"

  启动时 → BackgroundExtractor (扫描 20 个会话, 补缺失摘要)
  启动时 → DriftDetector (事实 vs 最近消息, 相似度 <0.15 → 30 天 TTL)

注入路径:
  系统提示 stable 区: rules (buildRulesContext, 上限 30 条, <user-rules> XML)
  系统提示 dynamic 区: 最近 N 个摘要 (MemoryPrefetcher, 动态数量)
  Agent 按需查询: get-user-memory / search-user-memory / get-recent-summaries
```

## 核心文件

| 文件 | 职责 |
|------|------|
| `src/types/memory.ts` | 5 层 + 8 维画像类型 |
| `src/core/memory/MemoryStore.ts` | SQLite 持久层 (单例, schema v3) |
| `src/core/memory/MemoryManager.ts` | 高层 API (addFact/addRule/buildRulesContext) |
| `src/core/memory/ChatHistoryStore.ts` | 聊天会话+消息 CRUD (schema v2) |
| `src/core/memory/ProfileManager.ts` | 8 维用户画像 (LLM 分块提取) |
| `src/core/memory/SessionSummarizer.ts` | AI 结构化摘要 |
| `src/core/memory/DriftDetector.ts` | 过期事实检测 |
| `src/core/memory/BackgroundExtractor.ts` | 启动补充缺失摘要 |
| `src/core/memory/SemanticMemoryRetriever.ts` | 两阶段搜索 (关键词+embedding)，支持 evidence 搜索 (`evidenceEntries` 参数) |
| `src/core/memory/textSimilarity.ts` | Jaccard bigram 相似度 |
| `src/core/agent/MemoryPrefetcher.ts` | 冷启动上下文注入 |
| `src/core/experience/ExperienceReflector.ts` | 纯统计反思（session count, tool efficiency, failure patterns），无 LLM 调用 |
| `src/core/knowledge/KnowledgeSystem.ts` | 知识代理薄层，`injectSessionContext()` + `queryRelevantKnowledge()`，非重抽象 |

## 12 个 Agent 工具

| 工具 | 功能 |
|------|------|
| remember-fact | 保存事实 (自动去重、TTL、ephemeral 拒绝) |
| get-user-memory | 获取所有事实+画像 |
| search-user-memory | 关键词/语义搜索 |
| forget-fact | 删除事实 |
| save-rule / delete-rule | 行为规则管理 |
| record-profile-dimension | 8 维观察记录 |
| extract-user-profile | 全历史画像提取 |
| get-recent-summaries | 最近会话摘要 |
| get-skill-stats / get-failure-patterns / get-experience-insights | 经验工具 |

## DB 表

- `leadero_memory` (schema v3): id, soul_id, tier, key, content, timestamp, updated_at, expires_at(v2), category(v3)
- `leadero_souls` (v1): soul_id, data(JSON), updated_at, deleted(软删)
- `leadero_brain` (schema v6): BeliefRevisor 使用，v5→v6 新增 `status` 列（active/superseded/contradicted）
- `leadero_chat_sessions` (schema v2): + summary 列
- `leadero_chat_messages` (schema v2)

## 已知问题

- ProfileManager.buildProfileSummary() 未被 ContextBuilder 调用 — 画像数据存在但未自动注入系统提示
- SemanticMemoryRetriever 阶段 2 最坏情况 31 次 API 调用 (query + 30 docs) — 无 embedding provider 时退化为纯关键词
