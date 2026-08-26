## [Auto-merged] Common keys consolidated from module-specific duplicates.
## Source: tmp/merge-map.py. Do not re-split unless adding language that needs context-specific override.

btn-cancel = 取消
btn-clear = 清除
btn-close = 关闭
btn-delete = 删除
btn-edit = 编辑
btn-copy = 复制
btn-back = 返回
btn-refresh = 刷新
btn-retry = 重试
btn-save = 保存
btn-show-more = 展开更多
btn-show-less = 收起
action-stop = 停止
action-pause = 暂停
action-regenerate = 重新生成
status-active = 活跃
status-paused = 已暂停
status-completed = 已完成
status-cancelled = 已取消
common-loading = 加载中...
common-confirm = 确认
common-cancel = 取消
common-edit = 编辑
common-save = 保存
common-back = 后退
common-close = 关闭
common-copied = 已复制
common-hide = 隐藏
common-done = 完成
common-load-more = 加载更多
common-untitled = 无标题
common-all = 全部
common-name = 名称
common-overview = 概览
common-other = 其他
common-evidence = 证据
common-doi = DOI
common-url = 网址
common-yesterday = 昨天
common-no-results = 无结果
common-no-selection = 请先选择一个条目
common-conflict = 矛盾
common-close-panel = 关闭面板
common-type = 类型
common-source = 来源
common-searching = 搜索中...
common-today = 今天
common-search = 搜索
common-search-placeholder = 搜索概念...
common-results = 结果
common-legend-less = 少
common-legend-more = 多
progress-creating = 创建中...
progress-generating = 生成中...
progress-saving = 保存中...
progress-translating = 翻译中...
translate-action = 翻译

# ============================================================
# Auto-generated i18n entries for tools and prompts
# DO NOT EDIT manually - use consistent naming: tool-{id}-{field}
# ============================================================

menuitem-leadero-label = Leadero
menuitem-leadero-ask = 向 Leadero 提问
menuitem-summarize = 总结此条目
menuitem-copy-items = 复制文件
menuitem-batch-normalize = 元数据规范化
menuitem-batch-format-creators = 格式化作者
menuitem-batch-rename-attachments = 重命名附件
menuitem-batch-check-attachments = 检查附件
menuitem-merge-duplicates = 合并重复项
menuitem-deduplicate-pdfs = 检测/清理重复 PDF
deduplicate-pdfs-scan-start = 正在扫描 { $count } 个 item 中的重复 PDF...
deduplicate-pdfs-no-duplicates = 扫描了 { $count } 个 item,未发现重复 PDF。
deduplicate-pdfs-cancelled = 已取消:未执行任何清理。
deduplicate-pdfs-confirm-title = Leadero — 重复 PDF 清理
deduplicate-pdfs-confirm-summary = 发现 { $sets } 组重复,跨 { $items } 个 item。将迁移 { $annots } 个标注{ $skippedClause },移除 { $pdfs } 个 PDF(可从 Zotero 回收站恢复)。
deduplicate-pdfs-confirm-row-keep = 保留:{ $name }
deduplicate-pdfs-confirm-row-remove = 移除:{ $name }
deduplicate-pdfs-confirm-row-detail =   → 迁移 { $migrated },跳过 { $skipped } 个冲突
deduplicate-pdfs-result-title = 重复 PDF 清理
deduplicate-pdfs-partial-fail = 部分失败:
deduplicate-pdfs-skipped-clause = ,跳过 { $count } 个冲突标注
deduplicate-pdfs-result-summary = 总计: { $total } | 成功: { $succeeded } | 失败: { $failed }
deduplicate-pdfs-result-errors-header = 错误:
deduplicate-pdfs-result-all-done = 所有操作已完成。
deduplicate-pdfs-confirm-groups-overflow = ...(等共 { $total } 个 item,省略 { $hidden } 个)
deduplicate-pdfs-operation-failed = 操作失败: { $message }
menuitem-suggest-tags = 推荐标签
menuitem-find-backlinks = 查找反向引用
menuitem-research-trends = 研究趋势
menuitem-smart-recommend = 智能推荐
menuitem-extract-references = 提取引用
menuitem-reset-citation-tracking = 重置被引跟踪
menuitem-fulltext-qa = 全文问答
menuitem-ask-paper = 询问论文
menuitem-score-paper = 论文评分
menuitem-import-article = 导入文献
menuitem-format-citation = 格式化引用
menuitem-generate-bibliography = 生成参考文献列表
menuitem-export-notes = 导出笔记
menuitem-export-bibtex = 导出 BibTeX
menuitem-sync-annotation-tags = 同步标注标签
menuitem-track-item = 跟踪此条目...
menuitem-track-item-unified = 追踪此条目（论文 / 作者 / 期刊）
menuitem-untrack-item = 取消跟踪
menuitem-check-item-now = 立即检查
menuitem-export-annotations-grouped = 导出标注（分组）
menuitem-export-image-annotations = 导出图片标注
menuitem-export-note-as-docx = 导出笔记为 DOCX
item-section-reader-head-text =
    .label = Leadero 阅读器
item-section-reader-sidenav-tooltip =
    .tooltiptext = Leadero 阅读器助手
error-boundary-message = 出错了
error-sidebar-render = 侧边栏渲染失败
error-brain-render = Brain 渲染失败
error-usage-render = 使用统计渲染失败
error-research-render = 研究渲染失败
error-discovery-render = 发现渲染失败
error-tracking-render = 页面监控渲染失败
error-semantic-render = 语义搜索渲染失败
error-literature-render = 文献搜索渲染失败
error-pipeline-render = 方法渲染失败
error-chat-render = 聊天渲染失败
tag-input-remove = 移除 { $value }
shortcut-ask-about = 关于 { $count } 个条目提问
shortcut-ask-about-hint = 在聊天中输入你的问题。
shortcut-import-article = 导入文章
shortcut-import-article-hint = 粘贴 DOI、arXiv ID、PMID、ISBN 或 URL 以导入。
shortcut-import-examples = 示例
shortcut-fulltext-qa = 全文问答
shortcut-fulltext-qa-hint = 就选中的论文提出任何问题。
shortcut-bibliography = 参考文献
shortcut-bibliography-items = （{ $count } 个条目，APA）
shortcut-bibliography-failed = 生成失败。
shortcut-citation-failed = 生成引文失败。
shortcut-extract-references = 提取参考文献

# Relative time
time-just-now = 刚刚
time-minutes-ago = { $count } 分钟前
time-hours-ago = { $count } 小时前
time-days-ago = { $count } 天前

# Chat Sidebar
chat-sidebar-search-placeholder = 搜索对话...
chat-sidebar-group-date = 按日期
chat-sidebar-group-soul = 按 Soul
chat-sidebar-new-session = 新对话
recommend-panel-button = 相关文献
recommend-panel-title = 相关文献
recommend-panel-loading = 正在加载推荐...
recommend-panel-empty = 此条目暂无推荐。
recommend-category-error = 加载失败
recommend-item-in-library = 已在库中
recommend-category-citations = 引用文献
recommend-category-cited-by = 被引用
recommend-category-similar = 相似文献
recommend-category-in-library = 已在库中
recommend-item-jump-to-item = 跳转到条目
recommend-item-add-to-collection = 添加到集合
recommend-item-context-hint = 右键查看更多操作
recommend-add-success = 已添加到文献库：{ $title }
recommend-add-failed = 添加失败：{ $title }
chat-sidebar-action-rename = 重命名
chat-sidebar-no-results = 没有找到匹配的对话
chat-sidebar-empty = 暂无对话记录
chat-sidebar-group-this-week = 本周
chat-sidebar-group-this-month = 本月
chat-sidebar-group-earlier = 更早

# Chat Message List
chat-msg-role-error = 错误

# Chat Window - System Messages
chat-compact-starting = 正在压缩对话历史...
chat-compact-too-short = 对话历史较短，无需压缩。
chat-compact-done = 已压缩 { $count } 条历史消息为 1 条摘要。
chat-compact-failed = 压缩失败: { $error }
chat-compact-busy = Agent 运行中，无法压缩上下文。
context-report-title = 上下文报告
context-model = 模型
context-window = 上下文窗口
context-composition = 组成
context-estimated = 估算值
context-usage = 用量
context-usage-critical = [危急]
context-usage-high = [偏高]
context-usage-low = [充足]
context-actual-input = 实际输入 token
context-actual-output = 实际输出 token
context-remaining = 剩余
context-error = 获取上下文信息失败
context-unknown = 未知

# Chat Window - Toolbar & Status
chat-action-copy-markdown = 复制 Markdown
chat-action-save-as-note = 保存为笔记
chat-action-view-source = 查看源码
chat-action-undo = 撤销
chat-action-send-steering = 发送引导
chat-action-edit = 编辑
chat-edit-prompt = 编辑消息
chat-file-picker-unavailable = 文件选择器在此模式下不可用
chat-switch-session-confirm-title = 切换会话
chat-switch-session-confirm-message = 当前有任务正在运行。切换会话将取消当前执行。确定要继续吗？
chat-switch-session-confirm-ok = 切换
chat-switch-session-confirm-cancel = 取消
chat-input-steer-placeholder = 输入消息引导 Agent...
bypass-mode-label = 跳过确认
bypass-mode-tooltip = 工具审批绕过已开启：本次运行将跳过工具确认。
chat-status-approving = 等待审批...
# Thinking & Tool Calls
# Chat Input
chat-input-placeholder = Shift + Enter 换行
chat-input-placeholder-reader = Shift + Enter 换行
chat-input-attach-zotero-item = 附加 Zotero 条目
chat-input-send = 发送 (Enter)
chat-input-pick-data-file = 选择数据文件（CSV/JSON/TXT）
attachment-quote = 引用
attachment-image = 图片
attachment-zotero-item = Zotero 条目
attachment-unknown = 附件
quote-page-label = 第 { $page } 页
collection-chip-label = 文献集
collection-chip-items-count = { $count } 篇文献

# Item Picker
item-picker-title = 选择文献条目
item-picker-search-placeholder = 搜索标题或作者...
item-picker-attach = 附加 { $count } 个条目
item-picker-no-results = 未找到匹配条目
item-picker-selected-count = 已选 { $count } 个条目

# Model Quick Switch
model-switch-label = 模型: { $name }
model-switch-success = 已切换到 { $name }
model-switch-error = 切换模型失败
# Progress Bar
progress-working = AI 正在工作...
progress-failed = 执行失败
progress-error-prefix = 错误: { $message }
progress-status-processing = 正在处理...

# Export Dialog
export-title = 导出聊天
# Agent & Progress
agent-executing = 正在执行 { $name }...
agent-max-iterations-reached = 已达到最大迭代次数，任务可能尚未完成。如需继续，请发送指令。
agent-tool-only-response = 已执行工具操作，但模型未提供文字总结。你可以追问细节或继续对话。
agent-cancelled-with-tools = 执行已取消，但部分工具已经运行。其执行记录保留在下方。
progress-executing = 正在执行 { $name }...
progress-complete = { $name } 完成
progress-failed-with-name = { $name } 失败: { $error }
progress-duration = { $minutes }分{ $seconds }秒
progress-duration-seconds = { $seconds }秒
task-executing = 正在执行任务: { $title }
taskcontext-title = 研究上下文
taskcontext-create = 新建上下文
taskcontext-label-placeholder = 你在做什么？
taskcontext-scale = 尺度
taskcontext-scale-ephemeral = 即兴
taskcontext-scale-short = 短期任务
taskcontext-scale-reusable = 可复用流程
taskcontext-scale-long = 长期项目
taskcontext-close = 关闭上下文
taskcontext-empty = 没有活跃的研究上下文。创建一个来归组相关的文献、笔记和会话。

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
# Context Pane
context-pane-no-summary = 暂无摘要
item-section-ai-pane-head-text =
    .label = AI 洞察
item-section-ai-pane-sidenav-tooltip =
    .tooltiptext = AI 生成的内容和操作
# Item Tree
itemtree-status-label = AI 状态
itemtree-keywords-label = AI 关键词
itemtree-analyzing = AI 分析中...
itemtree-analysis-failed = 分析失败
itemtree-status-analyzed = 已分析
itemtree-related-items = 相关条目
itemtree-items-count = 个条目
itemtree-jif-label = 影响因子
itemtree-quartile-label = JCR 分区
itemtree-cass-quartile-label = 中科院分区
itemtree-citations-label = 被引数
itemtree-warning-label = 预警

# Tools
tools-open-chat = 打开 Leadero 聊天
pipeline-category-experiment = 实验
pipeline-category-computational = 计算
pipeline-category-analysis = 分析
pipeline-category-sop = SOP
pipeline-category-custom = 自定义
pipeline-category-mixed = 混合
pipeline-category-uncategorized = 未分类
pipeline-default-protocol-name = 未命名方法
pipeline-default-pipeline-name = 未命名流程
pipeline-default-pipeline-notes-heading = 备注
pipeline-default-pipeline-steps-heading = 步骤
pipeline-dashboard-empty-title = 选择左侧的方法或流程
pipeline-dashboard-empty-desc = 或点击 + 新建
pipeline-load-failed = 加载失败
pipeline-detail-load-failed = 详情加载失败
pipeline-load-failed-pipeline = 流程加载失败
pipeline-save-failed-pipeline = 流程保存失败
pipeline-load-failed-protocol = 协议加载失败
pipeline-save-failed-protocol = 协议保存失败
pipeline-protocol-not-found = 未找到方法
pipeline-pipeline-not-found = 未找到流程
pipeline-field-purpose = 目的
pipeline-field-tags = 标签
pipeline-tags-placeholder = 逗号分隔的标签
pipeline-section-parameters = 参数字典
pipeline-section-steps = 步骤
pipeline-sidebar-new = + 新建
pipeline-sidebar-no-items = 暂无条目
pipeline-sidebar-no-items-desc = 还没有方法或流程
pipeline-sidebar-section-pipeline = 流程
pipeline-sidebar-section-protocol = 方法
pipeline-add-param = + 添加参数
pipeline-remove-param = 移除参数
pipeline-add-step = + 添加步骤
pipeline-remove-step = 移除步骤
pipeline-step-text-placeholder = 步骤描述
pipeline-step-duration-placeholder = 时长
pipeline-saving = 保存中…
pipeline-save-with-snapshot = 保存（创建版本快照）
pipeline-editor-change-summary = UI 编辑
pipeline-protocol-saved = 方法已保存
pipeline-pipeline-saved = 流程已保存
pipeline-parse-error-prefix = 解析错误
pipeline-parse-failed = 解析 markdown 失败
pipeline-parse-failed-preview = 解析失败 — 请修正左侧 markdown
pipeline-empty-markdown = Markdown 为空 — 请在左侧输入
pipeline-markdown-source = Markdown 源
pipeline-markdown-placeholder = # 流程名称    ## 步骤    1. 步骤一 @方法[方法-id] 参数: 键=值    2. 步骤二
pipeline-sidebar-search-placeholder = 搜索方法或流程...
pipeline-sidebar-tags-title = 标签
pipeline-sidebar-tags-empty = 暂无标签
pipeline-sidebar-new-method = 新方法
pipeline-sidebar-new-workflow = 新流程
pipeline-tree-group-workflows = 流程
pipeline-tree-group-independent = 独立方法 ({ $count })
pipeline-tree-deleted-method = 已删除的方法
pipeline-tree-no-match = 无匹配项
pipeline-detail-referenced-by = 被引用于
pipeline-detail-includes-methods = 包含方法
pipeline-detail-not-referenced = 尚未被任何流程引用
pipeline-detail-no-methods = 在编辑器里用 @方法名 添加
pipeline-parse-preview = 解析预览
pipeline-untitled = （未命名）
pipeline-detail-title = 详情
pipeline-detail-select-prompt = 选择条目查看详情
pipeline-detail-not-found = 未找到条目
pipeline-detail-created = 创建
pipeline-detail-updated = 更新
pipeline-detail-executions = 执行
pipeline-detail-version-history = 版本历史
pipeline-detail-no-versions = 暂无历史
pipeline-param-value-aria = 参数值 ({ $type })
pipeline-param-key-aria = 参数名
# ── Cron 定时消息 对话框 ──
cron-dialog-title = Leadero — Cron 定时消息
cron-btn-add = + 新建任务
cron-panel-title = 定时任务
cron-name-placeholder = 任务名称
cron-schedule-hint = Cron 表达式（如 0 * * * * = 每小时）
cron-message-placeholder = 任务运行时发送的消息
cron-run-now = 立即运行
cron-run-now-done = 任务已触发
cron-edit-title = 编辑任务
cron-schedule-cron = Cron 表达式
cron-schedule-delay = 延迟（分钟）
cron-next-run = 下次运行
cron-btn-delete = 删除
cron-empty = 没有定时任务。创建一个来自动化重复的研究操作。
cron-btn-enable = 启用
cron-btn-disable = 停用
cron-btn-run = 立即运行
cron-empty-title = 暂无定时任务
cron-empty-desc = 点击「新建任务」创建第一个定时消息，让 Agent 定期为你检索最新文献
cron-form-title-new = 新建任务
cron-form-title-edit = 编辑任务
cron-form-name-label = 任务名称
cron-form-name-placeholder = 例如：ArXiv 每日推送
cron-form-schedule-label = 调度方式
cron-form-schedule-daily = 每日
cron-form-schedule-weekly = 每周
cron-form-schedule-interval = 间隔
cron-form-schedule-cron = Cron 表达式
cron-form-expr-placeholder = 分 时 日 月 周（例如：0 9 * * *）
cron-form-time-daily-prefix = 每天
cron-form-time-weekly-prefix = 每周
cron-form-interval-prefix = 每隔
cron-form-interval-suffix = 小时
cron-form-message-label = 消息内容（Agent 将执行此指令）
cron-form-message-placeholder = 例如：检索过去24小时 ArXiv 上 cs.CL 分类的新论文，用中文总结摘要
cron-form-soul-label = 执行身份
cron-form-test = 测试运行
cron-feedback-api-unavailable = API 不可用
cron-feedback-name-required = 请输入任务名称
cron-feedback-message-required = 请输入消息内容
cron-feedback-save-success = 保存成功 ✓
cron-feedback-save-failed = 保存失败
cron-feedback-test-running = 测试运行中...
cron-feedback-test-success = 测试成功 ✓
cron-feedback-test-failed = 测试失败
cron-delete-confirm = 确定要删除任务「{ $name }」吗？此操作不可撤销。
cron-default-soul = 默认助手
cron-last-run-prefix = 上次运行：
cron-next-run-prefix = 下次运行：
cron-error-prefix = 错误：
cron-alert-success-prefix = ✓
cron-alert-error-prefix = ✗
# Menu
menu-build-qa-index = 构建 Q&A 索引
reader-copilot-name = 阅读器助手
synthesis-agent-name = 跨论文分析师
digest-agent-name = 批注综合器

# Clipboard (P0-1)
clipboard-read-desc = 从系统剪贴板读取文本
clipboard-empty = 剪贴板为空或不包含文本
clipboard-permission-denied = 剪贴板访问被拒绝。请在浏览器/Zotero 设置中授予权限。
clipboard-error = 无法访问剪贴板
clipboard-disabled = 剪贴板访问已在 Leadero 安全设置中禁用

# Translation (P0-2)
translate-text = 翻译文本
translate-error = 翻译失败
translate-quota-error = AI API 配额已超限。请检查你的 API 密钥或账单。
translate-ai-not-configured = AI 服务未配置。请在偏好设置 → AI 中设置 API 密钥。
translate-invalid-model = 模型 '{model}' 无效或当前服务不支持。
language-auto = 自动检测

# Translate panel
translate-panel-title = 翻译
translate-panel-error = 翻译失败

