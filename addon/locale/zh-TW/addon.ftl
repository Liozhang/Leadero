## [Auto-merged] Common keys consolidated from module-specific duplicates.
## Source: tmp/merge-map.py. Do not re-split unless adding language that needs context-specific override.

btn-cancel = 取消
btn-clear = 清除
btn-close = 關閉
btn-delete = 刪除
btn-edit = 編輯
btn-copy = 複製
btn-back = 返回
btn-refresh = 重新整理
btn-retry = 重試
btn-save = 儲存
btn-show-more = 展開更多
btn-show-less = 收起
action-stop = 停止
action-pause = 暫停
action-regenerate = 重新生成
status-active = 活躍
status-paused = 已暫停
status-completed = 已完成
status-cancelled = 已取消
common-loading = 載入中...
common-confirm = 確認
common-cancel = 取消
common-edit = 編輯
common-save = 儲存
common-back = 後退
common-close = 關閉
common-copied = 已複製
common-hide = 隱藏
common-done = 完成
common-load-more = 載入更多
common-untitled = 無標題
common-all = 全部
common-name = 名稱
common-overview = 概覽
common-other = 其他
common-evidence = 證據
common-doi = DOI
common-url = 網址
common-yesterday = 昨天
common-no-results = 無結果
common-no-selection = 請先選擇一個條目
common-conflict = 矛盾
common-close-panel = 關閉面板
common-type = 類型
common-source = 來源
common-searching = 搜尋中...
common-today = 今天
common-search = 搜尋
common-search-placeholder = 搜尋概念...
common-results = 結果
common-legend-less = 少
common-legend-more = 多
progress-creating = 建立中...
progress-generating = 生成中...
progress-saving = 儲存中...
progress-translating = 翻譯中...
translate-action = 翻譯

# ============================================================
# Auto-generated i18n entries for tools and prompts
# DO NOT EDIT manually - use consistent naming: tool-{id}-{field}
# ============================================================

menuitem-leadero-label = Leadero
menuitem-leadero-ask = 向 Leadero 提問
menuitem-summarize = 總結此條目
menuitem-copy-items = 複製檔案
menuitem-batch-normalize = 元數據規範化
menuitem-batch-format-creators = 格式化作者
menuitem-batch-rename-attachments = 重新命名附件
menuitem-batch-check-attachments = 檢查附件
menuitem-merge-duplicates = 合併重複項
menuitem-deduplicate-pdfs = 偵測/清理重複 PDF
deduplicate-pdfs-scan-start = 正在掃描 { $count } 個 item 中的重複 PDF...
deduplicate-pdfs-no-duplicates = 掃描了 { $count } 個 item,未發現重複 PDF。
deduplicate-pdfs-cancelled = 已取消:未執行任何清理。
deduplicate-pdfs-confirm-title = Leadero — 重複 PDF 清理
deduplicate-pdfs-confirm-summary = 發現 { $sets } 組重複,跨 { $items } 個 item。將遷移 { $annots } 個標註{ $skippedClause },移除 { $pdfs } 個 PDF(可從 Zotero 回收站復原)。
deduplicate-pdfs-confirm-row-keep = 保留:{ $name }
deduplicate-pdfs-confirm-row-remove = 移除:{ $name }
deduplicate-pdfs-confirm-row-detail =   → 遷移 { $migrated },跳過 { $skipped } 個衝突
deduplicate-pdfs-result-title = 重複 PDF 清理
deduplicate-pdfs-partial-fail = 部分失敗:
deduplicate-pdfs-skipped-clause = ,跳過 { $count } 個衝突標註
deduplicate-pdfs-result-summary = 總計: { $total } | 成功: { $succeeded } | 失敗: { $failed }
deduplicate-pdfs-result-errors-header = 錯誤:
deduplicate-pdfs-result-all-done = 所有操作已完成。
deduplicate-pdfs-confirm-groups-overflow = ...(等共 { $total } 個 item,省略 { $hidden } 個)
deduplicate-pdfs-operation-failed = 操作失敗: { $message }
menuitem-suggest-tags = 推薦標籤
menuitem-find-backlinks = 查找反向引用
menuitem-research-trends = 研究趨勢
menuitem-smart-recommend = 智能推薦
menuitem-extract-references = 提取引用
menuitem-reset-citation-tracking = 重置被引追蹤
menuitem-fulltext-qa = 全文問答
menuitem-ask-paper = 詢問論文
menuitem-score-paper = 論文評分
menuitem-import-article = 匯入文獻
menuitem-format-citation = 格式化引用
menuitem-generate-bibliography = 產生參考文獻列表
menuitem-export-notes = 匯出筆記
menuitem-export-bibtex = 匯出 BibTeX
menuitem-sync-annotation-tags = 同步標註標籤
menuitem-track-item = 追蹤此條目...
menuitem-track-item-unified = 追蹤此條目（論文 / 作者 / 期刊）
menuitem-untrack-item = 取消追蹤
menuitem-check-item-now = 立即檢查
menuitem-export-annotations-grouped = 匯出標註（分組）
menuitem-export-image-annotations = 匯出圖片標註
menuitem-export-note-as-docx = 匯出筆記為 DOCX
item-section-reader-head-text =
    .label = Leadero 閱讀器
item-section-reader-sidenav-tooltip =
    .tooltiptext = Leadero 閱讀器助手
error-boundary-message = 發生錯誤
error-sidebar-render = 側邊欄渲染失敗
error-brain-render = Brain 渲染失敗
error-usage-render = 使用統計渲染失敗
error-research-render = 研究渲染失敗
error-discovery-render = 發現渲染失敗
error-tracking-render = 頁面監控渲染失敗
error-semantic-render = 語義搜索渲染失敗
error-literature-render = 文獻搜索渲染失敗
error-pipeline-render = 方法渲染失敗
error-chat-render = 聊天渲染失敗
tag-input-remove = 移除 { $value }
shortcut-ask-about = 關於 { $count } 個條目提問
shortcut-ask-about-hint = 在聊天中輸入你的問題。
shortcut-import-article = 匯入文章
shortcut-import-article-hint = 貼上 DOI、arXiv ID、PMID、ISBN 或 URL 以匯入。
shortcut-import-examples = 示例
shortcut-fulltext-qa = 全文問答
shortcut-fulltext-qa-hint = 就選中的論文提出任何問題。
shortcut-bibliography = 參考文獻
shortcut-bibliography-items = （{ $count } 個條目，APA）
shortcut-bibliography-failed = 生成失敗。
shortcut-citation-failed = 生成引文失敗。
shortcut-extract-references = 提取參考文獻

# Chat init timeout
chat-load-more = 載入更早的訊息（{ $count } 條）
chat-init-timeout = 聊天未能在 30 秒內完成初始化。

# Relative time
time-just-now = 剛剛
time-minutes-ago = { $count } 分鐘前
time-hours-ago = { $count } 小時前
time-days-ago = { $count } 天前

# Chat Sidebar
chat-sidebar-search-placeholder = 搜索對話...
chat-sidebar-group-date = 按日期
chat-sidebar-group-soul = 按 Soul
chat-sidebar-new-session = 新對話
recommend-panel-button = 相關文獻
recommend-panel-title = 相關文獻
recommend-panel-loading = 正在載入推薦...
recommend-panel-empty = 此條目暫無推薦。
recommend-category-error = 載入失敗
recommend-item-in-library = 已在庫中
recommend-category-citations = 引用文獻
recommend-category-cited-by = 被引用
recommend-category-similar = 相似文獻
recommend-category-in-library = 已在庫中
recommend-item-jump-to-item = 跳轉至條目
recommend-item-add-to-collection = 加入集合
recommend-item-context-hint = 右鍵查看更多操作
recommend-add-success = 已加入文獻庫：{ $title }
recommend-add-failed = 加入失敗：{ $title }
chat-sidebar-action-rename = 重命名
chat-sidebar-no-results = 沒有找到匹配的對話
chat-sidebar-empty = 暫無對話記錄
chat-sidebar-group-this-week = 本週
chat-sidebar-group-this-month = 本月
chat-sidebar-group-earlier = 更早

# Chat Message List
chat-msg-role-error = 錯誤

# Chat Window - System Messages
chat-compact-starting = 正在壓縮對話歷史...
chat-compact-too-short = 對話歷史較短，無需壓縮。
chat-compact-done = 已壓縮 { $count } 條歷史消息爲 1 條摘要。
chat-compact-failed = 壓縮失敗: { $error }
chat-compact-busy = Agent 運行中，無法壓縮上下文。
context-report-title = 上下文報告
context-model = 模型
context-window = 上下文視窗
context-composition = 組成
context-estimated = 估算值
context-usage = 用量
context-usage-critical = [危急]
context-usage-high = [偏高]
context-usage-low = [充足]
context-actual-input = 實際輸入 token
context-actual-output = 實際輸出 token
context-remaining = 剩餘
context-error = 取得上下文資訊失敗
context-unknown = 未知

# Chat Window - Toolbar & Status
chat-action-copy-markdown = 複製 Markdown
chat-action-save-as-note = 保存爲筆記
chat-action-view-source = 查看源碼
chat-action-undo = 復原
chat-action-send-steering = 發送引導
chat-action-edit = Edit
chat-edit-prompt = Edit message
chat-input-steer-placeholder = 輸入訊息引導 Agent...
bypass-mode-label = 跳過確認
bypass-mode-tooltip = 工具審批繞過已開啟：本次執行將跳過工具確認。
chat-file-picker-unavailable = File picker is not available in this mode
chat-switch-session-confirm-title = Switch Session
chat-switch-session-confirm-message = A task is currently running. Switching sessions will cancel the current execution. Are you sure?
chat-switch-session-confirm-ok = Switch
chat-switch-session-confirm-cancel = Cancel
chat-status-approving = 等待審批...
# 思考過程與工具呼叫
# Chat Input
chat-input-placeholder = Shift + Enter 換行
chat-input-placeholder-reader = Shift + Enter 換行
chat-input-attach-zotero-item = 附加 Zotero 條目
chat-input-send = 發送 (Enter)
chat-input-pick-data-file = 選擇資料檔案（CSV/JSON/TXT）
attachment-quote = 引用
attachment-image = 圖片
attachment-zotero-item = Zotero 條目
attachment-unknown = 附件
quote-page-label = 第 { $page } 頁
collection-chip-label = 文獻集
collection-chip-items-count = { $count } 篇文獻

# Item Picker
item-picker-title = 選擇文獻條目
item-picker-search-placeholder = 搜尋標題或作者...
item-picker-attach = 附加 { $count } 個條目
item-picker-no-results = 未找到匹配條目
item-picker-selected-count = 已選 { $count } 個條目

# Model Quick Switch
model-switch-label = 模型: { $name }
model-switch-success = 已切換到 { $name }
model-switch-error = 切換模型失敗
# Progress Bar
progress-working = AI 正在工作...
progress-failed = 執行失敗
progress-error-prefix = 錯誤: { $message }
progress-status-processing = 正在處理...

# Export Dialog
export-title = 導出聊天
# Agent & Progress
agent-executing = 正在執行 { $name }...
agent-max-iterations-reached = 已達到最大迭代次數，任務可能尚未完成。如需繼續，請發送指令。
agent-tool-only-response = 已執行工具操作，但模型未提供文字總結。你可以追問細節或繼續對話。
agent-cancelled-with-tools = 執行已取消，但部分工具已經執行。其執行記錄保留在下方。
progress-executing = 正在執行 { $name }...
progress-complete = { $name } 完成
progress-failed-with-name = { $name } 失敗: { $error }
progress-duration = { $minutes }分{ $seconds }秒
progress-duration-seconds = { $seconds }秒
task-executing = 正在執行任務: { $title }
taskcontext-title = 研究情境
taskcontext-create = 新建情境
taskcontext-label-placeholder = 你在做什麼？
taskcontext-scale = 尺度
taskcontext-scale-ephemeral = 即興
taskcontext-scale-short = 短期任務
taskcontext-scale-reusable = 可複用流程
taskcontext-scale-long = 長期專案
taskcontext-close = 關閉情境
taskcontext-empty = 沒有活躍的研究情境。建立一個來歸組相關的文獻、筆記和會話。

# Cron Presets
cron-preset-daily-summary-name = 每日閱讀總結
cron-preset-daily-summary-desc = 每天早上總結昨天添加到庫中的文獻，給出每篇的核心要點
cron-preset-weekly-duplicates-name = 每週重複檢查
cron-preset-weekly-duplicates-desc = 每週一檢查庫中可能的重複文獻條目
cron-preset-weekly-summary-name = 每週研究進展
cron-preset-weekly-summary-desc = 每週五生成本週研究進展摘要
cron-preset-monthly-cleanup-name = 每月庫整理
cron-preset-monthly-cleanup-desc = 每月1號檢查未分類文獻和空筆記
cron-preset-daily-note-review-name = 每日筆記回顧
cron-preset-daily-note-review-desc = 每天早上回顧最近的筆記，生成知識連接
# Context Pane
context-pane-no-summary = 暫無摘要
item-section-ai-pane-head-text =
    .label = AI 洞察
item-section-ai-pane-sidenav-tooltip =
    .tooltiptext = AI 生成的內容和操作
# Item Tree
itemtree-status-label = AI 狀態
itemtree-keywords-label = AI 關鍵詞
itemtree-analyzing = AI 分析中...
itemtree-analysis-failed = 分析失敗
itemtree-status-analyzed = 已分析
itemtree-related-items = 相關條目
itemtree-items-count = 個條目
itemtree-jif-label = 影響因子
itemtree-quartile-label = JCR 分區
itemtree-cass-quartile-label = 中科院分區
itemtree-citations-label = 被引數
itemtree-warning-label = 預警

# Tools
tools-open-chat = 打開 Leadero 聊天
pipeline-category-experiment = 實驗
pipeline-category-computational = 計算
pipeline-category-analysis = 分析
pipeline-category-sop = SOP
pipeline-category-custom = 自訂
pipeline-category-mixed = 混合
pipeline-category-uncategorized = 未分類
pipeline-default-protocol-name = 未命名方法
pipeline-default-pipeline-name = 未命名流程
pipeline-default-pipeline-notes-heading = 備註
pipeline-default-pipeline-steps-heading = 步驟
pipeline-dashboard-empty-title = 選擇左側的方法或流程
pipeline-dashboard-empty-desc = 或點擊 + 新增
pipeline-load-failed = 載入失敗
pipeline-detail-load-failed = 詳情載入失敗
pipeline-load-failed-pipeline = 流程載入失敗
pipeline-save-failed-pipeline = 流程儲存失敗
pipeline-load-failed-protocol = 協議載入失敗
pipeline-save-failed-protocol = 協議儲存失敗
pipeline-protocol-not-found = 找不到方法
pipeline-pipeline-not-found = 找不到流程
pipeline-field-purpose = 目的
pipeline-field-tags = 標籤
pipeline-tags-placeholder = 逗號分隔的標籤
pipeline-section-parameters = 參數字典
pipeline-section-steps = 步驟
pipeline-sidebar-new = + 新建
pipeline-sidebar-no-items = 暫無條目
pipeline-sidebar-no-items-desc = 還沒有方法或流程
pipeline-sidebar-section-pipeline = 流程
pipeline-sidebar-section-protocol = 方法
pipeline-add-param = + 新增參數
pipeline-remove-param = 移除參數
pipeline-add-step = + 新增步驟
pipeline-remove-step = 移除步驟
pipeline-step-text-placeholder = 步驟描述
pipeline-step-duration-placeholder = 時長
pipeline-saving = 儲存中…
pipeline-save-with-snapshot = 儲存（建立版本快照）
pipeline-editor-change-summary = UI 編輯
pipeline-protocol-saved = 方法已儲存
pipeline-pipeline-saved = 流程已儲存
pipeline-parse-error-prefix = 解析錯誤
pipeline-parse-failed = 解析 markdown 失敗
pipeline-parse-failed-preview = 解析失敗 — 請修正左側 markdown
pipeline-empty-markdown = Markdown 為空 — 請在左側輸入
pipeline-markdown-source = Markdown 源
pipeline-markdown-placeholder = # 流程名稱    ## 步驟    1. 步驟一 @方法[方法-id] 參數: 鍵=值    2. 步驟二
pipeline-sidebar-search-placeholder = 搜尋方法或流程...
pipeline-sidebar-tags-title = 標籤
pipeline-sidebar-tags-empty = 尚無標籤
pipeline-sidebar-new-method = 新方法
pipeline-sidebar-new-workflow = 新流程
pipeline-tree-group-workflows = 流程
pipeline-tree-group-independent = 獨立方法 ({ $count })
pipeline-tree-deleted-method = 已刪除的方法
pipeline-tree-no-match = 無符合項
pipeline-detail-referenced-by = 被引用於
pipeline-detail-includes-methods = 包含方法
pipeline-detail-not-referenced = 尚未被任何流程引用
pipeline-detail-no-methods = 在編輯器裡用 @方法名 新增
pipeline-parse-preview = 解析預覽
pipeline-untitled = （未命名）
pipeline-detail-title = 詳情
pipeline-detail-select-prompt = 選擇條目查看詳情
pipeline-detail-not-found = 未找到條目
pipeline-detail-created = 建立
pipeline-detail-updated = 更新
pipeline-detail-executions = 執行
pipeline-detail-version-history = 版本歷史
pipeline-detail-no-versions = 暫無歷史
pipeline-param-value-aria = 參數值 ({ $type })
pipeline-param-key-aria = 參數名
# ── Cron 定時訊息 對話方塊 ──
cron-dialog-title = Leadero — Cron 定時訊息
cron-btn-add = + 新增任務
cron-panel-title = 定時任務
cron-name-placeholder = 任務名稱
cron-schedule-hint = Cron 表達式（如 0 * * * * = 每小時）
cron-message-placeholder = 任務執行時傳送的訊息
cron-run-now = 立即執行
cron-run-now-done = 任務已觸發
cron-edit-title = 編輯任務
cron-schedule-cron = Cron 運算式
cron-schedule-delay = 延遲（分鐘）
cron-next-run = 下次執行
cron-btn-delete = 刪除
cron-empty = 沒有定時任務。建立一個來自動化重複的研究操作。
cron-btn-enable = 啟用
cron-btn-disable = 停用
cron-btn-run = 立即執行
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
cron-form-expr-placeholder = 分 時 日 月 週（例如：0 9 * * *）
cron-form-time-daily-prefix = 每天
cron-form-time-weekly-prefix = 每週
cron-form-interval-prefix = 每隔
cron-form-interval-suffix = 小時
cron-form-message-label = 訊息內容（Agent 將執行此指令）
cron-form-message-placeholder = 例如：檢索過去24小時 ArXiv 上 cs.CL 分類的新論文，用中文總結摘要
cron-form-soul-label = 執行身份
cron-form-test = 測試執行
cron-feedback-api-unavailable = API 不可用
cron-feedback-name-required = 請輸入任務名稱
cron-feedback-message-required = 請輸入訊息內容
cron-feedback-save-success = 儲存成功 ✓
cron-feedback-save-failed = 儲存失敗
cron-feedback-test-running = 測試執行中...
cron-feedback-test-success = 測試成功 ✓
cron-feedback-test-failed = 測試失敗
cron-delete-confirm = 確定要刪除任務「{ $name }」嗎？此操作無法復原。
cron-default-soul = 預設助手
cron-last-run-prefix = 上次執行：
cron-next-run-prefix = 下次執行：
cron-error-prefix = 錯誤：
cron-alert-success-prefix = ✓
cron-alert-error-prefix = ✗
# Menu
menu-build-qa-index = 建構 Q&A 索引
reader-copilot-name = 閱讀器助手
synthesis-agent-name = 跨論文分析師
digest-agent-name = 批註綜合器

