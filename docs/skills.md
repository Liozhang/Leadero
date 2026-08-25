# Skills Catalog

Leadero 内置 **167 个工具**（`src/core/tool/builtin/definitions/` 的静态定义，按 `category` 字段分组；不含工作流/MCP 等动态工具），覆盖文献管理全流程。所有工具以 TypeScript 定义，处理逻辑分散在 `src/core/tool/builtin/handlers/` 对应模块中。

## 搜索与检索 (16)
`search-items` `search-online-papers` `search-web` `visit-webpage` `deep-search` `search-annotations` `discover-related-papers` `generate-research-suggestions` `trace-citation-chain` `get-citation-network` `search-patents` `get-patent-details` `get-patent-family` `get-patent-legal-status` `trace-patent-citations` `link-patents-to-papers`

## 读取 (10)
`read-document` `get-item` `get-annotations` `extract-paper-images` `extract-paper-keywords` `extract-paper-metrics` `extract-paper-references` `get-note-sections` `get-note-citations` `get-reading-progress`

## 写入 (17)
`write-note` `create-item` `modify-items` `relate-items` `trash` `auto-annotate-sections` `summarize-annotations` `batch-annotate-comments` `update-annotation` `delete-annotation` `download-and-attach-pdf` `resolve-references` `link-extracted-references` `link-citations` `analyze-references` `import-missing-references` `export-citations`

## 分析 (23)
`summarize-paper` `suggest-tags` `score-paper` `recommend-papers` `recommend-journals` `analyze-journal-fit` `get-journal-metrics` `suggest-citations` `check-citations` `find-inline-citations` `qa-paper-fulltext` `build-relationship-graph` `find-item-backlinks` `recommend-reading-list` `parse-paper-structure` `analyze-pdf-structure` `extract-pdf-tables` `get-pdf-body-text` `analyze-paper-figures` `analyze-image-deep` `format-review` `list-format-templates` `analyze-domain-trends`

## 综合 (6)
`draft-review` `find-research-gaps` `qa-cross-papers` `cluster-annotations` `cross-analyze-papers` `synthesize-notes`

## 标注 (7)
`sync-annotation-tags` `export-annotations-plain` `export-annotations-grouped` `export-annotations-structured` `export-annotated-images` `detect-external-annotations` `save-image-as-note`

## 批量 (1)
`manage-attachments`

## 收藏夹 (2)
`manage-collections` `manage-saved-searches`

## 导出 (1)
`export-notes`

## 维护 (6)
`reset-data` `manage-duplicates` `inspect-library` `check-retractions` `smoke-test-tools` `ai-usage-report`

## 记忆 (12)
`record-profile-dimension` `extract-user-profile` `remember-fact` `get-user-memory` `search-user-memory` `forget-fact` `clear-user-profile` `save-rule` `delete-rule` `get-recent-summaries` `record-knowledge` `search-recorded-knowledge`

## 大脑 (18)
`brain-extract-concepts` `brain-search-concepts` `brain-get-network` `brain-extract-from-conversation` `brain-explain-concept` `brain-forget-concept` `brain-find-gaps` `brain-generate-digest` `brain-get-coverage-matrix` `brain-extract-arguments` `brain-get-arguments` `brain-get-paper-structure` `brain-compare-methods` `brain-get-uncertainty` `brain-get-argument-chain` `brain-get-claim-evidence` `brain-get-contradictions` `brain-check-source`

## 任务 (6)
`task-create` `task-list` `task-get` `task-update` `task-delete` `task-stats`

## 订阅 (4)
`manage-feeds` `discover-rss-feeds` `rss-score-relevance` `rss-read-article`

## 发现 (12)
`discover-search-domain` `discover-extract-entities` `discover-add-entity` `discover-add-relation` `check-entities-in-library` `discover-get-domain-state` `discover-search-entities` `discover-update-entity` `discover-log-activity` `discover-add-evidence` `discover-suggest-merges` `discover-propose-dimension`

## 定时 (5)
`cron-list` `cron-create` `cron-update` `cron-delete` `cron-run`

## 对话历史 (7)
`chat-list-sessions` `chat-get-session` `chat-get-messages` `chat-search-sessions` `chat-search-messages` `chat-search-exchange` `chat-get-stats`

## 阅读器 (4)
`mark-pdf-text` `explain-text` `summarize-section` `navigate-to-pdf`

## 数据源 (4)
`read-file` `parse-csv` `parse-json` `validate-data`

## 标签 (1)
`manage-tags`

## 实用工具 (3)
`read-clipboard` `translate-text` `execute-code`

## 智能体 (1)
`agent`

## 探针 (1)
`record-claim`

---

> 工具实现位于 `src/core/tool/builtin/handlers/`。技能管理类动态工具与工作流/MCP 工具不在上述静态统计内。