# Reader sections (native Zotero sidebar)
translate-section-tooltip = 翻译选中文本
translate-select-text = 在 PDF 中选择要翻译的文本
translate-source-label = 原文
translate-refresh-selection = 刷新选区
translate-target-lang-placeholder = 目标语言
# Paper Graph panel
paper-graph-build = 构建图谱
paper-graph-resolving = 正在解析引用...
paper-graph-building = 正在构建图谱...
paper-graph-resolving-desc = 正在从 PDF 提取参考文献并查询 Semantic Scholar...
paper-graph-building-desc = 正在计算共引相似度并构建关系图谱...
paper-graph-summary = 解析摘要
paper-graph-total-refs = 参考文献总数
paper-graph-resolved-local = 本地已匹配
paper-graph-resolved-remote = S2 已匹配
paper-graph-no-pdf = 阅读器中未打开 PDF
paper-graph-no-relations = 未找到该论文的引用关系

# ============================================================
# Tools (65 builtin) - Auto-generated i18n entries
# ============================================================

tool-get-item-name = 获取条目详情
tool-get-item-desc = 通过 ID 获取特定 Zotero 条目的详细信息。


tool-get-annotations-name = 获取批注
tool-get-annotations-desc = 从特定条目的 PDF 附件中获取所有批注（高亮、笔记）。




tool-delete-note-desc = 通过 ID 删除笔记。

tool-trash-name = 回收站管理
tool-search-items-name = 搜索文库条目
tool-manage-attachments-name = 管理附件
tool-inspect-library-name = 检视文库
tool-manage-saved-searches-name = 管理已保存搜索
tool-relate-items-name = 关联条目
tool-read-document-name = 阅读文献
tool-write-note-name = 编写笔记
tool-create-item-name = 创建条目
tool-check-retractions-name = 检查撤稿
tool-modify-items-name = 批量修改条目
tool-manage-tags-name = 管理标签
tool-manage-duplicates-name = 管理重复条目
tool-delete-item-desc = 从 Zotero 库中永久删除一个或多个条目。此操作不可撤销。支持批量操作。重要：删除前必须与用户确认。



tool-manage-collections-name = 管理收藏夹
tool-create-collection-desc = 在库中创建新收藏夹。


tool-list-collections-desc = 列出库中的所有收藏夹。



tool-delete-collection-desc = 从库中删除收藏夹。收藏夹内的条目会被保留——仅删除容器。重要：删除前必须告知用户收藏夹名称及其包含的条目数量，并询问"确定吗？"

tool-search-online-papers-name = 搜索学术文献
tool-search-online-papers-desc = 同时搜索所有学术数据库（OpenAlex、Semantic Scholar、CrossRef、arXiv、bioRxiv、CORE、Europe PMC）。结果按 DOI 去重。返回最全面的论文集，尽可能提供 PDF/开放获取链接。用于广泛的文献发现。

tool-search-web-name = 搜索网页
tool-search-web-desc = 使用搜索引擎（DuckDuckGo、Brave、Tavily、SerpAPI/Google、Google Custom Search）搜索网页。返回标题、URL 和摘要。用于一般网页搜索、查找非学术资源或获取最新信息。

tool-visit-webpage-name = 访问网页
tool-visit-webpage-desc = 访问指定 URL 并提取其主要文本内容。返回页面标题、去除模板噪声后的正文、字数统计和章节标题。


tool-manage-feeds-name = 管理 RSS 订阅
tool-rss-subscribe-desc = 订阅新 RSS/Atom 源。新文章将自动添加到 Zotero 库。

tool-rss-list-feeds-desc = 列出所有 RSS 订阅，包含条目统计和最后更新信息。

tool-rss-update-feed-desc = 手动更新特定 RSS 源以立即获取新文章。

tool-rss-list-items-desc = 列出 RSS 源的文章。可按未读状态过滤并限制结果数量。

tool-discover-rss-feeds-name = 从 URL 发现 RSS 源
tool-discover-rss-feeds-desc = 通过解析网页的 <link rel='alternate'> 标签从网页发现 RSS/Atom 源链接。当你知道网站 URL 但不知道确切 feed URL 时使用此功能。

tool-download-and-attach-pdf-name = 查找并附加 PDF
tool-download-and-attach-pdf-desc = 自动查找并下载库条目的开放获取 PDF。查询 Unpaywall、OpenAlex、Semantic Scholar、arXiv、bioRxiv 和 Sci-Hub。如果条目已有 PDF 则跳过（除非 force=true）。



tool-trace-citation-chain-name = 获取引用链
tool-trace-citation-chain-desc = 追踪论文的引用链：查找它引用了哪些论文以及哪些论文引用了它。使用 Semantic Scholar API。同时检查被引用/相关论文是否已存在于 Zotero 库中。


tool-search-annotations-name = 跨论文搜索批注
tool-search-annotations-desc = 使用语义相似性跨论文搜索批注/高亮。即使在不同论文中也能找到相关段落。

tool-draft-review-name = 起草文献综述
tool-draft-review-desc = 从收藏夹中的论文生成文献综述草稿。提供结构化数据（论文、主题、时间线）供 AI 编写连贯综述。

tool-find-research-gaps-name = 查找研究空白
tool-find-research-gaps-desc = 分析收藏夹中的论文以识别探索不足的研究领域、方法学空白和新研究机会。

tool-generate-hypotheses-name = 生成研究假设
tool-generate-hypotheses-desc = 基于收藏夹中现有文献生成可测试的研究假设。识别空白并提出实验建议。







tool-link-citations-name = 链接引用
tool-link-citations-desc = 从 PDF 提取参考文献并自动链接文献库中的匹配条目。


tool-export-notes-name = 导出笔记
tool-export-notes-desc = 以各种格式导出笔记。


tool-explain-text-name = 解释文本（上下文）
tool-explain-text-desc = 在父论文上下文中解释选中的文本。返回论文元数据和附近的批注。

tool-summarize-section-name = 总结论文章节
tool-summarize-section-desc = 通过从页码范围提取文本来总结论文的特定章节。

tool-analyze-paper-figures-name = 分析论文图表
tool-analyze-paper-figures-desc = 使用视觉 AI 提取并分析论文 PDF 中的所有图表。返回每张图片及其 AI 生成的描述、标签和解读。有助于理解方法论和结果可视化。

tool-extract-paper-images-name = 提取论文图片
tool-extract-paper-images-desc = 从论文的 PDF 附件中提取所有图像并返回为 base64 数据 URL。在分析图表或需要原始图像数据之前使用此功能。

tool-extract-paper-keywords-name = 提取论文关键词
tool-extract-paper-keywords-desc = 从论文标题、摘要和文本中提取关键术语和短语。使用统计 n-gram 分析（零成本）或 AI 增强提取。

tool-extract-paper-references-name = 提取论文参考文献
tool-extract-paper-references-desc = 从论文的参考文献部分提取参考文献。返回作者、标题、年份、DOI（如可检测）。

tool-score-paper-name = 论文质量评分
tool-score-paper-desc = 使用启发式指标（引用次数、时效性、期刊）或 AI 评估来评估论文的质量、影响力和相关性。

tool-qa-cross-papers-name = 跨论文问答
tool-qa-cross-papers-desc = 通过语义搜索使用多篇论文回答特定问题。

tool-compare-papers-name = 比较论文
tool-compare-papers-desc = 在特定方面（方法、结论、发现、总体）比较两篇论文。

tool-cluster-annotations-name = 批注主题聚类
tool-cluster-annotations-desc = 使用语义相似性将多篇论文的批注按主题分组。

tool-synthesize-notes-name = 综合批注笔记
tool-synthesize-notes-desc = 从聚类批注中生成结构化笔记。

tool-task-create-name = 创建任务
tool-task-create-desc = 创建用于跟踪的新任务。

tool-task-list-name = 列出任务
tool-task-list-desc = 列出任务，可按状态、优先级、标签或搜索查询过滤。

tool-task-get-name = 获取任务详情
tool-task-get-desc = 获取特定任务的详细信息。

tool-task-update-name = 更新任务
tool-task-update-desc = 更新任务属性，包括状态、优先级、标签等。

tool-task-delete-name = 删除任务
tool-task-delete-desc = 删除任务。此操作不可撤销。

tool-task-stats-name = 获取任务统计
tool-task-stats-desc = 获取任务统计信息，包括按状态、优先级和截止日期的计数。

tool-task-search-name = 搜索任务
tool-task-search-desc = 按标题和描述搜索任务。

tool-read-clipboard-name = 读取剪贴板
tool-read-clipboard-desc = 从系统剪贴板读取文本。

tool-translate-text-name = 翻译文本
tool-translate-text-desc = 使用 AI 将文本翻译为目标语言。支持独立模型配置。

# 数据源文件工具（datasource-mgmt agent）
tool-read-file-name = 读取文件
tool-read-file-desc = 从绝对路径读取文本内容
tool-parse-csv-name = 解析 CSV 文件
tool-parse-csv-desc = 将 CSV 文件解析为结构化行
tool-parse-json-name = 解析 JSON 文件
tool-parse-json-desc = 解析 JSON 文件，支持 jsonPointer 提取子节点
tool-validate-data-name = 校验数据源行
tool-validate-data-desc = 按目标数据源 schema 将行分桶为四类校验结果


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


prompt-new-paper-triage-name = 新论文分类
prompt-new-paper-triage-desc = 评估 Zotero 库中新添加的论文，自动分类和优先级排序。

prompt-polish-article-name = 论文润色
prompt-polish-article-desc = 润色学术论文语言，提升表达、语法、学术术语和可读性。

prompt-reading-progress-name = 阅读进度
prompt-reading-progress-desc = 跟踪论文阅读状态，生成阅读报告和待办计划。

prompt-research-clarification-name = 研究方向澄清
prompt-research-clarification-desc = 生成领域自适应的澄清问题，帮助用户定义研究方向。
prompt-research-execution-name = 深度研究
prompt-research-execution-desc = 引导 AI 自主执行连续深度研究循环（通义 DeepResearch 架构）。
prompt-research-review-name = 研究审校（批判性思维）
prompt-research-review-desc = Phase 5 审校阶段 — 对研究报告进行严格的学术批判性审查。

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

prompt-format-review-name = 格式审查与修正
prompt-format-review-desc = 对照期刊格式规范审查论文，生成违规报告并输出格式修正版 DOCX。支持 PDF、LaTeX 和 DOCX 作为格式模板。

prompt-paper-structure-name = 论文结构解析
prompt-paper-structure-desc = 解析论文的章节结构，提取各部分的摘要和关键句。
prompt-smart-annotation-name = 智能标注工作流
prompt-smart-annotation-desc = AI 批量标注论文关键句、汇总高亮为笔记、为标注添加 AI 评论。

# ============================================================
# Preferences Script - i18n entries
# ============================================================

tool-no-provider = 未配置 AI 提供商
tool-empty-response = AI 返回了空响应
tool-exec-failed = Prompt 工具执行失败：{ $message }
prefs-cannot-edit-builtin = 无法编辑：此模板为内置模板，或文件路径未知。
prefs-prompts-dir-required = 请先设置自定义模板目录
# Reader Context Menu
reader-action-explain = AI 解释
reader-action-translate = AI 翻译
reader-action-summarize = AI 摘要
reader-action-find-related = 查找相关
reader-action-generate-citation = 生成引用
reader-selection-bar-label = 选中文本操作
reader-selection-explain-prompt = 请结合本文语境解释这段文字：\n\n{ $text }
reader-selection-summarize-prompt = 请简要总结这段文字：\n\n{ $text }
reader-selection-translate-prompt = 请翻译这段文字并解释其中的关键术语：\n\n{ $text }
reader-notification-citation-copied = 引用已复制到剪贴板
# Profile Memory System
tool-record-profile-dimension-name = 更新用户画像
tool-record-profile-dimension-desc = 记录关于用户偏好、研究兴趣、情绪状态、理解水平或研究想法的观察。
profile-extracting = 正在提取用户画像...
profile-extracted = 用户画像已更新
profile-empty = 暂无画像数据。画像会在对话过程中逐步积累。
profile-section-title = 用户画像
profile-preferences = 偏好
profile-interests = 研究兴趣
profile-emotions = 情绪模式
profile-comprehension = 理解水平
profile-ideas = 研究想法
profile-sources = 基于与用户的 { $count } 次对话
profile-cleared = 用户画像已清除
profile-clear-failed = 清除用户模型失败：{ $error }
profile-clear-confirm = 确定清除所有已学习的用户画像数据？
profile-no-new-insights = 本次会话未发现新的用户特征。

# 深度研究
research-usage = 用法: /research &lt;问题&gt; — 开始深度研究
research-no-provider = 未配置 agent 模式的 AI 提供商。请在偏好设置中设置 API Key。
research-scoping = 正在分析研究问题并生成澄清问题...
research-cat-essential = 必答
research-cat-optional = 选答
research-cat-suggestion = AI 建议
research-confirm-direction = 确认方向
research-input-placeholder = 请输入你的回答...
research-start = 开始研究
research-starting = 正在启动深度研究...
research-no-clarification = 问题表述清晰，无需额外澄清，直接开始深度研究。
research-cancelled = 研究已取消。
research-already-running = 已有研究正在进行中。
research-tool-calls = { $count } 次工具调用
research-completed-phases = 已完成 { $phase }/5 阶段
research-paused = 研究已暂停 — 可稍后继续。
research-phase-lost = 该研究的进度数据已丢失，请使用 /research 重新开始。
research-resume-title = 未完成的研究会话
research-resume = 继续研究
research-discard = 放弃
research-start-new = 开始新研究
research-resume-meta = 暂停于阶段 { $phase }/5: { $label } | { $time }
research-resuming = 正在恢复研究...
research-note-saved = 研究笔记已保存为 Zotero 独立笔记。
research-note-open = 点击打开笔记
research-bibliography = 参考文献
research-iteration = 迭代
research-status-executing = 执行工具
research-status-responding = 生成回复
research-status-running = 运行中
research-status-failed = 失败
research-status-completed = 已完成
research-status-cancelled = 已取消
research-collection-prefix = [研究]
research-sub-collection-name = DeepResearchMaterial
research-paused-resumable = 研究已暂停（可继续）
research-paused-can-resume = 研究已暂停，可稍后继续。
research-paused-quota = 研究已暂停（API配额用尽）
research-paused-quota-detail = 研究已暂停（API配额用尽，切换模型后可继续）
research-paused-generic = 研究已暂停
research-paused-with-error = 研究已暂停: { $error }
research-detail-title = 任务详情
research-detail-created = 创建时间
research-detail-elapsed = 已用时间
research-detail-current-phase = 当前阶段
research-config-title = 研究配置
research-config-model = 模型
research-config-scope = 研究范围
research-config-field = 领域
research-config-collection = 来源集合
research-config-keywords = 关键词
research-truncated-notice = [内容因长度限制截断，完整证据已归档到 Zotero 笔记，可用 get-item-notes 读取]
research-citation-invalid = ⚠️ 引用无效（条目 #{ $id } 未找到）
research-citation-unverified = ⚠️ 引用未验证（条目 #{ $id } 未在写作阶段读取）
research-citation-low-similarity = ⚠️ 引用可疑（正文与来源内容相似度过低，请核实）
research-report-title = 研究报告: { $question }
research-draft-note = 注：以下为各章节独立草稿拼接而成，未经最终审校。
research-evidence-heading = 已收集证据 ({ $count } 条)
research-search-log = 搜索记录 ({ $count } 次)
research-fallback-note = 注：AI 综合生成失败，以上为研究过程中收集的证据。证据已归档到 Zotero 笔记中，可按笔记链接查看。
research-report-note-title = [研究报告]
research-generated-at = 生成时间:
research-resume-queue = 深度研究(继续):
research-phase-2-detail = 阶段 2/5: 深度调研 ({ $count } 个维度)
research-phase-4-detail = 阶段 4/5: 分节撰写 ({ $count } 个章节)
research-complete = 研究完成
research-paused-iteration = 研究已暂停（达到迭代上限，可稍后继续）
research-academic-search = 学术搜索: { $source }
research-warning-cross-soul-skipped = 同行审查未执行（{ $detail }），报告未经 peer review，结论可靠性可能受影响
research-warning-cross-soul-skipped-short = 同行审查已跳过——报告过短，无法进行有意义的审查（当前 { $length } 字符，最少需 { $minimum } 字符），报告未经 peer review
research-warning-cross-soul-timeout = 审查者在时限内（5 分钟）未返回结果
research-warning-cross-soul-degraded-parse = 跨灵魂审查产生了无法解析的非结构化输出（JSON 解析失败），审查意见可能不完整，请人工复核报告
research-warning-correction-skipped = 修正计划生成失败（{ $detail }），审查者提出的修正步骤未执行
research-warning-evidence-restore-failed = 证据链恢复失败（{ $detail }），信念修正（BeliefRevisor）可能不完整
research-warning-fallback-report = 报告由分节草稿拼装（审查阶段未完成）。引用校验：{ $invalid } 条无效、{ $unverified } 条未读、{ $lowSim } 条低相似度已移除。置信度反映的是未经审查的草稿。
research-caveat-expert-review-required = 本报告由 AI 辅助生成。引用已检查存在性和元数据完整性，声明已检查与源文的词汇重叠。但解读正确性、证据平衡性（选择性偏倚）和时效性未经独立验证。发表或依赖前，每条声明必须由领域专家对照源文核对。
research-warning-report-note-save-failed = 报告 Note 保存失败（{ $detail }），报告内容已显示在下方
research-warning-metadata-title-mismatch = itemId:{ $itemId } 附近疑似捏造标题：AI 写的是"{ $aiSaid }"，但 Zotero 记录为"{ $zoteroSays }"{ $detail }
research-warning-metadata-year-mismatch = itemId:{ $itemId } 附近疑似捏造年份：AI 写的是 { $aiSaid }，但 Zotero 记录为 { $zoteroSays }
search-error-serper-quota = Serper credits/quota 耗尽，请在设置中切换 web search provider（如 duckduckgo/bing-html 免费 scrape）
pipeline-warning-quality-gate-failed = 质量检查未完成（{ $detail }），部分质量指标未评估

# Approval Card
approval-card-block = 阻止
approval-card-allow-once = 允许一次
approval-card-allow-session = 本次会话允许
approval-card-auto-reject-hint = 5 分钟内未操作将自动拒绝

# Continuation Card
continuation-card-title = 任务仍在进行中
continuation-card-desc = 已执行 { $iterations } 轮，是否继续？
continuation-card-continue = 继续执行
continuation-card-stop = 停止并总结


# Font Scale
# Agent Undo
undo-success = 撤销成功
undo-failed = 撤销失败
undo-nothing = 没有可撤销的操作
undo-action-undone = { $description } — 已撤销
chat-error-load-image = 图片加载失败
chat-error-file-too-large = 文件过大（上限 { $size }）
chat-error-drop-items = 加载 Zotero 条目失败

# Citation Jump Navigation
# Query Rewrite
search-query-rewrite-desc = 在检索前将模糊问题改写为优化的搜索关键词

# Send PDF Page
# Review Card
review-card-title = 搜索结果
review-card-select-all = 全选
review-card-deselect-all = 取消全选
review-card-import = 导入选中
review-card-save-note = 保存为笔记
review-card-importing = 正在导入
review-card-import-summary = 已导入 { $success }/{ $total } 项
review-card-import-failed = 导入失败
review-card-import-failed-items = { $count } 项导入失败

# Diff Preview
diff-before = 修改前
diff-after = 修改后
diff-appended = 追加内容
diff-heading = 标题
diff-empty = 空
diff-chars-count = { $count } 字符
diff-chars-delta = { $count } 字符（{ $delta }）
diff-insert-position = 插入到 { $position } · { $count } 字符
diff-new-annotation = + 新标注
diff-annotation-deleted = - 标注已删除
diff-annotations-deleted = - 已删除 { $count } 个标注
diff-annotation-updated = 标注已更新
diff-no-changes = 未检测到字段变更

note-version-title = 笔记版本
# Quick Actions (LLM-free)

# ── Item Pane: Paper Graph Section ──
graph-section-header = 引文图谱
graph-section-tooltip = 选中文献的引文图谱