# Clipboard (P0-1)
clipboard-read-desc = 從系統剪貼板讀取文本
clipboard-empty = 剪貼板爲空或不包含文本
clipboard-permission-denied = 剪貼板訪問被拒絕。請在瀏覽器/Zotero 設置中授予權限。
clipboard-error = 無法訪問剪貼板
clipboard-disabled = 剪貼板訪問已在 Leadero 安全設置中禁用

# Translation (P0-2)
translate-text = 翻譯文本
translate-error = 翻譯失敗
translate-quota-error = AI API 配額已超限。請檢查你的 API 密鑰或賬單。
translate-ai-not-configured = AI 服務未配置。請在偏好設置 → AI 中設置 API 密鑰。
translate-invalid-model = 模型 '{model}' 無效或當前服務不支持。
language-auto = 自動偵測

# Translate panel
translate-panel-title = 翻譯
translate-panel-error = 翻譯失敗

# Reader sections (native Zotero sidebar)
translate-section-tooltip = 翻譯選中文本
translate-select-text = 在 PDF 中選擇要翻譯的文字
translate-source-label = 原文
translate-refresh-selection = 重新選取
translate-target-lang-placeholder = 目標語言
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
paper-graph-no-pdf = 閱讀器中未開啟 PDF
paper-graph-no-relations = 未找到該論文的引用關係

# ============================================================
# Tools (65 builtin) - Auto-generated i18n entries
# ============================================================

tool-get-item-name = 獲取條目詳情
tool-get-item-desc = 通過 ID 獲取特定 Zotero 條目的詳細信息。


tool-get-annotations-name = 獲取批註
tool-get-annotations-desc = 從特定條目的 PDF 附件中獲取所有批註（高亮、筆記）。




tool-delete-note-desc = 通過 ID 刪除筆記。

tool-trash-name = 回收站管理
tool-search-items-name = 搜尋文庫條目
tool-manage-attachments-name = 管理附件
tool-inspect-library-name = 檢視文庫
tool-manage-saved-searches-name = 管理已儲存搜尋
tool-relate-items-name = 關聯條目
tool-read-document-name = 閱讀文獻
tool-write-note-name = 編寫筆記
tool-create-item-name = 建立條目
tool-check-retractions-name = 檢查撤稿
tool-modify-items-name = 批量修改條目
tool-manage-tags-name = 管理標籤
tool-manage-duplicates-name = 管理重複條目
tool-delete-item-desc = 從 Zotero 庫中永久刪除一個或多個條目。此操作不可撤銷。支持批量操作。重要：刪除前必須與用戶確認。



tool-manage-collections-name = 管理收藏夾
tool-create-collection-desc = 在庫中創建新收藏夾。


tool-list-collections-desc = 列出庫中的所有收藏夾。



tool-delete-collection-desc = 從庫中刪除收藏夾。收藏夾內的條目會被保留——僅刪除容器。重要：刪除前必須告知用戶收藏夾名稱及其包含的條目數量，並詢問"確定嗎？"

tool-search-online-papers-name = 搜索學術文獻
tool-search-online-papers-desc = 同時搜索所有學術數據庫（OpenAlex、Semantic Scholar、CrossRef、arXiv、bioRxiv、CORE、Europe PMC）。結果按 DOI 去重。返回最全面的論文集，儘可能提供 PDF/開放獲取鏈接。用於廣泛的文獻發現。

tool-search-web-name = 搜索網頁
tool-search-web-desc = 使用搜索引擎（DuckDuckGo、Brave、Tavily、SerpAPI/Google、Google Custom Search）搜索網頁。返回標題、URL 和摘要。用於一般網頁搜索、查找非學術資源或獲取最新信息。

tool-visit-webpage-name = 訪問網頁
tool-visit-webpage-desc = 訪問指定 URL 並提取其主要文本內容。返回頁面標題、去除模板噪聲後的正文、字數統計和章節標題。


tool-manage-feeds-name = 管理 RSS 訂閱
tool-rss-subscribe-desc = 訂閱新 RSS/Atom 源。新文章將自動添加到 Zotero 庫。

tool-rss-list-feeds-desc = 列出所有 RSS 訂閱，包含條目統計和最後更新信息。

tool-rss-update-feed-desc = 手動更新特定 RSS 源以立即獲取新文章。

tool-rss-list-items-desc = 列出 RSS 源的文章。可按未讀狀態過濾並限制結果數量。

tool-discover-rss-feeds-name = 從 URL 發現 RSS 源
tool-discover-rss-feeds-desc = 通過解析網頁的 <link rel='alternate'> 標籤從網頁發現 RSS/Atom 源鏈接。當你知道網站 URL 但不知道確切 feed URL 時使用此功能。

tool-download-and-attach-pdf-name = 查找並附加 PDF
tool-download-and-attach-pdf-desc = 自動查找並下載庫條目的開放獲取 PDF。查詢 Unpaywall、OpenAlex、Semantic Scholar、arXiv、bioRxiv 和 Sci-Hub。如果條目已有 PDF 則跳過（除非 force=true）。



tool-trace-citation-chain-name = 獲取引用鏈
tool-trace-citation-chain-desc = 追蹤論文的引用鏈：查找它引用了哪些論文以及哪些論文引用了它。使用 Semantic Scholar API。同時檢查被引用/相關論文是否已存在於 Zotero 庫中。


tool-search-annotations-name = 跨論文搜索批註
tool-search-annotations-desc = 使用語義相似性跨論文搜索批註/高亮。即使在不同論文中也能找到相關段落。

tool-draft-review-name = 起草文獻綜述
tool-draft-review-desc = 從收藏夾中的論文生成文獻綜述草稿。提供結構化數據（論文、主題、時間線）供 AI 編寫連貫綜述。

tool-find-research-gaps-name = 查找研究空白
tool-find-research-gaps-desc = 分析收藏夾中的論文以識別探索不足的研究領域、方法學空白和新研究機會。

tool-generate-hypotheses-name = 生成研究假設
tool-generate-hypotheses-desc = 基於收藏夾中現有文獻生成可測試的研究假設。識別空白並提出實驗建議。







tool-link-citations-name = 連結引用
tool-link-citations-desc = 從 PDF 提取參考文獻並自動連結文獻庫中的匹配條目。


tool-export-notes-name = 導出筆記
tool-export-notes-desc = 以各種格式導出筆記。


tool-explain-text-name = 解釋文本（上下文）
tool-explain-text-desc = 在父論文上下文中解釋選中的文本。返回論文元數據和附近的批註。

tool-summarize-section-name = 總結論文章節
tool-summarize-section-desc = 通過從頁碼範圍提取文本來總結論文的特定章節。

tool-analyze-paper-figures-name = 分析論文圖表
tool-analyze-paper-figures-desc = 使用視覺 AI 提取並分析論文 PDF 中的所有圖表。返回每張圖片及其 AI 生成的描述、標籤和解讀。有助於理解方法論和結果可視化。

tool-extract-paper-images-name = 提取論文圖片
tool-extract-paper-images-desc = 從論文的 PDF 附件中提取所有圖像並返回爲 base64 數據 URL。在分析圖表或需要原始圖像數據之前使用此功能。

tool-extract-paper-keywords-name = 提取論文關鍵詞
tool-extract-paper-keywords-desc = 從論文標題、摘要和文本中提取關鍵術語和短語。使用統計 n-gram 分析（零成本）或 AI 增強提取。

tool-extract-paper-references-name = 提取論文參考文獻
tool-extract-paper-references-desc = 從論文的參考文獻部分提取參考文獻。返回作者、標題、年份、DOI（如可檢測）。

tool-score-paper-name = 論文質量評分
tool-score-paper-desc = 使用啓發式指標（引用次數、時效性、期刊）或 AI 評估來評估論文的質量、影響力和相關性。

tool-qa-cross-papers-name = 跨論文問答
tool-qa-cross-papers-desc = 通過語義搜索使用多篇論文回答特定問題。

tool-compare-papers-name = 比較論文
tool-compare-papers-desc = 在特定方面（方法、結論、發現、總體）比較兩篇論文。

tool-cluster-annotations-name = 批註主題聚類
tool-cluster-annotations-desc = 使用語義相似性將多篇論文的批註按主題分組。

tool-synthesize-notes-name = 綜合批註筆記
tool-synthesize-notes-desc = 從聚類批註中生成結構化筆記。

tool-task-create-name = 創建任務
tool-task-create-desc = 創建用於跟蹤的新任務。

tool-task-list-name = 列出任務
tool-task-list-desc = 列出任務，可按狀態、優先級、標籤或搜索查詢過濾。

tool-task-get-name = 獲取任務詳情
tool-task-get-desc = 獲取特定任務的詳細信息。

tool-task-update-name = 更新任務
tool-task-update-desc = 更新任務屬性，包括狀態、優先級、標籤等。

tool-task-delete-name = 刪除任務
tool-task-delete-desc = 刪除任務。此操作不可撤銷。

tool-task-stats-name = 獲取任務統計
tool-task-stats-desc = 獲取任務統計信息，包括按狀態、優先級和截止日期的計數。

tool-task-search-name = 搜索任務
tool-task-search-desc = 按標題和描述搜索任務。

tool-read-clipboard-name = 讀取剪貼板
tool-read-clipboard-desc = 從系統剪貼板讀取文本。

tool-translate-text-name = 翻譯文本
tool-translate-text-desc = 使用 AI 將文本翻譯爲目標語言。支持獨立模型配置。

# 資料源檔案工具（datasource-mgmt agent）
tool-read-file-name = 讀取檔案
tool-read-file-desc = 從絕對路徑讀取文字內容
tool-parse-csv-name = 解析 CSV 檔案
tool-parse-csv-desc = 將 CSV 檔案解析為結構化行
tool-parse-json-name = 解析 JSON 檔案
tool-parse-json-desc = 解析 JSON 檔案，支援 jsonPointer 提取子節點
tool-validate-data-name = 校驗資料源行
tool-validate-data-desc = 按目標資料源 schema 將行分桶為四類校驗結果

# ============================================================
# Prompts (22 builtin) - Auto-generated i18n entries
# ============================================================
prompt-analyze-paper-name = 深度論文分析
prompt-analyze-paper-desc = 對論文進行批判性深度分析，包括研究空白、方法論評估、優缺點及未來方向。

prompt-annotation-synthesis-name = 批註綜合
prompt-annotation-synthesis-desc = 對多篇論文的批註進行主題聚類和綜合。

prompt-attachment-management-name = 附件檢查
prompt-attachment-management-desc = 檢查文獻附件完整性，識別缺失的 PDF 並嘗試補充。

prompt-collection-reorganize-name = 收藏夾整理
prompt-collection-reorganize-desc = 分析並優化 Zotero 收藏夾結構，提供智能整理建議。

prompt-cross-paper-compare-name = 跨論文比較
prompt-cross-paper-compare-desc = 從方法論、結論和發現等維度對兩篇或多篇論文進行結構化比較。

prompt-export-bibliography-name = 導出參考文獻
prompt-export-bibliography-desc = 按指定格式和範圍導出參考文獻列表，支持多種引用樣式。

prompt-paper-structure-name = 論文結構解析
prompt-paper-structure-desc = 解析論文章節結構，提取各部分的摘要和關鍵句。
prompt-smart-annotation-name = 智能標註工作流
prompt-smart-annotation-desc = AI 批量標註論文關鍵句、彙總高亮為筆記、為標註添加 AI 評論。

prompt-generate-notes-name = 生成學習筆記
prompt-generate-notes-desc = 爲論文生成結構化學習筆記，包括核心論點、引文和方法論筆記。

prompt-grandma-explainer-name = 用大白話解釋論文
prompt-grandma-explainer-desc = 用通俗易懂的語言向奶奶解釋這篇論文，中英雙語，使用日常類比。

prompt-hypothesis-generation-name = 假設生成
prompt-hypothesis-generation-desc = 基於現有文獻生成可驗證的研究假設，探索創新方向。

prompt-knowledge-graph-name = 知識圖譜
prompt-knowledge-graph-desc = 分析論文之間的引用關係和主題聯繫，構建領域知識圖譜。

prompt-literature-review-name = 文獻綜述
prompt-literature-review-desc = 基於指定收藏夾或多篇論文生成結構化文獻綜述。

prompt-manage-citations-name = 引文管理
prompt-manage-citations-desc = 檢查並完善文獻元數據，修復不完整的引用信息。


prompt-new-paper-triage-name = 新論文分類
prompt-new-paper-triage-desc = 評估 Zotero 庫中新添加的論文，自動分類和優先級排序。

prompt-polish-article-name = 論文潤色
prompt-polish-article-desc = 潤色學術論文語言，提升表達、語法、學術術語和可讀性。

prompt-reading-progress-name = 閱讀進度
prompt-reading-progress-desc = 跟蹤論文閱讀狀態，生成閱讀報告和待辦計劃。

prompt-research-clarification-name = 研究問題澄清
prompt-research-clarification-desc = 系統化澄清和細化模糊的研究問題，明確核心概念、邊界和假設。
prompt-research-execution-name = 深度研究
prompt-research-execution-desc = 引導 AI 自主執行連續深度研究循環。
prompt-research-review-name = 研究審校（批判性思維）
prompt-research-review-desc = Phase 5 審校階段 — 對研究報告進行嚴格的學術批判性審查。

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
research-phase-lost = 該研究的進度資料已遺失，請使用 /research 重新開始。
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
research-status-failed = 失敗
research-status-completed = 已完成
research-status-cancelled = 已取消
research-collection-prefix = [研究]
research-sub-collection-name = DeepResearchMaterial
research-paused-resumable = 研究已暫停（可繼續）
research-paused-can-resume = 研究已暫停，可稍後繼續。
research-paused-quota = 研究已暫停（API配額用盡）
research-paused-quota-detail = 研究已暫停（API配額用盡，切換模型後可繼續）
research-paused-generic = 研究已暫停
research-paused-with-error = 研究已暫停: { $error }
research-detail-title = 任務詳情
research-detail-created = 建立時間
research-detail-elapsed = 已用時間
research-detail-current-phase = 當前階段
research-config-title = 研究設定
research-config-model = 模型
research-config-scope = 研究範圍
research-config-field = 領域
research-config-collection = 來源集合
research-config-keywords = 關鍵詞
research-truncated-notice = [內容因長度限制截斷，完整證據已歸檔到 Zotero 筆記，可用 get-item-notes 讀取]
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
research-warning-cross-soul-skipped = 同行審查未執行（{ $detail }），報告未經 peer review，結論可靠性可能受影響
research-warning-cross-soul-skipped-short = 同行審查已跳過——報告過短，無法進行有意義的審查（目前 { $length } 字元，最少需 { $minimum } 字元），報告未經 peer review
research-warning-cross-soul-timeout = 審查者在時限內（5 分鐘）未回傳結果
research-warning-cross-soul-degraded-parse = 跨靈魂審查產生了無法解析的非結構化輸出（JSON 解析失敗），審查意見可能不完整，請人工複核報告
research-warning-correction-skipped = 修正計畫生成失敗（{ $detail }），審查者提出的修正步驟未執行
research-warning-evidence-restore-failed = 證據鏈恢復失敗（{ $detail }），信念修正（BeliefRevisor）可能不完整
research-warning-fallback-report = 報告由分節草稿拼裝（審查階段未完成）。引用校驗：{ $invalid } 條無效、{ $unverified } 條未讀、{ $lowSim } 條低相似度已移除。置信度反映的是未經審查的草稿。
research-caveat-expert-review-required = 本報告由 AI 輔助生成。引用已檢查存在性和元資料完整性，聲明已檢查與來源的詞彙重疊。但解讀正確性、證據平衡性（選擇性偏倚）和時效性未經獨立驗證。發表或依賴前，每條聲明必須由領域專家對照來源核對。
research-warning-report-note-save-failed = 報告 Note 儲存失敗（{ $detail }），報告內容已顯示在下方
research-warning-metadata-title-mismatch = itemId:{ $itemId } 附近疑似捏造標題：AI 寫的是「{ $aiSaid }」，但 Zotero 記錄為「{ $zoteroSays }」{ $detail }
research-warning-metadata-year-mismatch = itemId:{ $itemId } 附近疑似捏造年份：AI 寫的是 { $aiSaid }，但 Zotero 記錄為 { $zoteroSays }
search-error-serper-quota = Serper credits/quota 耗盡，請在設定中切換 web search provider（如 duckduckgo/bing-html 免費 scrape）
pipeline-warning-quality-gate-failed = 品質檢查未完成（{ $detail }），部分品質指標未評估

# Approval Card
approval-card-block = 阻止
approval-card-allow-once = 允許一次
approval-card-allow-session = 本次會話允許
approval-card-auto-reject-hint = 5 分鐘內未操作將自動拒絕

# Continuation Card
continuation-card-title = 任務仍在進行中
continuation-card-desc = 已執行 { $iterations } 輪，是否繼續？
continuation-card-continue = 繼續執行
continuation-card-stop = 停止並總結


prompt-rss-review-name = RSS 訂閱回顧
prompt-rss-review-desc = 快速瀏覽所有 RSS/Atom 訂閱的最新內容，生成結構化摘要。

prompt-summarize-pdf-name = 論文摘要
prompt-summarize-pdf-desc = 結構化總結論文的研究問題、方法論、發現和意義。

prompt-systematic-review-name = 系統性綜述
prompt-systematic-review-desc = 按照學術標準進行系統性文獻綜述，支持 PRISMA 工作流。

prompt-tag-cleanup-name = 標籤清理
prompt-tag-cleanup-desc = 分析並整理 Zotero 標籤系統，識別問題並批量修復。

prompt-writing-assistant-name = 寫作助手
prompt-writing-assistant-desc = 就學術論文的結構、邏輯、語言和引用提供改進建議。

prompt-format-review-name = 格式審查與修正
prompt-format-review-desc = 對照期刊格式規範審查論文，生成違規報告並輸出格式修正版 DOCX。支援 PDF、LaTeX 和 DOCX 作為格式模板。

# ============================================================
# Preferences Script - i18n entries
# ============================================================

