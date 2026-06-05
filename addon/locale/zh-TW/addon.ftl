# ============================================================
# Auto-generated i18n entries for skills and prompts
# DO NOT EDIT manually - use consistent naming: skill-{id}-{field}
# ============================================================

startup-begin = Leadero 正在加载
menuitem-leadero-label = Leadero
menuitem-leadero-ask = 向 Leadero 提问
menuitem-summarize = 总结此条目
menuitem-generate-notes = 生成笔记
menuitem-find-related = 查找相關條目
menuitem-batch-operations = 批量操作
menuitem-batch-normalize = 元數據規範化
menuitem-batch-format-creators = 格式化作者
menuitem-batch-rename-attachments = 重新命名附件
menuitem-batch-check-attachments = 檢查附件
menuitem-merge-duplicates = 合併重複項
menuitem-batch-replace-field = 批量替換欄位
menuitem-batch-move-attachments = 移動附件
menuitem-analysis-operations = 分析
menuitem-suggest-tags = 推薦標籤
menuitem-find-backlinks = 查找反向引用
menuitem-research-trends = 研究趨勢
menuitem-smart-recommend = 智能推薦
menuitem-smart-summary = 提取摘要
menuitem-build-graph = 建構知識圖譜
menuitem-fulltext-qa = 全文問答
menuitem-ask-paper = 詢問論文
menuitem-score-paper = 論文評分
menuitem-recommend-journals = 推薦期刊
menuitem-import-article = 匯入文獻
menuitem-format-citation = 格式化引用
menuitem-generate-bibliography = 產生參考文獻列表
menuitem-export-notes = 匯出筆記
menuitem-export-bibtex = 匯出 BibTeX
menuitem-annotation-operations = 標註
menuitem-sync-annotation-tags = 同步標註標籤
menuitem-export-annotations-grouped = 匯出標註（分組）
menuitem-export-annotations-structured = 匯出標註（結構化）
menuitem-export-image-annotations = 匯出圖片標註
menuitem-export-note-as-docx = 匯出筆記為 DOCX
menuitem-detect-external-annotations = 偵測外部標註
prefs-title = Leadero
item-section-reader-head-text =
    .label = Leadero 阅读器
item-section-reader-sidenav-tooltip =
    .tooltiptext = Leadero 阅读器助手
reader-hint = 在阅读器中选择文本以与 Leadero 交互。
reader-send-selection = 發送選取文字到對話
reader-ask-about-paper = 關於論文提問
error-no-selection = 請先選擇一個條目

# Relative time
time-just-now = 刚刚
time-minutes-ago = { $count } 分钟前
time-hours-ago = { $count } 小时前
time-days-ago = { $count } 天前
time-yesterday = 昨天

# Chat Sidebar
chat-sidebar-search-placeholder = 搜索对话...
chat-sidebar-group-date = 按日期
chat-sidebar-group-soul = 按 Soul
chat-sidebar-group-all = 全部
chat-sidebar-new-session = 新對話
chat-sidebar-messages-count = { $count } 条消息
chat-sidebar-action-save = 保存
chat-sidebar-action-cancel = 取消
chat-sidebar-action-export = 导出
chat-sidebar-action-rename = 重命名
chat-sidebar-action-pin = 置顶
chat-sidebar-action-unpin = 取消置顶
chat-sidebar-action-delete = 删除
chat-sidebar-no-results = 没有找到匹配的对话
chat-sidebar-empty = 暂无对话记录
chat-sidebar-delete-confirm = 确定要删除这个对话吗？此操作无法撤销。
chat-sidebar-group-today = 今天
chat-sidebar-group-yesterday = 昨天
chat-sidebar-group-this-week = 本周
chat-sidebar-group-this-month = 本月
chat-sidebar-group-earlier = 更早

# Chat Message List
chat-msg-action-save = 保存
chat-msg-action-cancel = 取消
chat-msg-action-copy = 复制
chat-msg-action-edit = 编辑
chat-msg-action-regenerate = 重新生成
chat-msg-action-delete = 删除
chat-msg-role-user = 你
chat-msg-role-assistant = Leadero
chat-msg-role-system = 系统
chat-msg-role-error = 错误

# Chat Window - System Messages
chat-agent-max-iterations = 已达到最大迭代次数。如需继续当前任务，请发送下一步指令。
chat-compact-starting = 正在压缩对话历史...
chat-compact-too-short = 对话历史较短，无需压缩。
chat-compact-summary-label = [对话历史摘要]
chat-compact-done = 已压缩 { $count } 条历史消息为 1 条摘要。
chat-compact-failed = 壓縮失敗: { $error }
chat-compact-auto = 上下文壓縮在長對話中自動運行，無需手動操作。
context-report-title = 上下文報告
context-model = 模型
context-window = 上下文視窗
context-composition = 組成
context-estimated = 估算值
context-usage = 用量
context-actual-input = 實際輸入 token
context-actual-output = 實際輸出 token
context-remaining = 剩餘
context-error = 取得上下文資訊失敗

# Chat Window - Toolbar & Status
chat-mode-chat = 普通对话
chat-mode-agent = 工具调用
chat-placeholder = 输入消息...
chat-custom-instructions-placeholder = 添加自定义指令（如"用中文回复"、"关注方法论"）...
chat-prompt-toggle = 自定义指令
chat-attach-item = 附加 Zotero 条目
chat-action-copy-markdown = 复制 Markdown
chat-action-quote = 引用此消息
chat-action-edit = 编辑
chat-action-regenerate = 重新生成
chat-action-save-as-note = 保存为笔记
chat-action-view-source = 查看源码
chat-action-stop = 停止
chat-action-undo = 復原
chat-action-send-steering = 發送引導
chat-input-steer-placeholder = 輸入訊息引導 Agent...
chat-action-send = 发送
chat-status-ready = 就绪
chat-status-thinking = 思考中...
chat-status-approving = 等待審批...
chat-status-error = 錯誤
chat-status-executing = 執行中...
chat-quote-block = [引用: { $role } { $time }]

# 思考過程與工具呼叫
chat-thinking-label = 思考過程
chat-thinking-and-tools = 思考過程 & 工具呼叫 ({ $count })
chat-tool-calls-label = 工具呼叫 ({ $count })
chat-tool-calls-summary = 工具呼叫 ({ $count} 次，{ $success} 成功，{ $failed} 失敗)
chat-tool-args = 參數
chat-tool-result = 結果

# Chat Input
chat-input-placeholder = Shift + Enter 换行
chat-input-placeholder-reader = Shift + Enter 换行
chat-input-attach-file = 附加文件
chat-input-attach-zotero-item = 附加 Zotero 条目
chat-input-clear = 清空
chat-input-send = 發送 (Enter)
quote-page-label = 第 {$page} 頁
collection-chip-label = 文獻集
collection-chip-items-count = { $count } 篇文獻

# Model Quick Switch
model-switch-label = 模型: { $name }
model-switch-success = 已切換到 { $name }
model-switch-error = 切換模型失敗
model-switch-loading = 載入模型中...

# Progress Bar
progress-working = AI 正在工作...
progress-hide = 隐藏
progress-failed = 执行失败
progress-error-prefix = 错误: { $message }

# Export Dialog
export-title = 导出聊天
export-close = 关闭
export-select-session = 选择会话
export-all-sessions = 全部会话 ({ $count })
export-messages-count = { $count } 条消息
export-no-sessions = 暂无会话
export-format = 导出格式
export-format-json = JSON（完整数据含元信息）
export-format-markdown = Markdown（格式化文本）
export-format-txt = 纯文本
export-format-html = HTML（带样式文档）
export-options = 选项
export-include-metadata = 包含会话元信息
export-include-timestamps = 包含时间戳
export-preparing = 正在准备导出...
export-complete = 导出完成！
export-exporting = 导出中...
export-cancel = 取消
export-export-btn = 导出
export-no-sessions-error = 没有可导出的会话
export-load-failed = 加载会话失败，请重试。
export-failed = 导出失败，请重试。
export-close-confirm = 导出正在进行中，确定要关闭吗？

# Agent & Progress
agent-executing = 正在执行 { $name }...
agent-complete = 完成
agent-max-iterations-reached = 已达到最大迭代次数，任务可能尚未完成。如需继续，请发送指令。
progress-executing = 正在执行 { $name }...
progress-complete = { $name } 完成
progress-failed-with-name = { $name } 失败: { $error }
progress-duration = { $minutes }分{ $seconds }秒
progress-duration-seconds = { $seconds }秒

# Cron Presets
cron-preset-daily-summary-name = 每日阅读总结
cron-preset-daily-summary-desc = 每天早上总结昨天添加到库中的文献，给出每篇的核心要点
cron-preset-weekly-duplicates-name = 每周重复检查
cron-preset-weekly-duplicates-desc = 每周一检查库中可能的重复文献条目
cron-preset-weekly-summary-name = 每周研究进展
cron-preset-weekly-summary-desc = 每周五生成本周研究进展摘要
cron-preset-monthly-cleanup-name = 每月库整理
cron-preset-monthly-cleanup-desc = 每月1号检查未分类文献和空笔记
cron-preset-daily-note-review-name = 每日笔记回顾
cron-preset-daily-note-review-desc = 每天早上回顾最近的笔记，生成知识连接
cron-run-now = 立即运行
cron-reset = 恢复默认

# Context Pane
context-pane-analysis-label = AI 分析
context-pane-analysis-tooltip = 显示 AI 分析
context-pane-related-label = AI 推荐
context-pane-related-tooltip = 显示 AI 推荐的相关条目
context-pane-chat-label = AI 对话
context-pane-chat-tooltip = 打开 AI 对话侧边栏
context-pane-chat-text = 与 AI 对话讨论此论文。可以提问、解释文本或获取摘要。
context-pane-chat-open = 打开对话
context-pane-no-summary = 暂无摘要
context-pane-summary-heading = AI 摘要
context-pane-keywords-heading = 关键词
context-pane-reanalyze = 重新分析
context-pane-copy-summary = 复制摘要
context-pane-placeholder-text = 获取此条目的 AI 分析
context-pane-abstract-heading = 摘要预览
context-pane-analyze-btn = AI 分析
context-pane-no-related = 暂无相关条目
context-pane-find-related = AI 查找相關

item-section-ai-pane-head-text =
    .label = AI 洞察
item-section-ai-pane-sidenav-tooltip =
    .tooltiptext = AI 生成的內容和操作