# ── Paper Graph Window ──
leadero-pg-window =
    .title = 引文图谱


discovery-title = 领域跟踪
discovery-empty-title = 还没有研究领域

# ── Page Monitor (Tracking) ──
leadero-tracking-window =
    .title = 页面监控
tracking-tab-events = 事件流
tracking-events-title = 追踪事件
tracking-events-load-failed = 加载追踪事件失败
tracking-events-loading = 加载中…
tracking-events-empty-title = 暂无追踪事件
tracking-events-empty-desc = 当你追踪的来源（学者、网页、仓库）产生变化时，会显示在这里。
tracking-events-mark-read = 标记已读
tracking-events-mark-all-read = 全部已读
tracking-events-filtered-by = 已筛选：{ $name }
tracking-events-show-all = 显示全部
tracking-change-type-new_publication = 新论文
tracking-change-type-content = 内容变化
tracking-change-type-metadata = 元数据变化
tracking-change-type-release = 新版本
tracking-change-type-new_citations = 新引用
tracking-change-type-retraction = 撤稿
tracking-change-type-semantic = 语义变化
tracking-change-type-custom = 自定义变化
tracking-kind-topic = 主题
tracking-source-openalex-venue = 期刊源
tracking-source-library-watch = 文库守望
tracking-source-pypi = PyPI 版本
tracking-source-huggingface = HuggingFace
tracking-source-clinicaltrials = 临床试验
tracking-entities-title = 追踪对象
tracking-entities-loading = 正在加载追踪对象…
tracking-entities-load-failed = 加载追踪对象失败
tracking-entities-empty-title = 暂无追踪对象
tracking-entities-empty-desc = 你追踪的学者、论文（引用监控）、网页会显示在这里。追踪在实体被发现时自动开始。
tracking-entities-check-now = 立即检查
tracking-entities-check-sent = 正在检查 { $name }…
tracking-kind-person = 学者
tracking-kind-organization = 机构
tracking-kind-venue = 期刊/会议
tracking-kind-work = 作品
tracking-kind-item = 条目
tracking-kind-custom = 自定义
tracking-kind-method = 方法
tracking-kind-other = 其他
tracking-source-url = 网页
tracking-source-github = GitHub
tracking-source-orcid = ORCID
tracking-source-openalex-author = OpenAlex
tracking-source-openalex-institution = 机构
tracking-source-arxiv = arXiv
tracking-source-semantic-scholar = S2 订阅
tracking-source-citations = 引用
tracking-source-patent = 专利
tracking-source-rss = RSS
tracking-source-custom = 自定义
tracking-source-llm = LLM
tracking-source-other = 来源
tracking-targets-title = 监控目标
tracking-add-title = 添加监控页面
tracking-frequency = 检查频率
tracking-frequency-manual = 仅手动
tracking-frequency-hourly = 每小时
tracking-frequency-daily = 每天
tracking-frequency-weekly = 每周
tracking-frequency-manual-hint = 只在你点击“立即检查”时检查
tracking-frequency-hourly-hint = 每小时检查一次
tracking-frequency-daily-hint = 每天 9:00 检查
tracking-frequency-weekly-hint = 每周一 9:00 检查
tracking-detail-title = 监控详情

discovery-empty-desc = 创建你的第一个研究领域，开始追踪研究实体和趋势

discovery-domains-title = 研究领域
discovery-status-draft = 草稿
discovery-status-mining = 挖掘中
discovery-status-archived = 已归档

discovery-create-title = 创建研究领域
discovery-step1-name = 第一步：命名领域
discovery-domain-name = 领域名称
discovery-review-title = 确认并提交
discovery-group-academic = 学术
discovery-group-industry = 产业
discovery-group-resources = 资源
discovery-tab-funding_agency = 资助机构
discovery-tab-opensource_project = 开源项目
discovery-tab-key_paper = 关键论文
discovery-entity-relations-title = 关联

# Discovery Mining Mode + Follow Frequency
discovery-follow-frequency-label = 跟进更新
discovery-follow-manual = 手动
discovery-follow-daily = 每天
discovery-follow-weekly = 每周
discovery-follow-biweekly = 每两周
discovery-follow-manual-hint = 随时在领域详情页手动触发挖掘。
discovery-follow-7days = 每7天
discovery-follow-monthly = 每月
discovery-follow-3months = 每3个月
discovery-cron-config-title = 定时挖掘
discovery-mining-config-title = 挖掘配置
discovery-mining-title = 知识挖掘
discovery-mining-info-title = 关于知识挖掘
discovery-mining-info-desc = AI 将自动搜索、识别和关联该领域的研究实体，包括研究者、机构、技术等。
discovery-detail-title = 领域详情

usage-title = 用量
# ── Token 用量统计 ──
usage-desc = 追踪你在所有功能中的 AI API 消耗
usage-total-tokens = 总 Token 数
usage-total-calls = API 调用
usage-by-model = 按模型
usage-by-feature = 按功能
usage-by-soul = 按智能体
usage-no-data = 暂无用量数据
usage-no-data-desc = 首次 AI 交互后，Token 用量将显示在此处
usage-7d = 近 7 天
usage-30d = 近 30 天
usage-all = 全部
usage-tokens = { $count } tokens
usage-calls = { $count } 次调用

# Usage Dashboard — Stat Cards
usage-input-tokens = 输入 Token
usage-output-tokens = 输出 Token
usage-cache-hit = 缓存命中
usage-thinking = 思考
usage-trend-vs-last-month = 较上月
usage-cache-hit-rate = 命中率 { $rate }%

# Reading Dashboard — Zero-state meta lines
reading-no-reading-yet = 今天还没读
reading-start-today = 今天开始吧！

# Reading Dashboard — Paper list
usage-show-all = 显示全部 { $count } 条
usage-show-less = 收起

# Usage Dashboard — Error & Retry
usage-load-error = 加载用量数据失败

# Usage Dashboard — Heatmap

# Usage Dashboard — Table Headers
usage-col-calls = 调用
usage-col-input = 输入
usage-col-output = 输出
usage-col-cache = 缓存
usage-col-thinking = 思考
usage-col-total = 总计

# Usage Dashboard — Day Labels
usage-day-mon = 周一
usage-day-tue = 周二
usage-day-wed = 周三
usage-day-thu = 周四
usage-day-fri = 周五
usage-day-sat = 周六
usage-day-sun = 周日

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

usage-color-green = 绿色
usage-color-blue = 蓝色
usage-color-purple = 紫色
usage-color-orange = 橙色
usage-color-red = 红色

usage-feature-chat = 对话
usage-feature-agent = 智能体
usage-feature-brain = 大脑
usage-feature-embedding = 嵌入
usage-feature-metadata = 元数据
usage-feature-summary = 摘要
usage-feature-profile = 档案
usage-feature-research = 研究
usage-feature-vision = 视觉
usage-feature-translation = 翻译
usage-feature-subagent = 子智能体
usage-feature-unknown = 未知
usage-by-item = 按条目
usage-by-collection = 按集合
usage-empty-tab = 此分类暂无数据
usage-empty-model = 尚无按模型的用量数据——产生用量后此处会出现
usage-empty-feature = 尚无按功能的用量数据——产生用量后此处会出现
usage-empty-soul = 尚无按智能体的用量数据——产生用量后此处会出现
usage-empty-item = 尚无按条目的用量数据——产生用量后此处会出现
usage-empty-collection = 尚无按集合的用量数据——产生用量后此处会出现

# Collapsible
markdown-expand-full = 展开全文

# Code Block
codeblock-show-all = 显示全部 ({ $count })
codeblock-collapse = 收起

# Mermaid Toolbar
mermaid-btn-diagram = 图表
mermaid-btn-code = 代码
mermaid-btn-svg = SVG
mermaid-btn-copy-code = 复制代码
mermaid-btn-copy-svg = 复制 SVG
mermaid-btn-download = 下载
mermaid-tooltip-view-diagram = 查看图表
mermaid-tooltip-view-svg = 查看 SVG
mermaid-tooltip-zoom-in = 放大
mermaid-tooltip-zoom-out = 缩小
mermaid-tooltip-reset = 重置
mermaid-tooltip-view-source = 查看源代码
mermaid-tooltip-copy-source = 复制源代码
mermaid-tooltip-copy-svg = 复制 SVG 到剪贴板
mermaid-tooltip-download-svg = 下载 SVG 文件

# Agent Run
btn-open = 打开
btn-show-more-results = 显示更多 { $count } 条结果
metrics-title = 关键指标
metrics-empty = 未在此文献中找到可量化的指标。
chat-status-generating = 生成中

# Argument Display
arg-badge-items = { $count } 项
arg-badge-more = +{ $count } 更多
arg-badge-fields = { $count } 个字段

# Token Usage
token-usage-format = { $input } 入 / { $output } 出

# Tool Labels
tool-label-search-papers = 搜索论文
tool-label-web-search = 网页搜索
tool-label-search-items = 搜索文献库
tool-label-modify-items = 批量修改条目
tool-label-read-document = 阅读文献
tool-label-manage-attachments = 管理附件
tool-label-inspect-library = 检视文库
tool-label-manage-saved-searches = 管理已保存搜索
tool-label-relate-items = 关联条目
tool-label-manage-trash = 回收站管理
tool-label-write-note = 编写笔记
tool-label-create-item = 创建条目
tool-label-check-retractions = 检查撤稿
tool-label-manage-collections = 管理收藏夹
tool-label-manage-tags = 管理标签
tool-label-manage-duplicates = 管理重复条目
tool-label-manage-feeds = 管理 RSS 订阅
tool-label-visit-page = 访问网页
tool-label-citation-chain = 引用链
tool-label-search-annotations = 搜索批注
tool-label-item-details = 条目详情
tool-label-get-notes = 获取笔记
tool-label-get-annotations = 获取批注
tool-label-pdf-layout = PDF 布局
tool-label-pdf-tables = PDF 表格
tool-label-pdf-body = PDF 正文
tool-label-structure = 论文结构
tool-label-parse-pdf = 解析 PDF
tool-label-images = 提取图片
tool-label-keywords = 提取关键词
tool-label-references = 提取参考文献
tool-label-attach-pdf = 附加 PDF
tool-label-download-pdf = 下载 PDF
tool-label-web-snapshot = 网页快照
tool-label-move-collection = 移动到分类
tool-label-suggest-tags = 推荐标签
tool-label-backlinks = 查找反向链接
tool-label-trends = 趋势分析
tool-label-recommend-papers = 推荐论文
tool-label-summarize = 总结
tool-label-graph = 关系图谱
tool-label-fulltext-qa = 全文问答
tool-label-figures = 图表分析
tool-label-generate-image = 生成图片
tool-label-score = 质量评分
tool-label-review = 文献综述
tool-label-gaps = 研究空白
tool-label-hypotheses = 研究假设
tool-label-cross-qa = 跨文问答
tool-label-compare = 比较论文
tool-label-cluster = 聚类批注
tool-label-synthesize = 综合笔记
tool-label-explain = 解释文本
tool-label-summarize-section = 总结章节
tool-label-clipboard = 读取剪贴板
tool-label-execute-code = 执行代码
tool-label-export-notes = 导出笔记
tool-label-retraction = 检查撤稿
tool-label-diagnose = 诊断工具
tool-label-update-profile = 更新画像
tool-label-clear-profile = 清除画像
tool-label-extract-profile = 提取画像
tool-label-remember = 记住事实
tool-label-get-memory = 获取记忆
tool-label-search-memory = 搜索记忆
tool-label-forget = 遗忘事实
tool-label-set-rule = 设置规则
tool-label-remove-rule = 删除规则
tool-label-session-history = 会话历史
tool-label-rss-discover = 发现 RSS
tool-label-rss-read = 阅读 RSS 文章
tool-label-subtask = 子任务

# Agent Status
status-tokens = { $count } tokens

# Header
header-chat-history = 聊天记录
header-history = 记录
header-new-session = 新会话
header-new = 新建
header-export-chat = 导出对话
header-settings = 设置
export-success = 对话导出成功
export-error = 导出对话失败
export-filename = leadero-chat-{ $date }.md

# Sidebar
sidebar-export-chat = 导出聊天
sidebar-attach-items = 附加条目

settings-default = 默认
sidebar-agent-label = 智能体：

# Action Suggestions
action-summarize = 摘要
action-take-notes = 做笔记
action-explain = 解释
action-explain-selection = 解释选区
# Drag & Drop
drop-images = 拖放图片到此处
drop-pdf = 拖放 PDF 到此处
drop-text = 拖放文本文件到此处
drop-zotero-items = 拖放 Zotero 条目到此处
drop-files = 拖放文件到此处
drop-item-count = { $count } 项

# In-Conversation Search
chat-search-placeholder = 在对话中搜索...
chat-search-prev = 上一个匹配
chat-search-next = 下一个匹配
chat-search-close = 关闭搜索

# Search
search-back-to-chat = 返回聊天
search-placeholder = 搜索消息...
search-recent = 最近
search-clear = 清除

# Scroll
btn-scroll-to-bottom = 滚动到底部

# Live Progress
live-progress-running = 执行中...

# Research Progress
research-progress-title = 深度研究
research-phase-exploration = 初步调研
research-phase-deep-dive = 深度调研
research-phase-outline = 生成大纲
research-phase-writing = 分节撰写
research-phase-review = 审校
research-phase-exploration-desc = 广泛调研，识别需要深入的关键维度
research-phase-deep-dive-desc = 逐维度深挖，阅读全文并交叉验证证据
research-phase-outline-desc = 汇总发现，生成结构化报告大纲
research-phase-writing-desc = 按大纲分节撰写，引用证据支持论点
research-phase-review-desc = 批判性审校，检查逻辑、证据与术语一致性
research-writing-progress = 正在撰写第 { $done }/{ $total } 节
research-flow-title = 执行流程
# Research Project (Domain Discovery mining) — 4-phase pipeline
research-project-phase-exploration = 范围界定
research-project-phase-investigation = 深度调查
research-project-phase-relation-building = 关系构建
research-project-phase-domain-synthesis = 领域综合
research-cancel = 取消研究
research-phase-label = 阶段 { $index }/{ $total }: { $name }
research-dimension-label = — 维度 { $index }/{ $total }
research-dimensions-title = 研究维度
research-sections-title = 报告章节

# Interrupt Banner (whitebox HITL)
ux3-interrupt-title = 需要审批
ux3-interrupt-approve = 允许
ux3-interrupt-reject = 拒绝
ux3-interrupt-respond = 发送
ux3-interrupt-respond-placeholder = 给 Agent 的指令…
ux3-interrupt-timeout-hint = { $time } 内无操作将自动拒绝

# Home
homepage-tagline = 知识无界，科研自由
homepage-command-panel = 查看所有命令

# Shared fallbacks

# Markdown Renderer
markdown-doi-prefix = DOI:
markdown-progress = 进度
markdown-error = 错误
markdown-unknown-error = 未知错误
markdown-copied = \u2713 已复制！
markdown-mermaid-error = Mermaid 错误：
markdown-loading = 加载中

# Search Result Display
search-result-et-al =  等

# Toolbar
toolbar-default-category = 通用

# Sidebar
sidebar-jump-placeholder = 跳转到会话 ID...
sidebar-jump-not-found = 未找到该会话
sidebar-error-switch-soul = 切换智能体失败
agent-rail-label = 智能体角色
agent-rail-toggle = 折叠 / 展开角色列表
action-panel-label = 操作面板
action-panel-title = 待处理操作
# 会话产出追踪 — agent 本轮对话改了什么
session-output-title = 本轮产出
session-output-generated-notes =
    { $count ->
        [other] { $count } 篇笔记
       *[other] { $count } 篇笔记
    }
session-output-tool-save-image-as-note = 图片笔记
session-output-tool-mark-pdf-text = 添加标注
session-output-tool-update-annotation = 更新标注
session-output-tool-delete-annotation = 删除标注
session-output-tool-auto-annotate-sections = 自动标注
session-output-tool-batch-annotate-comments = 批量批注
session-output-tool-update-item-field = 更新字段
session-output-tool-set-reading-status = 阅读状态
session-output-tool-modify-tags = 修改标签
session-output-tool-merge-tags = 合并标签
session-output-tool-link-citations = 链接引文
session-output-tool-import-missing-references = 导入参考文献
session-output-tool-resolve-references = 解析参考文献
session-output-tool-link-extracted-references = 关联参考文献
session-output-tool-download-and-attach-pdf = 挂载 PDF
session-output-tool-download-pdf-from-url = 下载 PDF
session-output-tool-attach-web-snapshot = 网页快照
session-output-tool-score-paper = 论文评分
session-output-tool-format-review = 格式审查
session-output-tool-format-citation = 格式化引文
session-output-tool-export-citations = 导出引文
session-output-tool-export-bibtex = 导出 BibTeX
session-output-tool-generate-bibliography = 生成参考文献表
session-output-tool-delete-item = 删除条目
session-output-tool-delete-note = 删除笔记
sidebar-error-export = 导出对话失败
sidebar-error-import = 导入历史记录失败
# 后台任务 (D5)
bg-tasks-title = 后台任务
bg-tasks-cron = 定时任务
bg-tasks-feeds = 订阅源
bg-tasks-tracking = 变更监控
bg-tasks-empty = 暂无后台任务
bg-tasks-cron-empty = 暂无定时任务
bg-tasks-feeds-empty = 暂无订阅源
bg-tasks-run-now = 立即运行
bg-tasks-enable = 启用
bg-tasks-disable = 禁用
bg-tasks-refresh-feed = 刷新订阅源
bg-tasks-service-cron = 调度服务不可用
bg-tasks-service-tracking = 监控服务不可用
chat-session-title-prefix = 对话

# Action Suggestions (prompt text)
slash-summarize-desc = 总结选中的条目
slash-notes-desc = 为选中的论文做阅读笔记
slash-explain-desc = 解释这篇论文的关键概念
# Reader Sidebar Quick Actions
action-summarize-pdf = 总结 PDF
action-take-notes-pdf = 阅读笔记
action-explain-pdf = 解释 PDF
action-key-arguments = 核心论点
slash-summarize-pdf-desc = 总结这篇 PDF 文档
slash-notes-pdf-desc = 为这篇 PDF 做结构化阅读笔记
slash-explain-pdf-desc = 解释这篇 PDF 的关键概念
slash-key-arguments-desc = 提取并分析这篇 PDF 的核心论点
homepage-tagline-reader = 与这篇 PDF 对话

# No-model banner (shown on HomePage when no chat model is configured)
no-model-banner-desc = 尚未配置聊天模型，请先在设置中配置。
no-model-banner-open-settings = 打开设置

# Semantic Search Panel
semantic-sort-label = 排序
semantic-sort-relevance = 相关性
semantic-sort-date = 日期
semantic-sort-title = 标题
semantic-tab-similar = 查找相似
semantic-tab-duplicates = 重复检测
semantic-btn-clear = 清除
semantic-results-header-similar = 相似条目
semantic-results-header-duplicates = 重复检测
semantic-empty-hint = 输入查询以搜索语义相似的条目
semantic-no-results = 未找到结果。请尝试降低相似度阈值。
semantic-scan-btn = 扫描文库中的重复项
semantic-scan-desc = 扫描将比较文库中所有条目的语义相似度
semantic-scanning = 扫描中：{ $current }/{ $total } ({ $percent }%)
semantic-scan-failed = 扫描失败：{ $error }
semantic-scope-fulltext = 全文
semantic-section-any = 全部章节
semantic-section-method = 方法
semantic-section-intro = 引言
semantic-section-discussion = 讨论
semantic-section-conclusion = 结论
semantic-build-index = 构建全文索引
semantic-build-confirm = 将对全库 PDF 构建全文索引，可能需要较长时间。继续？
semantic-build-done = 完成：成功 { $processed } 篇，跳过 { $skipped } 篇，失败 { $errors } 篇
semantic-build-failed = 构建失败：{ $error }
semantic-building = 构建中… { $current } / { $total }
semantic-rebuild = 重建
semantic-rebuild-confirm-label = 确认重建
semantic-build-confirm-label = 确认构建
semantic-model-changed-warning = embedding 模型已变更，全文索引需重建
semantic-duplicate-groups = 重复组 ({ $count })
semantic-no-duplicates = 未发现重复项！
semantic-duplicate-item = { $title } + { $count } 个重复项
semantic-results-count = 结果 ({ $count })
semantic-merge-confirm-title = 确认合并
semantic-merge-confirm-message = 将"{ $secondary }"合并到"{ $primary }"？附件、笔记和标签将被迁移，辅助条目将被删除。此操作不可撤销。
semantic-no-active-pane = 没有活跃的 Zotero 面板
semantic-onboarding-title = 构建索引以开始使用
semantic-onboarding-desc = 你的文库尚未建立索引。请在"搜索"标签页点击"构建全文索引"，启用语义搜索、相似文献与重复检测。