tool-no-provider = 未設定 AI 提供者
tool-empty-response = AI 回傳了空回應
tool-exec-failed = Prompt 工具執行失敗：{ $message }
prefs-cannot-edit-builtin = 無法編輯：此模板爲內置模板，或文件路徑未知。
prefs-prompts-dir-required = 請先設置自定義模板目錄
# Reader Context Menu
reader-action-explain = AI 解釋
reader-action-translate = AI 翻譯
reader-action-summarize = AI 摘要
reader-action-find-related = 查找相關
reader-action-generate-citation = 生成引用
reader-selection-bar-label = 選取文字操作
reader-selection-explain-prompt = 請結合本文語境解釋這段文字：\n\n{ $text }
reader-selection-summarize-prompt = 請簡要總結這段文字：\n\n{ $text }
reader-selection-translate-prompt = 請翻譯這段文字並解釋其中的關鍵術語：\n\n{ $text }
reader-notification-citation-copied = 引用已複製到剪貼板
# Font Scale
# Agent Undo
undo-success = 撤銷成功
undo-failed = 撤銷失敗
undo-nothing = 沒有可撤銷的操作
undo-action-undone = { $description } — 已撤銷
chat-error-load-image = 圖片載入失敗
chat-error-file-too-large = 檔案過大（上限 { $size }）
chat-error-drop-items = 載入 Zotero 項目失敗

# Citation Jump Navigation
# Query Rewrite
search-query-rewrite-desc = 在檢索前將模糊問題改寫為最佳化搜尋關鍵字

# Send PDF Page
# Review Card
review-card-title = 搜尋結果
review-card-select-all = 全選
review-card-deselect-all = 取消全選
review-card-import = 匯入選取
review-card-save-note = 儲存為筆記
review-card-importing = 正在匯入
review-card-import-summary = 已匯入 { $success }/{ $total } 項
review-card-import-failed = 匯入失敗
review-card-import-failed-items = { $count } 項匯入失敗

# Diff Preview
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

note-version-title = 筆記版本
# Quick Actions (LLM-free)

# ── Item Pane: Paper Graph Section ──
graph-section-header = 引文圖譜
graph-section-tooltip = 選中文獻的引文圖譜

# ── Paper Graph Window ──
leadero-pg-window =
    .title = 引文圖譜


discovery-title = 領域追蹤
discovery-empty-title = 還沒有研究領域

# ── Page Monitor (Tracking) ──
leadero-tracking-window =
    .title = 頁面監控
tracking-tab-events = 事件流
tracking-events-title = 追蹤事件
tracking-events-load-failed = 載入追蹤事件失敗
tracking-events-loading = 載入中…
tracking-events-empty-title = 尚無追蹤事件
tracking-events-empty-desc = 當你追蹤的來源（學者、網頁、倉庫）產生變化時，會顯示在這裡。
tracking-events-mark-read = 標記已讀
tracking-events-mark-all-read = 全部已讀
tracking-events-filtered-by = 已篩選：{ $name }
tracking-events-show-all = 顯示全部
tracking-change-type-new_publication = 新論文
tracking-change-type-content = 內容變化
tracking-change-type-metadata = 元資料變化
tracking-change-type-release = 新版本
tracking-change-type-new_citations = 新引用
tracking-change-type-retraction = 撤稿
tracking-change-type-semantic = 語意變化
tracking-change-type-custom = 自訂變化
tracking-kind-topic = 主題
tracking-source-openalex-venue = 期刊源
tracking-source-library-watch = 文庫守望
tracking-source-pypi = PyPI 版本
tracking-source-huggingface = HuggingFace
tracking-source-clinicaltrials = 臨床試驗
tracking-entities-title = 追蹤對象
tracking-entities-loading = 正在載入追蹤對象…
tracking-entities-load-failed = 載入追蹤對象失敗
tracking-entities-empty-title = 暫無追蹤對象
tracking-entities-empty-desc = 你追蹤的學者、論文（引用監控）、網頁會顯示在這裡。追蹤在實體被發現時自動開始。
tracking-entities-check-now = 立即檢查
tracking-entities-check-sent = 正在檢查 { $name }…
tracking-kind-person = 學者
tracking-kind-organization = 機構
tracking-kind-venue = 期刊/會議
tracking-kind-work = 作品
tracking-kind-item = 條目
tracking-kind-custom = 自訂
tracking-kind-method = 方法
tracking-kind-other = 其他
tracking-source-url = 網頁
tracking-source-github = GitHub
tracking-source-orcid = ORCID
tracking-source-openalex-author = OpenAlex
tracking-source-openalex-institution = 機構
tracking-source-arxiv = arXiv
tracking-source-semantic-scholar = S2 訂閱
tracking-source-citations = 引用
tracking-source-patent = 專利
tracking-source-rss = RSS
tracking-source-custom = 自訂
tracking-source-llm = LLM
tracking-source-other = 來源
tracking-targets-title = 監控目標
tracking-add-title = 新增監控頁面
tracking-frequency = 檢查頻率
tracking-frequency-manual = 僅手動
tracking-frequency-hourly = 每小時
tracking-frequency-daily = 每天
tracking-frequency-weekly = 每週
tracking-frequency-manual-hint = 只在你點擊"立即檢查"時檢查
tracking-frequency-hourly-hint = 每小時檢查一次
tracking-frequency-daily-hint = 每天 9:00 檢查
tracking-frequency-weekly-hint = 每週一 9:00 檢查
tracking-detail-title = 監控詳情

discovery-empty-desc = 建立你的第一個研究領域，開始追蹤研究實體和趨勢

discovery-domains-title = 研究領域
discovery-status-draft = 草稿
discovery-status-mining = 挖掘中
discovery-status-archived = 已歸檔

discovery-create-title = 建立研究領域
discovery-step1-name = 第一步：命名領域
discovery-domain-name = 領域名稱
discovery-review-title = 確認並提交
discovery-group-academic = 學術
discovery-group-industry = 產業
discovery-group-resources = 資源
discovery-tab-funding_agency = 資助機構
discovery-tab-opensource_project = 開源專案
discovery-tab-key_paper = 關鍵論文
discovery-entity-relations-title = 關聯

# Discovery Mining Mode + Follow Frequency
discovery-follow-frequency-label = 跟進更新
discovery-follow-manual = 手動
discovery-follow-daily = 每天
discovery-follow-weekly = 每週
discovery-follow-biweekly = 每兩週
discovery-follow-manual-hint = 隨時在領域詳情頁手動觸發挖掘。
discovery-follow-7days = 每7天
discovery-follow-monthly = 每月
discovery-follow-3months = 每3個月
discovery-cron-config-title = 定時挖掘
discovery-mining-config-title = 挖掘配置
research-copy-success = 已複製到剪貼簿
research-copy-failed = 複製到剪貼簿失敗
reading-sessions-one = 次閱讀
reading-sessions-other = 次閱讀
usage-tokens-label = { $count } 個 token
usage-calls-label = { $count } 次呼叫
paper-graph-citations = { $count } 次引用
brain-domain-general = 通用
brain-dash-title = 學術腦

discovery-mining-title = 知識挖掘
discovery-mining-info-title = 關於知識挖掘
discovery-mining-info-desc = AI 將自動搜尋、識別和關聯該領域的研究實體，包括研究者、機構、技術等。
discovery-detail-title = 領域詳情

usage-title = 用量
# ── Token 用量統計 ──
usage-desc = 追蹤你在所有功能中的 AI API 消耗
usage-total-tokens = 總 Token 數
usage-total-calls = API 呼叫
usage-by-model = 按模型
usage-by-feature = 按功能
usage-by-soul = 按智慧體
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
usage-trend-vs-last-month = 較上月
usage-cache-hit-rate = 命中率 { $rate }%

# Reading Dashboard — Zero-state meta lines
reading-no-reading-yet = 今天還沒讀
reading-start-today = 今天開始吧！

# Reading Dashboard — Paper list
usage-show-all = 顯示全部 { $count } 條
usage-show-less = 收起

# Usage Dashboard — Error & Retry
usage-load-error = 載入用量資料失敗

# Usage Dashboard — Heatmap

# Usage Dashboard — Table Headers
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
usage-feature-subagent = 子智慧體
usage-feature-unknown = 未知
usage-by-item = 按條目
usage-by-collection = 按集合
usage-empty-tab = 此分類暫無資料
usage-empty-model = 尚無按模型的用量資料——產生用量後此處會出現
usage-empty-feature = 尚無按功能的用量資料——產生用量後此處會出現
usage-empty-soul = 尚無按智能體的用量資料——產生用量後此處會出現
usage-empty-item = 尚無按條目的用量資料——產生用量後此處會出現
usage-empty-collection = 尚無按集合的用量資料——產生用量後此處會出現

# Collapsible
markdown-expand-full = 展開全文

# Code Block
codeblock-show-all = 顯示全部 ({ $count })
codeblock-collapse = 收起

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
btn-open = 開啟
btn-show-more-results = 顯示更多 { $count } 筆結果
metrics-title = 關鍵指標
metrics-empty = 未在此文獻中找到可量化的指標。
chat-status-generating = 產生中

# Argument Display
arg-badge-items = { $count } 項
arg-badge-more = +{ $count } 更多
arg-badge-fields = { $count } 個欄位

# Token Usage
token-usage-format = { $input } 入 / { $output } 出

# Tool Labels
tool-label-search-papers = 搜尋論文
tool-label-web-search = 網頁搜尋
tool-label-search-items = 搜尋文獻庫
tool-label-modify-items = 批量修改條目
tool-label-read-document = 閱讀文獻
tool-label-manage-attachments = 管理附件
tool-label-inspect-library = 檢視文庫
tool-label-manage-saved-searches = 管理已儲存搜尋
tool-label-relate-items = 關聯條目
tool-label-manage-trash = 回收站管理
tool-label-write-note = 編寫筆記
tool-label-create-item = 建立條目
tool-label-check-retractions = 檢查撤稿
tool-label-manage-collections = 管理收藏夾
tool-label-manage-tags = 管理標籤
tool-label-manage-duplicates = 管理重複條目
tool-label-manage-feeds = 管理 RSS 訂閱
tool-label-visit-page = 造訪網頁
tool-label-citation-chain = 引用鏈
tool-label-search-annotations = 搜尋批註
tool-label-item-details = 條目詳情
tool-label-get-notes = 取得筆記
tool-label-get-annotations = 取得批註
tool-label-pdf-layout = PDF 佈局
tool-label-pdf-tables = PDF 表格
tool-label-pdf-body = PDF 正文
tool-label-structure = 論文結構
tool-label-parse-pdf = 解析 PDF
tool-label-images = 擷取圖片
tool-label-keywords = 擷取關鍵詞
tool-label-references = 擷取參考文獻
tool-label-attach-pdf = 附加 PDF
tool-label-download-pdf = 下載 PDF
tool-label-web-snapshot = 網頁快照
tool-label-move-collection = 移動到分類
tool-label-suggest-tags = 推薦標籤
tool-label-backlinks = 尋找反向連結
tool-label-trends = 趨勢分析
tool-label-recommend-papers = 推薦論文
tool-label-summarize = 總結
tool-label-graph = 關係圖譜
tool-label-fulltext-qa = 全文問答
tool-label-figures = 圖表分析
tool-label-generate-image = 生成圖片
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
tool-label-execute-code = 執行程式碼
tool-label-export-notes = 匯出筆記
tool-label-retraction = 檢查撤稿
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
tool-label-rss-discover = 發現 RSS
tool-label-rss-read = 閱讀 RSS 文章
tool-label-subtask = 子任務

# Agent Status
status-tokens = { $count } tokens

# Header
header-chat-history = 聊天記錄
header-history = 記錄
header-new-session = 新會話
header-new = 新增
header-export-chat = 匯出對話
header-settings = 設定
export-success = 對話匯出成功
export-error = 匯出對話失敗
export-filename = leadero-chat-{ $date }.md

# Sidebar
sidebar-export-chat = 匯出聊天
sidebar-attach-items = 附加條目

settings-default = 預設
sidebar-agent-label = 智慧體：
# Action Suggestions
action-summarize = 摘要
action-take-notes = 做筆記
action-explain = 解釋
action-explain-selection = 解釋選區
# Drag & Drop
drop-images = 拖放圖片到此處
drop-pdf = 拖放 PDF 到此處
drop-text = 拖放文字檔案到此處
drop-zotero-items = 拖放 Zotero 項目到此處
drop-files = 拖放檔案到此處
drop-item-count = { $count } 項

# In-Conversation Search
chat-search-placeholder = 在對話中搜尋...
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
live-progress-running = 執行中...

# Research Progress
research-progress-title = 深度研究
research-phase-exploration = 初步調研
research-phase-deep-dive = 深度調研
research-phase-outline = 產生大綱
research-phase-writing = 分節撰寫
research-phase-review = 審校
research-phase-exploration-desc = 廣泛調研，識別需要深究的關鍵維度
research-phase-deep-dive-desc = 逐維度深挖，閱讀全文並交叉驗證證據
research-phase-outline-desc = 彙整發現，產生結構化報告大綱
research-phase-writing-desc = 按大綱分節撰寫，引用證據支持論點
research-phase-review-desc = 批判性審校，檢查邏輯、證據與術語一致性
research-writing-progress = 正在撰寫第 { $done }/{ $total } 節
research-flow-title = 執行流程
# Research Project (Domain Discovery mining) — 4-phase pipeline
research-project-phase-exploration = 範圍界定
research-project-phase-investigation = 深度調查
research-project-phase-relation-building = 關係構建
research-project-phase-domain-synthesis = 領域綜合
research-cancel = 取消研究
research-phase-label = 階段 { $index }/{ $total }: { $name }
research-dimension-label = — 維度 { $index }/{ $total }
research-dimensions-title = 研究維度
research-sections-title = 報告章節

# Interrupt Banner (whitebox HITL)
ux3-interrupt-title = 需要審批
ux3-interrupt-approve = 允許
ux3-interrupt-reject = 拒絕
ux3-interrupt-respond = 發送
ux3-interrupt-respond-placeholder = 給 Agent 的指令…
ux3-interrupt-timeout-hint = { $time } 內無操作將自動拒絕

# Home
homepage-tagline = 知識無界，科研自由
homepage-command-panel = View all commands

# Shared fallbacks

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

# Toolbar
toolbar-default-category = 通用

# Sidebar
sidebar-jump-placeholder = 跳轉到會話 ID...
sidebar-jump-not-found = 未找到該會話
sidebar-error-switch-soul = 切換智慧代理人失敗
agent-rail-label = 智慧代理人角色
agent-rail-toggle = 摺疊 / 展開角色列表
action-panel-label = 操作面板
action-panel-title = 待處理操作
# 會話產出追蹤 — agent 本輪對話改了什麼
session-output-title = 本輪產出
session-output-generated-notes =
    { $count ->
        [other] { $count } 篇筆記
       *[other] { $count } 篇筆記
    }
session-output-tool-save-image-as-note = 圖片筆記
session-output-tool-mark-pdf-text = 新增標註
session-output-tool-update-annotation = 更新標註
session-output-tool-delete-annotation = 刪除標註
session-output-tool-auto-annotate-sections = 自動標註
session-output-tool-batch-annotate-comments = 批次評註
session-output-tool-update-item-field = 更新欄位
session-output-tool-set-reading-status = 閱讀狀態
session-output-tool-modify-tags = 修改標籤
session-output-tool-merge-tags = 合併標籤
session-output-tool-link-citations = 連結引文
session-output-tool-import-missing-references = 匯入參考文獻
session-output-tool-resolve-references = 解析參考文獻
session-output-tool-link-extracted-references = 關聯參考文獻
session-output-tool-download-and-attach-pdf = 掛載 PDF
session-output-tool-download-pdf-from-url = 下載 PDF
session-output-tool-attach-web-snapshot = 網頁快照
session-output-tool-score-paper = 論文評分
session-output-tool-format-review = 格式審查
session-output-tool-format-citation = 格式化引文
session-output-tool-export-citations = 匯出引文
session-output-tool-export-bibtex = 匯出 BibTeX
session-output-tool-generate-bibliography = 產生參考文獻表
session-output-tool-delete-item = 刪除條目
session-output-tool-delete-note = 刪除筆記
sidebar-error-export = 匯出對話失敗
sidebar-error-import = 匯入歷史記錄失敗
# 背景任務 (D5)
bg-tasks-title = 背景任務
bg-tasks-cron = 定時任務
bg-tasks-feeds = 訂閱源
bg-tasks-tracking = 變更監控
bg-tasks-empty = 暫無背景任務
bg-tasks-cron-empty = 暫無定時任務
bg-tasks-feeds-empty = 暫無訂閱源
bg-tasks-run-now = 立即執行
bg-tasks-enable = 啟用
bg-tasks-disable = 停用
bg-tasks-refresh-feed = 重新整理訂閱源
bg-tasks-service-cron = 排程服務不可用
bg-tasks-service-tracking = 監控服務不可用
chat-session-title-prefix = 對話

# Action Suggestions (prompt text)
slash-summarize-desc = 總結選中的條目
slash-notes-desc = 為選中的論文做閱讀筆記
slash-explain-desc = 解釋這篇論文的關鍵概念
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

# No-model banner (shown on HomePage when no chat model is configured)
no-model-banner-desc = 尚未設定聊天模型，請先在設定中設定。
no-model-banner-open-settings = 開啟設定

# Semantic Search Panel
semantic-sort-label = 排序
semantic-sort-relevance = 相關性
semantic-sort-date = 日期
semantic-sort-title = 標題
semantic-tab-similar = 尋找相似
semantic-tab-duplicates = 重複偵測
semantic-btn-clear = 清除
semantic-results-header-similar = 相似項目
semantic-results-header-duplicates = 重複偵測
semantic-empty-hint = 輸入查詢以搜尋語義相似的項目
semantic-no-results = 未找到結果。請嘗試降低相似度閾值。
semantic-scan-btn = 掃描文庫中的重複項
semantic-scan-desc = 掃描將比較文庫中所有項目的語義相似度
semantic-scanning = 掃描中：{ $current }/{ $total } ({ $percent }%)
semantic-scan-failed = 掃描失敗：{ $error }
semantic-scope-fulltext = 全文
semantic-section-any = 全部章節
semantic-section-method = 方法
semantic-section-intro = 引言
semantic-section-discussion = 討論
semantic-section-conclusion = 結論
semantic-build-index = 建立全文索引
semantic-build-confirm = 將對全庫 PDF 建立全文索引，可能需要較長時間。繼續？
semantic-build-done = 完成：成功 { $processed } 篇，跳過 { $skipped } 篇，失敗 { $errors } 篇
semantic-build-failed = 建立失敗：{ $error }
semantic-building = 建立中… { $current } / { $total }
semantic-rebuild = 重建
semantic-rebuild-confirm-label = 確認重建
semantic-build-confirm-label = 確認建立
semantic-model-changed-warning = embedding 模型已變更，全文索引需重建
semantic-duplicate-groups = 重複組 ({ $count })
semantic-no-duplicates = 未發現重複項！
semantic-duplicate-item = { $title } + { $count } 個重複項
semantic-results-count = 結果 ({ $count })
semantic-merge-confirm-title = 確認合併
semantic-merge-confirm-message = 將「{ $secondary }」合併到「{ $primary }」？附件、筆記和標籤將被遷移，輔助條目將被刪除。此操作不可撤銷。
semantic-no-active-pane = 沒有活躍的 Zotero 面板
semantic-onboarding-title = 建立索引以開始使用
semantic-onboarding-desc = 你的文庫尚未建立索引。點選「搜尋」分頁中的「建立全文索引」以啟用語義搜尋、相似文獻與重複偵測。