ai-pane-no-note = 此條目尚無 AI 摘要筆記。
ai-pane-has-note = AI 摘要
ai-pane-summarize = 摘要
ai-pane-open-chat = 開啟對話
ai-pane-generate-note = 生成筆記
ai-pane-generating = 生成中...
ai-pane-disabled-item = 請選擇常規條目以查看 AI 洞察。
context-pane-related-heading = { $count} 个相关条目
context-pane-show-all = 显示全部 { $count} 个
context-pane-searching = 搜索中...

# Item Tree
itemtree-status-label = AI 状态
itemtree-keywords-label = AI 关键词
itemtree-analyzing = AI 分析中...
itemtree-analysis-failed = 分析失败
itemtree-copy-summary = 复制摘要
itemtree-re-analyze = 重新分析
itemtree-view-details = 查看详情
itemtree-analyze-btn = AI 分析
itemtree-open-pdf = 打开 PDF
itemtree-add-note = 添加笔记
itemtree-find-related = 查找相关
itemtree-show-all = 显示全部
itemtree-status-pending = 待分析
itemtree-status-analyzed = 已分析
itemtree-status-unknown = 未知
itemtree-reading-progress = 阅读进度
itemtree-reading-stats = { $annotations } 个批注，{ $notes } 条笔记
itemtree-related-items = 相关条目
itemtree-items-count = 个条目
itemtree-more = 更多
itemtree-no-related = 暂无相关条目

# Tools
tools-open-chat = 打开 Leadero 聊天
tools-command-mode = 命令模式
tools-open-prefs = Leadero 偏好设置
tools-open-profile = 用戶模型
reader-explain = 解释选中文本
reader-translate = 翻译选中文本
tools-open-cron-manager = Cron 定時訊息
tools-cron-enable = 启用定时任务
tools-cron-disable = 禁用定時任務

# ── Cron 定時訊息 對話方塊 ──
cron-dialog-title = Leadero — Cron 定時訊息
cron-btn-add = + 新增任務
cron-btn-enable = 啟用
cron-btn-disable = 停用
cron-btn-edit = 編輯
cron-btn-run = 立即執行
cron-btn-delete = 刪除
cron-empty-title = 暫無定時任務
cron-empty-desc = 點選「新增任務」建立第一個定時訊息，讓 Agent 定期為你檢索最新文獻
cron-form-title-new = 新增任務
cron-form-title-edit = 編輯任務
cron-form-name-label = 任務名稱
cron-form-name-placeholder = 例如：ArXiv 每日推送
cron-form-schedule-label = 排程方式
cron-form-schedule-daily = 每日
cron-form-schedule-weekly = 每週
cron-form-schedule-interval = 間隔
cron-form-schedule-cron = Cron 表達式
cron-form-time-daily-prefix = 每天
cron-form-time-weekly-prefix = 每週
cron-form-interval-prefix = 每隔
cron-form-interval-suffix = 小時
cron-form-message-label = 訊息內容（Agent 將執行此指令）
cron-form-message-placeholder = 例如：檢索過去24小時 ArXiv 上 cs.CL 分類的新論文，用中文總結摘要
cron-form-soul-label = 執行身份
cron-form-save = 儲存
cron-form-cancel = 取消
cron-form-test = 測試執行
cron-feedback-api-unavailable = API 不可用
cron-feedback-name-required = 請輸入任務名稱
cron-feedback-message-required = 請輸入訊息內容
cron-feedback-saving = 儲存中...
cron-feedback-save-success = 儲存成功 ✓
cron-feedback-save-failed = 儲存失敗
cron-feedback-test-running = 測試執行中...
cron-feedback-test-success = 測試成功 ✓
cron-feedback-test-failed = 測試失敗
cron-delete-confirm = 確定要刪除任務「{ $name }」嗎？此操作無法復原。
cron-default-soul = 預設助手
tools-agent-router = Agent 路由
tools-agent-add = 添加 Agent
tools-agent-remove = 移除 Agent
tools-agent-default = 设为默认 Agent
tools-route-add = 添加路由
tools-route-remove = 移除路由
tools-route-enable = 启用路由
tools-route-disable = 禁用路由
# Menu
menu-build-qa-index = 建構 Q&A 索引
menu-ask-collection = 關於收藏夾提問
menu-synthesize = 綜合批註
menu-compare-papers = 比較論文
menu-draft-review = 撰寫文獻綜述
menu-find-gaps = 發現研究空白
menu-generate-hypotheses = 生成研究假設
reader-copilot-name = 閱讀器助手
synthesis-agent-name = 跨論文分析師
digest-agent-name = 批註綜合器

# Clipboard (P0-1)
btn-clipboard = 从剪贴板粘贴
clipboard-read = 读取剪贴板
clipboard-read-desc = 从系统剪贴板读取文本
clipboard-empty = 剪贴板为空或不包含文本
clipboard-permission-denied = 剪贴板访问被拒绝。请在浏览器/Zotero 设置中授予权限。
clipboard-error = 无法访问剪贴板

# Translation (P0-2)
translate-text = 翻译文本
translating = 翻译中...
translate-complete = 翻译完成
translate-error = 翻译失败
translate-quota-error = AI API 配额已超限。请检查你的 API 密钥或账单。
translate-ai-not-configured = AI 服务未配置。请在偏好设置 → AI 中设置 API 密钥。
translate-invalid-model = 模型 '{model}' 无效或当前服务不支持。
language-auto = 自動偵測

# Translate panel
translate-panel-title = 翻譯
translate-panel-translating = 翻譯中...
translate-panel-copy = 複製
translate-panel-copied = 已複製
translate-panel-retry = 重試
translate-panel-close = 關閉
translate-panel-error = 翻譯失敗

# Reader sections (native Zotero sidebar)
translate-section-header = 翻譯
translate-section-tooltip = 翻譯選中文本
translate-select-text = 在 PDF 中選擇要翻譯的文字
translate-source-label = 原文
translate-refresh-selection = 重新選取
translate-enabled-label = 在閱讀器側邊欄啟用翻譯功能

# Paper Graph panel
paper-graph-build = 構建圖譜
paper-graph-resolving = 正在解析引用...
paper-graph-building = 正在構建圖譜...
paper-graph-resolving-desc = 正在從 PDF 提取參考文獻並查詢 Semantic Scholar...
paper-graph-building-desc = 正在計算共引相似度並構建關係圖譜...
paper-graph-summary = 解析摘要
paper-graph-total-refs = 參考文獻總數
paper-graph-resolved-local = 本地已匹配
paper-graph-resolved-remote = S2 已匹配
paper-graph-relations-created = 已創建關係
paper-graph-no-pdf = 閱讀器中未開啟 PDF
paper-graph-no-relations = 未找到該論文的引用關係
paper-graph-retry = 重試

# ============================================================
# Skills (65 builtin) - Auto-generated i18n entries
# ============================================================
skill-search-library-name = 搜索文献库
skill-search-library-desc = 搜索 Zotero 库中匹配查询的条目，返回标题、作者和 ID。

skill-get-item-name = 获取条目详情
skill-get-item-desc = 通过 ID 获取特定 Zotero 条目的详细信息。

skill-list-item-notes-name = 获取笔记
skill-list-item-notes-desc = 获取特定条目或整个库的所有笔记。

skill-get-annotations-name = 获取批注
skill-get-annotations-desc = 从特定条目的 PDF 附件中获取所有批注（高亮、笔记）。

skill-create-note-name = 创建笔记
skill-create-note-desc = 在 Zotero 库中创建新笔记。

skill-get-pdf-text-name = 获取 PDF 文本
skill-get-pdf-text-desc = 从 Zotero 条目的 PDF 附件中提取文本内容。

skill-update-note-name = 更新笔记
skill-update-note-desc = 更新现有笔记的内容。

skill-delete-note-name = 删除笔记
skill-delete-note-desc = 通过 ID 删除笔记。

skill-delete-item-name = 删除条目
skill-delete-item-desc = 从 Zotero 库中永久删除一个或多个条目。此操作不可撤销。支持批量操作。重要：删除前必须与用户确认。

skill-append-to-note-name = 追加到笔记
skill-append-to-note-desc = 向现有笔记追加内容。

skill-modify-tags-name = 更新标签
skill-modify-tags-desc = 对一个或多个条目进行标签的添加、删除或替换。支持批量操作。

skill-create-collection-name = 创建收藏夹
skill-create-collection-desc = 在库中创建新收藏夹。

skill-add-to-collection-name = 添加到收藏夹
skill-add-to-collection-desc = 将一个或多个条目添加到收藏夹。支持批量操作以避免多次调用。

skill-list-collections-name = 获取收藏夹列表
skill-list-collections-desc = 列出库中的所有收藏夹。

skill-remove-from-collection-name = 从收藏夹移除
skill-remove-from-collection-desc = 从一个收藏夹中移除一个或多个条目。条目本身不会从库中删除。支持批量操作。重要：执行前必须与用户确认。

skill-move-to-collection-name = 移动到收藏夹
skill-move-to-collection-desc = 将条目移动到目标收藏夹。可选择从源收藏夹移除。条目不会被删除。

skill-delete-collection-name = 删除收藏夹
skill-delete-collection-desc = 从库中删除收藏夹。收藏夹内的条目会被保留——仅删除容器。重要：删除前必须告知用户收藏夹名称及其包含的条目数量，并询问"确定吗？"

skill-search-online-papers-name = 搜索学术文献
skill-search-online-papers-desc = 同时搜索所有学术数据库（OpenAlex、Semantic Scholar、CrossRef、arXiv、bioRxiv、CORE、Europe PMC）。结果按 DOI 去重。返回最全面的论文集，尽可能提供 PDF/开放获取链接。用于广泛的文献发现。

skill-search-web-name = 搜索网页
skill-search-web-desc = 使用搜索引擎（DuckDuckGo、Brave、Tavily、SerpAPI/Google、Google Custom Search）搜索网页。返回标题、URL 和摘要。用于一般网页搜索、查找非学术资源或获取最新信息。

skill-visit-webpage-name = 访问网页
skill-visit-webpage-desc = 访问指定 URL 并提取其主要文本内容。返回页面标题、去除模板噪声后的正文、字数统计和章节标题。

skill-import-article-name = 导入文章
skill-import-article-desc = 将研究论文或书籍导入 Zotero 库。支持 DOI、arXiv ID、PubMed ID、ISBN、URL 或标题（搜索 CrossRef）。支持通过标识符数组批量导入。创建具有完整元数据的新库条目。重要：导入前必须与用户确认。