# 期刊搜索（Hub「期刊」标签页）
journal-mode-metric = 按刊名/ISSN 查指标
journal-mode-discover = 按领域发现
journal-mode-library = 库内统计
journal-placeholder-metric = 输入刊名或 ISSN...
journal-placeholder-discover = 输入研究领域关键词...
journal-placeholder-library = 自动统计库内期刊
journal-source-local = 本地
journal-source-openalex = OpenAlex
journal-no-data = 本地与 OpenAlex 均无数据
journal-empty-hint = 输入刊名或 ISSN 查询期刊指标
journal-not-found = 未找到该期刊
journal-jcr-section = JCR 指标
journal-cass-section = 中科院分区
journal-risk-section = 风险标记
journal-overview-section = 期刊概况
journal-topics-label = 收稿领域
journal-h-index-label = h 指数
journal-i10-index-label = i10 指数
journal-2yr-citedness-label = 2 年篇均被引
journal-since-year = 创刊于 { $year }
journal-apc-label = 版面费 ${ $amount }
journal-oa-label = 开放获取
journal-doaj-label = DOAJ 收录
journal-jif-label = 影响因子
journal-five-year-jif-label = 5 年 IF
journal-jci-label = JCI
journal-quartile-label = JCR 分区
journal-rank-label = 排名
journal-total-cites-label = 总引用
journal-total-articles-label = 总发文
journal-cass-quartile-label = 中科院分区
journal-cass-category-label = 大类
journal-is-top-label = 顶刊
journal-minor-categories-label = 小类
journal-warning-label = 国际预警
journal-predatory-label = 掠夺性
journal-predatory-data-year = Beall's 列表截止：2017 年 1 月
journal-works-count-label = 发文量
journal-h5-index-label = h5 指数
journal-library-count-label = 库内篇数
journal-results-count = { $count } 本期刊
journal-sort-label = 排序
journal-sort-relevance = 相关性
journal-sort-jif = 影响因子
journal-sort-works = 发文量
journal-sort-h5 = h5 指数
journal-sort-library = 篇数
journal-search-failed = 期刊搜索失败：{ $error }

# Profile Window
profile-title = 用户模型
profile-btn-extracting = 提取中...
profile-btn-clear = 清除画像
profile-section-summary = 总体概要
profile-section-dimensions = 维度
profile-section-facts = 关键信息
profile-status-bar = 会话：{ $sessions }  |  分块：{ $chunks }  |  最近：{ $date }
profile-empty-desc = 尚未提取用户模型。
profile-empty-hint = 点击下方按钮分析您的对话历史，构建包含 6 个评分维度的用户模型。
profile-btn-extract = 提取用户模型
profile-analyzing = 正在分析对话...
profile-extraction-failed = 提取失败：{ $error }
profile-phase-scanning = 扫描对话记录...
profile-phase-analyzing = 正在分析对话内容...
profile-phase-generating = 生成用户模型...
profile-dim-research-domain = 研究领域
profile-dim-reading-style = 阅读方式
profile-dim-interaction-style = 交互偏好
profile-dim-output-preference = 输出偏好
profile-dim-tool-preference = 工具偏好
profile-dim-language-style = 语言风格

# 量化特征面板（用户模型的纯代码计算层）
profile-section-features = 量化特征
profile-features-note = 全部由文献库、追踪和聊天数据直接计算，不经过 AI。
profile-features-no-data = 暂无数据
profile-feature-readingBehavior = 阅读
profile-feature-conversationPatterns = 对话
profile-feature-libraryOrganization = 文献库组织
profile-feature-toolUsage = 工具使用
profile-feature-researchFocus = 研究焦点
profile-feature-languagePreference = 语言
profile-features-reading = 追踪 { $tracked } 篇 · 完成 { $completed }% · 累计 { $hours } 小时 · 连续 { $streak } 天
profile-features-conversation = { $sessions } 个会话 · 每周 { $perWeek } · 平均 { $avgMsgs } 条消息
profile-features-library = { $items } 条文献 · { $collections } 个分类（最深 { $depth } 层）· { $tags } 个标签
profile-features-tools = { $calls } 次工具调用 · 最常用：{ $topTool } · { $aiCalls } 次 AI 调用
profile-features-focus = 最大分类：{ $topCollection } · 最常用标签：{ $topTag }
profile-features-language = 抽样 { $messages } 条消息 · { $script } { $share }
profile-feature-script-cjk = 中日韩文字
profile-feature-script-latin = 拉丁字母
profile-feature-script-other = 其他文字
profile-feature-script-mixed = 混合


# Toolbar
toolbar-tools = 工具
toolbar-templates = 模板
toolbar-agents = 智能体
toolbar-agent-auto = 自动
toolbar-agent-auto-desc = 根据当前上下文自动选择智能体
toolbar-agent-default = 默认
toolbar-tool-disabled = 全局已禁用

# Tool Result Displays
tool-result-no-output = 无输出
tool-result-exit-code = 退出码：
tool-result-no-text = 未提取到文本
tool-result-pages = 页
tool-result-note = 笔记
tool-result-item-id = 条目 #{ $id }

# Missing keys (used in code but not in FTL)
chat-cleared = 对话已清空
chat-help-text = 输入 / 查看命令。在 Zotero 阅读器中选择文本以提供上下文。
# 会话批量操作
session-batch-select = 选择
session-batch-select-all = 全选
session-batch-deselect-all = 取消全选
session-batch-delete = 删除 ({ $count })
session-batch-delete-confirm = 确定删除 { $count } 个会话？
session-batch-delete-progress = 正在删除 { $current }/{ $total }...
session-batch-delete-success = 已删除 { $count } 个会话
session-batch-delete-partial = 已删除 { $success }/{ $total } 个会话（{ $failed } 个失败）
session-batch-delete-aborted = 批量删除已中断，已删除 { $count } 个会话
# Chat Errors
chat-error-clear-messages = 清空消息失败
chat-error-create-session = 创建会话失败
chat-error-edit-message = 编辑消息失败
chat-error-save-note = 保存笔记失败
chat-error-export = 导出失败：{ $error }
chat-error-import = 导入失败：{ $error }
chat-error-open-pdf = 打开 PDF 失败：{ $error }
chat-error-load-session = 加载会话失败：{ $error }
chat-error-research-resume = 恢复研究失败：{ $error }
chat-error-note-id-required = 缺少 noteId
chat-error-version-id-required = 缺少 versionId
chat-error-version-not-found = 未找到版本或笔记不可用
copy-success = 复制成功
copy-success-desc = 已复制 { $count } 个文件
copy-no-pdf = 无 PDF 文件
copy-no-pdf-desc = 所选条目没有 PDF 附件
copy-failed = 复制失败
copy-failed-desc = 无法将文件写入剪贴板，请重试
save-note-success = 笔记已保存
chat-error-delete-session = 删除会话失败
chat-error-load-messages = 加载消息失败
chat-error-load-sessions = 加载对话列表失败
chat-error-rename-session = 重命名对话失败
chat-error-toggle-pin = 切换置顶失败
chat-error-generic = 发生意外错误，请重试。
chat-error-auth = API 密钥无效，请在设置中检查您的密钥。
chat-error-forbidden = 访问被拒绝，您的 API 密钥没有执行此操作的权限。
chat-error-rate-limit = API 请求频率已达上限，请稍后重试。
chat-error-server = AI 服务器错误，请稍后重试。
chat-error-unavailable = AI 服务暂时不可用，请稍后重试。
chat-error-token-limit = 请求过长，请尝试缩短消息或开始新对话。
chat-error-network = 网络错误，请检查网络连接。
chat-error-cancelled = 请求已取消。
chat-verification-failed = 内容验证失败
chat-execution-cancelled = 执行已取消，生成的内容未保存。
chat-error-no-provider = 尚未为该功能配置 AI 模型。请打开 Leadero 设置 → AI 模型，为对应功能指派模型（聊天与智能体需分别指派）。
chat-error-with-detail = 错误：{ $error }
chat-verification-failed-detail = 此段输出未经过引用准确性、声明来源和元数据完整性验证。请仔细审查其中的关键声明和引用。
chat-verification-not-run = ⚠️ 本次回复未执行验证（无工具调用，或验证被跳过）。输出未经核验——请手动核对声明与引用。
chat-verification-status = 验证状态：
chat-verification-citation-issues = { $total } 条引用中有 { $flagged } 条被标记为无效或未验证。
chat-verification-claim-issues = { $total } 条声明中有 { $flagged } 条无法匹配到源文本——可能缺乏支撑或归因错误。
chat-verification-embedding-degraded = 语义二次校验不可用（未配置 embedding 模型）——声明仅经词重叠检查，无法发现语义变化（如否定翻转、数值错误）。
chat-verification-context-overflow = ⚠️ 上下文溢出：最终合成失败，此回复由中间消息拼接而成。内容可能不完整或不连贯——请仔细检查。
chat-verification-threw = ⚠️ 校验过程意外崩溃。输出未经校验——请手动检查声明和引用。
chat-metadata-mismatch-banner = ⚠️ 元数据校验发现 { $count } 处疑似捏造——引用附近的标题或年份与 Zotero 记录不符。详情见下方。
chat-export-success = 聊天已复制到剪贴板
chat-export-clipboard-failed = 导出失败：剪贴板不可用
action-save-note-success = 已保存为 Zotero 笔记
chat-steering-save-failed = 保存引导消息到历史记录失败
chat-load-more = 加载更早的消息（{ $count } 条）
chat-init-timeout = 聊天未能在 30 秒内完成初始化。

# Batch Operations
batch-title-normalize = 规范化元数据
batch-title-rename = 重命名附件
batch-title-format-creators = 格式化作者
batch-attachment-check-title = 附件检查结果
batch-attachment-check-scanned = 已扫描：{ $count } 个条目
batch-attachment-check-issues = 发现问题：{ $count }
batch-attachment-check-missing = 缺失文件：{ $count }
batch-attachment-check-empty-type = 空内容类型：{ $count }
batch-attachment-check-none = 未发现问题。
batch-duplicate-detect-title = 重复检测（演练）
batch-duplicate-detect-found = 发现 { $count } 个重复组
batch-duplicate-detect-none = 未发现重复。
batch-format-creators-prompt = 选择作者姓名格式：
batch-format-creators-option-last-first = 姓, 名（如：Smith, John）
batch-format-creators-option-first-last = 名 姓（如：John Smith）
batch-format-creators-option-initial-last = 名首字母. 姓（如：J. Smith）
batch-result-total = 总计
batch-result-succeeded = 成功
batch-result-failed = 失败
batch-result-changed = 变更
batch-result-errors = 错误
batch-result-success = 所有操作已成功完成。

# Markdown Renderer

# Search Result

# Slash Menu Commands — keep in sync with src/react/components/Input/slashCommands.ts
slash-research = 研究
slash-research-desc = 开始深度研究
slash-grill = 拷问
slash-grill-desc = 压力测试一个计划或想法
slash-grill-agent = 拷问 Agent
slash-grill-agent-desc = 审问一个 Soul 或 Agent 输出
slash-grill-end = 结束拷问
slash-grill-end-desc = 结束当前拷问会话
slash-discuss = 变成一场讨论
slash-discuss-desc = 将当前对话升级为多角色讨论
slash-help = 帮助
slash-help-desc = 显示可用命令
slash-clear = 清空
slash-clear-desc = 清空对话
slash-compact = 压缩上下文
slash-compact-desc = 用 AI 摘要替换旧对话
slash-undo = 撤销
slash-undo-desc = 撤销上一次写入操作
slash-new-thread = 新会话
slash-new-thread-desc = 开始新会话
slash-export = 导出
slash-export-desc = 导出对话
slash-context = 上下文
slash-context-desc = 显示上下文窗口用量
cmd-slash-hint = 输入 / 查看更多命令

# ── Soul / Agent 名称 ──
soul-name-default = Leadero 助手
soul-name-reader-copilot = 阅读副驾驶
soul-name-synthesis-agent = 跨论文分析师
soul-name-digest-agent = 批注合成器
soul-name-user-memory = 用户记忆
soul-name-peer-reviewer = 同行评审员
soul-name-writing-coach = 写作教练
soul-name-devils-advocate = 魔鬼代言人
soul-name-rebuttal-strategist = 答辩策略师
soul-name-lab-senior = 资深实验导师
soul-name-design-advisor = 研究设计顾问
soul-name-methodology-consultant = 方法论顾问
soul-name-translation-bridge = 翻译桥梁
soul-name-organization-master = 文献管理大师
soul-name-interrogator = 审问者

# ── Grill / Alignment ──
grill-already-running = 已有一个拷问会话正在进行，请先结束或取消当前会话。
grill-no-active-session = 当前没有活跃的拷问会话。
grill-no-tree = 当前模式尚未生成问题树。
grill-intro-plan = 我将分批提问来压力测试这个计划。
grill-intro-agent = 我将分批提问来审查当前 Agent/输出的关键假设与风险。
grill-card-title = 拷问会话
grill-card-cancel = 结束会话
grill-card-skip = 跳过
grill-card-submit = 提交答案
grill-card-recommended = 推荐答案
grill-card-placeholder = 输入你的回答…

# ── Research Dashboard UI ──
research-dash-title = 深度研究
research-filter-running = 进行中
research-no-sessions = 暂无研究任务
research-empty-title = 开始深度研究
research-empty-desc = 对你的问题进行多源学术分析，自动生成结构化报告
research-empty-tip = ── 或在聊天中使用 /research ──
research-empty-start = 新建研究
research-form-question = 研究问题 *
research-form-question-placeholder = 请输入你想深度研究的问题...
research-form-scope = 研究范围（可选）
research-form-scope-placeholder = 指定时间范围、方法论、特定领域等限制条件...
research-form-collection = 文献集（可选）
research-form-collection-all = 全部文献库
research-form-topic-name = 主题名称
research-form-topic-name-placeholder = 例如：RNA m6A 甲基化在癌症中的作用
research-form-keywords = 关键词
research-form-keywords-placeholder = 输入关键词后按回车
research-form-field = 学科 / 领域
research-form-field-placeholder = 例如：分子生物学、自然语言处理、材料科学
research-form-start = 开始研究
research-form-starting = 正在启动...
research-form-hint = Ctrl+Enter 快速提交
research-report-date = 完成于 { $date }
research-report-confidence = 置信度 { $confidence }%
research-report-export = 导出 Markdown
research-report-copy = 复制
research-report-empty = 暂无报告内容
research-report-summary-fallback = 以下为摘要，完整报告待生成。
research-export-success = 报告已导出
research-export-empty = 无可导出内容
research-export-failed = 导出失败
research-start-failed = 启动研究失败
research-start-no-model = 尚未配置 AI 模型，请先在设置中配置模型。
research-cancel-failed = 取消研究失败
research-resume-failed = 恢复研究失败
research-delete-failed = 删除研究失败
research-retry-failed = 重试研究失败
research-failed = 研究失败
research-pipeline-failed = 研究流程失败
research-load-failed = 加载研究任务失败
research-bibliography-empty = 暂无参考文献
research-report-tab-report = 报告
research-report-tab-bibliography = 参考文献
research-delete-confirm = 确认删除
research-delete-cancel = 取消
research-delete-running-confirm = 该任务仍在运行，删除将中止研究流程。确定继续？
research-delete-success = 研究已删除
research-open-collection = 打开文献集
research-delete-session = 删除研究
research-retry = 重新开始
research-close-hint = 关闭窗口将暂停调研，下次打开可从断点继续
research-detail-toggle = 任务详情

research-warnings-title = { $count } 个警告

# ── 结构化警告渲染（WarningsPanel 解析机器模板后映射的文案） ──
research-warning-crosssoul-critical = 同行评审：{ $count } 项严重问题
research-warning-crosssoul-major = 同行评审：{ $count } 项主要问题
research-warning-crosssoul-minor = 同行评审：{ $count } 项次要问题
research-warning-crosssoul-reject = 同行评审建议拒稿——存在根本性问题
research-warning-sev-critical = 严重
research-warning-sev-major = 主要
research-warning-sev-minor = 次要
research-warning-type-logical_gap = 逻辑缺口
research-warning-type-evidence_weak = 证据薄弱
research-warning-type-claim_unsupported = 论断无支撑
research-warning-type-confirmation_bias = 确认偏误
research-warning-type-structural_issue = 结构问题
research-warning-type-citation_problem = 引用问题
research-warning-retracted = 已移除 { $count } 处对撤稿论文的引用
research-warning-coverage = 引用仅覆盖 { $covered }/{ $total } 个维度（{ $ratio }%，阈值 { $threshold }%）——部分章节可能忽略了问题的主要方面
research-warning-epistemic = { $count } 条论断的不确定性偏高：
research-warning-epistemic-claim = { $claimId } — 不确定性 { $score }%（{ $signals } 个信号）
research-warning-revision-title-revise = 同行评审修订指引（评估：需修订）
research-warning-revision-title-reject = 同行评审要求重写（评估：拒稿）
research-warning-revision-summary = 需修订：严重 { $critical } 项、主要 { $major } 项、次要 { $minor } 项
research-warning-revision-action = 动作：{ $action } — { $detail }
research-warning-revision-action-plain = 动作：{ $action }
research-warning-action-strengthen = 强化论证
research-warning-action-add_evidence = 补充支撑证据
research-warning-action-restructure = 调整结构
research-warning-action-clarify = 澄清表述
research-warning-action-remove_claim = 移除无支撑论断
research-warning-action-general = 一般性修订

# Whitebox L2-2: Alternative Path Banner (ActiveResearchView)
research-alt-path-title = 路径被用户更改：选择 { $chosen } 项，排除 { $rejected } 项
research-alt-path-chosen = 已选工具（{ $count }）
research-alt-path-rejected = 已排除工具（{ $count }）
research-time-travel = 时间旅行
research-time-travel-title = 会话检查点
research-time-travel-empty = 暂无检查点记录。
research-time-travel-phase = 阶段 { $phase } · 子任务 { $sub }
research-time-travel-time = { $time }
research-time-travel-outputs = 输出：{ $outputs }
research-confidence-high = 高
research-confidence-medium = 中
research-confidence-low = 低
research-evidence-item-id = itemId: { $id }
research-evidence-item-full = itemId: { $id } — { $title }