# 期刊搜尋（Hub「期刊」分頁）
journal-mode-metric = 按刊名/ISSN 查指標
journal-mode-discover = 按領域發現
journal-mode-library = 庫內統計
journal-placeholder-metric = 輸入刊名或 ISSN...
journal-placeholder-discover = 輸入研究領域關鍵詞...
journal-placeholder-library = 自動統計庫內期刊
journal-source-local = 本地
journal-source-openalex = OpenAlex
journal-no-data = 本地與 OpenAlex 均無資料
journal-empty-hint = 輸入刊名或 ISSN 查詢期刊指標
journal-predatory-data-year = Beall's list cutoff: Jan 2017
journal-not-found = 未找到該期刊
journal-jcr-section = JCR 指標
journal-cass-section = 中科院分區
journal-risk-section = 風險標記
journal-overview-section = 期刊概況
journal-topics-label = 收稿領域
journal-h-index-label = h 指數
journal-i10-index-label = i10 指數
journal-2yr-citedness-label = 2 年篇均被引
journal-since-year = 創刊於 { $year }
journal-apc-label = 版面費 ${ $amount }
journal-oa-label = 開放獲取
journal-doaj-label = DOAJ 收錄
journal-jif-label = 影響因子
journal-five-year-jif-label = 5 年 IF
journal-jci-label = JCI
journal-quartile-label = JCR 分區
journal-rank-label = 排名
journal-total-cites-label = 總引用
journal-total-articles-label = 總發文
journal-cass-quartile-label = 中科院分區
journal-cass-category-label = 大類
journal-is-top-label = 頂刊
journal-minor-categories-label = 小類
journal-warning-label = 國際預警
journal-predatory-label = 掠奪性
journal-works-count-label = 發文量
journal-h5-index-label = h5 指數
journal-library-count-label = 庫內篇數
journal-results-count = { $count } 本期刊
journal-sort-label = 排序
journal-sort-relevance = 相關性
journal-sort-jif = 影響因子
journal-sort-works = 發文量
journal-sort-h5 = h5 指數
journal-sort-library = 篇數
journal-search-failed = 期刊搜尋失敗：{ $error }

# Multi-agent tasks
multi-agent-task-list-title = 進行中任務
multi-agent-task-list-empty = 暫無進行中任務
multi-agent-task-status-pending = 等待中
multi-agent-task-status-running = 執行中
multi-agent-task-status-failed = 已失敗
multi-agent-task-progress-iteration = 第 { $current } 輪迭代
multi-agent-task-progress-tools = { $count } 次工具呼叫
multi-agent-task-progress-tokens = { $count } tokens
multi-agent-task-queued = 排隊中
multi-agent-busy-in-session = Agent 正在該工作階段中執行任務，請等待目前任務完成。
multi-agent-task-cancel = 取消任務
multi-agent-task-cancel-confirm = 確認取消？
multi-agent-task-cancel-yes = 是
multi-agent-task-cancel-no = 否

# Profile Window
profile-title = 使用者模型
profile-btn-extracting = 提取中...
profile-btn-clear = 清除畫像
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
profile-phase-generating = 生成使用者模型...
profile-dim-research-domain = 研究領域
profile-dim-reading-style = 閱讀方式
profile-dim-interaction-style = 互動偏好
profile-dim-output-preference = 輸出偏好
profile-dim-tool-preference = 工具偏好
profile-dim-language-style = 語言風格

# 量化特徵面板（使用者模型的純程式碼計算層）
profile-section-features = 量化特徵
profile-features-note = 全部由文獻庫、追蹤和聊天資料直接計算，不經過 AI。
profile-features-no-data = 暫無資料
profile-feature-readingBehavior = 閱讀
profile-feature-conversationPatterns = 對話
profile-feature-libraryOrganization = 文獻庫組織
profile-feature-toolUsage = 工具使用
profile-feature-researchFocus = 研究焦點
profile-feature-languagePreference = 語言
profile-features-reading = 追蹤 { $tracked } 篇 · 完成 { $completed }% · 累計 { $hours } 小時 · 連續 { $streak } 天
profile-features-conversation = { $sessions } 個工作階段 · 每週 { $perWeek } · 平均 { $avgMsgs } 則訊息
profile-features-library = { $items } 條文獻 · { $collections } 個分類（最深 { $depth } 層）· { $tags } 個標籤
profile-features-tools = { $calls } 次工具呼叫 · 最常用：{ $topTool } · { $aiCalls } 次 AI 呼叫
profile-features-focus = 最大分類：{ $topCollection } · 最常用標籤：{ $topTag }
profile-features-language = 抽樣 { $messages } 則訊息 · { $script } { $share }
profile-feature-script-cjk = 中日韓文字
profile-feature-script-latin = 拉丁字母
profile-feature-script-other = 其他文字
profile-feature-script-mixed = 混合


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
# 會話批量操作
session-batch-select = 選擇
session-batch-select-all = 全選
session-batch-deselect-all = 取消全選
session-batch-delete = 刪除 ({ $count })
session-batch-delete-confirm = 確定刪除 { $count } 個會話？
session-batch-delete-progress = 正在刪除 { $current }/{ $total }...
session-batch-delete-success = 已刪除 { $count } 個會話
session-batch-delete-partial = 已刪除 { $success }/{ $total } 個會話（{ $failed } 個失敗）
session-batch-delete-aborted = 批次刪除已中斷，已刪除 { $count } 個會話
# Chat Errors
chat-error-clear-messages = 清空訊息失敗
chat-error-create-session = 建立會話失敗
chat-error-edit-message = 編輯訊息失敗
chat-error-save-note = 儲存筆記失敗
chat-error-export = 匯出失敗：{ $error }
chat-error-import = 匯入失敗：{ $error }
chat-error-open-pdf = 開啟 PDF 失敗：{ $error }
chat-error-load-session = 載入會話失敗：{ $error }
chat-error-research-resume = 恢復研究失敗：{ $error }
chat-error-note-id-required = 缺少 noteId
chat-error-version-id-required = 缺少 versionId
chat-error-version-not-found = 找不到版本或筆記不可用
copy-success = 已複製到剪貼簿
copy-success-desc = 已複製 { $count } 個檔案
copy-no-pdf = 無 PDF 檔案
copy-no-pdf-desc = 所選條目沒有 PDF 附件
copy-failed = 複製失敗
copy-failed-desc = 無法將檔案寫入剪貼簿，請重試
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
chat-verification-failed = 內容驗證失敗
chat-execution-cancelled = 執行已取消，生成的內容未保存。
chat-error-no-provider = 尚未為該功能設定 AI 模型。請開啟 Leadero 設定 → AI 模型，為對應功能指派模型（聊天與智慧代理需分別指派）。
chat-error-with-detail = 錯誤：{ $error }
chat-verification-failed-detail = 此段輸出未經過引用準確性、聲明來源和元資料完整性驗證。請仔細審查其中的關鍵聲明和引用。
chat-verification-not-run = ⚠️ 本次回覆未執行驗證（無工具呼叫，或驗證被跳過）。輸出未經核驗——請手動核對聲明與引用。
chat-verification-status = 驗證狀態：
chat-verification-citation-issues = { $total } 條引用中有 { $flagged } 條被標記為無效或未驗證。
chat-verification-claim-issues = { $total } 條聲明中有 { $flagged } 條無法匹配到來源文本——可能缺乏支撐或歸因錯誤。
chat-verification-embedding-degraded = 語義二次校驗不可用（未配置 embedding 模型）——聲明僅經詞重疊檢查，無法發現語義變化（如否定翻轉、數值錯誤）。
chat-verification-context-overflow = ⚠️ 上下文溢出：最終合成失敗，此回覆由中間訊息拼接而成。內容可能不完整或不連貫——請仔細檢查。
chat-verification-threw = ⚠️ 校驗過程意外崩潰。輸出未經校驗——請手動檢查聲明和引用。
chat-metadata-mismatch-banner = ⚠️ 元資料校驗發現 { $count } 處疑似捏造——引用附近的標題或年份與 Zotero 記錄不符。詳情見下方。
chat-export-success = 聊天已複製到剪貼板
chat-export-clipboard-failed = 匯出失敗：剪貼板不可用
action-save-note-success = 已儲存為 Zotero 筆記
chat-steering-save-failed = 儲存引導訊息到歷史記錄失敗

# Batch Operations
batch-title-normalize = 規範化元數據
batch-title-rename = 重新命名附件
batch-title-format-creators = 格式化作者
batch-attachment-check-title = 附件檢查結果
batch-attachment-check-scanned = 已掃描：{ $count } 個条目
batch-attachment-check-issues = 發現問題：{ $count }
batch-attachment-check-missing = 缺失檔案：{ $count }
batch-attachment-check-empty-type = 空內容類型：{ $count }
batch-attachment-check-none = 未發現問題。
batch-duplicate-detect-title = 重複檢測（演練）
batch-duplicate-detect-found = 發現 { $count } 個重複組
batch-duplicate-detect-none = 未發現重複。
batch-format-creators-prompt = 選擇作者姓名格式：
batch-format-creators-option-last-first = 姓, 名（如：Smith, John）
batch-format-creators-option-first-last = 名 姓（如：John Smith）
batch-format-creators-option-initial-last = 名首字母. 姓（如：J. Smith）
batch-result-total = 總計
batch-result-succeeded = 成功
batch-result-failed = 失敗
batch-result-changed = 變更
batch-result-errors = 錯誤
batch-result-success = 所有操作已成功完成。

# Markdown Renderer

# Search Result

# Toolbar
toolbar-tools = 工具
toolbar-templates = 模板
toolbar-agents = 智慧體
toolbar-agent-auto = 自動
toolbar-agent-auto-desc = 根據當前上下文自動選擇智慧體
toolbar-agent-default = 預設
toolbar-tool-disabled = 全域已停用

# Profile Memory System
profile-clear-confirm = 確定清除所有已學習的用戶畫像資料？
profile-cleared = 用戶畫像已清除
profile-clear-failed = 清除使用者模型失敗：{ $error }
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

# Tool keys
tool-record-profile-dimension-name = 更新用戶畫像
tool-record-profile-dimension-desc = 記錄關於用戶偏好、研究興趣、情緒狀態等的觀察。

# Slash Menu Commands — keep in sync with src/react/components/Input/slashCommands.ts
slash-research = 研究
slash-research-desc = 開始深度研究
slash-grill = 拷問
slash-grill-desc = 壓力測試一個計畫或想法
slash-grill-agent = 拷問 Agent
slash-grill-agent-desc = 審問一個 Soul 或 Agent 輸出
slash-grill-end = 結束拷問
slash-grill-end-desc = 結束目前拷問作業
slash-discuss = 變成一場討論
slash-discuss-desc = 將當前對話升級為多角色討論
slash-help = 說明
slash-help-desc = 顯示可用命令
slash-clear = 清空
slash-clear-desc = 清空對話
slash-compact = 壓縮上下文
slash-compact-desc = 用 AI 摘要替換舊對話
slash-undo = 撤銷
slash-undo-desc = 撤銷上一次寫入操作
slash-new-thread = 新會話
slash-new-thread-desc = 開始新會話
slash-export = 匯出
slash-export-desc = 匯出對話
slash-context = 上下文
slash-context-desc = 顯示上下文視窗用量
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
soul-name-design-advisor = 研究設計顧問
soul-name-methodology-consultant = 方法論顧問
soul-name-translation-bridge = 翻譯橋樑
soul-name-organization-master = 文獻管理大師
soul-name-interrogator = 審問者

# ── Grill / Alignment ──
grill-already-running = 已有一個拷問作業階段，請先結束或取消目前階段。
grill-no-active-session = 目前沒有活躍的拷問作業。
grill-no-tree = 目前模式尚未產生問題樹。
grill-intro-plan = 我將分批提問來壓力測試這個計畫。
grill-intro-agent = 我將分批提問來審查目前 Agent / 輸出的弱假設與風險。
grill-card-title = 拷問作業
grill-card-cancel = 結束作業
grill-card-skip = 跳過
grill-card-submit = 提交答案
grill-card-recommended = 推薦答案
grill-card-placeholder = 輸入你的回答…

# ── Research Dashboard UI ──
research-dash-title = 深度研究
research-filter-running = 進行中
research-no-sessions = 暫無研究任務
research-empty-title = 開始深度研究
research-empty-desc = 對你的問題進行多源學術分析，自動產生結構化報告
research-empty-tip = ── 或在聊天中使用 /research ──
research-empty-start = 新增研究
research-form-question = 研究問題 *
research-form-question-placeholder = 請輸入你想深度研究的問題...
research-form-scope = 研究範圍（選填）
research-form-scope-placeholder = 指定時間範圍、方法論、特定領域等限制條件...
research-form-collection = 文獻集（選填）
research-form-collection-all = 全部文獻庫
research-form-topic-name = 主題名稱
research-form-topic-name-placeholder = 例如：RNA m6A 甲基化在癌症中的作用
research-form-keywords = 關鍵詞
research-form-keywords-placeholder = 輸入關鍵詞後按回車
research-form-field = 學科 / 領域
research-form-field-placeholder = 例如：分子生物學、自然語言處理、材料科學
research-form-start = 開始研究
research-form-starting = 正在啟動...
research-form-hint = Ctrl+Enter 快速提交
research-report-date = 完成於 { $date }
research-report-confidence = 置信度 { $confidence }%
research-report-export = 匯出 Markdown
research-report-copy = 複製
research-export-success = 報告已匯出
research-export-empty = 無可匯出內容
research-export-failed = 匯出失敗
research-start-failed = 啟動研究失敗
research-start-no-model = 尚未設定 AI 模型，請先在設定中設定模型。
research-cancel-failed = 取消研究失敗
research-resume-failed = 恢復研究失敗
research-delete-failed = 刪除研究失敗
research-retry-failed = 重試研究失敗
research-failed = 研究失敗
research-pipeline-failed = 研究流程失敗
research-load-failed = 載入研究任務失敗
research-report-empty = 暫無報告內容
research-report-summary-fallback = 以下為摘要，完整報告待生成。
research-bibliography-empty = 暫無參考文獻
research-report-tab-report = 報告
research-report-tab-bibliography = 參考文獻
research-delete-confirm = 確認刪除
research-delete-cancel = 取消
research-delete-running-confirm = 該任务仍在執行，刪除將中止研究流程。確定繼續？
research-delete-success = 研究已刪除
research-open-collection = 開啟文獻集
research-delete-session = 刪除研究
research-retry = 重新開始
research-close-hint = 關閉視窗將暫停調研，下次開啟可從斷點繼續
research-detail-toggle = 任務詳情

research-warnings-title = { $count } 個警告

# ── 結構化警告渲染（WarningsPanel 解析機器模板後映射的文案） ──
research-warning-crosssoul-critical = 同行評審：{ $count } 項嚴重問題
research-warning-crosssoul-major = 同行評審：{ $count } 項主要問題
research-warning-crosssoul-minor = 同行評審：{ $count } 項次要問題
research-warning-crosssoul-reject = 同行評審建議拒稿——存在根本性問題
research-warning-sev-critical = 嚴重
research-warning-sev-major = 主要
research-warning-sev-minor = 次要
research-warning-type-logical_gap = 邏輯缺口
research-warning-type-evidence_weak = 證據薄弱
research-warning-type-claim_unsupported = 論斷無支撐
research-warning-type-confirmation_bias = 確認偏誤
research-warning-type-structural_issue = 結構問題
research-warning-type-citation_problem = 引用問題
research-warning-retracted = 已移除 { $count } 處對撤稿論文的引用
research-warning-coverage = 引用僅覆蓋 { $covered }/{ $total } 個維度（{ $ratio }%，閾值 { $threshold }%）——部分章節可能忽略了問題的主要方面
research-warning-epistemic = { $count } 條論斷的不確定性偏高：
research-warning-epistemic-claim = { $claimId } — 不確定性 { $score }%（{ $signals } 個信號）
research-warning-revision-title-revise = 同行評審修訂指引（評估：需修訂）
research-warning-revision-title-reject = 同行評審要求重寫（評估：拒稿）
research-warning-revision-summary = 需修訂：嚴重 { $critical } 項、主要 { $major } 項、次要 { $minor } 項
research-warning-revision-action = 動作：{ $action } — { $detail }
research-warning-revision-action-plain = 動作：{ $action }
research-warning-action-strengthen = 強化論證
research-warning-action-add_evidence = 補充支撐證據
research-warning-action-restructure = 調整結構
research-warning-action-clarify = 澄清表述
research-warning-action-remove_claim = 移除無支撐論斷
research-warning-action-general = 一般性修訂

# Whitebox L2-2: Alternative Path Banner (ActiveResearchView)
research-alt-path-title = 路徑被使用者更改：選擇 { $chosen } 項，排除 { $rejected } 項
research-alt-path-chosen = 已選工具（{ $count }）
research-alt-path-rejected = 已排除工具（{ $count }）
research-time-travel = 時間旅行
research-time-travel-title = 工作階段檢查點
research-time-travel-empty = 尚無檢查點記錄。
research-time-travel-phase = 階段 { $phase } · 子任務 { $sub }
research-time-travel-time = { $time }
research-time-travel-outputs = 輸出：{ $outputs }
research-confidence-high = 高
research-confidence-medium = 中
research-confidence-low = 低
research-evidence-item-id = itemId: { $id }
research-evidence-item-full = itemId: { $id } — { $title }

# Evidence Map 分頁 (CompletedResearchView + EvidenceMapTab)
research-report-tab-evidence-map = 證據圖
research-report-tab-hypothesis = 假設
research-report-tab-anatomy = 解剖
research-report-tab-arguments = 論點（{ $count }）
research-anatomy-empty-title = 暫無解剖資料
research-anatomy-empty-desc = 本報告未提取 Toulmin 論點與不確定性訊號。
research-anatomy-args-label = 已提取 Toulmin 論點
research-anatomy-uncertainty-label = 偵測到的不確定性訊號
research-anatomy-issues = 提取問題
research-anatomy-hint = 透過「論點」分頁或 brain-get-argument-chain 工具（帶 claim ID）查看完整的 Toulmin 結構（datum、warrant、backing、qualifier、rebuttal）與不確定性分析。
research-arguments-empty-title = 未提取到論點
research-arguments-empty-desc = 本報告的來源中未找到 Toulmin 論點。
research-arguments-summary = 本報告來源中提取到 { $count } 條 Toulmin 論點。
research-arguments-structure = 每條論點含六元組結構：claim（主張）、datum（證據）、warrant（邏輯橋樑）、backing（根基）、qualifier（強度修飾）、rebuttal（例外）。論點按類型（演繹/歸納/溯因/類比）與模態（definitive/probable/possible/speculative）分類。
research-arguments-action = 讓 AI 智慧體展示某主張的論點，或使用 brain-get-arguments 工具按主張或條目 ID 查詢。
research-hypothesis-empty = 本研究未記錄假設樹。
research-hypothesis-summary = 探索了 { $total } 個假設（{ $forks } 個分叉）：{ $active } 個活躍，{ $completed } 個完成，{ $abandoned } 個放棄。
research-hypothesis-status-active = 活躍
research-hypothesis-status-completed = 完成
research-hypothesis-status-abandoned = 放棄
research-hypothesis-evidence = { $count } 條證據連結
research-evidence-map-empty = 本次研究未收集到任何證據條目。
research-evidence-map-stat-entries = 證據條目
research-evidence-map-stat-linked = 已關聯條目
research-evidence-map-warnings-title = 警告
research-evidence-map-coverage-title = 維度覆蓋
research-evidence-map-coverage-ratio = 覆蓋 { $covered }/{ $total } 個維度（{ $pct }%）
research-evidence-map-coverage-below-threshold = · 低於 { $pct }% 閾值

