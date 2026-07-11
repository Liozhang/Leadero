# Memory System 详细架构

> Leadero 自身的「用户记忆 / 画像 / 会话摘要」系统架构地图。（2026-07-10 核验更新）

## 数据流

```
创建路径:
  Agent 工具调用 (remember-fact / save-rule / record-profile-dimension)
  → memory-observer.ts (isEphemeralFact 拒绝 → TTL 解析 → 去重/重命名)
  → MemoryManager → MemoryStore → SQLite (leadero_memory)

  会话结束 → SessionSummarizer (AI 结构化摘要, Zod schema)
  → MemoryManager.addSummary() → tier="summary"

  启动时 → BackgroundExtractor (SessionSummaryBackfiller 的内部类, 扫描会话补缺失摘要)
  启动时 → DriftDetector (事实 vs 最近消息, 相似度 <0.15 → 30 天 TTL)

注入路径:
  系统提示 stable 区: rules (MemoryManager.buildRulesContext, 上限 30 条, <user-rules> XML)
  系统提示 dynamic 区: 最近 N 个摘要 (动态数量)
  Agent 按需查询: get-user-memory / search-user-memory / get-recent-summaries
```

## 核心文件

| 文件 | 职责 |
|------|------|
| `src/types/memory.ts` | 5 层 + 画像维度类型 |
| `src/core/memory/MemoryStore.ts` | SQLite 持久层 (单例, schema v3) |
| `src/core/memory/MemoryManager.ts` | 高层 API (addFact/addRule/buildRulesContext) |
| `src/core/memory/ChatHistoryStore.ts` | 聊天会话+消息 CRUD (schema v2) |
| `src/core/memory/ProfileManager.ts` | 用户画像 (LLM 分块提取) |
| `src/core/memory/SessionSummarizer.ts` | AI 结构化摘要 |
| `src/core/memory/DriftDetector.ts` | 过期事实检测 |
| `src/core/memory/SessionSummaryBackfiller.ts` | 启动补充缺失摘要（`BackgroundExtractor` 为其内部类） |
| `src/core/memory/SemanticMemoryRetriever.ts` | 两阶段搜索 (关键词+embedding)，支持 evidence 搜索 (`evidenceEntries` 参数) |
| `src/core/memory/textSimilarity.ts` | Jaccard bigram 相似度 |

## Agent 工具（`src/core/tool/builtin/definitions/memory.ts`，共 12 个）

| 工具 | 功能 |
|------|------|
| remember-fact | 保存事实 (自动去重、TTL、ephemeral 拒绝) |
| get-user-memory | 获取所有事实+画像 |
| search-user-memory | 关键词/语义搜索 |
| forget-fact | 删除事实 |
| save-rule / delete-rule | 行为规则管理 |
| record-profile-dimension | 画像观察记录 |
| extract-user-profile | 全历史画像提取 |
| clear-user-profile | 清空画像（2026-07 新增） |
| record-knowledge / search-recorded-knowledge | 记录型知识 CRUD（2026-07 新增，取代旧经验类工具） |
| get-recent-summaries | 最近会话摘要 |

> 旧文档列的 `get-skill-stats` / `get-failure-patterns` / `get-experience-insights` 已不在 memory 工具定义中（经验反思逻辑已重构）。

## DB 表

- `leadero_memory` (schema v3): id, soul_id, tier, key, content, timestamp, updated_at, expires_at(v2), category(v3)
- `leadero_souls` (v1): soul_id, data(JSON), updated_at, deleted(软删)
- `leadero_brain` (schema v6): BeliefRevisor 使用，v5→v6 新增 `status` 列（active/superseded/contradicted）
- `leadero_chat_sessions` (schema v2): + summary 列
- `leadero_chat_messages` (schema v2)

## 已知问题

- **ProfileManager.buildProfileSummary() 未被 ContextBuilder 调用** — 画像摘要数据存在但未自动注入系统提示（ContextBuilder 现走 `buildProfileBlock` → `ProfileManager.getModel()`）。
- SemanticMemoryRetriever 阶段 2 最坏情况 31 次 API 调用 (query + 30 docs) — 无 embedding provider 时退化为纯关键词。