# Evidence Map 标签页 (CompletedResearchView + EvidenceMapTab)
research-report-tab-evidence-map = 证据图
research-report-tab-hypothesis = 假设
research-report-tab-anatomy = 解剖
research-report-tab-arguments = 论点（{ $count }）
research-anatomy-empty-title = 暂无解剖数据
research-anatomy-empty-desc = 本报告未提取 Toulmin 论点与不确定性信号。
research-anatomy-args-label = 已提取 Toulmin 论点
research-anatomy-uncertainty-label = 检测到的不确定性信号
research-anatomy-issues = 提取问题
research-anatomy-hint = 通过“论点”标签页或 brain-get-argument-chain 工具（带 claim ID）查看完整的 Toulmin 结构（datum、warrant、backing、qualifier、rebuttal）与不确定性分析。
research-arguments-empty-title = 未提取到论点
research-arguments-empty-desc = 本报告的来源中未找到 Toulmin 论点。
research-arguments-summary = 本报告来源中提取到 { $count } 条 Toulmin 论点。
research-arguments-structure = 每条论点含六元组结构：claim（主张）、datum（证据）、warrant（逻辑桥梁）、backing（根基）、qualifier（强度修饰）、rebuttal（例外）。论点按类型（演绎/归纳/溯因/类比）与模态（definitive/probable/possible/speculative）分类。
research-arguments-action = 让 AI 智能体展示某主张的论点，或使用 brain-get-arguments 工具按主张或条目 ID 查询。
research-hypothesis-empty = 本研究未记录假设树。
research-hypothesis-summary = 探索了 { $total } 个假设（{ $forks } 个分叉）：{ $active } 个活跃，{ $completed } 个完成，{ $abandoned } 个放弃。
research-hypothesis-status-active = 活跃
research-hypothesis-status-completed = 完成
research-hypothesis-status-abandoned = 放弃
research-hypothesis-evidence = { $count } 条证据链接
research-evidence-map-empty = 本次研究未收集到任何证据条目。
research-evidence-map-stat-entries = 证据条目
research-evidence-map-stat-linked = 已关联条目
research-evidence-map-warnings-title = 警告
research-evidence-map-coverage-title = 维度覆盖
research-evidence-map-coverage-ratio = 覆盖 { $covered }/{ $total } 个维度（{ $pct }%）
research-evidence-map-coverage-below-threshold = · 低于 { $pct }% 阈值

# 语义进度方向提示 (ActiveResearchView)
research-direction-on_track = 在轨
research-direction-exploring = 探索中
research-direction-narrowing = 收敛中
research-direction-stuck = 受阻
research-direction-pivoting = 调整方向
research-metric-dimensions = 维度
research-metric-learnings = 发现

research-add-to-following = 添加到跟踪
research-add-to-following-pending = 添加中...
research-add-to-following-success = 已添加
research-add-to-following-failed = 添加到关注失败
research-following-open-hint = 在领域跟踪中查看
research-merge-into-domain = 合并到 { $name }
research-merge-into-domain-pending = 合并中...
research-merge-into-domain-success = 已合并
# ── Research Dashboard Tooltips ──
research-dash-notification-close = 关闭通知

# ── Brain Dashboard Tooltips ──

# ── Discovery Dashboard Tooltips ──
# ── Entity Tracking ──
entity-check-updates = 检查更新
entity-new-papers = 发现 { $count } 篇新论文
entity-no-new-papers = 无新论文
entity-check-error = 检查更新失败

# ── Toolbar Tooltips ──
toolbar-agent-trigger-desc = AI Agent 选择器 — { $name }

# ── Brain Dashboard UI ──
brain-nav-concepts = 概念浏览
brain-nav-insights = 洞察分析
brain-stats-concepts = 概念
brain-stats-relations = 关系
brain-stats-domains = 领域
brain-stat-total = 总概念
brain-stat-recent-new = 最近新增 { $count } 个
brain-stat-relations = 知识关系
brain-stat-domains-count = 连接 { $count } 个领域
brain-stat-processed = 已处理文献
brain-stat-total-items = 共 { $count } 篇
brain-stat-abstract = 高抽象知识
brain-progress-label = 知识层级分布
brain-recent-extractions = 最近提取
brain-no-extractions = 暂无知识提取记录
brain-browse-all = 浏览所有概念
brain-coverage-title = 知识覆盖热力图
brain-coverage-summary = { $domains } 个领域 · { $concepts } 个概念
brain-coverage-unified-summary = { $concepts } 个概念 · { $entities } 个实体
brain-coverage-total = 合计
brain-coverage-discovery-title = 领域实体
brain-coverage-discovery-legend = 每个研究领域的实体覆盖（按类型）。空白格 = 尚未追踪实体。
brain-coverage-citation-title = 引用网络
brain-coverage-citation-cites = { $count } 条引用
brain-coverage-citation-cited-by = { $count } 条被引
brain-coverage-citation-similar = { $count } 条相似
brain-coverage-citation-legend = 采样的 { $sampled } 篇中 { $items } 篇有引用关系。数字低 = 运行引用追踪以构建网络。
brain-coverage-legend = 颜色越深表示概念越多。空白格标记知识边界——你尚未探索的区域。
brain-coverage-empty = 尚未提取概念。对文献运行 brain-extract-concepts 以构建知识库。
brain-coverage-load-failed = 加载覆盖数据失败。
brain-all-domains = 全部领域
brain-no-concepts = 暂无概念
brain-no-concepts-desc = 在对话中使用"提取论文知识"或让 Agent 自动学习来积累学术概念
brain-no-concepts-filtered = 没有符合筛选的概念
brain-no-concepts-filtered-desc = 当前筛选条件下没有匹配的概念，试试调整或清除筛选。
brain-confidence = 置信度
brain-unhide = 取消隐藏
brain-show-hidden = 显示已隐藏
brain-hidden-label = 已隐藏
brain-network-title = 知识图谱
brain-network-desc = 可视化概念之间的关系网络
brain-seed-label = 选择种子概念（留空则使用 Top 5）：
brain-seed-selected = 已选 { $count } 个
brain-seed-search-empty = 未找到匹配的概念
brain-generate-graph = 生成图谱
brain-network-empty-title = 选择概念并生成图谱
brain-network-empty-desc = 图谱将展示概念之间的关系、延伸和依赖
brain-network-error = 图谱生成失败，请检查网络连接后重试
brain-content-title = 内容管理
brain-content-desc = 管理和导出你的学术知识库
brain-select-all = 全选
brain-delete-selected = 删除选中 ({ $count })
brain-export = 导出 { $count ->
   [0]     (全部)
  *[other] ({ $count })
}
brain-total-count = 共 { $count } 条
brain-col-concept = 概念名称
brain-col-domain = 领域
brain-col-level = 层级
brain-col-type = 类型
brain-prev-page = 上一页
brain-next-page = 下一页
brain-digest-title = 学术摘要
brain-digest-desc = 生成你学术知识库的综述报告
brain-digest-opt-weekly = 周报
brain-digest-opt-domain = 领域总览
brain-digest-opt-map = 概念地图
brain-generate-digest = 生成摘要
brain-digest-empty-title = 还没有生成过摘要
brain-digest-no-response = 服务器无响应
brain-digest-unknown-error = 未知错误
brain-anatomy-chain-failed = 不确定性信号加载失败
brain-digest-empty-desc = 在上方选择领域与时间范围后，点击「生成摘要」
brain-digest-weekly-title = 学术知识周报
brain-digest-summary = 共 { $total } 个概念，本次展示 { $shown } 个。
brain-digest-overview-title = 学术知识总览
brain-insights-load-failed = 加载概念失败，请重试
brain-stats-load-failed = 加载 Brain 统计失败，请尝试刷新
brain-insights-opt-network = 知识图谱
brain-insights-opt-weekly = 周报
brain-insights-opt-domain = 领域报告
brain-view-card = 卡片
brain-view-table = 表格
brain-selected-count = 已选择 { $count } 项
brain-remove-selected = 移除选中
brain-remove-selected-confirm = 移除选中的 { $count } 个概念？此操作无法撤销。

# Extraction Panel
brain-extraction-title = 提取控制
brain-extraction-processed-ratio = 已处理 { $processed }/{ $total }
brain-extraction-start = 开始提取
brain-extraction-mode-all = 全部文献库
brain-extraction-mode-collection = 选择文献集
brain-extraction-mode-unprocessed = 仅未处理
brain-extraction-progress = 提取进度
brain-extraction-complete = 提取完成
brain-extraction-no-items = 没有可选的文献集
brain-extraction-running = 正在提取...
brain-extraction-cancel = 取消提取
brain-extraction-processed-count = 篇已处理
brain-extraction-unprocessed-count = 未处理
brain-extraction-failed-count = 篇失败
brain-extraction-new-concepts = 个新概念
brain-extraction-not-enabled = 学术脑未启用。请先在 Zotero 设置 → Leadero → 学术脑中启用。
brain-extraction-already-running = 提取正在进行中，请等待完成或先取消。
brain-extraction-queue-busy = 自动学习正在处理中，请稍后再试。
brain-extraction-no-agent-model = 未配置 Agent 模型。请先在 Zotero 设置 → Leadero → AI 模型中为"Agent"功能选择一个模型。
brain-extraction-error = 启动提取失败：{ $message }
brain-extraction-cancel-failed = 停止提取失败，请重试

# Brain extraction fail reasons (user-facing)
brain-fail-item-not-found = 条目不存在
brain-fail-not-paper = 非文献条目（{ $type }），已跳过
brain-fail-type-attachment = 附件
brain-fail-type-unknown = 未知类型
brain-fail-excluded = 被文献集/标签过滤规则排除
brain-fail-unknown-source = 未知的来源类型: { $type }
brain-fail-no-concepts = 未提取到概念
brain-fail-exception = 处理异常: { $error }

# Brain diagnostic translations
brain-diag-prefix = 内容不足: { $reasons }
brain-diag-separator = 、
brain-diag-no-pdf = 无PDF附件
brain-diag-metadata-fail = 元数据获取失败
brain-diag-pdf-fail = PDF读取失败
brain-diag-annotations-fail = 批注读取失败
brain-diag-notes-fail = 笔记读取失败
brain-diag-attachments-fail = 附件读取失败
brain-diag-no-agent = 未配置Agent模型
brain-diag-ai-empty = AI返回空结果
brain-diag-ai-failed = AI调用失败
brain-diag-ai-no-parse = AI返回结果无法解析
brain-diag-no-content = 无可用内容

# Brain Insights browser
brain-insights-opt-browser = 概念浏览
brain-filter-time-7d = 近7天
brain-filter-time-30d = 近30天
brain-filter-all = 全部条目
brain-filter-item = 按条目筛选
brain-filter-collection = 按集合筛选
brain-group-by-level = 按层级
brain-group-by-domain = 按领域

# Brain concept detail
brain-detail-title = 概念详情
brain-detail-keywords = 关键词
brain-detail-relations = 关联概念
brain-open-concept-detail = 查看概念详情：{$name}
brain-detail-created = 创建时间
brain-detail-no-relations = 暂无关联概念

# Discovery entity types
discovery-type-researcher = 研究者
discovery-type-journal = 期刊
discovery-type-technology = 技术
discovery-type-lab = 实验室
discovery-type-institution = 机构
discovery-type-company = 公司
discovery-type-conference = 会议
discovery-type-funding_agency = 资助机构
discovery-type-dataset = 数据集
discovery-type-opensource_project = 开源项目
discovery-type-key_paper = 关键论文
discovery-type-patent = 专利
discovery-type-standard = 标准
discovery-type-regulation = 法规
discovery-type-grant = 资助项目

# Discovery entity extra fields
discovery-field-affiliation = 所属机构
discovery-field-h-index = h 指数
discovery-field-publisher = 出版商
discovery-field-impact-factor = 影响因子
discovery-field-category = 类别
discovery-field-parent-institution = 上级机构
discovery-field-principal-investigator = 主要研究者
discovery-field-country = 国家
discovery-field-industry = 行业
discovery-field-location = 地点
discovery-field-ccf-level = CCF 等级
discovery-field-size = 规模
discovery-field-format = 格式
discovery-field-language = 语言
discovery-field-repository-url = 仓库地址
discovery-field-year = 年份
discovery-field-citations = 引用次数
# New fields for 15-dimension expansion
discovery-field-patent-number = 专利号
discovery-field-jurisdiction = 管辖区域
discovery-field-assignee = 专利权人
discovery-field-organization = 发布组织
discovery-field-version = 版本
discovery-field-status = 状态
discovery-field-regulatory-body = 监管机构
discovery-field-effective-date = 生效日期
discovery-field-deadline = 截止日期
discovery-field-amount = 资助金额
discovery-field-program-code = 项目编号

# Discovery entity tracking fields
# Discovery activity types
# Discovery relation types
discovery-relation-works_at = 就职于
discovery-relation-publishes_in = 发表于
discovery-relation-uses_technology = 使用
discovery-relation-competes_with = 竞争
discovery-relation-collaborates_with = 合作
discovery-relation-funded_by = 资助方
discovery-relation-developed_by = 开发者
discovery-relation-presented_at = 发表在
discovery-relation-affiliated_with = 隶属于

research-copy-success = 已复制到剪贴板
research-copy-failed = 复制到剪贴板失败
reading-sessions-one = 次阅读
reading-sessions-other = 次阅读
usage-tokens-label = { $count } 个 token
usage-calls-label = { $count } 次调用
paper-graph-citations = { $count } 次引用
brain-domain-general = 通用
brain-dash-title = 学术脑

# 阅读时间统计
usage-tab-stats = 统计
usage-activity-calendar-title = 活动日历
usage-activity-calendar-note = 近 12 个月 · 不受时间筛选影响
usage-heatmap-year = 年
usage-heatmap-month = 月
usage-heatmap-month-note = 本月
usage-section-tokens = 模型用量
usage-section-reading = 阅读活跃
usage-tab-profile = 用户模型
usage-tab-reading = 阅读时间
reading-desc = 追踪你的阅读时长和阅读习惯

reading-total-time = 总阅读时间
reading-total-sessions = 阅读次数
reading-streak = 连续阅读
reading-by-item = 按文献
reading-by-collection = 按文集
reading-minutes = 分钟
reading-no-data = 暂无阅读数据
reading-no-data-desc = 在 Zotero PDF 阅读器中阅读文献后，阅读时间将显示在此处。
reading-load-error = 加载阅读数据失败
reading-time-hours = { $hours }小时{ $minutes }分钟
reading-time-minutes-only = { $count }分钟
reading-empty-tab = 该视图暂无数据

leadero-brain-window =
    .title = Leadero 学术脑

leadero-cross-domain-window =
    .title = Leadero 跨领域发现

leadero-research-window =
    .title = Leadero 深度研究
leadero-discovery-window =
    .title = Leadero 领域跟踪
leadero-semantic-search-window =
    .title = Leadero 语义搜索
leadero-usage-window =
    .title = Leadero 用量统计
leadero-pipeline-window =
    .title = Leadero 方法库
leadero-chat-window =
    .title = Leadero 对话

# Window initialization failure (shown when iframe fails to init within 10s)
window-init-failed = { $name } 初始化失败。
window-init-failed-retry = 请尝试关闭并重新打开窗口。

# Embedding Progress
embedding-progress-init = 正在准备嵌入...
embedding-progress-done = 嵌入完成：共 { $count } 篇，耗时 { $elapsed }s
embedding-progress-eta = 预估剩余 { $eta }s

# Embedding fallback notifications
# Multi-agent tasks
multi-agent-task-list-title = 活动任务
multi-agent-task-list-empty = 暂无活动任务
multi-agent-task-status-pending = 等待中
multi-agent-task-status-running = 执行中
multi-agent-task-status-failed = 已失败
multi-agent-task-progress-iteration = 第 { $current } 轮迭代
multi-agent-task-progress-tools = { $count } 次工具调用
multi-agent-task-progress-tokens = { $count } tokens
multi-agent-task-queued = 排队中
multi-agent-busy-in-session = Agent 正在该会话中执行任务，请等待当前任务完成。
multi-agent-task-cancel = 取消任务
multi-agent-task-cancel-confirm = 确认取消？
multi-agent-task-cancel-yes = 是
multi-agent-task-cancel-no = 否

tracker-state-n-unread = { $count } 条未读变化
tracker-shortcut-select-one = 请选择一个条目进行追踪
tracker-shortcut-select-one-untrack = 请选择一个条目取消追踪
tracker-shortcut-select-one-check = 请选择一个条目进行检查
tracker-shortcut-enabled = 已启用追踪（每日）
tracker-shortcut-failed = 追踪失败
tracker-shortcut-removed = 已取消追踪
tracker-shortcut-remove-failed = 取消追踪失败
tracker-shortcut-checking = 正在检查变化...
tracker-shortcut-change-detected = 检测到变化
tracker-shortcut-no-changes = 未检测到变化
tracker-shortcut-stop-prompt = 停止追踪此条目的变化？
tracker-shortcut-title = 条目追踪器
quickaction-retraction-title = 撤稿检查
quickaction-retraction-checking = 正在检查 { $count } 个条目...
quickaction-retraction-summary = 已检查：{ $total } | 已撤稿：{ $retracted } | 正常：{ $clean }
quickaction-retraction-section = 已撤稿
quickaction-retraction-all-clean = 所有检查的条目均正常。
export-note-title = 导出笔记
export-note-saved = 已保存为 { $path }
export-note-cancelled = 已取消
export-notes-title = 导出笔记
export-notes-truncated = （已截断 — 使用 AI 导出完整内容）
export-bibtex-title = BibTeX 导出
export-bibtex-items = （{ $count } 个条目）
export-bibtex-truncated = ...（已截断）
export-failed = 失败 — { $error }

# ============================================================
# Literature Search Window
# ============================================================

leadero-literature-search-window =
    .title = 文献搜索

# Tools menu

# Search
lit-initial-hint = 输入关键词搜索学术文献，结果可直接导入 Zotero
lit-no-results = 未找到匹配结果，请尝试调整关键词或筛选条件
lit-results-count = 结果 ({ $count })
lit-select-all = 全选
lit-clear-selection = 清除选择
lit-import-selected = 导入选中 ({ $count })
lit-imported-count = 已导入 { $count } 篇
lit-imported-to-zotero = 已导入 { $count } 篇文献到 Zotero。
lit-import-failed-count = { $count } 个条目导入失败。

# Advanced filters
lit-year-range = 年份范围
lit-filter-sources = 数据源
lit-sort = 排序
lit-sort-relevance = 相关度
lit-sort-published = 最新发表
lit-sort-cited = 引用最多
lit-max-results = 结果数
lit-filter-author = 作者
lit-filter-author-placeholder = 按作者筛选（可选）
lit-filter-journal = 期刊
lit-filter-journal-placeholder = 按期刊筛选（可选）

# Literature filter dialog（Hub 搜索页筛选弹窗：全部过滤与选择器的唯一面）
hub-search-filter-trigger = 筛选
hub-lit-filter-title = 文献筛选
hub-lit-filter-effect-hint = 条件在下次搜索时生效
hub-lit-filter-active-count = 已启用 { $count } 项筛选
hub-lit-filter-zone-sources = 来源与引擎
hub-lit-filter-include-library = 包含库内语义检索
hub-lit-filter-sources-hint = 全不选 = 检索全部外部源
hub-lit-filter-zone-query = 查询条件
hub-lit-filter-sort-ext = 排序（外部源取回序）
hub-lit-filter-zone-library = 库内全文范围
hub-lit-build-summary = 上次构建结果

# Sources
lit-source-openalex = OpenAlex
lit-source-semantic-scholar = Semantic Scholar
lit-source-crossref = CrossRef
lit-source-arxiv = arXiv
lit-source-biorxiv = bioRxiv
lit-source-core = CORE
lit-source-europe-pmc = Europe PMC
lit-source-pubmed = PubMed

# Result card
lit-citations = 引用 { $count }
lit-tag-pdf = PDF
lit-tag-oa = OA
lit-quartile-cass-1 = 一区
lit-quartile-cass-2 = 二区
lit-quartile-cass-3 = 三区
lit-quartile-cass-4 = 四区
lit-top = 顶
lit-warning = 预警
lit-if-label = IF

# Import
lit-import-btn = 导入
lit-importing = 导入中...
lit-imported = 已导入
lit-import-success = 已导入: { $title }
lit-import-no-doi = 该条目缺少 DOI，无法导入
# Batch import
lit-batch-import-confirm = 确定导入选中的 { $count } 篇文献到 Zotero？
lit-batch-import-done = 批量导入完成: { $count }/{ $total } 篇成功
lit-batch-import-error = 批量导入出错: { $error }