# 語義進度方向提示 (ActiveResearchView)
research-direction-on_track = 在軌
research-direction-exploring = 探索中
research-direction-narrowing = 收斂中
research-direction-stuck = 受阻
research-direction-pivoting = 調整方向
research-metric-dimensions = 維度
research-metric-learnings = 發現

research-add-to-following = 添加到追蹤
research-add-to-following-pending = 添加中...
research-add-to-following-success = 已添加
research-add-to-following-failed = 添加到關注失敗
research-following-open-hint = 在領域追蹤中查看
research-merge-into-domain = 合併到 { $name }
research-merge-into-domain-pending = 合併中...
research-merge-into-domain-success = 已合併
# ── Research Dashboard Tooltips ──
research-dash-notification-close = 關閉通知

# ── Brain Dashboard Tooltips ──

# ── Discovery Dashboard Tooltips ──
# ── Entity Tracking ──
entity-check-updates = 檢查更新
entity-new-papers = 發現 { $count } 篇新論文
entity-no-new-papers = 無新論文
entity-check-error = 檢查更新失敗

# ── Toolbar Tooltips ──
toolbar-agent-trigger-desc = AI Agent 選擇器 — { $name }

# ── Brain Dashboard UI ──
brain-nav-concepts = 概念瀏覽
brain-nav-insights = 洞察分析
brain-stats-concepts = 概念
brain-stats-relations = 關係
brain-stats-domains = 領域
brain-stat-total = 總概念
brain-stat-recent-new = 最近新增 { $count } 個
brain-stat-relations = 知識關係
brain-stat-domains-count = 連接 { $count } 個領域
brain-stat-processed = 已處理文獻
brain-stat-total-items = 共 { $count } 篇
brain-stat-abstract = 高抽象知識
brain-progress-label = 知識層級分佈
brain-recent-extractions = 最近提取
brain-no-extractions = 暫無知識提取記錄
brain-browse-all = 瀏覽所有概念
brain-coverage-title = 知識覆蓋熱力圖
brain-coverage-summary = { $domains } 個領域 · { $concepts } 個概念
brain-coverage-unified-summary = { $concepts } 個概念 · { $entities } 個實體
brain-coverage-total = 合計
brain-coverage-discovery-title = 領域實體
brain-coverage-discovery-legend = 每個研究領域的實體覆蓋（按類型）。空白格 = 尚未追蹤實體。
brain-coverage-citation-title = 引用網路
brain-coverage-citation-cites = { $count } 條引用
brain-coverage-citation-cited-by = { $count } 條被引
brain-coverage-citation-similar = { $count } 條相似
brain-coverage-citation-legend = 採樣的 { $sampled } 篇中 { $items } 篇有引用關係。數字低 = 執行引用追蹤以構建網路。
brain-coverage-legend = 顏色越深表示概念越多。空白格標記知識邊界——你尚未探索的區域。
brain-coverage-empty = 尚未提取概念。對文獻執行 brain-extract-concepts 以構建知識庫。
brain-coverage-load-failed = 載入覆蓋資料失敗。
brain-all-domains = 全部領域
brain-no-concepts = 暫無概念
brain-no-concepts-desc = 在對話中使用「提取論文知識」或讓 Agent 自動學習來積累學術概念
brain-no-concepts-filtered = 沒有符合篩選的概念
brain-no-concepts-filtered-desc = 目前篩選條件下沒有匹配的概念，試試調整或清除篩選。
brain-confidence = 置信度
brain-unhide = 取消隱藏
brain-show-hidden = 顯示已隱藏
brain-hidden-label = 已隱藏
brain-network-title = 知識圖譜
brain-network-desc = 視覺化概念之間的關係網路
brain-seed-label = 選擇種子概念（留空則使用 Top 5）：
brain-seed-selected = 已選 { $count } 個
brain-seed-search-empty = 未找到符合的概念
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
brain-col-type = 類型
brain-prev-page = 上一頁
brain-next-page = 下一頁
brain-digest-title = 學術摘要
brain-digest-desc = 生成你學術知識庫的綜述報告
brain-digest-opt-weekly = 週報
brain-digest-opt-domain = 領域總覽
brain-digest-opt-map = 概念地圖
brain-generate-digest = 生成摘要
brain-digest-empty-title = 尚未產生摘要
brain-digest-no-response = 伺服器無回應
brain-digest-unknown-error = 未知錯誤
brain-anatomy-chain-failed = 不確定性訊號載入失敗
brain-digest-empty-desc = 在上方選擇領域與時間範圍後，點擊「生成摘要」
brain-digest-weekly-title = 學術知識週報
brain-digest-summary = 共 { $total } 個概念，本次展示 { $shown } 個。
brain-digest-overview-title = 學術知識總覽
brain-insights-load-failed = 載入概念失敗，請重試
brain-stats-load-failed = 載入 Brain 統計失敗，請嘗試重新整理
brain-insights-opt-network = 知識圖譜
brain-insights-opt-weekly = 週報
brain-insights-opt-domain = 領域報告
brain-view-card = 卡片
brain-view-table = 表格
brain-selected-count = 已選擇 { $count } 項
brain-remove-selected = 移除選取
brain-remove-selected-confirm = 移除選取的 { $count } 個概念？此操作無法復原。

# Extraction Panel
brain-extraction-title = 提取控制
brain-extraction-processed-ratio = 已處理 { $processed }/{ $total }
brain-extraction-start = 開始提取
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
brain-extraction-cancel-failed = 停止擷取失敗，請重試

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
brain-filter-time-7d = 近7天
brain-filter-time-30d = 近30天
brain-filter-all = 全部條目
brain-filter-item = 按條目篩選
brain-filter-collection = 按集合篩選
brain-group-by-level = 按層級
brain-group-by-domain = 按領域

# Brain concept detail
brain-detail-title = 概念詳情
brain-detail-keywords = 關鍵詞
brain-detail-relations = 關聯概念
brain-detail-created = 建立時間
brain-detail-no-relations = 暫無關聯概念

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
discovery-type-patent = 專利
discovery-type-standard = 標準
discovery-type-regulation = 法規
discovery-type-grant = 資助項目

# Discovery entity extra fields
discovery-field-affiliation = 所屬機構
discovery-field-h-index = h 指數
discovery-field-publisher = 出版商
discovery-field-impact-factor = 影響因子
discovery-field-category = 類別
discovery-field-parent-institution = 上級機構
discovery-field-principal-investigator = 主要研究者
discovery-field-country = 國家
discovery-field-industry = 行業
discovery-field-location = 地點
discovery-field-ccf-level = CCF 等級
discovery-field-size = 規模
discovery-field-format = 格式
discovery-field-language = 語言
discovery-field-repository-url = 倉庫地址
discovery-field-year = 年份
discovery-field-citations = 引用次數
# New fields for 15-dimension expansion
discovery-field-patent-number = 專利號
discovery-field-jurisdiction = 管轄區域
discovery-field-assignee = 專利權人
discovery-field-organization = 發布組織
discovery-field-version = 版本
discovery-field-status = 狀態
discovery-field-regulatory-body = 監管機構
discovery-field-effective-date = 生效日期
discovery-field-deadline = 截止日期
discovery-field-amount = 資助金額
discovery-field-program-code = 項目編號

# Discovery entity tracking fields
# Discovery activity types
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

# 閱讀時間統計
usage-tab-stats = 統計
usage-activity-calendar-title = 活動日曆
usage-activity-calendar-note = 近 12 個月 · 不受時間篩選影響
usage-heatmap-year = 年
usage-heatmap-month = 月
usage-heatmap-month-note = 本月
usage-section-tokens = 模型用量
usage-section-reading = 閱讀活躍
usage-tab-profile = 用戶模型
usage-tab-reading = 閱讀時間
reading-desc = 追蹤你的閱讀時長和閱讀習慣

reading-total-time = 總閱讀時間
reading-total-sessions = 閱讀次數
reading-streak = 連續閱讀
reading-by-item = 按文獻
reading-by-collection = 按文集
reading-minutes = 分鐘
reading-no-data = 暫無閱讀資料
reading-no-data-desc = 在 Zotero PDF 閱讀器中閱讀文獻後，閱讀時間將顯示在此處。
reading-load-error = 載入閱讀資料失敗
reading-time-hours = { $hours }小時{ $minutes }分鐘
reading-time-minutes-only = { $count }分鐘
reading-empty-tab = 該檢視暫無資料

leadero-brain-window =
    .title = Leadero 學術腦

leadero-cross-domain-window =
    .title = Leadero 跨領域發現

leadero-research-window =
    .title = Leadero 深度研究
leadero-discovery-window =
    .title = Leadero 領域追蹤
leadero-semantic-search-window =
    .title = Leadero 語義搜索
leadero-usage-window =
    .title = Leadero 用量統計
leadero-pipeline-window =
    .title = Leadero 方法庫
leadero-literature-search-window =
    .title = 文獻搜尋

# Tools menu

# Search
lit-initial-hint = 輸入關鍵詞搜尋學術文獻，結果可直接匯入 Zotero
lit-no-results = 未找到匹配結果，請嘗試調整關鍵詞或篩選條件
lit-results-count = 結果 ({ $count })
lit-select-all = 全選
lit-clear-selection = 清除選擇
lit-import-selected = 匯入選中 ({ $count })
lit-imported-count = 已匯入 { $count } 篇
lit-imported-to-zotero = 已匯入 { $count } 篇文獻到 Zotero。
lit-import-failed-count = { $count } 個條目匯入失敗。

# Advanced filters
lit-year-range = 年份範圍
lit-filter-sources = 資料來源
lit-sort = 排序
lit-sort-relevance = 相關度
lit-sort-published = 最新發表
lit-sort-cited = 引用最多
lit-max-results = 結果數
lit-filter-author = 作者
lit-filter-author-placeholder = 按作者篩選（可選）
lit-filter-journal = 期刊
lit-filter-journal-placeholder = 按期刊篩選（可選）

# Literature filter dialog（Hub 搜索页筛选弹窗：全部过滤与选择器的唯一面）
hub-search-filter-trigger = 篩選
hub-lit-filter-title = 文獻篩選
hub-lit-filter-effect-hint = 條件在下次搜尋時生效
hub-lit-filter-active-count = 已啟用 { $count } 項篩選
hub-lit-filter-zone-sources = 來源與引擎
hub-lit-filter-include-library = 包含庫內語義檢索
hub-lit-filter-sources-hint = 全不選 = 檢索全部外部源
hub-lit-filter-zone-query = 查詢條件
hub-lit-filter-sort-ext = 排序（外部源取回序）
hub-lit-filter-zone-library = 庫內全文範圍
hub-lit-build-summary = 上次構建結果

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
lit-quartile-cass-1 = 一區
lit-quartile-cass-2 = 二區
lit-quartile-cass-3 = 三區
lit-quartile-cass-4 = 四區
lit-top = 頂
lit-warning = 預警
lit-if-label = IF

# Import
lit-import-btn = 匯入
lit-importing = 匯入中...
lit-imported = 已匯入
lit-import-success = 已匯入: { $title }
lit-import-no-doi = 該條目缺少 DOI，無法匯入
# Batch import
lit-batch-import-confirm = 確定匯入選中的 { $count } 篇文獻到 Zotero？
lit-batch-import-done = 批量匯入完成: { $count }/{ $total } 篇成功
lit-batch-import-error = 批量匯入出錯: { $error }

# Abstract + translate
lit-abstract-label = 摘要
lit-translate-btn = 翻譯
lit-translating = 翻譯中...
lit-translate-error = 翻譯失敗
lit-translate-truncated = 摘要過長，已截斷翻譯

leadero-chat-window =
    .title = Leadero 對話

# Window initialization failure (shown when iframe fails to init within 10s)
window-init-failed = { $name } 初始化失敗。
window-init-failed-retry = 請嘗試關閉並重新開啟視窗。

# Embedding Progress
embedding-progress-init = 正在準備嵌入...
embedding-progress-done = 嵌入完成：共 { $count } 篇，耗時 { $elapsed }s
embedding-progress-eta = 預估剩餘 { $eta }s

# Embedding fallback notifications
tracker-state-n-unread = { $count } 條未讀變化
tracker-shortcut-select-one = 請選擇一個條目進行追蹤
tracker-shortcut-select-one-untrack = 請選擇一個條目取消追蹤
tracker-shortcut-select-one-check = 請選擇一個條目進行檢查
tracker-shortcut-enabled = 已啟用追蹤（每日）
tracker-shortcut-failed = 追蹤失敗
tracker-shortcut-removed = 已取消追蹤
tracker-shortcut-remove-failed = 取消追蹤失敗
tracker-shortcut-checking = 正在檢查變化...
tracker-shortcut-change-detected = 檢測到變化
tracker-shortcut-no-changes = 未檢測到變化
tracker-shortcut-stop-prompt = 停止追蹤此條目的變化？
tracker-shortcut-title = 條目追蹤器
quickaction-retraction-title = 撤稿檢查
quickaction-retraction-checking = 正在檢查 { $count } 個條目...
quickaction-retraction-summary = 已檢查：{ $total } | 已撤稿：{ $retracted } | 正常：{ $clean }
quickaction-retraction-section = 已撤稿
quickaction-retraction-all-clean = 所有檢查的條目均正常。
export-note-title = 匯出筆記
export-note-saved = 已儲存為 { $path }
export-note-cancelled = 已取消
export-notes-title = 匯出筆記
export-notes-truncated = （已截斷 — 使用 AI 匯出完整內容）
export-bibtex-title = BibTeX 匯出
export-bibtex-items = （{ $count } 個條目）
export-bibtex-truncated = ...（已截斷）
export-failed = 失敗 — { $error }

# ============================================================
# Datasource manager tool labels (Plan 3 Task 12)
# ============================================================

# --- Query tools (read-only) ---
tool-jcr-query-name = 查詢 JCR
tool-jcr-query-desc = 透過 ISSN、期刊名查詢 JCR 影響因子，或依年份列出記錄。唯讀。
tool-cass-query-name = 查詢 CASS
tool-cass-query-desc = 透過 ISSN、期刊名或年份查詢中科院分區。唯讀。
tool-bealls-query-name = 查詢 Bealls 列表
tool-bealls-query-desc = 檢查期刊/出版社/指標是否在 Bealls 掠奪性名單中。唯讀。
tool-warning-query-name = 查詢預警名單
tool-warning-query-desc = 依期刊名查詢國際期刊預警名單。唯讀。

# --- JCR write tools ---
tool-jcr-insert-name = JCR 插入
tool-jcr-insert-desc = 插入 JCR 影響因子記錄。
tool-jcr-update-name = JCR 更新
tool-jcr-update-desc = 按鍵更新 JCR 記錄。
tool-jcr-delete-name = JCR 刪除
tool-jcr-delete-desc = 按鍵刪除 JCR 記錄。
tool-jcr-clear-name = JCR 清空
tool-jcr-clear-desc = 清空 JCR 資料列（結構化 filters 可選）。
tool-jcr-export-name = JCR 匯出
tool-jcr-export-desc = 將 JCR 資料匯出為 JSON/CSV。
tool-jcr-import-rows-name = JCR 批量匯入
tool-jcr-import-rows-desc = 批量插入（需要 planToken 或 rows）。
tool-jcr-dry-run-name = JCR 預演
tool-jcr-dry-run-desc = 對資料列分類並回傳 planToken，不實際寫入。

# --- CASS write tools ---
tool-cass-insert-name = CASS 插入
tool-cass-insert-desc = 插入 CASS 分區記錄。
tool-cass-update-name = CASS 更新
tool-cass-update-desc = 按鍵更新 CASS 記錄。
tool-cass-delete-name = CASS 刪除
tool-cass-delete-desc = 按鍵刪除 CASS 記錄。
tool-cass-clear-name = CASS 清空
tool-cass-clear-desc = 清空 CASS 資料列（結構化 filters 可選）。
tool-cass-export-name = CASS 匯出
tool-cass-export-desc = 將 CASS 資料匯出為 JSON/CSV。
tool-cass-import-rows-name = CASS 批量匯入
tool-cass-import-rows-desc = 批量插入（需要 planToken 或 rows）。
tool-cass-dry-run-name = CASS 預演
tool-cass-dry-run-desc = 對資料列分類並回傳 planToken，不實際寫入。

# --- Warning list write tools ---
tool-warning-insert-name = 預警名單插入
tool-warning-insert-desc = 插入預警名單記錄。
tool-warning-update-name = 預警名單更新
tool-warning-update-desc = 按鍵更新預警名單記錄。
tool-warning-delete-name = 預警名單刪除
tool-warning-delete-desc = 按鍵刪除預警名單記錄。
tool-warning-clear-name = 預警名單清空
tool-warning-clear-desc = 清空預警名單資料列（結構化 filters 可選）。
tool-warning-export-name = 預警名單匯出
tool-warning-export-desc = 將預警名單資料匯出為 JSON/CSV。
tool-warning-import-rows-name = 預警名單批量匯入
tool-warning-import-rows-desc = 批量插入（需要 planToken 或 rows）。
tool-warning-dry-run-name = 預警名單預演
tool-warning-dry-run-desc = 對資料列分類並回傳 planToken，不實際寫入。

