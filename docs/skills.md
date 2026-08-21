# Skills Catalog

Leadero 内置 **约 180 个工具**（`src/core/tool/builtin/definitions/` 当前 177 个工具定义，不含工作流/MCP 动态工具），覆盖文献管理全流程。所有工具以 TypeScript 定义，处理逻辑分散在 `src/core/tool/builtin/handlers/` 对应模块中。

## 搜索 (11)
`search-library` `search-online-papers` `search-web` `deep-search` `search-annotations` `get-item` `list-missing-pdfs` `trace-citation-chain` `rank-items-by-relevance` `discover-related-papers` `generate-research-suggestions`

## 读取 (12)
`get-item` `get-annotations` `get-pdf-text` `read-section` `parse-pdf-to-markdown` `get-note-sections` `get-note-citations` `extract-paper-images` `extract-paper-keywords` `extract-paper-references` `get-item-notes` `get-reading-progress`

## 写入 (19)
`create-note` `replace-note-content` `delete-note` `append-to-note` `replace-in-note` `insert-at-heading` `import-article` `download-and-attach-pdf` `download-pdf-from-url` `attach-web-snapshot` `update-item-field` `delete-item` `link-citations` `add-citation-to-note` `resolve-references` `link-extracted-references` `analyze-references` `import-missing-references` `set-reading-status`

## 分析 (21)
`summarize-paper` `analyze-domain-trends` `suggest-tags` `score-paper` `suggest-citations` `check-citations` `recommend-papers` `recommend-journals` `analyze-paper-figures` `qa-paper-fulltext` `build-relationship-graph` `find-item-backlinks` `recommend-reading-list` `parse-paper-structure` `analyze-pdf-structure` `extract-pdf-tables` `get-pdf-body-text` `analyze-journal-fit` `format-review` `list-format-templates` `analyze-image-deep`

## 综合 (6)
`draft-review` `find-research-gaps` `qa-cross-papers` `cluster-annotations` `cross-analyze-papers` `synthesize-notes`

## 标注 (12)
`mark-pdf-text` `update-annotation` `delete-annotation` `sync-annotation-tags` `export-annotations-plain` `export-annotations-grouped` `export-annotations-structured` `export-annotated-images` `detect-external-annotations` `auto-annotate-sections` `summarize-annotations` `batch-annotate-comments`

## 收藏夹 (7)
`create-collection` `add-to-collection` `list-collections` `remove-from-collection` `move-items-to-collection` `delete-collection` `modify-tags`

## 批量 (8)
`batch-update-item-fields` `batch-replace-field` `batch-format-creators` `batch-normalize-metadata` `batch-check-attachments` `batch-rename-attachments` `batch-move-attachments` `batch-merge-duplicates`

## 导出 (6)
`export-notes` `export-docx` `export-formatted-docx` `format-citation` `generate-bibliography` `export-bibtex`

## 维护 (10)
`find-duplicates` `merge-duplicates` `merge-duplicate-sets` `check-item-retraction` `scan-library-retractions` `smoke-test-tools` `analyze-tags` `merge-tags` `get-library-stats` `library-health-report`

## 记忆 (16)
`record-profile-dimension` `extract-user-profile` `remember-fact` `get-user-memory` `search-user-memory` `forget-fact` `clear-user-profile` `save-rule` `delete-rule` `get-recent-summaries` `get-skill-stats` `get-failure-patterns` `diagnose-tool-health` `get-experience-insights` `record-knowledge` `search-recorded-knowledge`

## 大脑 (9)
`brain-extract-concepts` `brain-search-concepts` `brain-get-network` `brain-extract-from-conversation` `brain-explain-concept` `brain-forget-concept` `brain-find-gaps` `brain-generate-digest` `reset-data`

## 任务 (6)
`task-create` `task-list` `task-get` `task-update` `task-delete` `task-stats`

## 订阅 (7)
`rss-subscribe` `rss-list-feeds` `rss-update-feed` `rss-list-items` `discover-rss-feeds` `rss-score-relevance` `rss-read-article`

## 发现 (9)
`discover-search-domain` `discover-extract-entities` `discover-add-entity` `discover-add-relation` `check-entities-in-library` `discover-get-domain-state` `discover-search-entities` `discover-update-entity` `discover-log-activity`

## 定时 (5)
`cron-list` `cron-create` `cron-update` `cron-delete` `cron-run`

## 对话历史 (7)
`chat-list-sessions` `chat-get-session` `chat-get-messages` `chat-search-sessions` `chat-search-messages` `chat-search-exchange` `chat-get-stats`

## 阅读器 (5)
`explain-text` `summarize-section` `read-clipboard` `translate-text` `execute-code`

## 技能管理 (4)
`get-skill` `create-skill` `replace-skill-content` `delete-skill`

---

> 工具实现位于 `src/core/tool/builtin/handlers/`，可通过 Leadero 内置的 tool 管理工具进行增删改查。