# Abstract + translate
lit-abstract-label = 摘要
lit-translate-btn = 翻译
lit-translating = 翻译中...
lit-translate-error = 翻译失败
lit-translate-truncated = 摘要过长，已截断翻译


# ============================================================
# Datasource manager tool labels (Plan 3 Task 12)
# ============================================================

# --- Query tools (read-only) ---
tool-jcr-query-name = 查询 JCR
tool-jcr-query-desc = 通过 ISSN、期刊名查询 JCR 影响因子，或按年份列出记录。只读。
tool-cass-query-name = 查询 CASS
tool-cass-query-desc = 通过 ISSN、期刊名或年份查询中科院分区。只读。
tool-bealls-query-name = 查询 Bealls 列表
tool-bealls-query-desc = 检查期刊/出版社/指标是否在 Bealls 掠夺性名单中。只读。
tool-warning-query-name = 查询预警名单
tool-warning-query-desc = 按期刊名查询国际期刊预警名单。只读。

# --- JCR write tools ---
tool-jcr-insert-name = JCR 插入
tool-jcr-insert-desc = 插入 JCR 影响因子记录。
tool-jcr-update-name = JCR 更新
tool-jcr-update-desc = 按键更新 JCR 记录。
tool-jcr-delete-name = JCR 删除
tool-jcr-delete-desc = 按键删除 JCR 记录。
tool-jcr-clear-name = JCR 清空
tool-jcr-clear-desc = 清空 JCR 数据行（结构化 filters 可选）。
tool-jcr-export-name = JCR 导出
tool-jcr-export-desc = 将 JCR 数据导出为 JSON/CSV。
tool-jcr-import-rows-name = JCR 批量导入
tool-jcr-import-rows-desc = 批量插入（需要 planToken 或 rows）。
tool-jcr-dry-run-name = JCR 预演
tool-jcr-dry-run-desc = 对数据行分类并返回 planToken，不实际写入。

# --- CASS write tools ---
tool-cass-insert-name = CASS 插入
tool-cass-insert-desc = 插入 CASS 分区记录。
tool-cass-update-name = CASS 更新
tool-cass-update-desc = 按键更新 CASS 记录。
tool-cass-delete-name = CASS 删除
tool-cass-delete-desc = 按键删除 CASS 记录。
tool-cass-clear-name = CASS 清空
tool-cass-clear-desc = 清空 CASS 数据行（结构化 filters 可选）。
tool-cass-export-name = CASS 导出
tool-cass-export-desc = 将 CASS 数据导出为 JSON/CSV。
tool-cass-import-rows-name = CASS 批量导入
tool-cass-import-rows-desc = 批量插入（需要 planToken 或 rows）。
tool-cass-dry-run-name = CASS 预演
tool-cass-dry-run-desc = 对数据行分类并返回 planToken，不实际写入。

# --- Warning list write tools ---
tool-warning-insert-name = 预警名单插入
tool-warning-insert-desc = 插入预警名单记录。
tool-warning-update-name = 预警名单更新
tool-warning-update-desc = 按键更新预警名单记录。
tool-warning-delete-name = 预警名单删除
tool-warning-delete-desc = 按键删除预警名单记录。
tool-warning-clear-name = 预警名单清空
tool-warning-clear-desc = 清空预警名单数据行（结构化 filters 可选）。
tool-warning-export-name = 预警名单导出
tool-warning-export-desc = 将预警名单数据导出为 JSON/CSV。
tool-warning-import-rows-name = 预警名单批量导入
tool-warning-import-rows-desc = 批量插入（需要 planToken 或 rows）。
tool-warning-dry-run-name = 预警名单预演
tool-warning-dry-run-desc = 对数据行分类并返回 planToken，不实际写入。

# --- Bealls write tools ---
tool-bealls-journals-insert-name = Bealls 期刊插入
tool-bealls-journals-insert-desc = 插入掠夺性期刊记录。
tool-bealls-journals-update-name = Bealls 期刊更新
tool-bealls-journals-update-desc = 按键更新掠夺性期刊记录。
tool-bealls-journals-delete-name = Bealls 期刊删除
tool-bealls-journals-delete-desc = 按键删除掠夺性期刊记录。
tool-bealls-journals-clear-name = Bealls 期刊清空
tool-bealls-journals-clear-desc = 清空掠夺性期刊数据行（结构化 filters 可选）。
tool-bealls-publishers-insert-name = Bealls 出版社插入
tool-bealls-publishers-insert-desc = 插入掠夺性出版社记录。
tool-bealls-publishers-update-name = Bealls 出版社更新
tool-bealls-publishers-update-desc = 按键更新掠夺性出版社记录。
tool-bealls-publishers-delete-name = Bealls 出版社删除
tool-bealls-publishers-delete-desc = 按键删除掠夺性出版社记录。
tool-bealls-publishers-clear-name = Bealls 出版社清空
tool-bealls-publishers-clear-desc = 清空掠夺性出版社数据行（结构化 filters 可选）。
tool-bealls-metrics-insert-name = Bealls 指标插入
tool-bealls-metrics-insert-desc = 插入误导性指标记录。
tool-bealls-metrics-update-name = Bealls 指标更新
tool-bealls-metrics-update-desc = 按键更新误导性指标记录。
tool-bealls-metrics-delete-name = Bealls 指标删除
tool-bealls-metrics-delete-desc = 按键删除误导性指标记录。
tool-bealls-metrics-clear-name = Bealls 指标清空
tool-bealls-metrics-clear-desc = 清空误导性指标数据行（结构化 filters 可选）。
tool-bealls-clear-all-name = Bealls 全部清空
tool-bealls-clear-all-desc = 清空所有三张 Bealls 表（危险操作）。
tool-bealls-export-name = Bealls 导出
tool-bealls-export-desc = 导出 Bealls 数据（单表或全部）。
tool-bealls-dry-run-name = Bealls 预演
tool-bealls-dry-run-desc = 对指定 Bealls 表的数据行分类并返回 planToken。
tool-bealls-import-rows-name = Bealls 批量导入
tool-bealls-import-rows-desc = 向 Bealls 表批量插入（需要 planToken 或 rows）。

# --- Audit / restore tools ---
tool-list-audit-log-name = 查询审计日志
tool-list-audit-log-desc = 查询审计日志条目，可按表名/操作类型过滤。
tool-restore-snapshot-name = 恢复快照
tool-restore-snapshot-desc = 按 snapshotId 从历史审计快照恢复数据行。

brain-nav-lens = 领域透视
brain-nav-gaps = 研究空白
brain-gaps-count = { $n } 个研究空白
brain-gaps-load-failed = 分析研究空白失败
brain-gaps-empty-title = 未检测到显著空白
brain-gaps-empty-desc = 你的知识库覆盖状况良好。添加更多论文后，重新运行此分析以发现新的盲区。
brain-gaps-disabled-title = Brain 未启用
brain-gaps-disabled-desc = 在设置中启用 Brain，以分析知识库中的研究空白。
brain-gap-type-unprocessed = 未处理
brain-gap-type-sparse = 关系稀疏
brain-gap-type-missing = 概念缺失
brain-gap-type-confidence = 置信度低
brain-gap-type-other = 空白
brain-gap-sources = 来源论文
brain-gap-open-source = 在 Zotero 中定位
brain-gaps-stat-knowledge = { $n } 个概念
brain-gaps-stat-relations = { $n } 条关系
brain-gaps-stat-processed = 已处理 { $processed } / { $total } 篇论文
brain-nav-anatomy = 论文解剖
brain-anatomy-search-placeholder = 搜索论文...
brain-anatomy-view = 查看
brain-anatomy-loading = 正在加载解剖数据...
brain-anatomy-load-failed = 加载论文解剖数据失败
brain-anatomy-no-data = 此论文尚未提取解剖数据。
brain-anatomy-empty = 暂无已处理论文
brain-anatomy-desc = 先在总览页运行一次提取——论文处理完成后，此处会逐篇展示其解剖结构。
brain-sort-title = 标题
brain-sort-date = 日期
brain-sort-author = 作者
brain-anatomy-pmr = 论文结构 (PMR)
brain-anatomy-problem = 研究问题
brain-anatomy-method = 方法
brain-anatomy-result = 结果
brain-anatomy-limitation = 局限性
brain-anatomy-metrics = 指标
brain-anatomy-reproducibility = 可复现性
brain-anatomy-code = 代码
brain-anatomy-data = 数据
brain-anatomy-preregistered = 已预注册
brain-anatomy-metric-name = 指标
brain-anatomy-metric-value = 数值
brain-anatomy-metric-ci = 置信区间
brain-anatomy-metric-significance = 显著性
brain-anatomy-arguments = Toulmin 论证
brain-anatomy-uncertainty = 不确定性信号
brain-anatomy-no-arguments = 未提取到 Toulmin 论证。
brain-anatomy-no-uncertainty = 此主张无不确定性信号。
brain-anatomy-datum = 证据 (Datum)
brain-anatomy-warrant = 担保 (Warrant)
brain-anatomy-backing = 支撑 (Backing)
brain-anatomy-qualifier = 限定 (Qualifier)
brain-anatomy-rebuttal = 反驳 (Rebuttal)
brain-anatomy-section = 章节
lens-tab-title = 领域透视
lens-inquiry-question = 研究问题
lens-inquiry-create = 新建透视
lens-inquiry-create-failed = 创建透视失败
lens-inquiry-scope = 数据源
lens-inquiry-status-pending = 待处理
lens-inquiry-status-running = 进行中
lens-inquiry-status-done = 已完成
lens-inquiry-status-failed = 失败
lens-inquiry-status-stale = 数据已更新 — 建议重新计算
lens-tab-consensus = 共识
lens-tab-contradictions = 矛盾
lens-tab-open = 开放问题
lens-tab-cross = 跨领域
lens-empty-no-inquiry = 选择或新建一个透视开始
lens-coming-soon = 该功能正在开发中，即将推出。
lens-contradiction-direct = 直接冲突
lens-contradiction-medium = 弱冲突
lens-contradiction-cross-domain = 跨领域冲突
lens-contradiction-sources = 来源
lens-contradiction-open-source = 在文献库中打开
lens-contradiction-resolved = 已解决
lens-action-recompute = 重新计算
lens-action-export-note = 导出为笔记
lens-action-delete = 删除透视
lens-source-pasted = 粘贴文本
lens-source-imported = 导入文件
lens-source-add = 添加外部数据源


lens-error-load-failed = 加载失败
lens-empty-no-contradictions = 当前透视暂无矛盾。
lens-contradiction-latent = 潜在冲突

# CrossDomain Pane
cd-title = 跨领域发现
cd-session-delete-confirm = 确定要删除这个会话吗？
# ProblemInputView
cd-problem-title = 描述你的技术问题
Requires real-time processing
Data size under 100MB
Accuracy over speed
# AnalysisReportView
# DiscussionView
cd-discussion-title = 讨论
# Progress
leadero-hub-window =
    .title = Leadero 工作台
hub-tab-home = 主页
hub-home-empty-title = 你的文献库还是空的
hub-home-empty-desc = 先往 Zotero 导入一些文献，稍后回来即可在此查看你的知识图谱、概念和研究洞察。
hub-home-discussion-title = 讨论室
hub-home-discussion-cta = 围绕论文或主题召集多角色辩论
hub-home-assistants = 写作与分析
hub-assistant-synthesis = 综合联系
hub-assistant-synthesis-desc = 发现跨论文的关系与主题模式
hub-assistant-synthesis-prompt = 帮我发现文献库中各论文之间的联系与共同主题。
hub-assistant-rebuttal = 审稿回应
hub-assistant-rebuttal-desc = 找文献支撑或反驳审稿意见
hub-assistant-rebuttal-prompt = 审稿人对我的方法提出了疑问，帮我找文献来支撑或回应这些意见。
hub-assistant-writing = 写作教练
hub-assistant-writing-desc = 基于你的发现起草 Introduction / Related Work
hub-assistant-writing-prompt = 帮我基于文献库中的研究起草 Introduction 或 Related Work 部分。
hub-assistant-launch-failed = 打开助手失败
hub-home-stats-title = 文献库概览
hub-home-stats-desc = 文献、概念与运行状态
hub-home-week-plus = 本周 +{ $count }
hub-home-stat-runs-sub = 深度调研自动执行
hub-home-stat-domains-stale = { $count } 个域待更新
hub-home-stat-domains-fresh = 全部最新
hub-home-activity = 最近动态
hub-home-activity-empty = 暂无动态——运行研究或关注文献域后，这里会显示最新进展。
hub-home-stat-papers = 论文
hub-home-insight-new-concepts = 本周新概念
hub-home-stat-concepts = 概念
hub-home-stat-runs = 进行中的研究
hub-home-stat-domains = 关注的领域
hub-home-focus-title = 今日待办
hub-home-focus-stale = 需要重新挖掘的领域
hub-home-focus-runs = 正在进行的研究
hub-home-focus-concepts = 本周新增概念
hub-nav-mode-review = 概览
hub-nav-mode-discover = 知识
hub-nav-mode-work = 工作
hub-nav-settings = 设置
hub-topbar-search-placeholder = 在文献库中搜索…
hub-palette-aria-label = 命令面板
hub-palette-placeholder = 搜索或跳转至…
hub-palette-empty = 没有匹配的命令
hub-palette-navigate = 移动
hub-palette-select = 选择
hub-palette-hint = Leadero 命令面板
hub-brand-sub = 研究助手
hub-health-tooltip-error = 启动异常：{ $services }
hub-health-tooltip-warning = 部分启动异常：{ $services }
hub-tab-graph = 图谱
hub-tab-search = 搜索
hub-tab-research = 深度研究
hub-tab-following = 关注
hub-tab-workspace = 工作区
hub-tab-tokens = 设计令牌
hub-tab-gallery = 组件画廊
splitview-menu-compare = 分屏对照（不翻译）
splitview-menu-translate = 翻译并分屏
splitview-menu-cancel = 取消正在进行的翻译
dashboard-title = 可视化
dashboard-empty-hint = 当 AI 使用工具（检索、概念抽取、摘要）时，相关可视化会显示在这里。
dashboard-no-data = 没有可显示的数据。
dashboard-pin-tooltip = 固定仪表盘
dashboard-unpin-tooltip = 取消固定仪表盘
dashboard-hide-tooltip = 隐藏仪表盘
dashboard-expand-tooltip = 显示仪表盘
dashboard-open-in-library = 在文库中打开
dashboard-gap-coverage = { $knowledge } 个概念 · { $relations } 条关系 · { $processed }/{ $total } 篇已处理
dashboard-type-concept-graph = 概念网络
dashboard-type-search-results = 检索结果
dashboard-type-paper-card = 论文详情
dashboard-type-gap-list = 知识缺口
dashboard-type-html = HTML 内容
hub-following-domains = 领域
hub-following-toggle-on-done = 已开始关注此领域
hub-following-toggle-off-done = 已停止关注此领域
hub-following-empty = 尚未关注任何领域
hub-following-empty-desc = 在图谱节点上添加领域，或在已完成的研究结果中点"加入关注"
hub-following-empty-cta = 前往图谱
hub-following-last-mined = 上次挖掘
hub-following-never-mined = 从未挖掘
hub-following-run-ago = 上次运行 { $days }天前
hub-following-stale = 已超期
hub-following-health-ok = 健康
hub-following-entities = 个实体
hub-following-toggle-on = 开始关注
hub-following-toggle-off = 暂停关注
hub-following-toggle-error = 关注操作失败，请重试
hub-following-status-inactive = 未关注
hub-graph-info-related-nodes = 关联节点
hub-graph-info-recent-nodes = 最近节点
hub-graph-info-recent-nodes-hint = 按时间近度排序；范围跟随筛选弹窗的数据范围
hub-graph-info-no-related = 暂无关联节点
hub-graph-info-no-recent = 暂无节点
hub-graph-info-close = 关闭
hub-flow-more = 更多操作
hub-graph-detail-citation-count = 被引计数
hub-flow-remove-from-graph = 从图谱移除
hub-flow-remove-from-graph-done = 已从图谱移除
hub-tab-stats = 统计
hub-tab-brain = 学术脑
hub-tab-settings = 设置
hub-search-page-title = 搜索
hub-search-seg-literature = 文献
hub-search-seg-journal = 期刊
hub-search-placeholder = 输入研究问题、关键词或 DOI… 例：multi-agent literature review
hub-search-source-library = 库内
hub-search-engine-external = 外部
hub-search-engine-idle = 未检索
hub-search-engine-searching = 检索中
hub-search-engine-searching-elapsed = 检索中 · { $seconds } 秒
hub-search-engine-done = { $count } 条
hub-search-engine-error = 出错
hub-search-empty-index = 未建索引
hub-search-results-count = 共 { $count } 条（库内 { $library } · 外部 { $external }）
hub-search-searching-title = 正在检索 { $count } 个来源…
hub-search-view-back = 返回检索结果
hub-sidebar-task = 研究任务
hub-graph-scope-time = 时间范围
hub-graph-scope-time-7d = 7天
hub-graph-scope-time-30d = 30天
hub-graph-scope-time-90d = 90天
hub-graph-scope-time-1y = 1年
hub-graph-scope-time-all = 全部
hub-graph-scope-maxnodes = 节点上限
hub-graph-scope-itemtypes = 文献类型
hub-graph-scope-itemtype-journalArticle = 期刊论文
hub-graph-scope-itemtype-conferencePaper = 会议论文
hub-graph-scope-itemtype-preprint = 预印本
hub-graph-scope-itemtype-thesis = 学位论文
hub-graph-scope-collections = 集合
hub-graph-scope-tags = 标签
hub-graph-scope-seed-items = 种子条目
hub-graph-scope-seed-items-placeholder = 输入条目 ID，用逗号分隔
hub-graph-scope-depth = 展开深度
hub-graph-scope-relation-types = 关系类型
hub-graph-layer-concept = 概念层
hub-graph-layer-paper = 引用层
hub-graph-layer-cross = 跨域层
hub-graph-layer-relationship = 关联层
hub-graph-layer-bibliometric = 文献计量
hub-graph-detail-tag-count = 标签数
hub-graph-detail-author-count = 作者数
hub-graph-detail-burst = 突发
hub-graph-export-vosviewer = 导出到 VOSviewer
hub-graph-export-success = 已导出
hub-graph-export-needs-bibliometric = 请先开启文献计量层，再导出 VOSviewer 数据
hub-graph-layer-load-failed = { $layer } 图层加载失败
hub-graph-layer-keep-one = 至少保留一个激活图层
hub-graph-layers = 图谱图层
hub-graph-legend-title = 图例
graph-edge-extends = 扩展
graph-edge-uses = 使用
graph-edge-contradicts = 矛盾
graph-edge-prerequisite = 前置
graph-edge-alternative-to = 替代
graph-edge-related-to = 相关
graph-edge-cites = 引用
graph-edge-cited-by = 被引
graph-edge-similar = 相似
graph-edge-related = 相关
# cross layer edge types
graph-edge-works-at = 就职于
graph-edge-collaborates-with = 合作
graph-edge-affiliated-with = 隶属于
graph-edge-publishes-in = 发表于
graph-edge-presented-at = 发表于会议
graph-edge-funded-by = 受资助
graph-edge-uses-technology = 使用技术
graph-edge-developed-by = 开发于
graph-edge-competes-with = 竞争
# relationship layer edge types
graph-edge-relation = 关联
graph-edge-authored-by = 作者
graph-edge-has-tag = 标签
graph-edge-published-in = 发表于
graph-edge-published-by = 出版于
hub-graph-zoom-in = 放大
hub-graph-zoom-out = 缩小
hub-graph-zoom-reset = 重置缩放
hub-graph-loading = 加载中…
hub-graph-empty = 暂无图谱数据
hub-graph-empty-desc = 分析文献后，概念和引用关系将自动出现在图谱中
hub-graph-empty-cta = 前往知识库提取概念
hub-graph-detail-pending = 选中节点查看详情
hub-graph-detail-confidence = 置信度
hub-graph-filter-title = 过滤图谱
hub-graph-filter-group-scope = 数据范围
hub-graph-filter-group-filter = 显示过滤
hub-graph-filter-knowledge-type = 知识类型
hub-graph-filter-level = 层级
hub-graph-filter-entity-type = 实体类型
hub-graph-filter-publication-year = 出版年份
hub-graph-filter-year-from = 起始年份
hub-graph-filter-year-to = 结束年份
hub-graph-filter-year-5y = 近5年
hub-graph-filter-year-10y = 近10年
hub-graph-filter-year-all = 全部
hub-graph-filter-keyword = 关键词
hub-graph-filter-keyword-placeholder = 搜索标签...
hub-graph-filter-edge-type = 关系类型
hub-graph-filter-domains = 领域
hub-graph-filter-min-confidence = 最低置信度
hub-graph-filter-min-confidence-off = 不过滤
hub-graph-filter-read-status = 阅读状态
hub-graph-filter-read-status-unread = 未读
hub-graph-filter-read-status-reading = 在读
hub-graph-filter-read-status-read = 已读
hub-graph-filter-min-co-occurrence = 最小共现次数
hub-graph-filter-min-co-occurrence-off = 不过滤
hub-graph-filter-annotations = 标注
hub-graph-filter-annotations-only = 仅显示有标注的
hub-graph-filter-reset = 全部重置
hub-graph-filter-count = 显示 { $shown } / { $total } 个节点
hub-graph-filter-kt-method = 方法
hub-graph-filter-kt-theory = 理论
hub-graph-filter-kt-fact = 事实
hub-graph-filter-kt-metric = 指标
hub-graph-filter-kt-problem = 问题
hub-graph-filter-kt-tool = 工具
hub-graph-filter-level-l1 = L1 · 实例
hub-graph-filter-level-l2 = L2 · 概念
hub-graph-filter-level-l3 = L3 · 模式
hub-graph-filter-level-l4 = L4 · 范式
hub-graph-filter-level-l5 = L5 · 元范式
hub-flow-copy = 复制
hub-flow-related-papers = 相关论文
hub-flow-cross-entities = 跨域实体
hub-flow-open-in-research = 在研究中打开
hub-flow-add-tracking = 加入 Discovery
hub-flow-start-chat = 发起对话
hub-flow-start-chat-prompt = 我想探讨一下"{ $topic }"——它的核心思想和最新进展是什么？
hub-flow-add-tracking-done = 已加入 Discovery
hub-flow-failed = 操作失败
hub-research-method-research = 深度研究
hub-research-method-scan = 文献扫描
hub-research-method-cite = 引文追踪
hub-research-method-gap = Gap 分析
hub-research-method-research-desc = 多阶段深度调查，带语义进度
hub-research-method-scan-desc = 批量提取并关联论文
hub-research-method-cite-desc = 从种子文献追踪引文链
hub-research-method-gap-desc = 通过交叉分析识别研究空白
hub-research-method-upcoming = 即将上线
error-hub-render = Hub 渲染失败
tools-open-hub = 打开 Hub