skill-rss-subscribe-name = 订阅 RSS 源
skill-rss-subscribe-desc = 订阅新 RSS/Atom 源。新文章将自动添加到 Zotero 库。

skill-rss-list-feeds-name = 列出 RSS 订阅
skill-rss-list-feeds-desc = 列出所有 RSS 订阅，包含条目统计和最后更新信息。

skill-rss-update-feed-name = 更新 RSS 源
skill-rss-update-feed-desc = 手动更新特定 RSS 源以立即获取新文章。

skill-rss-list-items-name = 列出 RSS 源条目
skill-rss-list-items-desc = 列出 RSS 源的文章。可按未读状态过滤并限制结果数量。

skill-discover-rss-feeds-name = 从 URL 发现 RSS 源
skill-discover-rss-feeds-desc = 通过解析网页的 <link rel='alternate'> 标签从网页发现 RSS/Atom 源链接。当你知道网站 URL 但不知道确切 feed URL 时使用此功能。

skill-download-and-attach-pdf-name = 查找并附加 PDF
skill-download-and-attach-pdf-desc = 自动查找并下载库条目的开放获取 PDF。查询 Unpaywall、OpenAlex、Semantic Scholar、arXiv、bioRxiv 和 Sci-Hub。如果条目已有 PDF 则跳过（除非 force=true）。

skill-download-pdf-from-url-name = 从 URL 下载 PDF
skill-download-pdf-from-url-desc = 从已知 URL 下载 PDF 文件并将其附加到 Zotero 条目。

skill-attach-web-snapshot-name = 附加网页快照
skill-attach-web-snapshot-desc = 将网页快照（HTML）作为附件保存到 Zotero 条目。

skill-trace-citation-chain-name = 获取引用链
skill-trace-citation-chain-desc = 追踪论文的引用链：查找它引用了哪些论文以及哪些论文引用了它。使用 Semantic Scholar API。同时检查被引用/相关论文是否已存在于 Zotero 库中。

skill-rank-items-by-relevance-name = 按相关性排序
skill-rank-items-by-relevance-desc = 使用嵌入相似性按与研究问题的相关性对收藏夹（或给定列表）中的条目进行排序。返回带相关性分数的排名列表。

skill-search-annotations-name = 跨论文搜索批注
skill-search-annotations-desc = 使用语义相似性跨论文搜索批注/高亮。即使在不同论文中也能找到相关段落。

skill-draft-review-name = 起草文献综述
skill-draft-review-desc = 从收藏夹中的论文生成文献综述草稿。提供结构化数据（论文、主题、时间线）供 AI 编写连贯综述。

skill-find-research-gaps-name = 查找研究空白
skill-find-research-gaps-desc = 分析收藏夹中的论文以识别探索不足的研究领域、方法学空白和新研究机会。

skill-generate-hypotheses-name = 生成研究假设
skill-generate-hypotheses-desc = 基于收藏夹中现有文献生成可测试的研究假设。识别空白并提出实验建议。

skill-find-duplicates-name = 查找重复条目
skill-find-duplicates-desc = 基于 DOI、ISBN、标题相似度和作者匹配查找库中可能重复的条目。返回待审查的重复候选组。

skill-merge-duplicates-name = 合并重复条目
skill-merge-duplicates-desc = 将两个重复条目合并为一个。保留主条目；将次条目的附件、笔记、标签和收藏夹迁移到主条目。次条目被永久删除。

skill-merge-duplicate-sets-name = 合并重复组
skill-merge-duplicate-sets-desc = 将整个重复组合并为一个条目。保留 primaryItemID，将该组中其他条目的所有附件/笔记/标签/收藏夹迁移到主条目，然后删除它们。使用此功能替代多次调用 duplicates-merge——一次调用处理整个组。

skill-check-retraction-name = 检查条目是否被撤回
skill-check-retraction-desc = 通过查询 Retraction Watch Database 检查特定条目是否被撤回。返回撤回状态、原因和来源（如适用）。

skill-scan-retractions-name = 扫描库中的撤回论文
skill-scan-retractions-desc = 扫描整个库（或特定收藏夹）中的撤回论文。报告 Retraction Watch Database 中出现的所有条目。这是长时间运行的操作。

skill-update-item-field-name = 更新条目字段
skill-update-item-field-desc = 更新条目的特定字段。

skill-link-citations-name = 連結引用
skill-link-citations-desc = 從 PDF 提取參考文獻並自動連結文獻庫中的匹配條目。

skill-batch-update-item-fields-name = 批量更新条目字段
skill-batch-update-item-fields-desc = 在一次操作中更新多个条目的字段。每个更新指定 itemId、字段名和新值。所有更新在一个事务中原子执行。

skill-export-notes-name = 导出笔记
skill-export-notes-desc = 以各种格式导出笔记。

skill-export-docx-name = 导出为 DOCX
skill-export-docx-desc = 将 Markdown 内容转换为 Word 文档 (.docx) 并保存到文件。

skill-explain-text-name = 解释文本（上下文）
skill-explain-text-desc = 在父论文上下文中解释选中的文本。返回论文元数据和附近的批注。

skill-summarize-section-name = 总结论文章节
skill-summarize-section-desc = 通过从页码范围提取文本来总结论文的特定章节。

skill-analyze-paper-figures-name = 分析论文图表
skill-analyze-paper-figures-desc = 使用视觉 AI 提取并分析论文 PDF 中的所有图表。返回每张图片及其 AI 生成的描述、标签和解读。有助于理解方法论和结果可视化。

skill-extract-paper-images-name = 提取论文图片
skill-extract-paper-images-desc = 从论文的 PDF 附件中提取所有图像并返回为 base64 数据 URL。在分析图表或需要原始图像数据之前使用此功能。

skill-extract-paper-keywords-name = 提取论文关键词
skill-extract-paper-keywords-desc = 从论文标题、摘要和文本中提取关键术语和短语。使用统计 n-gram 分析（零成本）或 AI 增强提取。

skill-extract-paper-references-name = 提取论文参考文献
skill-extract-paper-references-desc = 从论文的参考文献部分提取参考文献。返回作者、标题、年份、DOI（如可检测）。

skill-score-paper-name = 论文质量评分
skill-score-paper-desc = 使用启发式指标（引用次数、时效性、期刊）或 AI 评估来评估论文的质量、影响力和相关性。

skill-qa-cross-papers-name = 跨论文问答
skill-qa-cross-papers-desc = 通过语义搜索使用多篇论文回答特定问题。

skill-compare-papers-name = 比较论文
skill-compare-papers-desc = 在特定方面（方法、结论、发现、总体）比较两篇论文。

skill-cluster-annotations-name = 批注主题聚类
skill-cluster-annotations-desc = 使用语义相似性将多篇论文的批注按主题分组。

skill-synthesize-notes-name = 综合批注笔记
skill-synthesize-notes-desc = 从聚类批注中生成结构化笔记。

skill-task-create-name = 创建任务
skill-task-create-desc = 创建用于跟踪的新任务。

skill-task-list-name = 列出任务
skill-task-list-desc = 列出任务，可按状态、优先级、标签或搜索查询过滤。

skill-task-get-name = 获取任务详情
skill-task-get-desc = 获取特定任务的详细信息。

skill-task-update-name = 更新任务
skill-task-update-desc = 更新任务属性，包括状态、优先级、标签等。

skill-task-delete-name = 删除任务
skill-task-delete-desc = 删除任务。此操作不可撤销。

skill-task-stats-name = 获取任务统计
skill-task-stats-desc = 获取任务统计信息，包括按状态、优先级和截止日期的计数。

skill-task-search-name = 搜索任务
skill-task-search-desc = 按标题和描述搜索任务。

skill-read-clipboard-name = 读取剪贴板
skill-read-clipboard-desc = 从系统剪贴板读取文本。

skill-translate-text-name = 翻译文本
skill-translate-text-desc = 使用 AI 将文本翻译为目标语言。支持独立模型配置。

# ============================================================
# Prompts (22 builtin) - Auto-generated i18n entries
# ============================================================
prompt-analyze-paper-name = 深度论文分析
prompt-analyze-paper-desc = 对论文进行批判性深度分析，包括研究空白、方法论评估、优缺点及未来方向。

prompt-annotation-synthesis-name = 批注综合
prompt-annotation-synthesis-desc = 对多篇论文的批注进行主题聚类和综合。

prompt-attachment-management-name = 附件检查
prompt-attachment-management-desc = 检查文献附件完整性，识别缺失的 PDF 并尝试补充。

prompt-collection-reorganize-name = 收藏夹整理
prompt-collection-reorganize-desc = 分析并优化 Zotero 收藏夹结构，提供智能整理建议。

prompt-cross-paper-compare-name = 跨论文比较
prompt-cross-paper-compare-desc = 从方法论、结论和发现等维度对两篇或多篇论文进行结构化比较。

prompt-export-bibliography-name = 导出参考文献
prompt-export-bibliography-desc = 按指定格式和范围导出参考文献列表，支持多种引用样式。

prompt-paper-structure-name = 论文结构规划
prompt-paper-structure-desc = 分析目标期刊或领域的论文结构范式，帮助规划论文框架。
prompt-smart-annotation-name = 智能批注管理
prompt-smart-annotation-desc = 整理、分类和提炼论文批注，生成批注摘要和关联图谱。

prompt-generate-notes-name = 生成学习笔记
prompt-generate-notes-desc = 为论文生成结构化学习笔记，包括核心论点、引文和方法论笔记。

prompt-grandma-explainer-name = 用大白话解释论文
prompt-grandma-explainer-desc = 用通俗易懂的语言向奶奶解释这篇论文，中英双语，使用日常类比。

prompt-hypothesis-generation-name = 假设生成
prompt-hypothesis-generation-desc = 基于现有文献生成可验证的研究假设，探索创新方向。

prompt-knowledge-graph-name = 知识图谱
prompt-knowledge-graph-desc = 分析论文之间的引用关系和主题联系，构建领域知识图谱。

prompt-literature-review-name = 文献综述
prompt-literature-review-desc = 基于指定收藏夹或多篇论文生成结构化文献综述。

prompt-manage-citations-name = 引文管理
prompt-manage-citations-desc = 检查并完善文献元数据，修复不完整的引用信息。

prompt-methodology-critique-name = 方法论评析
prompt-methodology-critique-desc = 从研究设计、抽样、数据收集和分析四个维度评估论文方法论质量。

prompt-new-paper-triage-name = 新论文分类
prompt-new-paper-triage-desc = 评估 Zotero 库中新添加的论文，自动分类和优先级排序。