# --- Bealls write tools ---
tool-bealls-journals-insert-name = Bealls 期刊插入
tool-bealls-journals-insert-desc = 插入掠奪性期刊記錄。
tool-bealls-journals-update-name = Bealls 期刊更新
tool-bealls-journals-update-desc = 按鍵更新掠奪性期刊記錄。
tool-bealls-journals-delete-name = Bealls 期刊刪除
tool-bealls-journals-delete-desc = 按鍵刪除掠奪性期刊記錄。
tool-bealls-journals-clear-name = Bealls 期刊清空
tool-bealls-journals-clear-desc = 清空掠奪性期刊資料列（結構化 filters 可選）。
tool-bealls-publishers-insert-name = Bealls 出版社插入
tool-bealls-publishers-insert-desc = 插入掠奪性出版社記錄。
tool-bealls-publishers-update-name = Bealls 出版社更新
tool-bealls-publishers-update-desc = 按鍵更新掠奪性出版社記錄。
tool-bealls-publishers-delete-name = Bealls 出版社刪除
tool-bealls-publishers-delete-desc = 按鍵刪除掠奪性出版社記錄。
tool-bealls-publishers-clear-name = Bealls 出版社清空
tool-bealls-publishers-clear-desc = 清空掠奪性出版社資料列（結構化 filters 可選）。
tool-bealls-metrics-insert-name = Bealls 指標插入
tool-bealls-metrics-insert-desc = 插入誤導性指標記錄。
tool-bealls-metrics-update-name = Bealls 指標更新
tool-bealls-metrics-update-desc = 按鍵更新誤導性指標記錄。
tool-bealls-metrics-delete-name = Bealls 指標刪除
tool-bealls-metrics-delete-desc = 按鍵刪除誤導性指標記錄。
tool-bealls-metrics-clear-name = Bealls 指標清空
tool-bealls-metrics-clear-desc = 清空誤導性指標資料列（結構化 filters 可選）。
tool-bealls-clear-all-name = Bealls 全部清空
tool-bealls-clear-all-desc = 清空所有三張 Bealls 表（危險操作）。
tool-bealls-export-name = Bealls 匯出
tool-bealls-export-desc = 匯出 Bealls 資料（單表或全部）。
tool-bealls-dry-run-name = Bealls 預演
tool-bealls-dry-run-desc = 對指定 Bealls 表的資料列分類並回傳 planToken。
tool-bealls-import-rows-name = Bealls 批量匯入
tool-bealls-import-rows-desc = 向 Bealls 表批量插入（需要 planToken 或 rows）。

# --- Audit / restore tools ---
tool-list-audit-log-name = 查詢稽核日誌
tool-list-audit-log-desc = 查詢稽核日誌項目，可依表名/操作類型過濾。
tool-restore-snapshot-name = 還原快照
tool-restore-snapshot-desc = 依 snapshotId 從歷史稽核快照還原資料列。

brain-nav-lens = 領域透視
brain-nav-gaps = 研究空白
brain-gaps-count = { $n } 個研究空白
brain-gaps-load-failed = 分析研究空白失敗
brain-gaps-empty-title = 未偵測到顯著空白
brain-gaps-empty-desc = 你的知識庫覆蓋狀況良好。加入更多論文後，重新執行此分析以發現新的盲區。
brain-gaps-disabled-title = Brain 未啟用
brain-gaps-disabled-desc = 在設定中啟用 Brain，以分析知識庫中的研究空白。
brain-gap-type-unprocessed = 未處理
brain-gap-type-sparse = 關係稀疏
brain-gap-type-missing = 概念缺失
brain-gap-type-confidence = 置信度低
brain-gap-type-other = 空白
brain-gap-sources = 來源論文
brain-gap-open-source = 在 Zotero 中定位
brain-gaps-stat-knowledge = { $n } 個概念
brain-gaps-stat-relations = { $n } 條關係
brain-gaps-stat-processed = 已處理 { $processed } / { $total } 篇論文
brain-nav-anatomy = 論文解剖
brain-anatomy-search-placeholder = 搜尋論文...
brain-anatomy-view = 檢視
brain-anatomy-loading = 正在載入解剖資料...
brain-anatomy-load-failed = 載入論文解剖資料失敗
brain-anatomy-no-data = 此論文尚未提取解剖資料。
brain-anatomy-empty = 暫無已處理論文
brain-anatomy-desc = 先在總覽頁執行一次提取——論文處理完成後，此處會逐篇展示其解剖結構。
brain-sort-title = 標題
brain-sort-date = 日期
brain-sort-author = 作者
brain-anatomy-pmr = 論文結構 (PMR)
brain-anatomy-problem = 研究問題
brain-anatomy-method = 方法
brain-anatomy-result = 結果
brain-anatomy-limitation = 局限性
brain-anatomy-metrics = 指標
brain-anatomy-reproducibility = 可重現性
brain-anatomy-code = 程式碼
brain-anatomy-data = 資料
brain-anatomy-preregistered = 已預註冊
brain-anatomy-metric-name = 指標
brain-anatomy-metric-value = 數值
brain-anatomy-metric-ci = 信賴區間
brain-anatomy-metric-significance = 顯著性
brain-anatomy-arguments = Toulmin 論證
brain-anatomy-uncertainty = 不確定性訊號
brain-anatomy-no-arguments = 未提取到 Toulmin 論證。
brain-anatomy-no-uncertainty = 此主張無不確定性訊號。
brain-anatomy-datum = 證據 (Datum)
brain-anatomy-warrant = 擔保 (Warrant)
brain-anatomy-backing = 支撐 (Backing)
brain-anatomy-qualifier = 限定 (Qualifier)
brain-anatomy-rebuttal = 反駁 (Rebuttal)
brain-anatomy-section = 章節
lens-tab-title = 領域透視
lens-inquiry-question = 研究問題
lens-inquiry-create = 新建透視
lens-inquiry-create-failed = 建立透視失敗
lens-inquiry-scope = 資料來源
lens-inquiry-status-pending = 待處理
lens-inquiry-status-running = 進行中
lens-inquiry-status-done = 已完成
lens-inquiry-status-failed = 失敗
lens-inquiry-status-stale = 資料已更新 — 建議重新計算
lens-tab-consensus = 共識
lens-tab-contradictions = 矛盾
lens-tab-open = 開放問題
lens-tab-cross = 跨領域
lens-empty-no-inquiry = 選擇或新建一個透視開始
lens-coming-soon = 此功能正在開發中，即將推出。
lens-contradiction-direct = 直接衝突
lens-contradiction-medium = 弱衝突
lens-contradiction-cross-domain = 跨領域衝突
lens-contradiction-sources = 來源
lens-contradiction-open-source = 在文獻庫中打開
lens-contradiction-resolved = 已解決
lens-action-recompute = 重新計算
lens-action-export-note = 匯出為筆記
lens-action-delete = 刪除透視
lens-source-pasted = 貼上文字
lens-source-imported = 匯入檔案
lens-source-add = 新增外部資料來源


lens-error-load-failed = 載入失敗
lens-empty-no-contradictions = 目前透視暫無矛盾。
lens-contradiction-latent = 潛在衝突

# CrossDomain Pane
cd-title = 跨領域發現
cd-session-delete-confirm = 確定要刪除這個工作階段嗎？
# ProblemInputView
cd-problem-title = 描述你的技術問題
Requires real-time processing
Data size under 100MB
Accuracy over speed
# AnalysisReportView
# DiscussionView
cd-discussion-title = 討論
# Progress
leadero-hub-window =
    .title = Leadero 工作台
hub-tab-home = 首頁
hub-home-empty-title = 你的文獻庫還是空的
hub-home-empty-desc = 先往 Zotero 匯入一些文獻，稍後回來即可在此查看你的知識圖譜、概念和研究洞察。
hub-home-discussion-title = 討論室
hub-home-discussion-cta = 圍繞論文或主題召集多角色辯論
hub-home-assistants = 寫作與分析
hub-assistant-synthesis = 綜合聯繫
hub-assistant-synthesis-desc = 發現跨論文的關係與主題模式
hub-assistant-synthesis-prompt = 幫我發現文獻庫中各論文之間的聯繫與共同主題。
hub-assistant-rebuttal = 審稿回應
hub-assistant-rebuttal-desc = 找文獻支撐或反駁審稿意見
hub-assistant-rebuttal-prompt = 審稿人對我的方法提出了疑問，幫我找文獻來支撐或回應這些意見。
hub-assistant-writing = 寫作教練
hub-assistant-writing-desc = 基於你的發現起草 Introduction / Related Work
hub-assistant-writing-prompt = 幫我基於文獻庫中的研究起草 Introduction 或 Related Work 部分。
hub-assistant-launch-failed = 開啟助手失敗
hub-home-stats-title = 文獻庫概覽
hub-home-stats-desc = 文獻、概念與執行狀態
hub-home-week-plus = 本週 +{ $count }
hub-home-stat-runs-sub = 深度調研自動執行
hub-home-stat-domains-stale = { $count } 個域待更新
hub-home-stat-domains-fresh = 全部最新
hub-home-activity = 最近動態
hub-home-activity-empty = 暫無動態——執行研究或關注文獻域後，這裡會顯示最新進展。
hub-home-stat-papers = 論文
hub-home-insight-new-concepts = 本週新概念
hub-home-stat-concepts = 概念
hub-home-stat-runs = 進行中的研究
hub-home-stat-domains = 關注的領域
hub-home-focus-title = 今日待辦
hub-home-focus-stale = 需要重新挖掘的領域
hub-home-focus-runs = 正在進行的研究
hub-home-focus-concepts = 本週新增概念
hub-nav-mode-review = 概覽
hub-nav-mode-discover = 知識
hub-nav-mode-work = 工作
hub-nav-settings = 設定
hub-topbar-search-placeholder = 在文獻庫中搜尋…
hub-palette-aria-label = 命令面板
hub-palette-placeholder = 搜尋或跳轉至…
hub-palette-empty = 沒有符合的指令
hub-palette-navigate = 移動
hub-palette-select = 選擇
hub-palette-hint = Leadero 命令面板
hub-brand-sub = 研究助手
hub-health-tooltip-error = 啟動異常：{ $services }
hub-health-tooltip-warning = 部分啟動異常：{ $services }
hub-tab-graph = 圖譜
hub-tab-search = 搜尋
hub-tab-research = 深度研究
hub-tab-following = 關注
hub-tab-workspace = 工作區
hub-tab-tokens = 設計令牌
hub-tab-gallery = 組件畫廊
splitview-menu-compare = 分屏對照（不翻譯）
splitview-menu-translate = 翻譯並分屏
splitview-menu-cancel = 取消進行中的翻譯
dashboard-title = 視覺化
dashboard-empty-hint = 當 AI 使用工具（檢索、概念抽取、摘要）時，相關視覺化會顯示在這裡。
dashboard-no-data = 沒有可顯示的資料。
dashboard-pin-tooltip = 固定儀表板
dashboard-unpin-tooltip = 取消固定儀表板
dashboard-hide-tooltip = 隱藏儀表板
dashboard-expand-tooltip = 顯示儀表板
dashboard-open-in-library = 在文庫中開啟
dashboard-gap-coverage = { $knowledge } 個概念 · { $relations } 條關係 · { $processed }/{ $total } 篇已處理
dashboard-type-concept-graph = 概念網路
dashboard-type-search-results = 檢索結果
dashboard-type-paper-card = 論文詳情
dashboard-type-gap-list = 知識缺口
dashboard-type-html = HTML 內容
hub-following-domains = 領域
hub-following-toggle-on-done = 已開始關注此領域
hub-following-toggle-off-done = 已停止關注此領域
hub-following-empty = 尚未關注任何領域
hub-following-empty-desc = 在圖譜節點上添加領域，或在已完成的研究結果中點「加入關注」
hub-following-empty-cta = 前往圖譜
hub-following-last-mined = 上次挖掘
hub-following-run-ago = 上次執行 { $days }天前
hub-following-stale = 已逾期
hub-following-health-ok = 健康
hub-following-entities = 個實體
hub-following-toggle-on = 開始關注
hub-following-toggle-off = 暫停關注
hub-following-toggle-error = 關注操作失敗，請重試
hub-following-status-inactive = 未關注
hub-graph-info-related-nodes = 關聯節點
hub-graph-info-recent-nodes = 最近節點
hub-graph-info-recent-nodes-hint = 按時間近度排序；範圍跟隨篩選彈窗的資料範圍
hub-graph-info-no-related = 暫無關聯節點
hub-graph-info-no-recent = 暫無節點
hub-graph-info-close = 關閉
hub-flow-more = 更多操作
hub-graph-detail-citation-count = 引用次數
hub-flow-remove-from-graph = 從圖譜移除
hub-flow-remove-from-graph-done = 已從圖譜移除
hub-tab-stats = 統計
hub-tab-brain = 學術腦
hub-tab-settings = 設定
hub-search-page-title = 搜尋
hub-search-seg-literature = 文獻
hub-search-seg-journal = 期刊
hub-search-placeholder = 輸入研究問題、關鍵詞或 DOI… 例：multi-agent literature review
hub-search-source-library = 庫內
hub-search-engine-external = 外部
hub-search-engine-idle = 未檢索
hub-search-engine-searching = 檢索中
hub-search-engine-searching-elapsed = 檢索中 · { $seconds } 秒
hub-search-engine-done = { $count } 條
hub-search-engine-error = 出錯
hub-search-empty-index = 未建索引
hub-search-results-count = 共 { $count } 條（庫內 { $library } · 外部 { $external }）
hub-search-searching-title = 正在檢索 { $count } 個來源…
hub-search-view-back = 返回檢索結果
hub-sidebar-task = 研究任務
hub-graph-scope-time = 時間範圍
hub-graph-scope-time-7d = 7天
hub-graph-scope-time-30d = 30天
hub-graph-scope-time-90d = 90天
hub-graph-scope-time-1y = 1年
hub-graph-scope-time-all = 全部
hub-graph-scope-maxnodes = 節點上限
hub-graph-scope-itemtypes = 文獻類型
hub-graph-scope-itemtype-journalArticle = 期刊論文
hub-graph-scope-itemtype-conferencePaper = 會議論文
hub-graph-scope-itemtype-preprint = 預印本
hub-graph-scope-itemtype-thesis = 學位論文
hub-graph-scope-collections = 集合
hub-graph-scope-tags = 標籤
hub-graph-scope-seed-items = 種子條目
hub-graph-scope-seed-items-placeholder = 輸入條目 ID，用逗號分隔
hub-graph-scope-depth = 展開深度
hub-graph-scope-relation-types = 關係類型
hub-graph-layer-concept = 概念層
hub-graph-layer-paper = 引用層
hub-graph-layer-cross = 跨域層
hub-graph-layer-relationship = 關聯層
hub-graph-layer-bibliometric = 文獻計量
hub-graph-detail-tag-count = 標籤數
hub-graph-detail-author-count = 作者數
hub-graph-detail-burst = 突發
hub-graph-export-vosviewer = 匯出到 VOSviewer
hub-graph-export-success = 已匯出
hub-graph-export-needs-bibliometric = 請先開啟文獻計量層，再匯出 VOSviewer 資料
hub-graph-layer-load-failed = { $layer } 圖層載入失敗
hub-graph-layer-keep-one = 至少保留一個啟用圖層
hub-graph-layers = 圖譜圖層
hub-graph-legend-title = 圖例
graph-edge-extends = 擴展
graph-edge-uses = 使用
graph-edge-contradicts = 矛盾
graph-edge-prerequisite = 前置
graph-edge-alternative-to = 替代
graph-edge-related-to = 相關
graph-edge-cites = 引用
graph-edge-cited-by = 被引
graph-edge-similar = 相似
graph-edge-related = 相關
# cross layer edge types
graph-edge-works-at = 任職於
graph-edge-collaborates-with = 合作
graph-edge-affiliated-with = 隸屬
graph-edge-publishes-in = 發表於
graph-edge-presented-at = 會議發表
graph-edge-funded-by = 受資助
graph-edge-uses-technology = 使用技術
graph-edge-developed-by = 開發於
graph-edge-competes-with = 競爭
# relationship layer edge types
graph-edge-relation = 關聯
graph-edge-authored-by = 作者
graph-edge-has-tag = 標籤
graph-edge-published-in = 發表於
graph-edge-published-by = 出版於
hub-graph-zoom-in = 放大
hub-graph-zoom-out = 縮小
hub-graph-zoom-reset = 重置縮放
hub-graph-loading = 載入中…
hub-graph-empty = 暫無圖譜資料
hub-graph-empty-desc = 分析文獻後，概念和引用關係將自動出現在圖譜中
hub-graph-empty-cta = 前往知識庫提取概念
hub-graph-detail-pending = 選取節點查看詳情
hub-graph-detail-confidence = 置信度
hub-graph-filter-title = 過濾圖譜
hub-graph-filter-group-scope = 資料範圍
hub-graph-filter-group-filter = 顯示過濾
hub-graph-filter-knowledge-type = 知識類型
hub-graph-filter-level = 層級
hub-graph-filter-entity-type = 實體類型
hub-graph-filter-publication-year = 出版年份
hub-graph-filter-year-from = 起始年份
hub-graph-filter-year-to = 結束年份
hub-graph-filter-year-5y = 近5年
hub-graph-filter-year-10y = 近10年
hub-graph-filter-year-all = 全部
hub-graph-filter-keyword = 關鍵詞
hub-graph-filter-keyword-placeholder = 搜尋標籤...
hub-graph-filter-edge-type = 關係類型
hub-graph-filter-domains = 領域
hub-graph-filter-min-confidence = 最低置信度
hub-graph-filter-min-confidence-off = 不過濾
hub-graph-filter-read-status = 閱讀狀態
hub-graph-filter-read-status-unread = 未讀
hub-graph-filter-read-status-reading = 在讀
hub-graph-filter-read-status-read = 已讀
hub-graph-filter-min-co-occurrence = 最小共現次數
hub-graph-filter-min-co-occurrence-off = 不過濾
hub-graph-filter-annotations = 標註
hub-graph-filter-annotations-only = 僅顯示有標註的
hub-graph-filter-reset = 全部重置
hub-graph-filter-count = 顯示 { $shown } / { $total } 個節點
hub-graph-filter-kt-method = 方法
hub-graph-filter-kt-theory = 理論
hub-graph-filter-kt-fact = 事實
hub-graph-filter-kt-metric = 指標
hub-graph-filter-kt-problem = 問題
hub-graph-filter-kt-tool = 工具
hub-graph-filter-level-l1 = L1 · 實例
hub-graph-filter-level-l2 = L2 · 概念
hub-graph-filter-level-l3 = L3 · 模式
hub-graph-filter-level-l4 = L4 · 範式
hub-graph-filter-level-l5 = L5 · 元範式
hub-flow-copy = 複製
hub-flow-related-papers = 相關論文
hub-flow-cross-entities = 跨域實體
hub-flow-open-in-research = 在研究中開啟
hub-flow-add-tracking = 加入 Discovery
hub-flow-start-chat = 發起對話
hub-flow-start-chat-prompt = 我想探討一下「{ $topic }」——它的核心思想和最新進展是什麼？
hub-flow-add-tracking-done = 已加入 Discovery
hub-flow-failed = 操作失敗
hub-research-method-research = 深度研究
hub-research-method-scan = 文獻掃描
hub-research-method-cite = 引文追蹤
hub-research-method-gap = Gap 分析
hub-research-method-research-desc = 多階段深度調查，帶語義進度
hub-research-method-scan-desc = 批次擷取並關聯論文
hub-research-method-cite-desc = 從種子文獻追蹤引文鏈
hub-research-method-gap-desc = 透過交叉分析識別研究缺口
hub-research-method-upcoming = 即將上線
error-hub-render = Hub 渲染失敗
tools-open-hub = 開啟 Hub