# PaperGraph 独立窗口（PaperGraphWindow/DetailPanel/RelatedPanel）
pg-related-title = 关联文献
# === Hub 设置（Phase 1） ===
# SettingsPane 的区段标题。字段级标签复用 preferences.ftl 里的 pref-* 键。
hub-settings-section-apikeys = API 密钥
hub-settings-section-ai-models = AI 模型
hub-settings-section-global = 全局参数
hub-settings-section-providers = 提供商
hub-settings-section-models = 模型
hub-settings-section-features = 功能 → 模型映射
hub-settings-tab-apikeys = API 密钥
hub-settings-tab-ai-models = AI 模型
hub-settings-provider-configured = 已配置
hub-settings-models-label = 模型

hub-settings-oauth-login = OAuth 登录
hub-settings-oauth-logout = 登出
hub-settings-oauth-checking = 检测中…
hub-settings-oauth-logout-confirm = 确定退出 { $name } 的登录吗？
hub-settings-bad-ascii = 值含非 ASCII 字符，会导致 HTTP 错误。
hub-settings-delete-confirm = 删除 { $name }？该操作无法撤销。
hub-settings-removed = 已删除。

# === Hub 设置重设计（R1+） ===
hub-settings-nav-interface = 界面与系统
hub-settings-desc-chat = 配置聊天记忆、上下文窗口和对话导出。
hub-settings-desc-translation = 设置翻译语言对、模型和行为。
hub-settings-desc-research = 配置文献搜索提供商和结果数量限制。
hub-settings-desc-advanced = 调试日志、实验性功能和底层选项。
hub-settings-desc-item-columns = 选择在文库视图中显示哪些元数据列。
hub-settings-desc-custom-pdf-sources = 定义自定义 PDF 下载源和 URL 重写规则。
hub-settings-desc-scihub = 配置 Sci-Hub 镜像 URL 以获取全文 PDF。
hub-settings-desc-pdf-download = 控制 PDF 自动下载、命名规则和抓取行为。
hub-settings-desc-discovery = 管理域名/期刊黑名单和自动发现设置。
hub-settings-hint-one-per-line = 每行一个。
hub-settings-desc-auto-analysis = 自动从导入项中提取元数据和概念。
hub-settings-desc-brain = 配置知识大脑触发器、数据源和抽象层级。
hub-settings-desc-tools = 启用、禁用和重载内置工具。
hub-settings-desc-shortcuts = 查看和重新绑定所有命令的键盘快捷键。
hub-settings-desc-security = 代码执行沙箱、工具审批绕过和白名单。
hub-settings-desc-backup = 通过 WebDAV 进行云端备份和恢复。
hub-settings-desc-mcp = 管理 Model Context Protocol 服务器连接。
hub-settings-desc-about = 版本信息、致谢和链接。
hub-settings-group-configured = 已配置 { $configured }/{ $total }
hub-settings-saved = 已保存
hub-settings-save-failed = 保存失败

hub-settings-save = 保存
hub-settings-load-failed = 加载失败
hub-settings-switch-failed = 切换失败
hub-settings-reload-failed = 重新加载失败
hub-settings-delete-failed = 删除失败
hub-settings-login-failed = 登录失败
hub-settings-logout-failed = 登出失败
hub-settings-browse-failed = 浏览失败
hub-settings-add-model-failed = 添加模型失败
hub-settings-form-required = 请填写所有必填项
hub-settings-operation-failed = 操作失败
hub-settings-select-none = 无
pref-model-context-window-label = 上下文窗口
pref-model-max-output-tokens-label = 最大输出 Token 数
hub-settings-model-id = 模型 ID
hub-settings-model-capabilities = 能力
hub-settings-section-vision = 视觉输入
hub-settings-no-providers = 尚未配置服务商
hub-settings-no-models = 暂无模型
hub-settings-chat-data = 聊天数据
tracking-events-importance = 重要程度
tracking-events-importance-high = 高
tracking-events-importance-medium = 中
tracking-events-importance-low = 低
hub-graph-entity-item = 文献
hub-graph-entity-author = 作者
hub-graph-entity-tag = 标签
hub-graph-entity-journal = 期刊
hub-graph-entity-publisher = 出版商
brain-insights-generate-failed = 生成失败
brain-extraction-partial-count = 部分完成
hub-settings-refresh = 刷新
hub-settings-soul-active = 当前
hub-settings-no-tools = 暂无可用工具
hub-settings-no-shortcuts = 未配置快捷键
hub-settings-no-templates = 未加载模板
hub-settings-no-souls = 暂无可用 Soul
hub-settings-backup-success = 备份成功（{ $tables } 张表）
hub-settings-backup-restored = 备份已恢复
hub-settings-backup-deleted = 备份已删除
hub-settings-institutional-logout-confirm = 确定要退出此机构访问吗？
hub-settings-shortcuts-reset-title = 重置全部快捷键
hub-settings-shortcuts-reset-message = 这将清除所有自定义快捷键。
hub-settings-model-not-downloaded = 未下载
hub-settings-model-local = 本地
hub-settings-model-unverified-suffix = （未验证适用）
hub-settings-key-mask-placeholder = 添加密钥…
hub-settings-key-empty = 未配置
hub-settings-key-show = 显示
hub-settings-key-hide = 隐藏
hub-settings-key-copy = 复制
hub-settings-model-detail-back = 返回模型列表
hub-settings-provider-api-key = API 密钥
hub-settings-provider-models-count = { $count } 个模型
hub-settings-provider-base-url = 服务地址
hub-settings-agent-create = 新建 Agent
hub-settings-agent-new-default-name = 新 Agent { $id }
hub-settings-agent-description = 描述
hub-settings-agent-default = 默认 Agent
hub-settings-agent-tools = 允许使用的工具（逗号分隔）
hub-settings-feature-default-model = { $feature } 默认模型

# === Hub Settings Part A bug 修复 ===
hub-settings-delete = 删除
hub-settings-reset-to-default = 恢复默认
hub-settings-need-restart = 需要重启 Zotero 才能生效。
pref-model-display-name-label = 显示名称

# === Hub Settings Part B1: section 标题 ===
hub-settings-section-chat = 聊天
hub-settings-section-translation = 翻译
hub-settings-section-research = 研究
hub-settings-section-agent = Agent
hub-settings-section-advanced = 高级
hub-settings-section-item-columns = 条目列表列
hub-settings-section-custom-pdf-sources = 自定义 PDF 源
hub-settings-section-scihub = Sci-Hub
hub-settings-section-pdf-download = PDF 下载
hub-settings-section-discovery = Discovery
hub-settings-tab-pdf = PDF 处理
hub-settings-tab-pdf-download = PDF 下载
hub-settings-section-institutional = 机构访问
hub-settings-section-blacklist = 黑名单
hub-settings-section-soul = 当前人格
hub-settings-cleared = 历史已清空。
hub-settings-exported = 已导出到 { $path }。
hub-settings-export-cancelled = 导出已取消。
hub-settings-instutional-status-in = 已登录
hub-settings-instutional-status-out = 未登录
hub-settings-instutional-login-failed = 登录失败：{ $reason }

# === Hub Settings Part B2: section 标题 + 缺失 key ===
hub-settings-section-pdf-parser = PDF 解析器
hub-settings-section-auto-analysis = 自动分析
hub-settings-section-auto-scan = 自动扫描
hub-settings-section-auto-actions = 自动动作
hub-settings-section-brain = Brain
# ── 添加追踪对话框（trackableTypes 注册表驱动，2026-08-17）──
tracker-add-title = 添加追踪
tracker-add-confirm = 添加
tracker-add-search = 搜索
tracker-add-search-ph = 名称或 DOI…
tracker-add-search-failed = 搜索失败
tracker-add-no-candidates = 未找到候选
tracker-add-no-candidates-desc = 换个拼写试试，或直接粘贴 DOI/URL。
tracker-add-name = 名称
tracker-add-name-optional-ph = 可选标签
tracker-add-topic-name-ph = 可选标签，如「LoRA 推理优化」
tracker-add-url = URL
tracker-add-query = 检索式
tracker-add-query-ph = 如：LoRA inference optimization
tracker-add-selector = CSS 选择器（可选）
tracker-add-detector = 变化检测
tracker-add-detector-hash = 任意变化（哈希）
tracker-add-detector-llm = 语义变化（AI 过滤）
tracker-add-prompt = 提醒条件
tracker-add-prompt-ph = 如：仅当公布新版本或截止日期时提醒
tracker-add-schedule = 检查频率
tracker-add-success = 已开始追踪「{ $name }」
tracker-add-failed = 添加追踪失败
tracker-add-conference-preset = 会议截止日
tracker-add-conference-name = 会议页面
tracker-add-conference-tip = 预填：仅日期/截稿变化才提醒
tracker-type-person = 学者
tracker-type-person-desc = 追踪学者新论文（OpenAlex/ORCID）
tracker-type-venue = 期刊
tracker-type-venue-desc = 追踪期刊/会议的新文章
tracker-type-organization = 机构
tracker-type-organization-desc = 追踪机构新发文
tracker-type-work = 论文
tracker-type-work-desc = 监控论文引用（DOI 或标题）
tracker-type-custom = 网页
tracker-type-custom-desc = 盯页面内容变化，可选 AI 过滤
tracker-type-rss = RSS
tracker-type-rss-desc = 订阅 RSS/Atom 源的新条目
tracker-type-github = 仓库
tracker-type-github-desc = 盯 GitHub 仓库新版本
tracker-type-topic = 主题
tracker-type-topic-desc = 盯检索式的新论文命中
tracker-type-retractions = 撤稿监控
tracker-type-retractions-desc = 文库论文被撤稿时提醒（Retraction Watch 数据库）
tracker-type-group = 群组文库
tracker-type-group-desc = 摘要协作者向群组文库新增的条目
tracker-type-version = 软件版本
tracker-type-version-desc = 盯 PyPI 包或 HuggingFace 模型/数据集的更新
tracker-type-clinical = 临床试验
tracker-type-clinical-desc = 盯 ClinicalTrials.gov 试验状态变化（NCT 编号）
tracker-type-patent = 专利
tracker-type-patent-desc = 盯专利检索式的新命中（需配置 Lens/USPTO key）
tracker-pause = 暂停
tracker-resume = 恢复
tracker-paused = 已暂停「{ $name }」
tracker-resumed = 已恢复「{ $name }」
tracker-delete = 删除
tracker-confirm-delete-message = 将移除其策略与事件历史。
tracker-untrack-source = 卸载 { $source } 源
tracker-source-removed = 已卸载 { $source }
tracker-from-item-added = 已追踪 { $count } 项
tracker-from-item-skipped = 跳过 { $count } 项
tracker-from-item-nothing = 此条目没有可追踪对象

tracker-schedule-hourly = 每小时
tracker-schedule-daily = 每天
tracker-schedule-weekly = 每周
tracker-schedule-monthly = 每月
tracker-edit-title = 编辑追踪器
tracker-edit-success = 追踪器已更新
tracker-edit-failed = 更新追踪器失败
tracker-toggle-on = 启用追踪
tracker-toggle-off = 停用追踪
tracking-events-load-more = 加载更多
tracking-events-filter-all = 全部
tracking-events-filter-unread = 未读
tracking-events-filter-read = 已读
tracker-state-active = 活跃
tracker-state-error = 错误
tracker-state-idle = 空闲
tracker-state-paused = 已暂停
tracker-load-failed = 加载追踪器失败。
tracker-confirm-delete = 删除追踪器"{ $name }"？这将移除它及其事件历史。
tracker-deleted = 追踪器已删除。
tracker-delete-failed = 删除追踪器失败。
hub-settings-section-hooks = Hooks
hub-settings-section-prompt-templates = Prompt 模板
hub-settings-section-tools = 工具
hub-settings-tab-automation = 自动化
pref-prompt-templates-title = Prompt 模板
pref-tools-title = 工具

# === Hub Settings Part B3: shortcuts/security/backup ===
hub-settings-section-shortcuts = 快捷键
hub-settings-section-security = 安全
hub-settings-section-backup = WebDAV 备份
hub-settings-shortcut-not-set = 未设置
hub-settings-shortcut-edit = 编辑
hub-settings-shortcut-capture-prompt = 请按组合键…
hub-settings-shortcut-capture-hint = 部分组合键（Ctrl+W、Ctrl+N）会被浏览器拦截，无法捕获。
hub-settings-shortcut-cancel = 取消
# === Hub Settings B4 ===
hub-settings-section-about = 关于

# === 验证内联标记（A2） ===
verification-tag-invalid = 无效引用
verification-tag-invalid-tooltip = 所引条目不存在于你的 Zotero 文库中。
verification-tag-unread = 未读来源
verification-tag-unread-tooltip = 该来源未在本次会话中被读取，相关声明未经其原文核对。
verification-tag-unverified = 未验证声明
verification-tag-unverified-tooltip = 该声明无法溯源到所引来源的原文。
verification-tag-polarity = 语义反转
verification-tag-polarity-tooltip = 该声明引用了正确的来源，但可能颠倒了原文的含义（如"增加"与"减少"）。请仔细核实方向。

# === 验证面板（A3） ===
verification-panel-title = 验证
verification-panel-clean = 全部通过
verification-panel-clean-tooltip = 已运行的层全部通过。这不等同于完全准确——语义反转和选择性引用仍可能存在。
verification-panel-partial = 已检查 { $ran }/{ $total } 层
verification-panel-flagged = { $count } 处存疑
verification-panel-notrun = 未运行
verification-layer-citation = 引用
verification-layer-claim = 声明
verification-layer-metadata = 元数据
verification-status-skipped = 未运行
verification-citation-stat = { $valid }/{ $total } 条引用有效
verification-claim-stat = { $verified }/{ $total } 条声明已溯源
verification-claim-semantic = 语义比对
verification-metadata-clean = 与文库记录一致
verification-metadata-flagged = { $count } 处不匹配
verification-degraded-title = 降级原因
verification-mismatch-title = 元数据不匹配
verification-mismatch-line = { $field }：AI 写的是“{ $ai }”· Zotero 记录为“{ $actual }”
verification-mismatch-more = 另有 { $count } 处…

# === (作者, 年份) 引用点击（A1） ===
citation-author-year-none = 文库中没有找到匹配的条目
citation-author-year-error = 引用解析失败

hub-mcp-add = 添加服务器
hub-mcp-empty = 尚未配置 MCP 服务器。Leadero 只连接外部已运行的服务器（HTTP/SSE）。
hub-mcp-name-placeholder = 显示名称
hub-mcp-name-required = 名称必填
hub-mcp-url-placeholder = https://example.com/mcp
hub-mcp-url-required = URL 必填
hub-mcp-url-invalid = URL 必须是有效的 http(s) 地址
hub-mcp-parse-error = 已存储的服务器列表是非法 JSON，无法编辑——请检查后修正或清空。
hub-mcp-transport-aria = { $name } 的传输协议
hub-mcp-toggle-enabled-aria = 启用 { $name }

hub-readiness-title = 完成初始配置
hub-readiness-sub = 以下功能在可用前还需配置。每项都可直达对应的设置页。
hub-readiness-missing-count = 缺 { $count } 步
hub-readiness-fix = 去修复
hub-readiness-feature-chat = 聊天
hub-readiness-feature-agent = 智能体模式
hub-readiness-feature-translation = 翻译
hub-readiness-feature-research = 深度研究
hub-readiness-feature-brain = 学术脑
hub-readiness-feature-embedding = 语义索引（嵌入）
hub-readiness-feature-pdf-parse = PDF 解析后端

hub-wizard-title = 快速开始
hub-wizard-sub = 一个服务商、一个密钥、一个模型——聊天与智能体模式将同时配置完成。
hub-wizard-provider = 服务商
hub-wizard-key = API 密钥
hub-wizard-key-placeholder = sk-...
hub-wizard-test = 测试连接
hub-wizard-testing = 测试中…
hub-wizard-test-ok = 连接正常
hub-wizard-test-fail = 连接失败
hub-wizard-key-required = 请先粘贴 API 密钥
hub-wizard-model = 模型
hub-wizard-model-select = 选择模型…
hub-wizard-model-required = 请选择或输入模型 ID
hub-wizard-model-placeholder = 模型 ID
hub-wizard-finish = 完成配置
hub-wizard-finishing = 保存中…
hub-wizard-done = 已就绪——聊天与智能体均已配置
hub-wizard-hint = 之后可在下方添加更多服务商和模型。

readiness-reason-assign-model = 尚未为该功能指派模型
readiness-reason-stale-model = 已指派的模型无法解析（服务商或模型已被删除）
readiness-reason-provider-key = 服务商 API 密钥缺失
readiness-reason-engine-key = 翻译引擎密钥缺失
readiness-reason-engine-url = 自定义翻译地址缺失
readiness-reason-brain-token = 尚未确认 token 消耗警告
readiness-reason-brain-enabled = 学术脑未启用
readiness-reason-mineru-token = MinerU 云端 API token 缺失

hub-settings-nav-models = AI 模型
hub-settings-nav-features = 功能
hub-settings-nav-extensions = 扩展
hub-settings-nav-data-security = 数据与安全