prompt-polish-article-name = 论文润色
prompt-polish-article-desc = 润色学术论文语言，提升表达、语法、学术术语和可读性。

prompt-reading-progress-name = 阅读进度
prompt-reading-progress-desc = 跟踪论文阅读状态，生成阅读报告和待办计划。

prompt-research-clarification-name = 研究问题澄清
prompt-research-clarification-desc = 系统化澄清和细化模糊的研究问题，明确核心概念、边界和假设。
prompt-research-execution-name = 研究执行规划
prompt-research-execution-desc = 将研究问题分解为可执行步骤，规划数据收集和分析方法。
prompt-research-review-name = 研究综合评审
prompt-research-review-desc = 综合多篇论文的发现，进行批判性分析和交叉验证。

# Research mode
research-usage = 用法: /research &lt;問題&gt; — 開始深度研究
research-no-provider = 未設定 agent 模式的 AI 供應商。請在偏好設定中設定 API Key。
research-scoping = 正在分析研究問題並生成釐清問題...
research-cat-essential = 必答
research-cat-optional = 選答
research-cat-suggestion = AI 建議
research-confirm-direction = 確認方向
research-input-placeholder = 請輸入你的回答...
research-start = 開始研究
research-starting = 正在啟動深度研究...
research-no-clarification = 問題表述清晰，無需額外釐清，直接開始深度研究。
research-cancelled = 研究已取消。
research-already-running = 已有研究正在進行中。
research-tool-calls = { $count } 次工具調用
research-completed-phases = 已完成 { $phase }/5 階段
research-paused = 研究已暫停 — 可稍後繼續。
research-resume-failed = 該研究的進度資料已遺失，請使用 /research 重新開始。
research-resume-title = 未完成的研究會話
research-resume = 繼續研究
research-discard = 放棄
research-start-new = 開始新研究
research-resume-meta = 暫停於階段 { $phase }/5: { $label } | { $time }
research-resuming = 正在恢復研究...
research-note-saved = 研究筆記已儲存為 Zotero 獨立筆記。
research-note-open = 點擊開啟筆記
research-bibliography = 參考文獻
research-iteration = 迭代
research-status-executing = 執行工具
research-status-responding = 產生回覆
research-status-running = 執行中
research-status-paused = 已暫停
research-status-completed = 已完成
research-status-failed = 失敗
research-status-cancelled = 已取消
research-collection-prefix = [研究]
research-paused-resumable = 研究已暫停（可繼續）
research-paused-can-resume = 研究已暫停，可稍後繼續。
research-paused-quota = 研究已暫停（API配額用盡）
research-paused-quota-detail = 研究已暫停（API配額用盡，切換模型後可繼續）
research-paused-generic = 研究已暫停
research-paused-with-error = 研究已暫停: { $error }
research-truncated-notice = [內容因長度限制截斷，完整證據已歸檔到 Zotero 筆記，可用 list-item-notes 讀取]
research-citation-invalid = ⚠️ 引用無效（條目 #{ $id } 未找到）
research-citation-unverified = ⚠️ 引用未驗證（條目 #{ $id } 未在寫作階段讀取）
research-citation-low-similarity = ⚠️ 引用可疑（正文與來源內容相似度過低，請核實）
research-report-title = 研究報告: { $question }
research-draft-note = 注：以下為各章節獨立草稿拼接而成，未經最終審校。
research-evidence-heading = 已收集證據 ({ $count } 條)
research-search-log = 搜尋記錄 ({ $count } 次)
research-fallback-note = 注：AI 綜合生成失敗，以上為研究過程中收集的證據。證據已歸檔到 Zotero 筆記中，可按筆記連結查看。
research-report-note-title = [研究報告]
research-generated-at = 生成時間:
research-resume-queue = 深度研究(繼續):
research-phase-2-detail = 階段 2/5: 深度調研 ({ $count } 個維度)
research-phase-4-detail = 階段 4/5: 分節撰寫 ({ $count } 個章節)
research-complete = 研究完成
research-paused-iteration = 研究已暫停（達到疊代上限，可稍後繼續）
research-academic-search = 學術搜尋: { $source }

# Approval Card
approval-card-block = 阻止
approval-card-allow-once = 允許一次
approval-card-allow-session = 本次會話允許

# Continuation Card
continuation-card-title = 任務仍在進行中
continuation-card-desc = 已執行 { $iterations } 輪，是否繼續？
continuation-card-continue = 繼續執行
continuation-card-stop = 停止並總結

# Setup Wizard
setup-wizard-header = 歡迎使用 Leadero
setup-wizard-desc = 開始使用前，請設定 AI 提供商和 API 金鑰。
setup-wizard-enter-key = 輸入 { $provider } API 金鑰...
setup-wizard-model = 模型：
setup-wizard-test = 測試連線
setup-wizard-save = 儲存並開始
setup-wizard-skip = 跳過
setup-wizard-no-key = 請輸入 API 金鑰。
setup-wizard-provider-not-found = 找不到提供商。
setup-wizard-testing = 正在測試連線...
setup-wizard-test-success = 連線成功！
setup-wizard-no-model = 尚未分配模型。請先選擇模型並儲存。
setup-wizard-test-failed = 連線失敗：{ $error }
setup-wizard-configured = AI 提供商設定成功！
setup-wizard-progress = 第 { $current } 步，共 { $total } 步
setup-wizard-step-provider = 1. 選擇提供商
setup-wizard-step-apikey = 2. API 金鑰
setup-wizard-step-model = 3. 模型與測試
setup-wizard-save-failed = 儲存失敗，請重試。
setup-wizard-test-unavailable = 無法透過橋接進行測試

prompt-rss-review-name = RSS 订阅回顾
prompt-rss-review-desc = 快速浏览所有 RSS/Atom 订阅的最新内容，生成结构化摘要。

prompt-summarize-pdf-name = 论文摘要
prompt-summarize-pdf-desc = 结构化总结论文的研究问题、方法论、发现和意义。

prompt-systematic-review-name = 系统性综述
prompt-systematic-review-desc = 按照学术标准进行系统性文献综述，支持 PRISMA 工作流。

prompt-tag-cleanup-name = 标签清理
prompt-tag-cleanup-desc = 分析并整理 Zotero 标签系统，识别问题并批量修复。

prompt-writing-assistant-name = 写作助手
prompt-writing-assistant-desc = 就学术论文的结构、逻辑、语言和引用提供改进建议。

prompt-format-review-name = 格式審查與修正
prompt-format-review-desc = 對照期刊格式規範審查論文，生成違規報告並輸出格式修正版 DOCX。支援 PDF、LaTeX 和 DOCX 作為格式模板。

# ============================================================
# Preferences Script - i18n entries
# ============================================================

prefs-soul-not-found = Soul 未找到
skill-shell-blocked = Shell 命令被封鎖：不在白名單或工作階段快取中
skill-shell-error = Shell 錯誤：{ $stderr }
skill-shell-failed = Shell 執行失敗：{ $message }
skill-no-provider = 未設定 AI 提供者
skill-empty-response = AI 回傳了空回應
skill-exec-failed = Prompt 技能執行失敗：{ $message }
prefs-no-skills-loaded = 暂无已加载的技能
prefs-no-prompts-loaded = 暂无已加载的提示模板
prefs-skill-tag-preset = [预设]
prefs-skill-tag-builtin = [内置]
prefs-prompt-tag-builtin = [内置]
prefs-prompt-tag-custom = [自定义]
prefs-refresh-templates-failed = 刷新模板失败：{ $error }
prefs-cannot-edit-builtin = 无法编辑：此模板为内置模板，或文件路径未知。
prefs-copy-path-failed = 无法复制到剪贴板。请手动打开文件：\n\n{ $path }
prefs-path-copied = 模板文件路径已复制到剪贴板：\n\n{ $path }\n\n请按以下步骤操作：\n1. 在文件管理器或编辑器中粘贴路径打开文件\n2. 编辑并保存文件\n3. 返回此窗口点击"刷新列表"按钮重新加载
prefs-prompts-fields-required = 名称和内容不能为空
prefs-prompts-save-success = 模板保存成功
prefs-prompts-save-failed = 模板保存失败：{ $error }
prefs-prompts-dir-required = 请先设置自定义模板目录
prefs-soul-import-failed = 导入失败：无法解析 Soul 文件格式\n{ $error }
prefs-skills-dir-required = 请先在上方设置自定义技能目录路径。
prefs-skills-import-failed = 导入失败：无法复制到技能目录\n{ $error }
prefs-apikey-required = 请先配置 API 密钥。
prefs-model-required = 请先配置模型。
prefs-testing = 测试中...
prefs-connection-success = 连接成功！模型可用。
prefs-connection-failed = 连接失败: { $error }
prefs-select-soul-file = 选择 Soul 文件
prefs-select-skill-file = 选择技能文件
prefs-select-skills-dir = 选择技能目录
prefs-select-prompt-dir = 选择提示模板目录
prefs-shortcuts-reset-confirm = 确定要将所有快捷键重置为默认值吗？
prefs-shortcut-enter = 输入新的组合键（例如 'control,shift,c'）：
prefs-shortcut-update-failed = 更新快捷键失败。请检查是否可自定义。
prefs-shortcut-select-required = 请先选择一个快捷键。

# IntentDisplay
intent-display-details = 详情
intent-display-suggested-skills = 推荐技能
intent-display-analysis = 分析
intent-entity-search = 搜索
intent-entity-tags = 标签
intent-entity-format = 格式
intent-entity-items = 条目
intent-entity-selected = 已选
intent-entity-limit = 限制

# Reader Context Menu
reader-action-explain = AI 解释
reader-action-explain-tooltip = 获取选中文本的 AI 解释
reader-action-translate = AI 翻译
reader-action-translate-tooltip = 使用 AI 翻译选中文本
reader-action-summarize = AI 摘要
reader-action-summarize-tooltip = 获取选中文本的 AI 摘要
reader-action-ask = 向 AI 提问
reader-action-ask-tooltip = 就选中文本向 AI 提问
reader-action-add-to-notes = 添加到 AI 笔记
reader-action-add-to-notes-tooltip = 将选中文本添加到 AI 生成的笔记
reader-action-explain-annotation = 解释批注
reader-action-explain-annotation-tooltip = 获取此批注的 AI 解释
reader-action-find-related = 查找相关
reader-action-find-related-tooltip = 根据批注查找相关条目
reader-action-generate-citation = 生成引用
reader-action-generate-citation-tooltip = 为此段落生成引用
reader-group-actions = AI 操作
reader-group-analysis = AI 分析
reader-notification-excerpt-added = 摘录已添加到笔记
reader-notification-related-found = 找到 { $count } 个相关条目
reader-notification-citation-copied = 引用已复制到剪贴板
reader-ask-about-prompt = 关于这段文字："{ $text }"，请帮我分析：