# PaperGraph 獨立視窗（PaperGraphWindow/DetailPanel/RelatedPanel）
pg-related-title = 關聯文獻
# === Hub 設定（Phase 1） ===
# SettingsPane 的區段標題。欄位級標籤沿用 preferences.ftl 中的 pref-* 鍵。
hub-settings-section-apikeys = API 金鑰
hub-settings-section-ai-models = AI 模型
hub-settings-section-global = 全域參數
hub-settings-section-providers = 供應商
hub-settings-section-models = 模型
hub-settings-section-features = 功能 → 模型對應
hub-settings-tab-apikeys = API 金鑰
hub-settings-tab-ai-models = AI 模型
hub-settings-provider-configured = 已設定
hub-settings-models-label = 模型
hub-settings-oauth-login = OAuth 登入
hub-settings-oauth-logout = 登出
hub-settings-oauth-checking = 檢測中…
hub-settings-oauth-logout-confirm = 確定登出 { $name } 嗎？
hub-settings-bad-ascii = 值含非 ASCII 字元，會導致 HTTP 錯誤。
hub-settings-delete-confirm = 刪除 { $name }？此操作無法復原。
hub-settings-removed = 已刪除。

# === Hub 設定重設計（R1+） ===
hub-settings-nav-interface = 介面與系統
hub-settings-desc-chat = 設定聊天記憶、上下文視窗和對話匯出。
hub-settings-desc-translation = 設定翻譯語言對、模型和行為。
hub-settings-desc-research = 設定文獻搜尋提供商和結果數量限制。
hub-settings-desc-advanced = 偵錯日誌、實驗性功能和底層選項。
hub-settings-desc-item-columns = 選擇在文庫檢視中顯示哪些元資料欄位。
hub-settings-desc-custom-pdf-sources = 定義自訂 PDF 下載來源和 URL 重寫規則。
hub-settings-desc-scihub = 設定 Sci-Hub 鏡像 URL 以取得全文 PDF。
hub-settings-desc-pdf-download = 控制 PDF 自動下載、命名規則和擷取行為。
hub-settings-desc-discovery = 管理域名/期刊黑名單和自動發現設定。
hub-settings-hint-one-per-line = 每行一個。
hub-settings-desc-auto-analysis = 自動從匯入項目中擷取元資料和概念。
hub-settings-desc-brain = 設定知識大腦觸發器、資料來源和抽象層級。
hub-settings-desc-tools = 啟用、停用和重新載入內建工具。
hub-settings-desc-shortcuts = 檢視和重新綁定所有命令的鍵盤快捷鍵。
hub-settings-desc-security = 程式碼執行沙箱、工具審批繞過和白名單。
hub-settings-desc-backup = 透過 WebDAV 進行雲端備份和還原。
hub-settings-desc-mcp = 管理 Model Context Protocol 伺服器連線。
hub-settings-desc-about = 版本資訊、致謝和連結。
hub-settings-group-configured = 已設定 { $configured }/{ $total }
hub-settings-saved = 已儲存
hub-settings-save-failed = 儲存失敗

hub-settings-save = 儲存
hub-settings-load-failed = 載入失敗
hub-settings-switch-failed = 切換失敗
hub-settings-reload-failed = 重新載入失敗
hub-settings-delete-failed = 刪除失敗
hub-settings-login-failed = 登入失敗
hub-settings-logout-failed = 登出失敗
hub-settings-browse-failed = 瀏覽失敗
hub-settings-add-model-failed = 新增模型失敗
hub-settings-form-required = 請填寫所有必填欄位
hub-settings-operation-failed = 操作失敗
hub-settings-select-none = 無
pref-model-context-window-label = 上下文視窗
pref-model-max-output-tokens-label = 最大輸出 Token 數
hub-settings-model-id = 模型 ID
hub-settings-model-capabilities = 能力
hub-settings-section-vision = 視覺輸入
hub-settings-no-providers = 尚未配置服務商
hub-settings-no-models = 暫無模型
hub-settings-chat-data = 聊天資料
tracking-events-importance = 重要程度
tracking-events-importance-high = 高
tracking-events-importance-medium = 中
tracking-events-importance-low = 低
hub-graph-entity-item = 文獻
hub-graph-entity-author = 作者
hub-graph-entity-tag = 標籤
hub-graph-entity-journal = 期刊
hub-graph-entity-publisher = 出版商
brain-insights-generate-failed = 生成失敗
brain-extraction-partial-count = 部分完成
hub-settings-refresh = 重新整理
hub-settings-soul-active = 目前
hub-settings-no-tools = 暫無可用工具
hub-settings-no-shortcuts = 未設定快捷鍵
hub-settings-no-templates = 未載入範本
hub-settings-no-souls = 暫無可用 Soul
hub-settings-backup-success = 備份成功（{ $tables } 張資料表）
hub-settings-backup-restored = 備份已還原
hub-settings-backup-deleted = 備份已刪除
hub-settings-institutional-logout-confirm = 確定要登出此機構存取嗎？
hub-settings-shortcuts-reset-title = 重設全部快捷鍵
hub-settings-shortcuts-reset-message = 這將清除所有自訂快捷鍵。
hub-settings-model-not-downloaded = 未下載
hub-settings-model-local = 本地
hub-settings-model-unverified-suffix = （未驗證適用）
hub-settings-key-mask-placeholder = 新增金鑰…
hub-settings-key-empty = 未設定
hub-settings-key-show = 顯示
hub-settings-key-hide = 隱藏
hub-settings-key-copy = 複製
hub-settings-model-detail-back = 返回模型列表
hub-settings-provider-api-key = API 金鑰
hub-settings-provider-models-count = { $count } 個模型
hub-settings-provider-base-url = 基底網址
hub-settings-agent-create = 新增 Agent
hub-settings-agent-new-default-name = 新 Agent { $id }
hub-settings-agent-description = 描述
hub-settings-agent-default = 預設 Agent
hub-settings-agent-tools = 允許使用的工具（逗號分隔）
hub-settings-feature-default-model = { $feature } 預設模型

# === Hub Settings Part A bug 修復 ===
hub-settings-delete = 刪除
hub-settings-reset-to-default = 還原預設
hub-settings-need-restart = 需要重啟 Zotero 才能生效。
pref-model-display-name-label = 顯示名稱

# === Hub Settings Part B1: section 標題 ===
hub-settings-section-chat = 聊天
hub-settings-section-translation = 翻譯
hub-settings-section-research = 研究
hub-settings-section-agent = Agent
hub-settings-section-advanced = 進階
hub-settings-section-item-columns = 條目列表欄
hub-settings-section-custom-pdf-sources = 自訂 PDF 來源
hub-settings-section-scihub = Sci-Hub
hub-settings-section-pdf-download = PDF 下載
hub-settings-section-discovery = Discovery
hub-settings-tab-pdf = PDF 處理
hub-settings-tab-pdf-download = PDF 下載
hub-settings-section-institutional = 機構存取
hub-settings-section-blacklist = 黑名單
hub-settings-section-soul = 當前人格
hub-settings-cleared = 歷史已清空。
hub-settings-exported = 已匯出到 { $path }。
hub-settings-export-cancelled = 匯出已取消。
hub-settings-instutional-status-in = 已登入
hub-settings-instutional-status-out = 未登入
hub-settings-instutional-login-failed = 登入失敗：{ $reason }

# === Hub Settings Part B2: section 標題 + 缺失 key ===
hub-settings-section-pdf-parser = PDF 解析器
hub-settings-section-auto-analysis = 自動分析
hub-settings-section-auto-scan = 自動掃描
hub-settings-section-auto-actions = 自動動作
hub-settings-section-brain = Brain
# ── 新增追蹤對話框（trackableTypes 註冊表驅動，2026-08-17）──
tracker-add-title = 新增追蹤
tracker-add-confirm = 新增
tracker-add-search = 搜尋
tracker-add-search-ph = 名稱或 DOI…
tracker-add-search-failed = 搜尋失敗
tracker-add-no-candidates = 未找到候選
tracker-add-no-candidates-desc = 換個拼寫試試，或直接貼上 DOI/URL。
tracker-add-name = 名稱
tracker-add-name-optional-ph = 選填標籤
tracker-add-topic-name-ph = 選填標籤，如「LoRA 推理優化」
tracker-add-url = URL
tracker-add-query = 檢索式
tracker-add-query-ph = 如：LoRA inference optimization
tracker-add-selector = CSS 選擇器（可選）
tracker-add-detector = 變化偵測
tracker-add-detector-hash = 任意變化（雜湊）
tracker-add-detector-llm = 語意變化（AI 過濾）
tracker-add-prompt = 提醒條件
tracker-add-prompt-ph = 如：僅當公布新版本或截止日期時提醒
tracker-add-schedule = 檢查頻率
tracker-add-success = 已開始追蹤「{ $name }」
tracker-add-failed = 新增追蹤失敗
tracker-add-conference-preset = 會議截止日
tracker-add-conference-name = 會議頁面
tracker-add-conference-tip = 預填：僅日期/截稿變化才提醒
tracker-type-person = 學者
tracker-type-person-desc = 追蹤學者新論文（OpenAlex/ORCID）
tracker-type-venue = 期刊
tracker-type-venue-desc = 追蹤期刊/研討會的新文章
tracker-type-organization = 機構
tracker-type-organization-desc = 追蹤機構新發文
tracker-type-work = 論文
tracker-type-work-desc = 監控論文引用（DOI 或標題）
tracker-type-custom = 網頁
tracker-type-custom-desc = 盯網頁內容變化，可選 AI 過濾
tracker-type-rss = RSS
tracker-type-rss-desc = 訂閱 RSS/Atom 源的新條目
tracker-type-github = 儲存庫
tracker-type-github-desc = 盯 GitHub 儲存庫新版本
tracker-type-topic = 主題
tracker-type-topic-desc = 盯檢索式的新論文命中
tracker-type-retractions = 撤稿監控
tracker-type-retractions-desc = 文庫論文被撤稿時提醒（Retraction Watch 資料庫）
tracker-type-group = 群組文庫
tracker-type-group-desc = 摘要協作者向群組文庫新增的條目
tracker-type-version = 軟體版本
tracker-type-version-desc = 盯 PyPI 套件或 HuggingFace 模型/資料集的更新
tracker-type-clinical = 臨床試驗
tracker-type-clinical-desc = 盯 ClinicalTrials.gov 試驗狀態變化（NCT 編號）
tracker-type-patent = 專利
tracker-type-patent-desc = 盯專利檢索式的新命中（需配置 Lens/USPTO key）
tracker-pause = 暫停
tracker-resume = 恢復
tracker-paused = 已暫停「{ $name }」
tracker-resumed = 已恢復「{ $name }」
tracker-delete = 刪除
tracker-confirm-delete-message = 將移除其策略與事件歷史。
tracker-untrack-source = 解除 { $source } 來源
tracker-source-removed = 已解除 { $source }
tracker-from-item-added = 已追蹤 { $count } 項
tracker-from-item-skipped = 跳過 { $count } 項
tracker-from-item-nothing = 此條目沒有可追蹤對象

tracker-schedule-hourly = 每小時
tracker-schedule-daily = 每天
tracker-schedule-weekly = 每週
tracker-schedule-monthly = 每月
tracker-edit-title = 編輯追蹤器
tracker-edit-success = 追蹤器已更新
tracker-edit-failed = 更新追蹤器失敗
tracker-toggle-on = 啟用追蹤
tracker-toggle-off = 停用追蹤
tracking-events-load-more = 載入更多
tracking-events-filter-all = 全部
tracking-events-filter-unread = 未讀
tracking-events-filter-read = 已讀
tracker-state-active = 活躍
tracker-state-error = 錯誤
tracker-state-idle = 閒置
tracker-state-paused = 已暫停
tracker-load-failed = 載入追蹤器失敗。
tracker-confirm-delete = 刪除追蹤器「{ $name }」？這將移除它及其事件歷史。
tracker-deleted = 追蹤器已刪除。
tracker-delete-failed = 刪除追蹤器失敗。
hub-settings-section-hooks = Hooks
hub-settings-section-prompt-templates = Prompt 模板
hub-settings-section-tools = 工具
hub-settings-tab-automation = 自動化
pref-prompt-templates-title = Prompt 模板
pref-tools-title = 工具

# === Hub Settings Part B3: shortcuts/security/backup ===
hub-settings-section-shortcuts = 快捷鍵
hub-settings-section-security = 安全
hub-settings-section-backup = WebDAV 備份
hub-settings-shortcut-not-set = 未設定
hub-settings-shortcut-edit = 編輯
hub-settings-shortcut-capture-prompt = 請按組合鍵…
hub-settings-shortcut-capture-hint = 部分組合鍵（Ctrl+W、Ctrl+N）會被瀏覽器攔截，無法捕獲。
hub-settings-shortcut-cancel = 取消
# === Hub Settings B4 ===
hub-settings-section-about = 關於

# === 驗證內聯標記（A2） ===
verification-tag-invalid = 無效引用
verification-tag-invalid-tooltip = 所引條目不存在於你的 Zotero 文獻庫中。
verification-tag-unread = 未讀來源
verification-tag-unread-tooltip = 該來源未在本次會話中被讀取，相關宣告未經其原文核對。
verification-tag-unverified = 未驗證宣告
verification-tag-unverified-tooltip = 該宣告無法溯源到所引來源的原文。
verification-tag-polarity = 語義反轉
verification-tag-polarity-tooltip = 該宣告引用了正確的來源，但可能顛倒了原文的含義（如「增加」與「減少」）。請仔細核實方向。

# === 驗證面板（A3） ===
verification-panel-title = 驗證
verification-panel-clean = 全部通過
verification-panel-clean-tooltip = 已執行的層全部通過。這不代表完全準確——語義反轉和選擇性引用仍可能存在。
verification-panel-partial = 已檢查 { $ran }/{ $total } 層
verification-panel-flagged = { $count } 處存疑
verification-panel-notrun = 未執行
verification-layer-citation = 引用
verification-layer-claim = 宣告
verification-layer-metadata = 元資料
verification-status-skipped = 未執行
verification-citation-stat = { $valid }/{ $total } 條引用有效
verification-claim-stat = { $verified }/{ $total } 條宣告已溯源
verification-claim-semantic = 語意比對
verification-metadata-clean = 與文獻庫記錄一致
verification-metadata-flagged = { $count } 處不匹配
verification-degraded-title = 降級原因
verification-mismatch-title = 元資料不匹配
verification-mismatch-line = { $field }：AI 寫的是「{ $ai }」· Zotero 記錄為「{ $actual }」
verification-mismatch-more = 另有 { $count } 處…

# === (作者, 年份) 引用點擊（A1） ===
citation-author-year-none = 文獻庫中沒有找到匹配的條目
citation-author-year-error = 引用解析失敗

hub-mcp-add = 新增伺服器
hub-mcp-empty = 尚未設定 MCP 伺服器。Leadero 只連線外部已執行的伺服器（HTTP/SSE）。
hub-mcp-name-placeholder = 顯示名稱
hub-mcp-name-required = 名稱必填
hub-mcp-url-placeholder = https://example.com/mcp
hub-mcp-url-required = URL 必填
hub-mcp-url-invalid = URL 必須是有效的 http(s) 位址
hub-mcp-parse-error = 已儲存的伺服器列表是非法 JSON，無法編輯——請檢查後修正或清空。
hub-mcp-transport-aria = { $name } 的傳輸協定
hub-mcp-toggle-enabled-aria = 啟用 { $name }

hub-readiness-title = 完成初始設定
hub-readiness-sub = 以下功能在可用前還需設定。每項都可直達對應的設定頁。
hub-readiness-missing-count = 缺 { $count } 步
hub-readiness-fix = 去修復
hub-readiness-feature-chat = 聊天
hub-readiness-feature-agent = 智慧代理模式
hub-readiness-feature-translation = 翻譯
hub-readiness-feature-research = 深度研究
hub-readiness-feature-brain = 學術腦
hub-readiness-feature-embedding = 語意索引（嵌入）
hub-readiness-feature-pdf-parse = PDF 解析後端

hub-wizard-title = 快速開始
hub-wizard-sub = 一個服務商、一個金鑰、一個模型——聊天與智慧代理模式將同時設定完成。
hub-wizard-provider = 服務商
hub-wizard-key = API 金鑰
hub-wizard-key-placeholder = sk-...
hub-wizard-test = 測試連線
hub-wizard-testing = 測試中…
hub-wizard-test-ok = 連線正常
hub-wizard-test-fail = 連線失敗
hub-wizard-key-required = 請先貼上 API 金鑰
hub-wizard-model = 模型
hub-wizard-model-select = 選擇模型…
hub-wizard-model-required = 請選擇或輸入模型 ID
hub-wizard-model-placeholder = 模型 ID
hub-wizard-finish = 完成設定
hub-wizard-finishing = 儲存中…
hub-wizard-done = 已就緒——聊天與智慧代理均已設定
hub-wizard-hint = 之後可在下方新增更多服務商和模型。

readiness-reason-assign-model = 尚未為該功能指派模型
readiness-reason-stale-model = 已指派的模型無法解析（服務商或模型已被刪除）
readiness-reason-provider-key = 服務商 API 金鑰缺失
readiness-reason-engine-key = 翻譯引擎金鑰缺失
readiness-reason-engine-url = 自訂翻譯位址缺失
readiness-reason-brain-token = 尚未確認 token 消耗警告
readiness-reason-brain-enabled = 學術腦未啟用
readiness-reason-mineru-token = MinerU 雲端 API token 缺失

hub-settings-nav-models = AI 模型
hub-settings-nav-features = 功能
hub-settings-nav-extensions = 擴充
hub-settings-nav-data-security = 資料與安全

hub-api-used-by = 用於：

hub-tools-gate-codeExec = 需先啟用程式碼執行（安全設定）
hub-tools-gate-brain = 需先啟用學術腦
hub-tools-gate-vision = 需先指派視覺模型
hub-tools-gate-translation = 需啟用翻譯且引擎就緒
hub-tools-gate-reader = 僅閱讀器情境可用