hub-api-used-by = 用于：

hub-tools-gate-codeExec = 需先启用代码执行（安全设置）
hub-tools-gate-brain = 需先启用学术脑
hub-tools-gate-vision = 需先指派视觉模型
hub-tools-gate-translation = 需启用翻译且引擎就绪
hub-tools-gate-reader = 仅阅读器上下文可用

hub-custom-pdf-add = 添加源
hub-custom-pdf-empty = 尚未配置自定义 PDF 源。每条源是一个含 {doi} 占位符的 URL 模板。
hub-custom-pdf-name-placeholder = 源名称
hub-custom-pdf-name-required = 名称必填
hub-custom-pdf-template-placeholder = https://example.org/pdf/{doi}
hub-custom-pdf-template-required = URL 模板必填
hub-custom-pdf-template-invalid = 模板必须包含 {doi} 占位符且为合法 http(s) 地址
hub-custom-pdf-parse-error = 已存储的源列表是非法 JSON，无法编辑——请检查后修正或清空。
pdf-find-diag-header = 查找 PDF 失败——已尝试的来源与原因：
pdf-find-diag-line = { $source }: { $reason }
embedding-not-configured-error = 语义索引未配置：请到 设置 → AI 模型 → 嵌入 指派模型（API 模式），或切换本地模式。
hub-wizard-oauth-login = 登录授权
hub-wizard-oauth-logged-in = 已登录
hub-wizard-oauth-hint = 该服务商通过浏览器登录你的账号，无需 API 密钥。
hub-wizard-openrouter-signin = 通过 OpenRouter 账号登录
hub-wizard-openrouter-signin-done = 已登录，API 密钥已自动填入
hub-wizard-openrouter-signin-missing = 已登录，但未找到 API 密钥——请手动粘贴密钥。
hub-settings-oauth-hint = 该服务商通过账号登录，无需 API 密钥。
hub-settings-oauth-signed-in = 已登录
hub-settings-oauth-login = 登录
hub-settings-oauth-relogin = 重新登录
hub-settings-oauth-logout = 登出
hub-settings-openrouter-oauth-signed-in = 已通过 OpenRouter 登录
hub-settings-google-clientid-label = Google OAuth 客户端 ID（可选，高级）
hub-settings-google-clientid-hint = 粘贴你的 GCP Desktop 客户端 ID 以启用账号登录
hub-settings-google-signin = 使用 Google 账号登录
hub-translation-model = 翻译模型
hub-translation-model-none = 未指派——AI 引擎需要
hub-translation-model-hint = AI 引擎经此模型翻译；也可在 AI 模型页统一管理。

chat-citation-nav-no-pdf = 该文献未找到 PDF 附件，无法跳转。
chat-citation-nav-not-found = 未找到该文献（可能文献库尚未同步至当前设备）。
ui-combobox-no-match = 无匹配项
chat-input-truncated = 输入已截断至 { $limit } 字符

# ===== UX fixes round 3 (2026-08-14) =====
ux3-menu-select-items-first = 请先选择一个或多个条目。
ux3-menu-select-collection-first = 请先选择一个集合。
ux3-menu-error = 错误：{ $message }
ux3-menu-tag-suggestions = 标签建议
ux3-menu-no-suggestions = 暂无建议
ux3-menu-backlinks = 反向链接
ux3-menu-backlinks-none = 未找到反向链接
ux3-menu-backlinks-count = { $count } 条反向链接
ux3-menu-research-trends = 研究趋势
ux3-menu-items-count = { $count } 个条目
ux3-menu-trend-years = 发表年份
ux3-menu-trend-types = 条目类型
ux3-menu-trend-top-authors = 高产作者
ux3-menu-trend-top-tags = 热门标签
ux3-menu-smart-recommend = 智能推荐
ux3-menu-smart-recommend-none = 未找到相似文献。
ux3-menu-recommended-papers = 推荐文献
ux3-menu-recommended-papers-for = 针对条目 { $id }
ux3-menu-relationship-graph = 关系图谱
ux3-menu-graph-stats = { $nodes } 个节点，{ $edges } 条边
ux3-menu-refs-matched-count = 已匹配 { $count } 条
ux3-menu-refs-no-match = 库中未匹配到任何参考文献。
ux3-menu-refs-linking = 正在链接 { $count } 条已匹配的参考文献…
ux3-menu-refs-link-failed = 链接失败：{ $message }
ux3-menu-refs-summary = 已匹配 { $matched } 条，新建链接 { $new } 条，已存在 { $existed } 条。
ux3-menu-reset-tracking-done = 已重置 { $count } 个条目的引用追踪
ux3-menu-duplicates-merge-hint = 如需合并这些重复条目，请在聊天中让 Leadero 处理。
ux3-model-test-fail-detail = 连接失败：{ $error }
ux3-model-wizard-presets-failed = 预设服务列表加载失败，请重新打开设置重试。
ux3-settings-invalid-json = JSON 格式无效
ux3-settings-delete-failed = 删除失败
ux3-settings-backup-failed = 备份失败
ux3-settings-restore-failed = 恢复失败
ux3-settings-load-failed = 加载失败
ux3-settings-reset-failed = 重置失败
ux3-settings-clear-failed = 清空失败
ux3-settings-export-failed = 导出失败
ux3-settings-mcp-server = MCP 服务器
ux3-settings-pdf-source = 自定义 PDF 源
ux3-settings-remove-row = 删除此行
ux3-settings-priority = 优先级
ux3-settings-readiness-load-failed = 配置清单加载失败。
ux3-chat-edit-save = 保存
ux3-chat-edit-save-regenerate = 保存并重新生成
ux3-chat-action-delete = 删除消息
ux3-chat-message-deleted = 消息已删除
ux3-chat-error-delete-message = 删除消息失败
ux3-chat-load-all = 加载全部（{ $count }）
ux3-chat-new-session-failed = 新建会话失败
ux3-chat-response-actions = 回复操作
ux3-chat-message-actions = 消息操作
ux3-chat-unread-messages = 有新回复
ux3-chat-unread-badge = 新消息
ux3-input-codeblock-code = 代码
ux3-input-link-open-failed = 无法打开链接，地址已复制到剪贴板：{ $url }
ux3-research-cancel-confirm = 取消这个研究任务？流水线将中止，且之后无法恢复继续。
ux3-research-overall-progress = 已完成阶段 { $completed }/{ $total } · 已耗时 { $elapsed }
ux3-research-phase-progress = 阶段 { $index }/{ $total } · 已耗时 { $elapsed }
ux3-research-form-collections-failed = 文献集加载失败——本次研究范围将覆盖整个文献库。
ux3-lit-searching = 正在检索 { $count } 个学术数据源…
ux3-lit-refreshing = 检索中——当前显示上次结果
ux3-lit-results-capped = 已达显示上限（{ $count } 条）。可在筛选器中调高“最大结果数”。
ux3-lit-copy-list = 复制清单
ux3-lit-export-csv = 导出 CSV
ux3-lit-export-failed = 导出失败
ux3-lit-load-more-remaining = 加载更多（剩余 { $count } 条）
ux3-journal-searching = 正在检索期刊数据…
ux3-journal-no-response = 检索服务无响应
ux3-journal-library-hint = 文献库模式自动统计本地 Zotero 文献库中的期刊，无需输入关键词。
ux3-task-load-failed = 任务列表加载失败
ux3-task-cancel-failed = 取消任务失败
ux3-task-unread = 未读
ux3-task-error-show-more = 详情
ux3-task-error-show-less = 收起
ux3-task-error-copy = 复制
ux3-task-error-copied = 错误信息已复制到剪贴板
ux3-task-error-copy-failed = 复制错误信息失败
ux3-rec-open-panel = 相关文献
ux3-rec-back-to-chat = 返回聊天
ux3-rec-open-link-failed = 无法打开链接，已复制到剪贴板：{ $url }
ux3-rec-match = 推荐匹配度
ux3-rec-dismiss = 隐藏此推荐
ux3-rec-hidden-count = 已隐藏 { $count } 条
ux3-rec-undo-dismiss = 撤销
ux3-misc-tab-desc-home = 库概览
ux3-misc-tab-desc-stats = 阅读活动与使用统计
ux3-misc-tab-desc-graph = 可视化概念、文献与实体的知识网络
ux3-misc-tab-desc-brain = 管理抽取的概念与知识类型
ux3-misc-tab-desc-search = 本地库语义检索与外部数据库检索
ux3-misc-tab-desc-research = 发起与跟踪深度研究任务
ux3-misc-tab-desc-following = 跟踪的作者、文献与页面及变更提醒
ux3-misc-tab-desc-workspace = 写作与分析的草稿工作台
ux3-misc-tab-desc-discuss = 围绕论文或主题的多角色结构化讨论
ux3-misc-hub-graph-layer-concept-tip = 概念知识网络——从你的文献中抽取的概念
ux3-misc-hub-graph-layer-paper-tip = 引用网络——文献之间的相互引用关系
ux3-misc-hub-graph-layer-cross-tip = 跨领域实体——研究者、机构、技术
ux3-misc-hub-graph-layer-relationship-tip = 文献关联网络——作者、标签、期刊与出版商
ux3-misc-hub-graph-layer-bibliometric-tip = 标签共现与作者合作网络
ux3-misc-paper-graph-stats = { $papers } 篇文献 · { $edges } 条边
ux3-misc-graph-legend-cites = 引用（{ $count }）
ux3-misc-graph-legend-cited-by = 被引（{ $count }）
ux3-misc-graph-legend-similar = 相似（{ $count }）
ux3-misc-graph-pan-zoom-hint = 滚轮缩放 · 拖拽平移
ux3-misc-sidebar-agents-hint = 更多助手角色：通过输入框旁的工具栏切换，或在独立聊天窗口中选择
ux3-misc-sr-close = 关闭
ux3-misc-sr-more = 更多
ux3-misc-sr-toggle-sidebar = 切换侧栏
ux3-aria-remove-attachment = 移除附件
ux3-aria-remove-item = 移除项目
ux3-aria-remove-file = 移除文件
ux3-aria-remove-prompt-template = 移除提示词模板
ux3-aria-remove-collection = 移除集合
ux3-aria-toggle-argument = 展开或折叠参数

# ── Discussion Room (讨论室) ──────────────────────────────
hub-tab-discuss = 讨论室
discussion-new = 新建讨论
discussion-page-title = 讨论室
discussion-page-sub = 零设置多角色辩论——一句话召集合适的角色
discussion-empty-title = 还没有讨论
discussion-empty-sub = 选一篇论文和 2-4 个角色——审稿人、方法学家、领域专家——让他们展开辩论。
discussion-default-title = 论文讨论
discussion-facilitator-name = 主持人
discussion-user-label = 用户
discussion-name-separator = 、
discussion-framing = 你是一场研究者群聊的参与者之一。其他参与者：{ $names }。已提供完整讨论记录；他人的发言带名字前缀。像真人聊天一样说话：可以用语气词，可以只回一句，可以直接叫名字回应，可以说"我没想清楚""这个我不懂"，可以直说不同意。绝不代其他参与者发言，不说客套话，不要用总结腔收尾。
discussion-phase-instruction-open = 开场：说说你对论文或话题的真实看法——什么打动你、哪里闻着不对劲。先说自己的，暂不反驳别人。
discussion-phase-instruction-clash = 碰撞：直接回应具体的人——不同意就直说，同意就简短接一句。多提问、少下结论，可以点名把问题抛给某个人。
discussion-phase-instruction-close = 收尾：两三句话说清你现在站哪边、什么还悬着。可以保留分歧。
discussion-phase-label-discussion = 进入开场阶段——各参与者依次给出初步解读。
discussion-phase-label-ideation = 进入碰撞阶段——相互质疑与追问。
discussion-phase-label-summary = 进入收尾阶段——陈述最终立场。
discussion-length-hint = 长度自由：一句话到三五句都行，像群里插话，不是写报告。
discussion-turn-trigger = （第 { $round } 轮）轮到你发言。
discussion-turn-skipped = { $name } 本轮无法发言（{ $reason }）——已跳过。
discussion-pick-speaker = 让TA发言
discussion-facilitator-open = 讨论已开始，共 { $count } 位参与者。
discussion-continue = 继续
discussion-cancel-turn = 取消发言
discussion-stop = 结束讨论
discussion-resume = 继续
discussion-abandon = 放弃
discussion-interject-placeholder = 插话进入讨论…
discussion-interject-running-hint = 发言中——你的消息将注入当前发言
discussion-interject-send = 发送
discussion-participants-title = 参与者
discussion-history-title = 历史讨论
discussion-session-participants = { $count } 位参与者
discussion-phase-title = 阶段
discussion-phase-open = 开场
discussion-phase-clash = 碰撞
discussion-phase-close = 收尾
discussion-speaker-count = { $count } 次发言
discussion-status-idle = 未开始
discussion-status-running = 发言中…
discussion-status-paused = 等待你
discussion-status-ended = 已结束
discussion-status-interrupted = 因重启中断
discussion-interrupted-banner = 这场讨论因 Zotero 重启而中断。可从暂停点继续，或放弃。
discussion-setup-title = 新建讨论
discussion-setup-participants = 参与者
discussion-setup-topic = 主题
discussion-setup-topic-item = 论文（可选）
discussion-setup-topic-text = 或自由主题
discussion-setup-start = 开始
discussion-setup-cancel = 取消
discussion-setup-search-placeholder = 筛选角色…
discussion-setup-item-placeholder = 检索文献条目…
discussion-auto-approve = 本场自动批准工具
discussion-approval-title = 工具审批请求
discussion-approve-once = 允许一次
discussion-approve-session = 本场允许
discussion-block = 拒绝
discussion-load-failed = 讨论加载失败
discussion-you = 你
discussion-delete = 删除讨论
discussion-delete-confirm = 删除这场讨论及其全部消息？
discussion-copy-transcript = 复制讨论记录
discussion-intervene = 主持人介入
discussion-intervene-hint = 讨论可能停滞——主持人可以引导方向
discussion-intervention-failed = 主持人暂不可用（{ $reason }）——继续按算法轮转推进
discussion-convoke-degraded = 召集 LLM 失败（{ $reason }）——已用默认搭档继续
discussion-router-degraded = 路由器不可用（{ $reason }）——本轮降级算法轮转
discussion-facilitator-framing = 你是一场学术讨论的主持人。参与者（名字 (id)）：{ $names }。以下是完整讨论记录。只输出一个 JSON 对象，字段为：nextSpeaker（参与者 id——你想把话筒交给的下一位；想让讨论自然流动则省略此字段）、reason（一句话理由）、intervention（给全组的一两句引导）、suggestedPhaseTransition（可选，取 "discussion" / "ideation" / "summary" 之一，仅在当前阶段已充分时给出）。
discussion-facilitator-decide = 决定：下一位该谁发言，或是否应切换阶段。引导语保持简洁中立——绝不给出你自己对论文的观点。
discussion-digest-prompt = 把以下讨论记录压缩成一份简明事实纪要，供后续参与者使用：保留各参与者的关键主张、未决分歧、待验证问题。400 字以内。纯文本，无前言。
discussion-digest-header = 讨论纪要快照
discussion-summary-prompt = 以 markdown 输出最终讨论纪要，恰好包含以下小节：## 关键问题、## 分歧点、## 待验证假设、## 参与者立场（每人一行）。每个要点都必须来自讨论记录，不得编造立场。600 字以内。
discussion-generate-summary = 生成纪要
discussion-summary-title = 讨论纪要
discussion-summary-generating = 纪要生成中…
discussion-summary-generate-failed = 纪要生成失败——请重试
discussion-save-note = 存为附注
discussion-copy-md = 复制 Markdown
discussion-export-done = 已完成
discussion-export-copy-failed = 复制失败
discussion-new-soul = 新建角色
discussion-new-soul-name = 名字
discussion-new-soul-personality = 一句人设
discussion-new-soul-create = 创建
discussion-soul-create-failed = 角色创建失败
discussion-setup-item-hint = 选中的论文将作为讨论锚点
discussion-clear-selection = 清除
discussion-scroll-bottom = 回到最新
discussion-auto-advance = 自动讨论（角色自主接话）
discussion-add-participant = 添加参与者
discussion-remove-participant = 移出讨论
discussion-solo-continue = 单独继续
discussion-panel-view-agenda = 议程
discussion-panel-view-dashboard = 看板
discussion-solo-opened = 已打开聊天窗口
discussion-solo-failed = 打开聊天失败
discussion-solo-continue-prompt = 我们刚进行了一场关于「{ $title }」的多角色讨论。纪要：{ $summary }——现在想和你单独继续：就你在讨论中提出的观点往下深聊，保持你的立场和口吻。
discussion-upgrade-failed = 升级讨论失败（空对话无法升级）。
discussion-convocation-failed = 召集失败——{ $reason }。讨论已暂停，可重新开始一场。
discussion-participants-min = 至少保留 2 位参与者
discussion-delete-winding = 发言仍在收尾——请稍后再删
discussion-quickstart-placeholder = 说点什么开启一场讨论——主题、问题或论文…
discussion-quickstart-busy = 正在召集…
discussion-routing-hint = 正在决定谁接话…
discussion-muted = 本阶段禁言
discussion-reconvene = 重新召集
discussion-reconvene-banner = 召集失败，本场讨论还没有参与者。
discussion-quickstart-convoked = { $names } 加入了讨论
discussion-join-announcement = { $name } 加入了讨论
discussion-silent-hint = 没人接话——插一句，或点继续
discussion-convoke-prompt = 你正在组建一场学术讨论。从下方候选列表（id | 名字 | 人设）中挑出与用户消息最相关的 2-3 位。仅当列表里确实没人对口时，可以自行设计至多 2 位合适的新参与者。只输出一个 JSON 对象，含两个字段：participants（候选 id 数组，可为空）和 create（对象数组，每项含 name 和 personality，至多 2 个，可为空）。不要多余文字。
discussion-router-decide = 你是一场研究者群聊的发言路由器。当前参与者（id | 名字）：{ $roster }。候选池（id | 名字 | 人设）：{ $pool }。裁决接下来发生什么，只输出一个 JSON 对象，字段为：action（取 "reply" / "silent" / "join" 之一）、speaker（action 为 reply 时的参与者 id——真正想回应刚那句话的那位；没人自然想接就选 silent）、joinSoul（action 为 join 且候选池有合适人选时的候选 id）、joinCreate（含 name 和 personality 的对象——仅当 action 为 join 但池中无人对口、需要现场发明一位新参与者时）、intervention（可选，给全组的一句话引导）。除非用户点名，不要连续两次选同一位发言者。
discussion-join-announcement-new = { $name } 加入了讨论（为本题新建）
discussion-token-usage = 本场 token { $total }
discussion-model-missing = 还没有配置对话模型——讨论需要它才能开口。到设置 · AI 模型里配置。
discussion-model-goto = 打开设置
discussion-notify-silent-title = 讨论室
discussion-notify-silent-body = 《{ $title }》没人接话了，等你回来。

# v1.52（2026-08-22 审计修复批）：设置页拆节/空态/快捷键新键
hub-settings-no-agents = 暂无可用 Agent
hub-settings-shortcut-reset-failed = 重置快捷键失败
hub-settings-brain-card-gate = 访问控制
hub-settings-brain-card-triggers = 触发与来源
hub-settings-brain-card-params = 抽取参数
hub-settings-brain-card-knowledge = 知识库
hub-settings-translation-card-general = 通用
hub-settings-prompts-card-manage = 管理模板

# v1.52 二轮（2026-08-22）：mcp 导航键 taxonomy 对齐 + brain 首用引导/组标签
hub-settings-section-mcp = MCP 客户端
brain-no-knowledge-title = 知识库为空
brain-no-knowledge-desc = 启用 Brain 并在下方选择来源——随阅读积累，概念与关系会逐步建立。
brain-group-by-label = 分组
brain-time-range-label = 范围