line-auto-reply = 收到你的消息："{ $message }"

# Font Scale
chat-font-decrease = 減小字體
chat-font-increase = 增大字體

# Agent Undo
undo-toast-message = 寫入操作已完成
undo-action-label = 撤銷
undo-success = 撤銷成功
undo-failed = 撤銷失敗
undo-nothing = 沒有可撤銷的操作
chat-error-load-image = 圖片載入失敗
chat-error-file-too-large = 檔案過大（上限 { $size }）
chat-error-drop-items = 載入 Zotero 項目失敗
header-creating = 建立中...

# Citation Jump Navigation
citation-not-found = 無法找到引用的論文或PDF頁面

# Query Rewrite
search-query-rewrite-enabled = 啟用查詢改寫
search-query-rewrite-desc = 在檢索前將模糊問題改寫為最佳化搜尋關鍵字

# Send PDF Page
chat-input-send-pdf-page = 發送目前PDF頁面
chat-pdf-page-no-content = 目前PDF頁面未找到文字內容
chat-pdf-page-no-reader = 目前沒有開啟PDF閱讀器
chat-input-pdf-screenshot = 截圖PDF區域
chat-pdf-screenshot-failed = 截圖失敗

# Review Card
review-card-title = 搜尋結果
review-card-select-all = 全選
review-card-deselect-all = 取消全選
review-card-import = 匯入選取
review-card-save-note = 儲存為筆記
review-card-cancel = 取消
review-card-importing = 正在匯入
review-card-import-summary = 已匯入 { $success}/{ $total } 項
review-card-import-failed = 匯入失敗
review-card-import-failed-items = { $count } 項匯入失敗

# Diff Preview
diff-accept = 接受修改
diff-reject = 拒絕
diff-before = 修改前
diff-after = 修改後
diff-appended = 已附加內容
diff-heading = 標題
diff-empty = 空
diff-chars-count = { $count } 字元
diff-chars-delta = { $count } 字元（{ $delta }）
diff-insert-position = 插入到 { $position } · { $count } 字元
diff-new-annotation = + 新標註
diff-annotation-deleted = - 標註已刪除
diff-annotations-deleted = - 已刪除 { $count } 個標註
diff-annotation-updated = 標註已更新
diff-no-changes = 未偵測到欄位變更

# Note Edit Section
note-edit-section-head = AI 編輯
note-edit-section-sidenav-tooltip = 使用 AI 編輯筆記
note-edit-btn = AI 編輯
note-edit-instruction-placeholder = 例如：使其更簡潔、改進語法...
note-edit-generating = AI 正在改寫...
note-edit-accept = 接受修改
note-edit-reject = 拒絕
note-edit-no-text = 沒有可編輯的文字
note-version-title = 筆記版本
note-version-empty = 沒有已儲存的版本
note-version-restore = 還原
note-version-restoring = 正在還原...
note-version-restored = 版本已還原
note-version-restore-failed = 還原版本失敗
note-version-source-ai = AI 編輯
note-version-source-restore = 已還原
note-version-close = 關閉
note-version-preview = 預覽
note-version-loading = 正在載入版本...

# Quick Actions (LLM-free)
menuitem-quick-actions = 快捷操作
menuitem-check-retraction = 檢查撤回
menuitem-find-pdf = 尋找 PDF
tools-library-health-check = 庫健康檢查
tools-open-brain = 學術腦
tools-open-usage = Token 用量
tools-open-graph = 論文圖譜
tools-extract-references = 提取引用

# ── 論文圖譜 ──
graph-dashboard-title = 論文圖譜
graph-collection-mode = 集合
graph-single-mode = 單篇論文
graph-select-collection = 選擇集合...
graph-select-paper = 未選擇論文
graph-build-graph = 構建圖譜
graph-building = 構建中...
graph-nodes-count = 節點
graph-edges-count = 邊
graph-no-selection = 選擇集合或論文以構建圖譜
graph-load-error = 載入圖譜出錯
graph-retry = 重試

# ── 提取引用 ──
extract-dashboard-title = 提取引用
extract-selected-papers = 在 Zotero 文庫中選擇論文以提取引用
extract-btn-run = 提取並關聯
extract-progress = 正在提取引用...
extract-matched = 已匹配
extract-unmatched = 未匹配
extract-new-related = 新增關聯
extract-already-related = 已存在關聯
extract-remove-related = 移除
extract-complete-summary = 完成
extract-retry = 重試
tools-open-discovery = 領域發現

discovery-title = 領域發現
discovery-empty-title = 還沒有研究領域
discovery-empty-desc = 建立你的第一個研究領域，開始追蹤研究實體和趨勢

discovery-domains-title = 研究領域
discovery-no-domains = 暫無研究領域
discovery-create-first = 建立第一個領域
discovery-status-draft = 草稿
discovery-status-mining = 挖掘中
discovery-status-active = 活躍
discovery-status-paused = 已暫停
discovery-status-archived = 已歸檔
discovery-refresh = 重新整理

discovery-create-title = 建立研究領域
discovery-step1-name = 第一步：命名領域
discovery-step1-keywords = 關鍵詞
discovery-step1-scope = 研究範圍
discovery-step2-scoping = 第二步：確定範圍
discovery-step3-mining = 第三步：開始挖掘
discovery-domain-name = 領域名稱
discovery-name-placeholder = 例如：RNA 修飾、量子運算
discovery-seed-keywords = 種子關鍵詞
discovery-keyword-placeholder = 輸入關鍵詞後按 Enter
discovery-add = 新增
discovery-scope = 範圍說明（選填）
discovery-scope-placeholder = 描述該領域的研究範圍。你對哪些方面感興趣？有什麼具體限制？
discovery-review-title = 確認並提交
discovery-create-btn = 建立
discovery-cancel = 取消
discovery-next = 下一步
discovery-back = 返回

discovery-tab-overview = 概覽
discovery-tab-researcher = 研究者
discovery-tab-journal = 期刊
discovery-tab-technology = 技術
discovery-tab-lab = 實驗室
discovery-tab-institution = 機構
discovery-tab-company = 公司
discovery-tab-conference = 會議
discovery-tab-funding_agency = 資助機構
discovery-tab-dataset = 資料集
discovery-tab-opensource_project = 開源專案
discovery-tab-key_paper = 關鍵論文

discovery-confidence = 置信度
discovery-in-library = 已在文庫中
discovery-source-ai = AI 發現
discovery-source-manual = 手動新增
discovery-edit = 編輯
discovery-delete = 刪除
discovery-show-more = 展開更多
discovery-show-less = 收起

discovery-add-entity = 新增實體
discovery-edit-entity = 編輯實體
discovery-entity-name = 名稱
discovery-entity-name-placeholder = 實體名稱
discovery-entity-type = 類型
discovery-entity-description = 描述
discovery-entity-desc-placeholder = 簡要描述此實體
discovery-entity-details = 更多詳情
discovery-description-required = 請輸入描述
discovery-save = 儲存
discovery-saving = 儲存中...
discovery-save-error = 儲存失敗

discovery-start-mining = 開始挖掘
discovery-cancel-mining = 取消挖掘
discovery-mining-phase-scoping = 確定範圍
discovery-mining-phase-search = 搜尋
discovery-mining-phase-relations = 建立關係
discovery-mining-phase-synthesis = 綜合分析

discovery-pause = 暫停
discovery-resume = 恢復
discovery-delete-domain = 刪除領域
discovery-delete-confirm = 確認刪除
discovery-delete-domain-confirm = 確定要刪除此研究領域嗎？此操作無法撤銷。

discovery-search-placeholder = 搜尋實體...

discovery-loading = 載入中...
discovery-entities = 實體
discovery-no-entities = 暫無實體

discovery-entity-graph = 實體關係圖
discovery-no-relations = 暫無關係
discovery-recent-activity = 最近活動
discovery-no-activity = 暫無活動
discovery-load-more = 載入更多

discovery-mining-title = 知識挖掘
discovery-mining-domain = 挖掘領域
discovery-mining-wait = 挖掘進行中，請等待...
discovery-mining-info-title = 關於知識挖掘
discovery-mining-info-desc = AI 將自動搜尋、識別和關聯該領域的研究實體，包括研究者、機構、技術等。
discovery-name-required = 請輸入領域名稱
discovery-keywords-required = 請輸入至少一個關鍵詞
discovery-create-error = 建立失敗
discovery-creating = 建立中...

discovery-updated = 已更新
discovery-detail-title = 領域詳情
tools-open-research = 深度研究

# ── Token 用量統計 ──
usage-title = Token 用量統計
usage-desc = 追蹤你在所有功能中的 AI API 消耗
usage-total-tokens = 總 Token 數
usage-today-tokens = 今日
usage-total-calls = API 呼叫
usage-by-model = 按模型
usage-by-feature = 按功能
usage-by-soul = 按智慧体
usage-no-data = 暫無用量資料
usage-no-data-desc = 首次 AI 互動後，Token 用量將顯示於此處
usage-7d = 近 7 天
usage-30d = 近 30 天
usage-all = 全部
usage-tokens = { $count } tokens
usage-calls = { $count } 次呼叫

# Usage Dashboard — Stat Cards
usage-input-tokens = 輸入 Token
usage-output-tokens = 輸出 Token
usage-cache-hit = 快取命中
usage-thinking = 思考

# Usage Dashboard — Error & Retry
usage-load-error = 載入用量資料失敗
usage-retry = 重試

# Usage Dashboard — Heatmap
usage-heatmap-title = Token 用量
usage-legend-less = 少
usage-legend-more = 多

# Usage Dashboard — Table Headers
usage-col-name = 名稱
usage-col-calls = 呼叫
usage-col-input = 輸入
usage-col-output = 輸出
usage-col-cache = 快取
usage-col-thinking = 思考
usage-col-total = 總計

# Usage Dashboard — Day Labels
usage-day-mon = 週一
usage-day-tue = 週二
usage-day-wed = 週三
usage-day-thu = 週四
usage-day-fri = 週五
usage-day-sat = 週六
usage-day-sun = 週日