hub-custom-pdf-add = 新增來源
hub-custom-pdf-empty = 尚未設定自訂 PDF 來源。每條來源是一個含 {doi} 佔位符的 URL 範本。
hub-custom-pdf-name-placeholder = 來源名稱
hub-custom-pdf-name-required = 名稱必填
hub-custom-pdf-template-placeholder = https://example.org/pdf/{doi}
hub-custom-pdf-template-required = URL 範本必填
hub-custom-pdf-template-invalid = 範本必須包含 {doi} 佔位符且為合法 http(s) 位址
hub-custom-pdf-parse-error = 已儲存的來源列表是非法 JSON，無法編輯——請檢查後修正或清空。
pdf-find-diag-header = 查找 PDF 失敗——已嘗試的來源與原因：
pdf-find-diag-line = { $source }: { $reason }
embedding-not-configured-error = 語意索引未設定：請到 設定 → AI 模型 → 嵌入 指派模型（API 模式），或切換本地模式。
hub-wizard-oauth-login = 登入授權
hub-wizard-oauth-logged-in = 已登入
hub-wizard-oauth-hint = 該服務商透過瀏覽器登入你的帳號，無需 API 金鑰。
hub-wizard-openrouter-signin = 透過 OpenRouter 帳號登入
hub-wizard-openrouter-signin-done = 已登入，API 金鑰已自動填入
hub-wizard-openrouter-signin-missing = 已登入，但未找到 API 金鑰——請手動貼上金鑰。
hub-settings-oauth-hint = 該服務商透過帳號登入，無需 API 金鑰。
hub-settings-oauth-signed-in = 已登入
hub-settings-oauth-login = 登入
hub-settings-oauth-relogin = 重新登入
hub-settings-oauth-logout = 登出
hub-settings-openrouter-oauth-signed-in = 已透過 OpenRouter 登入
hub-settings-google-clientid-label = Google OAuth 用戶端 ID（可選，進階）
hub-settings-google-clientid-hint = 貼上你的 GCP Desktop 用戶端 ID 以啟用帳號登入
hub-settings-google-signin = 使用 Google 帳號登入
hub-translation-model = 翻譯模型
hub-translation-model-none = 未指派——AI 引擎需要
hub-translation-model-hint = AI 引擎經此模型翻譯；也可在 AI 模型頁統一管理。

chat-citation-nav-no-pdf = 該文獻未找到 PDF 附件，無法跳轉。
chat-citation-nav-not-found = 未找到該文獻（可能文獻庫尚未同步至此裝置）。
ui-combobox-no-match = 無符合項目
chat-input-truncated = 輸入已截斷至 { $limit } 字元

# ===== UX fixes round 3 (2026-08-14) =====
ux3-menu-select-items-first = 請先選擇一個或多個條目。
ux3-menu-select-collection-first = 請先選擇一個集合。
ux3-menu-error = 錯誤：{ $message }
ux3-menu-tag-suggestions = 標籤建議
ux3-menu-no-suggestions = 暫無建議
ux3-menu-backlinks = 反向連結
ux3-menu-backlinks-none = 未找到反向連結
ux3-menu-backlinks-count = { $count } 條反向連結
ux3-menu-research-trends = 研究趨勢
ux3-menu-items-count = { $count } 個條目
ux3-menu-trend-years = 發表年份
ux3-menu-trend-types = 條目類型
ux3-menu-trend-top-authors = 高產作者
ux3-menu-trend-top-tags = 熱門標籤
ux3-menu-smart-recommend = 智慧推薦
ux3-menu-smart-recommend-none = 未找到相似文獻。
ux3-menu-recommended-papers = 推薦文獻
ux3-menu-recommended-papers-for = 針對條目 { $id }
ux3-menu-relationship-graph = 關係圖譜
ux3-menu-graph-stats = { $nodes } 個節點，{ $edges } 條邊
ux3-menu-refs-matched-count = 已匹配 { $count } 條
ux3-menu-refs-no-match = 庫中未匹配到任何參考文獻。
ux3-menu-refs-linking = 正在連結 { $count } 條已匹配的參考文獻…
ux3-menu-refs-link-failed = 連結失敗：{ $message }
ux3-menu-refs-summary = 已匹配 { $matched } 條，新建連結 { $new } 條，已存在 { $existed } 條。
ux3-menu-reset-tracking-done = 已重置 { $count } 個條目的引用追蹤
ux3-menu-duplicates-merge-hint = 如需合併這些重複條目，請在聊天中讓 Leadero 處理。
ux3-model-test-fail-detail = 連線失敗：{ $error }
ux3-model-wizard-presets-failed = 預設服務列表載入失敗，請重新開啟設定重試。
ux3-settings-invalid-json = JSON 格式無效
ux3-settings-delete-failed = 刪除失敗
ux3-settings-backup-failed = 備份失敗
ux3-settings-restore-failed = 還原失敗
ux3-settings-load-failed = 載入失敗
ux3-settings-reset-failed = 重設失敗
ux3-settings-clear-failed = 清空失敗
ux3-settings-export-failed = 匯出失敗
ux3-settings-mcp-server = MCP 伺服器
ux3-settings-pdf-source = 自訂 PDF 來源
ux3-settings-remove-row = 移除此行
ux3-settings-priority = 優先順序
ux3-settings-readiness-load-failed = 設定清單載入失敗。
ux3-chat-edit-save = 儲存
ux3-chat-edit-save-regenerate = 儲存並重新生成
ux3-chat-action-delete = 刪除訊息
ux3-chat-message-deleted = 訊息已刪除
ux3-chat-error-delete-message = 刪除訊息失敗
ux3-chat-load-all = 載入全部（{ $count }）
ux3-chat-new-session-failed = 建立新會話失敗
ux3-chat-response-actions = 回覆操作
ux3-chat-message-actions = 訊息操作
ux3-chat-unread-messages = 有新回覆
ux3-chat-unread-badge = 新訊息
ux3-input-codeblock-code = 程式碼
ux3-input-link-open-failed = 無法開啟連結，網址已複製到剪貼簿：{ $url }
ux3-research-cancel-confirm = 取消這個研究任務？流水線將中止，且之後無法恢復繼續。
ux3-research-overall-progress = 已完成階段 { $completed }/{ $total } · 已耗時 { $elapsed }
ux3-research-phase-progress = 階段 { $index }/{ $total } · 已耗時 { $elapsed }
ux3-research-form-collections-failed = 文獻集載入失敗——本次研究範圍將涵蓋整個文獻庫。
ux3-lit-searching = 正在檢索 { $count } 個學術資料來源…
ux3-lit-refreshing = 檢索中——目前顯示上次結果
ux3-lit-results-capped = 已達顯示上限（{ $count } 條）。可在篩選器中調高「最大結果數」。
ux3-lit-copy-list = 複製清單
ux3-lit-export-csv = 匯出 CSV
ux3-lit-export-failed = 匯出失敗
ux3-lit-load-more-remaining = 載入更多（剩餘 { $count } 條）
ux3-journal-searching = 正在檢索期刊資料…
ux3-journal-no-response = 檢索服務無回應
ux3-journal-library-hint = 文獻庫模式自動統計本地 Zotero 文獻庫中的期刊，無需輸入關鍵字。
ux3-task-load-failed = 工作清單載入失敗
ux3-task-cancel-failed = 取消工作失敗
ux3-task-unread = 未讀
ux3-task-error-show-more = 詳情
ux3-task-error-show-less = 收合
ux3-task-error-copy = 複製
ux3-task-error-copied = 錯誤訊息已複製到剪貼簿
ux3-task-error-copy-failed = 複製錯誤訊息失敗
ux3-rec-open-panel = 相關文獻
ux3-rec-back-to-chat = 返回聊天
ux3-rec-open-link-failed = 無法開啟連結，已複製到剪貼簿：{ $url }
ux3-rec-match = 推薦匹配度
ux3-rec-dismiss = 隱藏此推薦
ux3-rec-hidden-count = 已隱藏 { $count } 筆
ux3-rec-undo-dismiss = 復原
ux3-misc-tab-desc-home = 庫概覽
ux3-misc-tab-desc-stats = 閱讀活動與使用統計
ux3-misc-tab-desc-graph = 視覺化概念、文獻與實體的知識網絡
ux3-misc-tab-desc-brain = 管理擷取的概念與知識類型
ux3-misc-tab-desc-search = 本地庫語意檢索與外部資料庫檢索
ux3-misc-tab-desc-research = 發起與追蹤深度研究任務
ux3-misc-tab-desc-following = 追蹤的作者、文獻與頁面及變更提醒
ux3-misc-tab-desc-workspace = 寫作與分析的草稿工作台
ux3-misc-tab-desc-discuss = 圍繞論文或主題的多角色結構化討論
ux3-misc-hub-graph-layer-concept-tip = 概念知識網絡——從你的文獻中擷取的概念
ux3-misc-hub-graph-layer-paper-tip = 引用網絡——文獻之間的相互引用關係
ux3-misc-hub-graph-layer-cross-tip = 跨領域實體——研究者、機構、技術
ux3-misc-hub-graph-layer-relationship-tip = 文獻關聯網絡——作者、標籤、期刊與出版商
ux3-misc-hub-graph-layer-bibliometric-tip = 標籤共現與作者合作網絡
ux3-misc-paper-graph-stats = { $papers } 篇文獻 · { $edges } 條邊
ux3-misc-graph-legend-cites = 引用（{ $count }）
ux3-misc-graph-legend-cited-by = 被引（{ $count }）
ux3-misc-graph-legend-similar = 相似（{ $count }）
ux3-misc-graph-pan-zoom-hint = 滾輪縮放 · 拖曳平移
ux3-misc-sidebar-agents-hint = 更多助手角色：透過輸入框旁的工具列切換，或在獨立聊天視窗中選擇
ux3-misc-sr-close = 關閉
ux3-misc-sr-more = 更多
ux3-misc-sr-toggle-sidebar = 切換側欄
ux3-aria-remove-attachment = 移除附件
ux3-aria-remove-item = 移除項目
ux3-aria-remove-file = 移除檔案
ux3-aria-remove-prompt-template = 移除提示詞模板
ux3-aria-remove-collection = 移除集合
ux3-aria-toggle-argument = 展開或折疊參數

# ── Discussion Room (討論室) ──────────────────────────────
hub-tab-discuss = 討論室
discussion-new = 新增討論
discussion-page-title = 討論室
discussion-page-sub = 零設定多角色辯論——一句話召集合適的角色
discussion-empty-title = 還沒有討論
discussion-empty-sub = 選一篇論文和 2-4 個角色——審稿人、方法學家、領域專家——讓他們展開辯論。
discussion-default-title = 論文討論
discussion-facilitator-name = 主持人
discussion-user-label = 使用者
discussion-name-separator = 、
discussion-framing = 你是一場研究者群聊的參與者之一。其他參與者：{ $names }。已提供完整討論記錄；他人的發言帶名字前綴。像真人聊天一樣說話：可以用語氣詞，可以只回一句，可以直接叫名字回應，可以說「我沒想清楚」「這個我不懂」，可以直說不同意。絕不代其他參與者發言，不說客套話，不要用總結腔收尾。
discussion-phase-instruction-open = 開場：說說你對論文或話題的真實看法——什麼打動你、哪裡聞著不對勁。先說自己的，暫不反駁別人。
discussion-phase-instruction-clash = 碰撞：直接回應具體的人——不同意就直說，同意就簡短接一句。多提問、少下結論，可以點名把問題拋給某個人。
discussion-phase-instruction-close = 收尾：兩三句話說清你現在站哪邊、什麼還懸著。可以保留分歧。
discussion-phase-label-discussion = 進入開場階段——各參與者依次給出初步解讀。
discussion-phase-label-ideation = 進入碰撞階段——相互質疑與追問。
discussion-phase-label-summary = 進入收尾階段——陳述最終立場。
discussion-length-hint = 長度自由：一句話到三五句都行，像群裡插話，不是寫報告。
discussion-turn-trigger = （第 { $round } 輪）輪到你發言。
discussion-turn-skipped = { $name } 本輪無法發言（{ $reason }）——已跳過。
discussion-pick-speaker = 讓TA發言
discussion-facilitator-open = 討論已開始，共 { $count } 位參與者。
discussion-continue = 繼續
discussion-cancel-turn = 取消發言
discussion-stop = 結束討論
discussion-resume = 繼續
discussion-abandon = 放棄
discussion-interject-placeholder = 插話進入討論…
discussion-interject-running-hint = 發言中——你的訊息將注入當前發言
discussion-interject-send = 傳送
discussion-participants-title = 參與者
discussion-history-title = 歷史討論
discussion-session-participants = { $count } 位參與者
discussion-phase-title = 階段
discussion-phase-open = 開場
discussion-phase-clash = 碰撞
discussion-phase-close = 收尾
discussion-speaker-count = { $count } 次發言
discussion-status-idle = 未開始
discussion-status-running = 發言中…
discussion-status-paused = 等待你
discussion-status-ended = 已結束
discussion-status-interrupted = 因重啟中斷
discussion-interrupted-banner = 這場討論因 Zotero 重啟而中斷。可從暫停點繼續，或放棄。
discussion-setup-title = 新增討論
discussion-setup-participants = 參與者
discussion-setup-topic = 主題
discussion-setup-topic-item = 論文（可選）
discussion-setup-topic-text = 或自由主題
discussion-setup-start = 開始
discussion-setup-cancel = 取消
discussion-setup-search-placeholder = 篩選角色…
discussion-setup-item-placeholder = 檢索文獻條目…
discussion-auto-approve = 本場自動核准工具
discussion-approval-title = 工具核准請求
discussion-approve-once = 允許一次
discussion-approve-session = 本場允許
discussion-block = 拒絕
discussion-load-failed = 討論載入失敗
discussion-you = 你
discussion-delete = 刪除討論
discussion-delete-confirm = 刪除這場討論及其全部訊息？
discussion-copy-transcript = 複製討論記錄
discussion-intervene = 主持人介入
discussion-intervene-hint = 討論可能停滯——主持人可以引導方向
discussion-intervention-failed = 主持人暫不可用（{ $reason }）——繼續按演算法輪轉推進
discussion-convoke-degraded = 召集 LLM 失敗（{ $reason }）——已用預設搭檔繼續
discussion-router-degraded = 路由器不可用（{ $reason }）——本輪降級演算法輪轉
discussion-facilitator-framing = 你是一場學術討論的主持人。參與者（名字 (id)）：{ $names }。以下是完整討論記錄。只輸出一個 JSON 物件，欄位為：nextSpeaker（參與者 id——你想把話筒交給的下一位；想讓討論自然流動則省略此欄位）、reason（一句話理由）、intervention（給全組的一兩句引導）、suggestedPhaseTransition（可選，取 "discussion" / "ideation" / "summary" 之一，僅在當前階段已充分時給出）。
discussion-facilitator-decide = 決定：下一位該誰發言，或是否應切換階段。引導語保持簡潔中立——絕不給出你自己對論文的觀點。
discussion-digest-prompt = 把以下討論記錄壓縮成一份簡明事實紀要，供後續參與者使用：保留各參與者的關鍵主張、未決分歧、待驗證問題。400 字以內。純文字，無前言。
discussion-digest-header = 討論紀要快照
discussion-summary-prompt = 以 markdown 輸出最終討論紀要，恰好包含以下小節：## 關鍵問題、## 分歧點、## 待驗證假設、## 參與者立場（每人一行）。每個要點都必須來自討論記錄，不得編造立場。600 字以內。
discussion-generate-summary = 產生紀要
discussion-summary-title = 討論紀要
discussion-summary-generating = 紀要產生中…
discussion-summary-generate-failed = 紀要產生失敗——請重試
discussion-save-note = 存為附註
discussion-copy-md = 複製 Markdown
discussion-export-done = 已完成
discussion-export-copy-failed = 複製失敗
discussion-new-soul = 新增角色
discussion-new-soul-name = 名字
discussion-new-soul-personality = 一句人設
discussion-new-soul-create = 建立
discussion-soul-create-failed = 角色建立失敗
discussion-setup-item-hint = 選中的論文將作為討論錨點
discussion-clear-selection = 清除
discussion-scroll-bottom = 回到最新
discussion-auto-advance = 自動討論（角色自主接話）
discussion-add-participant = 新增參與者
discussion-remove-participant = 移出討論
discussion-solo-continue = 單獨繼續
discussion-panel-view-agenda = 議程
discussion-panel-view-dashboard = 看板
discussion-solo-opened = 已開啟聊天視窗
discussion-solo-failed = 開啟聊天失敗
discussion-solo-continue-prompt = 我們剛進行了一場關於「{ $title }」的多角色討論。紀要：{ $summary }——現在想和你單獨繼續：就你在討論中提出的觀點往下深聊，保持你的立場和口吻。
discussion-upgrade-failed = 升級討論失敗（空對話無法升級）。
discussion-convocation-failed = 召集失敗——{ $reason }。討論已暫停，可重新開始一場。
discussion-participants-min = 至少保留 2 位參與者
discussion-delete-winding = 發言仍在收尾——請稍後再刪
discussion-quickstart-placeholder = 說點什麼開啟一場討論——主題、問題或論文…
discussion-quickstart-busy = 正在召集…
discussion-routing-hint = 正在決定誰接話…
discussion-muted = 本階段禁言
discussion-reconvene = 重新召集
discussion-reconvene-banner = 召集失敗，本場討論還沒有參與者。
discussion-quickstart-convoked = { $names } 加入了討論
discussion-join-announcement = { $name } 加入了討論
discussion-silent-hint = 沒人接話——插一句，或點繼續
discussion-convoke-prompt = 你正在組建一場學術討論。從下方候選列表（id | 名字 | 人設）中挑出與使用者訊息最相關的 2-3 位。僅當列表裡確實沒人對口時，可以自行設計至多 2 位合適的新參與者。只輸出一個 JSON 物件，含兩個欄位：participants（候選 id 陣列，可為空）和 create（物件陣列，每項含 name 和 personality，至多 2 個，可為空）。不要多餘文字。
discussion-router-decide = 你是一場研究者群聊的發言路由器。當前參與者（id | 名字）：{ $roster }。候選池（id | 名字 | 人設）：{ $pool }。裁決接下來發生什麼，只輸出一個 JSON 物件，欄位為：action（取 "reply" / "silent" / "join" 之一）、speaker（action 為 reply 時的參與者 id——真正想回應剛那句話的那位；沒人自然想接就選 silent）、joinSoul（action 為 join 且候選池有合適人選時的候選 id）、joinCreate（含 name 和 personality 的物件——僅當 action 為 join 但池中無人對口、需要現場發明一位新參與者時）、intervention（可選，給全組的一句話引導）。除非使用者點名，不要連續兩次選同一位發言者。
discussion-join-announcement-new = { $name } 加入了討論（為本題新建）
discussion-token-usage = 本場 token { $total }
discussion-model-missing = 還沒有配置對話模型——討論需要它才能開口。到設定 · AI 模型裡配置。
discussion-model-goto = 打開設定
discussion-notify-silent-title = 討論室
discussion-notify-silent-body = 《{ $title }》沒人接話了，等你回來。

# v1.52（2026-08-22 审计修复批）：设置页拆节/空态/快捷键新键
hub-settings-no-agents = 暫無可用 Agent
hub-settings-shortcut-reset-failed = 重設快捷鍵失敗
hub-settings-brain-card-gate = 存取控制
hub-settings-brain-card-triggers = 觸發與來源
hub-settings-brain-card-params = 擷取參數
hub-settings-brain-card-knowledge = 知識庫
hub-settings-translation-card-general = 一般
hub-settings-prompts-card-manage = 管理範本

# v1.52 二轮（2026-08-22）：mcp 导航键 taxonomy 对齐 + brain 首用引导/组标签
hub-settings-section-mcp = MCP 用戶端
brain-no-knowledge-title = 知識庫為空
brain-no-knowledge-desc = 啟用 Brain 並在下方選擇來源——隨閱讀累積，概念與關係會逐步建立。
brain-group-by-label = 分組
brain-time-range-label = 範圍