# Usage Dashboard — Month Labels
usage-month-jan = 1月
usage-month-feb = 2月
usage-month-mar = 3月
usage-month-apr = 4月
usage-month-may = 5月
usage-month-jun = 6月
usage-month-jul = 7月
usage-month-aug = 8月
usage-month-sep = 9月
usage-month-oct = 10月
usage-month-nov = 11月
usage-month-dec = 12月

usage-color-green = 綠色
usage-color-blue = 藍色
usage-color-purple = 紫色
usage-color-orange = 橙色
usage-color-red = 紅色

usage-feature-chat = 對話
usage-feature-agent = 智慧體
usage-feature-brain = 大腦
usage-feature-embedding = 嵌入
usage-feature-metadata = 元資料
usage-feature-summary = 摘要
usage-feature-profile = 檔案
usage-feature-research = 研究
usage-feature-vision = 視覺
usage-feature-translation = 翻譯
usage-feature-unknown = 未知
usage-by-item = 按條目
usage-by-collection = 按集合
usage-empty-tab = 此分類暫無資料

# Collapsible
markdown-expand-full = 展開全文

# Code Block
codeblock-show-all = 顯示全部 ({ $count })
codeblock-collapse = 收起
codeblock-copied = 已複製
codeblock-copy = 複製

# Mermaid Toolbar
mermaid-btn-diagram = 圖表
mermaid-btn-code = 程式碼
mermaid-btn-svg = SVG
mermaid-btn-copy-code = 複製程式碼
mermaid-btn-copy-svg = 複製 SVG
mermaid-btn-download = 下載
mermaid-tooltip-view-diagram = 檢視圖表
mermaid-tooltip-view-svg = 檢視 SVG
mermaid-tooltip-zoom-in = 放大
mermaid-tooltip-zoom-out = 縮小
mermaid-tooltip-reset = 重設
mermaid-tooltip-view-source = 檢視原始碼
mermaid-tooltip-copy-source = 複製原始碼
mermaid-tooltip-copy-svg = 複製 SVG 到剪貼簿
mermaid-tooltip-download-svg = 下載 SVG 檔案

# Agent Run
btn-retry = 重試
btn-open = 開啟
btn-save = 儲存
btn-show-less = 收起
btn-show-more = 展開更多
btn-show-more-results = 顯示更多 { $count } 筆結果
chat-status-generating = 產生中

# Argument Display
arg-badge-items = { $count } 項
arg-badge-more = +{ $count} 更多
arg-badge-fields = { $count} 個欄位

# Token Usage
token-usage-format = { $input } 入 / { $output } 出

chat-tool-count = { $success }/{ $total } 個工具

# Tool Labels
tool-label-search-library = 搜尋文獻庫
tool-label-missing-pdfs = 缺失 PDF
tool-label-search-papers = 搜尋論文
tool-label-web-search = 網頁搜尋
tool-label-visit-page = 造訪網頁
tool-label-citation-chain = 引用鏈
tool-label-sort-relevance = 相關性排序
tool-label-search-annotations = 搜尋批註
tool-label-item-details = 條目詳情
tool-label-get-notes = 取得筆記
tool-label-get-annotations = 取得批註
tool-label-pdf-text = PDF 文字
tool-label-pdf-layout = PDF 佈局
tool-label-pdf-tables = PDF 表格
tool-label-pdf-body = PDF 正文
tool-label-structure = 論文結構
tool-label-parse-pdf = 解析 PDF
tool-label-images = 擷取圖片
tool-label-keywords = 擷取關鍵詞
tool-label-references = 擷取參考文獻
tool-label-create-note = 建立筆記
tool-label-update-note = 更新筆記
tool-label-delete-note = 刪除筆記
tool-label-delete-item = 刪除條目
tool-label-append-note = 附加筆記
tool-label-import-article = 匯入文獻
tool-label-attach-pdf = 附加 PDF
tool-label-download-pdf = 下載 PDF
tool-label-web-snapshot = 網頁快照
tool-label-update-field = 更新欄位
tool-label-edit-skill = 編輯技能
tool-label-delete-skill = 刪除技能
tool-label-update-tags = 更新標籤
tool-label-create-collection = 建立分類
tool-label-add-collection = 加入分類
tool-label-get-collections = 取得分類
tool-label-remove-collection = 移出分類
tool-label-move-collection = 移動到分類
tool-label-delete-collection = 刪除分類
tool-label-suggest-tags = 推薦標籤
tool-label-backlinks = 尋找反向連結
tool-label-trends = 趨勢分析
tool-label-recommend-papers = 推薦論文
tool-label-summarize = 總結
tool-label-graph = 關係圖譜
tool-label-fulltext-qa = 全文問答
tool-label-figures = 圖表分析
tool-label-score = 品質評分
tool-label-review = 文獻綜述
tool-label-gaps = 研究空白
tool-label-hypotheses = 研究假設
tool-label-cross-qa = 跨文問答
tool-label-compare = 比較論文
tool-label-cluster = 聚類批註
tool-label-synthesize = 綜合筆記
tool-label-explain = 解釋文本
tool-label-summarize-section = 總結章節
tool-label-clipboard = 讀取剪貼簿
tool-label-translate = 翻譯
tool-label-execute-code = 執行程式碼
tool-label-export-notes = 匯出筆記
tool-label-export-docx = 匯出 DOCX
tool-label-format-citation = 格式化引用
tool-label-bibliography = 參考文獻列表
tool-label-duplicates = 尋找重複
tool-label-merge-duplicates = 合併重複
tool-label-retraction = 檢查撤稿
tool-label-scan-retractions = 掃描撤稿
tool-label-diagnose = 診斷工具
tool-label-update-profile = 更新畫像
tool-label-clear-profile = 清除畫像
tool-label-extract-profile = 擷取畫像
tool-label-remember = 記住事實
tool-label-get-memory = 取得記憶
tool-label-search-memory = 搜尋記憶
tool-label-forget = 遺忘事實
tool-label-set-rule = 設定規則
tool-label-remove-rule = 刪除規則
tool-label-session-history = 會話歷史
tool-label-subscribe-rss = 訂閱 RSS
tool-label-rss-list = RSS 訂閱
tool-label-rss-update = 更新 RSS
tool-label-rss-items = RSS 項目
tool-label-rss-discover = 發現 RSS

# Agent Status
status-tokens = { $count } tokens

# Header
header-chat-history = 聊天記錄
header-history = 記錄
header-new-session = 新會話
header-new = 新建
header-search = 搜尋
header-back = 返回
header-close = 關閉
header-agent-mode = 智慧體模式
header-chat-mode = 聊天模式
header-export-chat = 匯出對話
export-success = 對話匯出成功
export-error = 匯出對話失敗
export-filename = leadero-chat-{ $date }.md

# Sidebar
sidebar-soul-label = 智慧體：
sidebar-export-chat = 匯出聊天
sidebar-import-history = 匯入歷史

# Settings
settings-title = 設定
settings-tab-ai = AI
settings-tab-soul = 靈魂
settings-tab-agents = 智慧體
settings-tab-chat = 聊天
settings-tab-about = 關於
settings-version = 版本
settings-description = 描述
settings-actions = 操作
settings-open-prefs = 開啟 Zotero 偏好設定
settings-feature-model-title = 功能模型分配
settings-feature-chat = 聊天
settings-feature-agent = 智慧體
settings-feature-translation = 翻譯
settings-feature-metadata = 元資料
settings-feature-vision = 視覺
settings-feature-embedding = 向量嵌入
settings-feature-agent-desc = 規劃推理與多步驟工具呼叫
settings-feature-chat-desc = 對話與通用文字任務
settings-feature-translation-desc = 快速文字翻譯
settings-feature-vision-desc = 圖像分析與視覺理解
settings-feature-embedding-desc = 語意搜尋與向量嵌入
settings-default = 預設
settings-default-hint = 預設（使用智慧體模型）
settings-ai-desc = 為不同的 AI 功能分配特定模型
settings-chat-title = 聊天偏好
settings-chat-streaming = 串流回應
settings-chat-temperature = 溫度
settings-chat-max-iterations = 最大智慧體疊代次數
settings-no-souls = 暫無可用靈魂
settings-select-soul = 選擇靈魂
settings-soul-details = 靈魂詳情
settings-soul-personality = 個性
settings-soul-values = 價值觀
settings-no-agents = 暫無智慧體
settings-agents-title = 智慧體管理
settings-agents-desc = 根據使用場景自動切換不同能力的 AI 助手
settings-agents-details = 智慧體詳情
settings-agents-default = (預設)
settings-agents-set-default = 設為預設
settings-agents-tools = 工具
settings-agents-routes = 路由規則
settings-agents-soul = 靈魂
settings-agents-style = 對話風格
settings-agents-no-style = 無可用風格配置
settings-agents-route-reader = 在 PDF 閱讀器中開啟時自動啟用
settings-agents-route-collection = 在文獻集合視圖中啟用
settings-agents-route-chat = 在聊天面板中啟用
settings-agents-route-library = 在文獻庫視圖中啟用
settings-agents-route-command = 命令模式下啟用
settings-agents-route-command-keyword = 輸入 {keyword} 命令時觸發
sidebar-agent-label = 智慧體：
settings-loading = 載入中...
settings-load-error = 載入模型設定失敗。
settings-load-error-agents = 載入智慧體設定失敗。
settings-load-error-prefs = 載入聊天偏好失敗。
settings-save-error = 儲存設定失敗。
settings-save-error-agent = 設定預設智慧體失敗。
settings-save-error-prefs = 儲存偏好失敗。
settings-retry = 重試
settings-open-prefs-error = 開啟 Zotero 偏好設定失敗。
settings-soul-constraints = 約束

# Action Suggestions
action-summarize = 摘要
action-take-notes = 做筆記
action-explain = 解釋
action-explain-selection = 解釋選區
action-improve-note = 改進筆記

# Drag & Drop
drop-images = 拖放圖片到此處
drop-pdf = 拖放 PDF 到此處
drop-text = 拖放文字檔案到此處
drop-zotero-items = 拖放 Zotero 項目到此處
drop-files = 拖放檔案到此處
drop-item-count = { $count } 項

# In-Conversation Search
chat-search-placeholder = 在對話中搜尋...
chat-search-no-results = 無結果
chat-search-prev = 上一個匹配
chat-search-next = 下一個匹配
chat-search-close = 關閉搜尋

# Search
search-back-to-chat = 返回聊天
search-placeholder = 搜尋訊息...
search-recent = 最近
search-clear = 清除

# Scroll
btn-scroll-to-bottom = 捲動到底部

# Live Progress
live-progress-done = 完成
live-progress-running = 執行中...

# Research Progress
research-progress-title = 深度研究
research-phase-exploration = 初步調研
research-phase-deep-dive = 深度調研
research-phase-outline = 產生大綱
research-phase-writing = 分節撰寫
research-phase-review = 審校
research-cancel = 取消研究
research-phase-label = 階段 { $index }/{ $total }: { $name }
research-dimension-label = — 維度 { $index }/{ $total }
research-dimensions-title = 研究維度
research-sections-title = 報告章節

# Home
homepage-tagline = 知識無界，科研自由

# Shared fallbacks
fallback-untitled = 無標題

# Markdown Renderer
markdown-doi-prefix = DOI:
markdown-progress = 進度
markdown-error = 錯誤
markdown-unknown-error = 未知錯誤
markdown-copied = \u2713 已複製！
markdown-mermaid-error = Mermaid 錯誤：
markdown-loading = 載入中

# Search Result Display
search-result-et-al =  等

# Settings
settings-description-text = 領先的開源學術智能助手 for Zotero

# Toolbar
toolbar-default-category = 通用

# Sidebar
sidebar-jump-placeholder = 跳轉到會話 ID...
sidebar-jump-not-found = 未找到該會話
sidebar-error-switch-soul = 切換智慧代理人失敗
sidebar-error-export = 匯出對話失敗
sidebar-error-import = 匯入歷史記錄失敗
chat-session-title-prefix = 對話

# Action Suggestions (prompt text)
slash-summarize-desc = 總結選中的條目
slash-notes-desc = 為選中的論文做閱讀筆記
slash-explain-desc = 解釋這篇論文的關鍵概念
action-improve-note-prompt = 改進並擴展這條筆記

# Reader Sidebar Quick Actions
action-summarize-pdf = 總結 PDF
action-take-notes-pdf = 閱讀筆記
action-explain-pdf = 解釋 PDF
action-key-arguments = 核心論點
slash-summarize-pdf-desc = 總結這篇 PDF 文件
slash-notes-pdf-desc = 為這篇 PDF 做結構化閱讀筆記
slash-explain-pdf-desc = 解釋這篇 PDF 的關鍵概念
slash-key-arguments-desc = 提取並分析這篇 PDF 的核心論點
homepage-tagline-reader = 與這篇 PDF 對話

# Semantic Search Panel
semantic-tab-search = 語義搜尋
semantic-tab-similar = 尋找相似
semantic-tab-duplicates = 重複偵測
semantic-placeholder = 輸入搜尋查詢...
semantic-btn-search = 搜尋
semantic-btn-clear = 清除
semantic-searching = 搜尋中...
semantic-threshold-label = 相似度閾值：
semantic-results-label = 結果
semantic-results-header-search = 搜尋結果
semantic-results-header-similar = 相似項目
semantic-results-header-duplicates = 重複偵測
semantic-empty-hint = 輸入查詢以搜尋語義相似的項目
semantic-no-results = 未找到結果。請嘗試降低相似度閾值。
semantic-scan-btn = 掃描文庫中的重複項
semantic-scan-desc = 掃描將比較文庫中所有項目的語義相似度
semantic-scanning = 掃描中：{ $current }/{ $total } ({ $percent }%)
semantic-scan-failed = 掃描失敗：{ $error }
semantic-search-failed = 搜尋失敗：{ $error }
semantic-duplicate-groups = 重複組 ({ $count })
semantic-no-duplicates = 未發現重複項！
semantic-duplicate-item = { $title } + { $count } 個重複項
semantic-results-count = 結果 ({ $count })
semantic-limit-label = 結果數：

# Profile Window
profile-title = 使用者模型
profile-btn-refresh = 重新整理
profile-btn-extracting = 提取中...
profile-btn-clear = 清除畫像
profile-btn-close = 關閉
profile-section-summary = 總體摘要
profile-section-dimensions = 維度
profile-section-facts = 關鍵資訊
profile-status-bar = 會話：{ $sessions }  |  分塊：{ $chunks }  |  最近：{ $date }
profile-empty-desc = 尚未提取使用者模型。
profile-empty-hint = 點擊下方按鈕分析您的對話歷史，建構包含 6 個評分維度的使用者模型。
profile-btn-extract = 提取使用者模型
profile-analyzing = 正在分析對話...
profile-extraction-failed = 提取失敗：{ $error }
profile-phase-scanning = 掃描對話記錄...
profile-phase-analyzing = 正在分析對話內容...
profile-phase-generating = 生成使用者畫像...
profile-dim-research-domain = 研究領域
profile-dim-reading-style = 閱讀方式
profile-dim-interaction-style = 互動偏好
profile-dim-output-preference = 輸出偏好
profile-dim-tool-preference = 工具偏好
profile-dim-language-style = 語言風格

chat-loading = 載入中...

# Tool Result Displays
tool-result-no-output = 無輸出
tool-result-exit-code = 退出碼：
tool-result-no-text = 未擷取到文字
tool-result-pages = 頁
tool-result-note = 筆記
tool-result-item-id = 條目 #{ $id }

# Missing keys (used in code but not in FTL)
chat-cleared = 對話已清空
chat-help-text = 輸入 / 查看命令。在 Zotero 閱讀器中選取文字以提供上下文。
chat-sidebar-group-pinned = 已置頂

# 會話批量操作
session-batch-select = 選擇
session-batch-cancel = 取消
session-batch-select-all = 全選
session-batch-deselect-all = 取消全選
session-batch-delete = 刪除 ({ $count })
session-batch-delete-confirm = 確定刪除 { $count } 個會話？
session-batch-delete-progress = 正在刪除 { $current }/{ $total }...
session-batch-delete-success = 已刪除 { $count } 個會話
session-batch-delete-partial = 已刪除 { $success}/{ $total } 個會話（{ $failed } 個失敗）
session-batch-delete-aborted = 批次刪除已中斷，已刪除 { $count } 個會話
# Chat Errors
chat-error-clear-messages = 清空訊息失敗
chat-error-create-session = 建立會話失敗
chat-error-edit-message = 編輯訊息失敗
chat-error-save-note = 儲存筆記失敗
copy-success = 已複製到剪貼簿
copy-failed = 複製失敗
save-note-success = 筆記已儲存
chat-error-delete-session = 刪除會話失敗
chat-error-load-messages = 載入訊息失敗
chat-error-load-sessions = 載入對話列表失敗
chat-error-rename-session = 重新命名對話失敗
chat-error-toggle-pin = 切換置頂失敗
chat-error-generic = 發生意外錯誤，請重試。
chat-error-auth = API 金鑰無效，請在設定中檢查您的金鑰。
chat-error-forbidden = 存取被拒絕，您的 API 金鑰沒有執行此操作的權限。
chat-error-rate-limit = API 請求頻率已達上限，請稍後重試。
chat-error-server = AI 伺服器錯誤，請稍後重試。
chat-error-unavailable = AI 服務暫時無法使用，請稍後重試。
chat-error-token-limit = 請求過長，請嘗試縮短訊息或開始新對話。
chat-error-network = 網路錯誤，請檢查網路連線。
chat-error-cancelled = 請求已取消。
chat-error-with-detail = 錯誤：{ $error }

# Markdown Renderer
markdown-untitled = 無標題

# Search Result
search-result-untitled = 無標題

# Toolbar
toolbar-tools = 工具
toolbar-skills = 技能
toolbar-templates = 模板
toolbar-agent-running = 智慧體執行中...
toolbar-agents = 智慧體
toolbar-agent-auto = 自動
toolbar-agent-auto-desc = 根據當前上下文自動選擇智慧體
toolbar-agent-default = 預設

# Profile Memory System
profile-clear-confirm = 確定清除所有已學習的用戶畫像資料？
profile-cleared = 用戶畫像已清除
profile-comprehension = 理解水平
profile-emotions = 情緒模式
profile-empty = 暫無畫像資料。畫像會在對話過程中逐步累積。
profile-extracted = 用戶畫像已更新
profile-extracting = 正在提取用戶畫像...
profile-ideas = 研究想法
profile-interests = 研究興趣
profile-no-new-insights = 本次會話未發現新的用戶特徵。
profile-preferences = 偏好
profile-section-title = 用戶畫像
profile-sources = 基於與用戶的 { $count } 次對話

# Skill keys
skill-format-citation-name = 格式化引用
skill-format-citation-desc = 按指定引用格式格式化文獻引用
skill-generate-bibliography-name = 生成參考文獻列表
skill-generate-bibliography-desc = 為多個文獻條目生成格式化的參考文獻列表
skill-record-profile-dimension-name = 更新用戶畫像
skill-record-profile-dimension-desc = 記錄關於用戶偏好、研究興趣、情緒狀態等的觀察。

# Slash Menu Commands
slash-summarize = 總結
slash-notes = 筆記
slash-explain = 解釋
slash-translate = 翻譯
slash-translate-desc = 翻譯文字
slash-find = 查找
slash-find-desc = 搜尋學術文獻
slash-import = 匯入
slash-import-desc = 透過 DOI/URL 匯入文獻
slash-find-pdf = 查找 PDF
slash-find-pdf-desc = 查找並附加 PDF
slash-bibtex = BibTeX
slash-bibtex-desc = 匯出 BibTeX
slash-research = 研究
slash-research-desc = 開始深度研究
slash-help = 說明
slash-help-desc = 顯示可用命令
slash-clear = 清空
slash-clear-desc = 清空對話
slash-undo = 撤銷
slash-undo-desc = 撤銷上一次寫入操作
slash-new-thread = 新會話
slash-new-thread-desc = 開始新會話
slash-export = 匯出
slash-export-desc = 匯出對話
slash-group-shortcuts = 快捷操作
slash-group-commands = 命令
slash-group-other = 其他

# ── 命令建議（空狀態） ──
cmd-suggest-research = /research
cmd-suggest-summarize = /summarize
cmd-suggest-translate = /translate
cmd-suggest-help = /help
cmd-slash-hint = 輸入 / 查看更多命令

# ── Soul / Agent 名稱 ──
soul-name-default = Leadero 助手
soul-name-reader-copilot = 閱讀副駕駛
soul-name-synthesis-agent = 跨論文分析師
soul-name-digest-agent = 批註合成器
soul-name-user-memory = 使用者記憶
soul-name-peer-reviewer = 同行評審員
soul-name-writing-coach = 寫作教練
soul-name-devils-advocate = 魔鬼代言人
soul-name-rebuttal-strategist = 答辯策略師
soul-name-lab-senior = 資深實驗導師
soul-name-methodology-consultant = 方法論顧問
soul-name-translation-bridge = 翻譯橋樑
soul-name-organization-master = 文獻管理大師

# ── Research Dashboard UI ──
research-dash-title = 深度研究
research-filter-all = 全部
research-filter-running = 進行中
research-filter-paused = 已暫停
research-filter-completed = 已完成
research-no-sessions = 暫無研究任務
research-empty-title = 開始深度研究
research-empty-desc = 對你的問題進行多源學術分析，自動產生結構化報告
research-empty-tip = ── 或在聊天中使用 /research ──
research-empty-start = 新建研究
research-form-question = 研究問題 *
research-form-question-placeholder = 請輸入你想深度研究的問題...
research-form-scope = 研究範圍（選填）
research-form-scope-placeholder = 指定時間範圍、方法論、特定領域等限制條件...
research-form-collection = 文獻集（選填）
research-form-collection-all = 全部文獻庫
research-form-cancel = 取消
research-form-start = 開始研究
research-form-starting = 正在啟動...
research-form-hint = Ctrl+Enter 快速提交
research-report-date = 完成於 { $date }
research-report-confidence = 置信度 { $confidence }%
research-report-copy = 複製
research-report-export = 匯出 Markdown
research-report-empty = 暫無報告內容
research-bibliography-empty = 暫無參考文獻
research-evidence-empty = 暫無證據條目
research-report-tab-report = 報告
research-report-tab-bibliography = 參考文獻
research-report-tab-evidence = 證據
research-delete-confirm = 確認刪除
research-delete-cancel = 取消
research-delete-success = 研究已刪除
research-open-collection = 開啟文獻集
research-delete-session = 刪除研究

# ── Brain Dashboard UI ──
brain-nav-overview = 概覽
brain-nav-concepts = 概念瀏覽
brain-nav-insights = 洞察分析
brain-stats-concepts = 概念
brain-stats-relations = 關係
brain-stats-domains = 領域
brain-loading = 載入中...
brain-overview-title = 學術腦概覽
brain-overview-desc = 從你的文庫中自動提取的可遷移學術知識
brain-stat-total = 總概念
brain-stat-recent-new = 最近新增 { $count } 個
brain-stat-relations = 知識關係
brain-stat-domains-count = 連接 { $count } 個領域
brain-stat-processed = 已處理文獻
brain-stat-total-items = 共 { $count } 篇
brain-stat-abstract = 高抽象知識
brain-progress-label = 知識層級分布
brain-recent-extractions = 最近提取
brain-no-extractions = 暫無知識提取記錄
brain-browse-all = 瀏覽所有概念
brain-concepts-title = 概念瀏覽
brain-concepts-desc = 搜尋和瀏覽已提取的學術概念
brain-search-placeholder = 搜尋概念...
brain-all-domains = 全部領域
brain-no-concepts = 暫無概念
brain-no-concepts-desc = 在對話中使用「提取論文知識」或讓 Agent 自動學習來積累學術概念
brain-confidence = 置信度
brain-source = 來源
brain-ignore = 不關注
brain-ignore-title = 不關注此概念
brain-ignore-confirm = 確定要移除「{ $concept }」嗎？移除後可重新透過論文提取。
brain-ignore-exclude-future = 同時加入排除列表，避免未來自動提取
brain-cancel = 取消
brain-confirm-remove = 確認移除
brain-network-title = 知識圖譜
brain-network-desc = 視覺化概念之間的關係網路
brain-seed-label = 選擇種子概念（留空則使用 Top 5）：
brain-seed-selected = 已選 { $count } 個
brain-seed-search-placeholder = 搜尋概念...
brain-seed-search-empty = 未找到符合的概念
brain-generating = 生成中...
brain-generate-graph = 生成圖譜
brain-network-empty-title = 選擇概念並生成圖譜
brain-network-empty-desc = 圖譜將展示概念之間的關係、延伸和依賴
brain-network-error = 圖譜生成失敗，請檢查網路連線後重試
brain-content-title = 內容管理
brain-content-desc = 管理和匯出你的學術知識庫
brain-select-all = 全選
brain-delete-selected = 刪除選取 ({ $count })
brain-export = 匯出 { $count ->
   [0]     (全部)
  *[other] ({ $count })
}
brain-total-count = 共 { $count } 條
brain-col-concept = 概念名稱
brain-col-domain = 領域
brain-col-level = 層級
brain-prev-page = 上一頁
brain-next-page = 下一頁
brain-digest-title = 學術摘要
brain-digest-desc = 生成你學術知識庫的綜述報告
brain-digest-opt-weekly = 週報
brain-digest-opt-domain = 領域總覽
brain-digest-opt-map = 概念地圖
brain-generate-digest = 生成摘要
brain-digest-empty-title = 選擇類型並生成摘要
brain-digest-empty-desc = 基於你積累的學術概念自動生成綜述
brain-digest-weekly-title = 學術知識週報
brain-digest-overview = 概覽
brain-digest-summary = 共 { $total } 個概念，本次展示 { $shown } 個。
brain-digest-overview-title = 學術知識總覽
brain-insights-title = 知識洞察
brain-insights-desc = 視覺化知識網路並生成洞察報告
brain-insights-opt-network = 知識圖譜
brain-insights-opt-weekly = 週報
brain-insights-opt-domain = 領域報告
brain-view-card = 卡片
brain-view-table = 表格
brain-selected-count = { $count } selected
brain-remove-selected = 移除選取

# Extraction Panel
brain-extraction-title = 提取控制
brain-extraction-start = 開始提取
brain-extraction-stop = 停止
brain-extraction-mode-all = 全部文獻庫
brain-extraction-mode-collection = 選擇文獻集
brain-extraction-mode-unprocessed = 僅未處理
brain-extraction-progress = 提取進度
brain-extraction-complete = 提取完成
brain-extraction-no-items = 沒有可選的文獻集
brain-extraction-running = 正在提取...
brain-extraction-cancel = 取消提取
brain-extraction-processed-count = 篇已處理
brain-extraction-unprocessed-count = 未處理
brain-extraction-failed-count = 篇失敗
brain-extraction-new-concepts = 個新概念
brain-extraction-not-enabled = 學術腦未啟用。請先在 Zotero 設定 → Leadero → 學術腦中啟用。
brain-extraction-already-running = 擷取正在進行中，請等待完成或先取消。
brain-extraction-queue-busy = 自動學習正在處理中，請稍後再試。
brain-extraction-no-agent-model = 未設定 Agent 模型。請先在 Zotero 設定 → Leadero → AI 模型中為「Agent」功能選擇一個模型。
brain-extraction-error = 啟動擷取失敗：{ $message }

# Brain extraction fail reasons (user-facing)
brain-fail-item-not-found = 條目不存在
brain-fail-not-paper = 非文獻條目（{ $type }），已跳過
brain-fail-type-attachment = 附件
brain-fail-type-unknown = 未知類型
brain-fail-excluded = 被文獻集/標籤過濾規則排除
brain-fail-unknown-source = 未知的來源類型: { $type }
brain-fail-no-concepts = 未擷取到概念
brain-fail-exception = 處理異常: { $error }

# Brain diagnostic translations
brain-diag-prefix = 內容不足: { $reasons }
brain-diag-separator = 、
brain-diag-no-pdf = 無PDF附件
brain-diag-metadata-fail = 元資料取得失敗
brain-diag-pdf-fail = PDF讀取失敗
brain-diag-annotations-fail = 標註讀取失敗
brain-diag-notes-fail = 筆記讀取失敗
brain-diag-attachments-fail = 附件讀取失敗
brain-diag-no-agent = 未設定Agent模型
brain-diag-ai-empty = AI傳回空結果
brain-diag-ai-failed = AI呼叫失敗
brain-diag-ai-no-parse = AI傳回結果無法解析
brain-diag-no-content = 無可用內容

# Brain Insights browser
brain-insights-opt-browser = 概念瀏覽
brain-filter-time-all = 全部
brain-filter-time-7d = 近7天
brain-filter-time-30d = 近30天
brain-filter-all = 全部條目
brain-filter-item = 按條目篩選
brain-filter-collection = 按集合篩選
searchable-select-no-match = 無匹配條目
brain-group-by-level = 按層級
brain-group-by-domain = 按領域

# Brain concept detail
brain-detail-title = 概念詳情
brain-detail-keywords = 關鍵詞
brain-detail-relations = 關聯概念
brain-detail-created = 建立時間
brain-detail-no-relations = 暫無關聯概念

pdf-captcha-cancelled = 下載已取消：驗證未完成
pdf-captcha-timeout = 下載失敗：驗證逾時
pdf-captcha-not-pdf = 下載的內容不是有效的 PDF（可能被防護攔截）

# Discovery entity types
discovery-type-researcher = 研究者
discovery-type-journal = 期刊
discovery-type-technology = 技術
discovery-type-lab = 實驗室
discovery-type-institution = 機構
discovery-type-company = 公司
discovery-type-conference = 會議
discovery-type-funding_agency = 資助機構
discovery-type-dataset = 資料集
discovery-type-opensource_project = 開源專案
discovery-type-key_paper = 關鍵論文

# Discovery entity extra fields
discovery-field-affiliation = 所屬機構
discovery-field-h-index = h 指數
discovery-field-publisher = 出版商
discovery-field-impact-factor = 影響因子
discovery-field-category = 類別
discovery-field-parent-institution = 上級機構
discovery-field-principal-investigator = 主要研究者
discovery-field-country = 國家
discovery-field-type = 類型
discovery-field-industry = 行業
discovery-field-location = 地點
discovery-field-ccf-level = CCF 等級
discovery-field-size = 規模
discovery-field-format = 格式
discovery-field-language = 語言
discovery-field-repository-url = 倉庫地址
discovery-field-doi = DOI
discovery-field-year = 年份
discovery-field-citations = 引用次數

# Discovery activity types
discovery-activity-discovery = 發現
discovery-activity-milestone = 里程碑
discovery-activity-relation = 關係
discovery-activity-insight = 洞察
discovery-activity-update = 更新
discovery-activity-error = 錯誤

# Discovery relation types
discovery-relation-works_at = 任職於
discovery-relation-publishes_in = 發表於
discovery-relation-uses_technology = 使用
discovery-relation-competes_with = 競爭
discovery-relation-collaborates_with = 合作
discovery-relation-funded_by = 資助方
discovery-relation-developed_by = 開發者
discovery-relation-presented_at = 發表在
discovery-relation-affiliated_with = 隸屬於

discovery-in-library-short = ✓ 已收藏
