pref-title = Leadero 設置
# 分區標題
# AI 供應商
pref-prompts-title = 提示詞模板
pref-prompts-custom-dir-label = 自定義模板目錄
pref-prompts-custom-dir-placeholder =
    .placeholder = 留空只使用內置模板
pref-prompts-default-dir = （內置）
pref-prompts-browse = 瀏覽...
pref-prompts-refresh = 刷新列表
pref-prompts-modal-title = 提示詞模板詳情
pref-scihub-title = Sci-Hub 設置
pref-scihub-mirrors-label = 鏡像列表
pref-api-keys-title = API 密鑰
pref-api-keys-description = 配置搜索服務的 API 密鑰（留空則使用無密鑰模式或跳過該服務）
pref-api-keys-web-search = 網頁搜索
pref-api-keys-academic-search = 學術搜索
pref-api-keys-patent = 專利搜尋
pref-api-key-uspto = USPTO ODP API 金鑰
pref-api-key-epo-consumer = EPO OPS 消費者金鑰
pref-api-key-epo-secret = EPO OPS 消費者密鑰
pref-api-key-lens = Lens.org 權杖
pref-api-key-pqai = PQAI 權杖
pref-api-key-jpo = JPO API 金鑰（選用）
pref-api-key-kipris = KIPRIS API 金鑰（選用）
pref-api-key-uspto-placeholder =
    .placeholder = 於 https://data.uspto.gov/apis/getting-started 註冊
pref-api-key-epo-consumer-placeholder =
    .placeholder = 於 https://developers.epo.org 註冊
pref-api-key-epo-secret-placeholder =
    .placeholder = 與消費者金鑰配對使用
pref-api-key-lens-placeholder =
    .placeholder = 於 https://www.lens.org 註冊
pref-api-key-pqai-placeholder =
    .placeholder = 學術免費權杖：sam@projectpq.ai
pref-api-key-jpo-placeholder =
    .placeholder = https://www.jpo.go.jp（試用 API）
pref-api-key-kipris-placeholder =
    .placeholder = http://plus.kipris.or.kr
# Soul
pref-soul-desc = 配置系統提示詞範本，為不同場景選擇合適的 Soul
pref-soul-col-name = 名稱
# Tools
pref-tab-tools = 工具管理
pref-tools-enable-all = 全部啓用
pref-tools-disable-all = 全部禁用
pref-list-col-name = 名稱

# MCP
hub-settings-mcp-client-title = MCP 用戶端
hub-settings-mcp-server-title = MCP 伺服器
hub-settings-pdf-backend-title = 解析後端優先級
pref-mcp-client = MCP 客戶端
pref-mcp-servers = 服務器配置
pref-mcp-relay-url = Relay URL
# 自動分析
pref-tab-auto-analysis = 自動分析
pref-auto-new-label = 新建條目時自動分析
pref-auto-tag-label = 標籤變更時重新分析
pref-auto-annotation-label = 添加標註時分析
pref-auto-delay = 分析延遲 (ms)

# 自動掃描
pref-auto-scan-enabled-label = 自動掃描條目元資料
pref-tab-auto-scan = 自動掃描
pref-auto-scan-desc = 自動掃描條目元資料以取得增強上下文。
pref-auto-scan-create-note-label = 自動建立掃描筆記

# 條目列表欄
prefs-item-columns-title = 條目列表欄
prefs-item-columns-desc = 在 Zotero 條目列表中顯示或隱藏期刊品質指標欄。
prefs-item-columns-jcr = JCR 影響因子與分區
prefs-item-columns-cass = 中科院分區
prefs-item-columns-warning = 期刊預警名單

# 自動操作（無 AI）
pref-auto-actions-title = 自動操作（無 AI）
pref-auto-actions-desc = 不消耗 AI Token 的自動化操作：撤稿檢查、標籤同步和重複偵測。
pref-auto-actions-retraction-check-label = 新增條目時檢查撤稿狀態
pref-auto-actions-annotation-tag-sync-label = 標注標籤同步到父條目
pref-auto-actions-duplicate-check-label = 新增條目時檢查重複
pref-auto-actions-citation-resolve-label = 新增條目時自動解析參考文獻（無 AI）
pref-auto-actions-delay = 操作延遲 (ms)

# 語義搜索
pref-vision-enabled-label = 啓用視覺分析（圖像輸入）

# 本地 Embedding 模型
pref-embedding-config-title = Embedding 設定
pref-embedding-local-model-label = 本地模型
pref-embedding-local-desc = 在本機執行 ONNX 模型。提供四檔可選：E5 Small（384 維，~120MB，中英雙語，預設推薦）、MiniLM（384 維，~22MB，英文）、MPNet（768 維，~280MB，多語言）、E5-large（1024 維，~560MB，多語言）。多鏡像容錯（HuggingFace + hf-mirror + ModelScope）。切換嵌入模型需要重建文庫索引（向量不相容）。
pref-embedding-local-download = 下載模型
pref-embedding-local-delete = 刪除
pref-embedding-local-delete-confirm = 刪除已下載的模型？可隨時重新下載。
pref-embedding-local-success = 模型下載完成，請重建文庫索引以套用。
pref-embedding-local-failed = 下載失敗。請檢查網路或嘗試其他鏡像。
pref-embedding-local-delete-success = 模型已刪除。需要時可重新下載。
pref-embedding-local-reindex-title = 需要重建索引
# 高級
pref-enable-debug-label = 啟用調試日誌
pref-ui-globe-animated-label = 首頁地球儀動畫
pref-timeout-label = 請求逾時（毫秒）
# 快捷鍵
pref-shortcuts-desc = 自定義 Leadero 操作的鍵盤快捷鍵

# 數據管理
pref-clear-cache-desc = 清除快取的 AI 回應和暫存資料
# 重置所有資料
pref-reset-all-desc = 刪除所有資料庫表和配置設定
# WebDAV 雲端備份
pref-webdav-backup-title = WebDAV 雲端備份
pref-webdav-backup-desc = 使用 Zotero 的 WebDAV 存儲備份 Leadero 資料。需要先在 Zotero 偏好設定 → 同步中配置 WebDAV 存儲。
pref-webdav-backup-auto = Zotero 同步後自動備份
pref-webdav-backup-content-label = 備份內容
pref-webdav-backup-group-chat = 對話記錄
pref-webdav-backup-group-memory = AI 記憶
pref-webdav-backup-group-brain = 知識圖譜
pref-webdav-backup-group-agent = Agent
pref-webdav-backup-group-experience = 經驗學習
pref-webdav-backup-group-token = Token 用量
pref-webdav-backup-group-embeddings = Embeddings
pref-webdav-backup-group-embeddings-desc = 可從文獻庫重新生成
pref-webdav-backup-group-reading = 閱讀資料
pref-webdav-backup-group-refs = 引用匹配
pref-webdav-backup-group-notes = 筆記版本
pref-webdav-backup-group-discovery = Discovery
pref-webdav-backup-group-cron = 定時任務
pref-webdav-backup-group-datasource = 資料源庫（JCR/CASS/Bealls/預警 + 審計）
pref-webdav-backup-now = 立即備份
pref-webdav-backup-restore = 恢復備份
pref-webdav-backup-delete = 刪除遠端備份
pref-webdav-backup-not-configured = 未檢測到 Zotero WebDAV 配置。請先在 Zotero 偏好設定 → 同步中配置 WebDAV 存儲。
pref-webdav-backup-exporting = 正在匯出資料…
pref-webdav-backup-uploading = 正在上傳…
pref-webdav-backup-downloading = 正在下載…
pref-webdav-backup-importing = 正在匯入…
pref-webdav-backup-prepare-restore = 正在準備恢復（備份本地資料）…
pref-webdav-backup-no-remote = 遠端沒有找到備份檔案。
pref-webdav-backup-restore-confirm = 恢復將覆蓋本地所有 Leadero 資料。建議先備份當前資料。此操作不可撤銷，是否繼續？
pref-webdav-backup-delete-confirm = 確定要刪除遠端的所有 Leadero 備份檔案嗎？
# 關於
pref-about-name = Leadero
# 聊天曆史操作
pref-chat-clear-history = 清除聊天歷史
pref-chat-clear-confirm = 確定要清空所有聊天記錄嗎？此操作無法撤銷。
pref-chat-export-history = 導出聊天歷史
# Soul 描述
# ========== 統一模型配置 ==========
pref-detail-features-desc = 勾選此模型支援的功能（用於功能分配篩選）

# 供應商下拉分組標籤
# ========== 供應商/模型管理（保留相容） ==========
pref-provider-desc = 管理 AI 供應商連線設定
pref-model-tab-embedding = Embedding
pref-model-tab-pdf-parser = PDF 解析器
pref-model-temperature-label = 溫度
pref-model-contextwindow-label = 上下文窗口
pref-tool-concurrency-label = 工具並發數
pref-max-iterations-label = 最大迭代次數
pref-model-thinking-enabled = 啟用深度思考
pref-model-thinking-model-label = 思考模型
pref-model-thinking-model-placeholder = 例如：thinking

# ========== 多供應商功能分配 (新增) ==========
pref-ai-feature-chat-label = 聊天 (Chat)
pref-ai-feature-chat-desc = 對話與通用文本任務：解釋、總結、結構化提取
pref-ai-feature-translation-label = 快速翻譯 (Translate)
pref-ai-feature-translation-desc = 閱讀器中選取文字快速翻譯
pref-ai-feature-agent-label = 智慧體 (Agent)
pref-ai-feature-agent-desc = 規劃與程式設計任務（複雜工作流分解）
pref-ai-feature-vision-label = 視覺 (Vision)
pref-ai-feature-vision-desc = 影像分析與 OCR
pref-ai-feature-metadata-desc = 論文元數據提取與結構化分析
pref-ai-feature-embedding-label = 嵌入 (Embedding)
pref-ai-feature-embedding-desc = 語意搜尋的嵌入模型。可分配任何 OpenAI 相容模型（API/vLLM/Ollama），或使用本地 ONNX 模型作為離線降級。


# ========== 發現與推薦 ==========
pref-discovery-title = 發現與推薦
pref-discovery-desc = AI 驅動的關聯論文發現和科研方向建議。分析您庫中的論文概念，自動推薦相關研究。
pref-discovery-autoExtract-label = 自動提取概念（分析新論文時）
pref-search-query-rewrite-label = AI 查詢改寫
pref-discovery-blacklist-title = 搜尋排除清單
pref-discovery-blacklist-desc = 排除低品質來源。搜尋結果中來自這些網域或期刊的論文將被自動過濾。每行一個。
pref-discovery-blacklist-domains-label = 排除網域
pref-discovery-blacklist-journals-label = 排除期刊

# ========== 分類標題 ==========
pref-category-models-desc = 配置 AI 模型、嵌入向量與功能分配
pref-category-chat-desc = 聊天介面、翻譯、助手、工具和提示模板
pref-category-search-desc = 文獻搜索、PDF 分析和發現設置

pref-category-apikeys-desc = 網路搜索、學術資料庫、TDM 和專利 API 金鑰配置

pref-category-automation-desc = MCP 客戶端、自動分析、自動操作和程式碼執行
pref-category-brain-desc = AI 驅動的學術知識提取與管理
pref-brain-title = 學術腦設定
pref-brain-token-warning = ⚠️ 學術腦功能將消耗大量 AI tokens。啟用前請確認您的 token 預算充足。
pref-brain-token-accepted = 我已瞭解 token 消耗風險
pref-brain-enabled = 啟用學術腦
pref-brain-manual-only = 僅手動觸發（不自動學習）
pref-brain-source-papers = 論文全文
pref-brain-source-annotations = 批註與重點標註
pref-brain-source-notes = 使用者筆記
pref-brain-infer-relations = 推斷概念間關係（消耗額外 Token）
pref-brain-batch-limit = 單次提取上限
pref-brain-confidence = 最低置信度
pref-brain-abstraction = 最低抽象層級
brain-level-L1 = L1 — 實例級
  .label = L1 — 實例級
  .value = L1
brain-level-L2 = L2 — 概念級（推薦）
  .label = L2 — 概念級（推薦）
  .value = L2
brain-level-L3 = L3 — 模式級
  .label = L3 — 模式級
  .value = L3
brain-level-L4 = L4 — 範式級
  .label = L4 — 範式級
  .value = L4
brain-level-L5 = L5 — 元範式級
  .label = L5 — 元範式級
  .value = L5
brain-knowledge-type-method = 方法
brain-knowledge-type-theory = 理論
brain-knowledge-type-fact = 事實
brain-knowledge-type-metric = 指標
brain-knowledge-type-problem = 問題
brain-knowledge-type-tool = 工具
brain-group-by-type = 知識類型
pref-brain-excluded-label = 排除概念
pref-brain-exclusions-desc = 排除特定概念（每行一個），這些概念不會被自動提取。
pref-brain-extractL1 = 提取 L1 實例細節
pref-brain-extractL1-desc = 提取具體超參數、硬體配置、訓練細節等 L1 級實例參數。會增加 Token 消耗。
pref-brain-management = 知識管理
pref-brain-export = 匯出知識
pref-brain-clear = 清空所有知識
pref-brain-clear-confirm = 這將永久刪除所有已提取的概念、關係和處理日誌。確定要繼續嗎？
pref-brain-clear-success = 所有知識資料已清空。
pref-brain-clear-failed = 清空知識失敗：{ $error }
pref-brain-export-title = 匯出學術腦知識
pref-brain-export-failed = 匯出知識失敗：{ $error }
pref-category-system-desc = 快捷鍵、顯示欄、備份、資料管理和進階設定

# 搜尋服務商 API 金鑰
pref-api-key-serpapi = SerpAPI Key
pref-api-key-serpapi-placeholder =
    .placeholder = https://serpapi.com
pref-api-key-brave = Brave Search Key
pref-api-key-brave-placeholder =
    .placeholder = https://brave.com/search/api
pref-api-key-tavily = Tavily Key
pref-api-key-tavily-placeholder =
    .placeholder = https://tavily.com
pref-api-key-google = Google API Key
pref-api-key-google-placeholder =
    .placeholder = Google Cloud API 金鑰
pref-api-key-google-cx = Google Custom Search ID (cx)
pref-api-key-google-cx-placeholder =
    .placeholder = 搜尋引擎 ID
pref-api-key-serper = Serper.dev Key
pref-api-key-perplexity = Perplexity Key
pref-api-key-exa = Exa.ai Key
pref-api-key-exa-placeholder =
    .placeholder = https://exa.ai
pref-api-key-bing = Bing Search Key
pref-api-key-bing-placeholder =
    .placeholder = https://www.microsoft.com/en-us/bing/apis
pref-api-key-searxng = SearXNG 執行個體位址
pref-api-key-searxng-placeholder =
    .placeholder = https://searx.space
pref-api-key-core = CORE API Key（選填）
pref-api-key-semanticscholar = Semantic Scholar API Key（選填）
pref-api-key-openalex = OpenAlex Email（選填）
pref-api-key-dimensions = Dimensions API Key（選填）
pref-api-key-dimensions-placeholder =
    .placeholder = https://www.dimensions.ai
pref-api-key-pubmed = PubMed API Key（選填）
pref-api-key-github = GitHub Token（選填）

# 動態列表佔位文本
# 認證（OAuth 供應商）
pref-copilot-device-code = 授權頁面已在瀏覽器中開啟。請輸入代碼：{ $code } — 授權完成後點擊確定。
pref-codex-device-code = 授權頁面已在瀏覽器中開啟。請輸入代碼：{ $code } — 授權完成後點擊確定。
# ========== 模型列表欄 ==========
# ========== PDF 佈局分析 ==========

# ========== OpenDataLoader PDF ==========
prefs-opendataloader-pdf-enable = 啟用 PDF 解析（OpenDataLoader）
prefs-opendataloader-pdf-timeout = 逾時（秒）
prefs-opendataloader-pdf-table = 表格方法
prefs-opendataloader-pdf-table-default = 預設
prefs-opendataloader-pdf-table-cluster = 集群（更好的偵測效果）
prefs-opendataloader-pdf-desc =
    選擇主要的 PDF 解析引擎。OpenDataLoader 透過本地 Java 執行，無需網路；MinerU 是遠端 API（雲端或本地部署），公式和表格偵測效果更好。基礎設施錯誤時可自動切換到另一個引擎。
# ========== PDF 引擎選擇 ==========
prefs-pdf-backend-desc =
    選擇優先使用的 PDF 解析引擎。主引擎不可用時（Java 缺失、網路逾時、額度耗盡），可自動切換到另一個引擎。
prefs-pdf-backend-priority = 優先使用
prefs-pdf-backend-opendataloader = OpenDataLoader（本地 Java，無需網路）
prefs-pdf-backend-mineru = MinerU（雲端 API / 本地部署）
prefs-pdf-backend-fallback = 引擎不可用時自動切換到另一個
prefs-pdf-backend-fallback-desc = 僅對基礎設施錯誤生效（Java 缺失、網路逾時、權杖無效）。內容錯誤（空檔案/掃描件）不觸發切換。
prefs-pdf-section-pdf-parser = PDF 解析器設定
prefs-pdf-section-mineru = MinerU 設定

# ========== MinerU PDF ==========
prefs-mineru-mode = 部署模式
prefs-mineru-mode-cloud = 雲端 API（mineru.net）
prefs-mineru-mode-local = 本地部署
prefs-mineru-api-token = API 權杖
prefs-mineru-api-token-placeholder = sk-...
prefs-mineru-server-url = 服務位址
prefs-mineru-model = 模型
prefs-mineru-model-vlm = VLM（高精度，較慢）
prefs-mineru-model-pipeline = Pipeline（快速，較輕量）
prefs-mineru-language = 文件語言
prefs-mineru-test = 測試連線
prefs-mineru-testing = 正在測試…
prefs-mineru-test-ok = MinerU 連線成功
prefs-mineru-test-fail = MinerU 連線失敗
prefs-mineru-quota = 今日已用：{ $used } 頁（每日 1000 頁最高優先級，超出降速）
prefs-mineru-health-online = 上線
prefs-mineru-health-offline = 無法連線
prefs-mineru-privacy-cloud = ℹ PDF 檔案將上傳到 MinerU 雲端處理。
prefs-mineru-privacy-local = ℹ PDF 檔案在本地處理，資料不會離開本機。

# ========== Java 執行階段（OpenDataLoader 依賴） ==========
prefs-java-runtime-status-label = Java 執行階段
prefs-java-runtime-checking = 偵測中…
prefs-java-runtime-ready = 已偵測到 Java { $version }
prefs-java-runtime-not-found = 未偵測到 Java。點擊「下載安裝」自動安裝（無需管理員權限），或手動安裝後點「重新偵測」。
prefs-java-runtime-download = 下載安裝
prefs-java-runtime-installing = 安裝中…
prefs-java-runtime-recheck = 重新偵測
prefs-java-runtime-installed-ok = Java 安裝完成，現在可以使用「翻譯並分屏」了。
prefs-java-runtime-install-failed = Java 安裝失敗

# ========== 自訂 PDF 來源 ==========
prefs-custom-pdf-title = 自訂 PDF 來源
prefs-custom-pdf-desc = 透過 JSON 設定新增自訂 PDF 解析來源。
# ========== 程式碼執行 ==========
pref-code-exec-title = 程式碼執行
pref-code-exec-desc = 允許 AI 在對話中執行 JavaScript、Python、R、Node.js、Bash 等程式碼。需要在 security.codeExec.whitelist 中設定白名單或每次手動確認。
pref-code-exec-enabled-label = 啟用程式碼執行
pref-code-exec-timeout = 執行逾時（毫秒）
pref-code-exec-max-output = 最大輸出長度

# ========== 工具審批 ==========
pref-tool-approval-title = 工具審批
pref-tool-approval-desc = 配置工具調用的確認行為。啟用跳過模式後，所選工具將無需使用者確認即可執行。
pref-tool-approval-bypass-label = 跳過工具審批
pref-tool-approval-bypass-warning = 警告：啟用後 AI Agent 可不經確認刪除條目、清空會話、修改筆記，並執行所選的所有工具。
pref-tool-approval-mode-all = 跳過全部
pref-tool-approval-mode-whitelist = 自訂白名單
pref-tool-approval-whitelist-desc = 選擇在跳過模式下哪些工具無需確認即可執行。
pref-tool-approval-enable-confirm = 啟用跳過模式後，AI 將無需確認即可執行所選工具，包括刪除條目、清空會話、修改資料等破壞性操作。確定要啟用嗎？

# ========== Agent 配置 ==========
pref-agent-desc = 配置智慧體：綁定 Soul 人格、選擇可用工具、設定參數。Agent 可在聊天視窗 Toolbar 中切換。
# ========== 模型雜項欄位 ==========
pref-model-maxoutput-label = 最大輸出上下文
pref-model-maxoutput-placeholder = auto
# ========== MCP 核取方塊 ==========
pref-mcp-client-enabled = 啟用 MCP 客戶端


# ========== 功能欄 ==========
# 翻譯
pref-translate-maxchars = 最大字元數
pref-translate-section-enabled = 在閱讀器側邊欄顯示翻譯面板
pref-translate-auto = 選取文字自動翻譯

pref-translate-engine-type = Translation Engine
pref-research-citation-style = 引用樣式
pref-translate-engine-ai = AI Model
pref-translate-engine-google = Google Translate
pref-translate-engine-bing = Bing Translator
pref-translate-engine-deepl = DeepL
pref-translate-engine-custom = Custom API
pref-translate-engine-google-key = Google API Key
pref-translate-engine-bing-key = Bing API Key
pref-translate-engine-bing-region = Bing Region
pref-translate-engine-deepl-key = DeepL API Key
pref-translate-engine-deepl-free = Use DeepL Free Endpoint
pref-translate-engine-custom-url = Custom API URL
pref-translate-engine-custom-key = Custom API Key
pref-translate-engine-custom-model = Custom Model Name
pref-translate-engine-zotero-pdf-translate = Zotero PDF Translate
pref-translate-engine-zotero-pdf-translate-missing = Zotero PDF Translate（未安裝）
pref-translate-engine-zotero-pdf-translate-desc =
    Translation provided by zotero-pdf-translate plugin. Configure API keys and engines in its preferences.
# ========== Agent 操作 ==========
pref-agent-clone-name = 副本
pref-agent-subagent-max-concurrent-label = 最大並行子 Agent
pref-agent-subagent-max-concurrent-desc = 同時執行子 Agent 的數量上限（1-10），同時限制 AI 請求並行。預設：3。
pref-scihub-mirrors-placeholder =
    .placeholder = 如：sci-hub.se,sci-hub.st,sci-hub.ru（留空使用預設）
pref-discovery-blacklist-domains-placeholder =
    .placeholder = 如：mdpi.com,hindawi.com（每行一個）
pref-discovery-blacklist-journals-placeholder =
    .placeholder = 如：IEEE Access,Sensors（每行一個）
pref-brain-excluded-placeholder =
    .placeholder = 每行一個概念

# ========== 溫度說明 ==========
# ========== 安全說明 ==========
# ========== API 金鑰佔位提示 ==========
pref-api-key-serper-placeholder =
    .placeholder = https://serper.dev（免費 2500 次/月）
pref-api-key-perplexity-placeholder =
    .placeholder = https://perplexity.ai（按 token 計費）
pref-api-key-core-placeholder =
    .placeholder = 免費註冊: https://core.ac.uk/services/api
pref-api-key-semanticscholar-placeholder =
    .placeholder = 提高速率限制: 100→1000/5min
pref-api-key-openalex-placeholder =
    .placeholder = 填入 email 進入 polite pool
pref-api-key-pubmed-placeholder =
    .placeholder = 提高速率: 3→10 req/sec
pref-api-key-github-placeholder =
    .placeholder = 提高速率: 10→30 req/min

# ========== 出版商 TDM API ==========
pref-api-keys-tdm = 出版商 TDM API
pref-api-key-elsevier = Elsevier API Key (TDM)
pref-api-key-elsevier-placeholder =
    .placeholder = https://dev.elsevier.com（需具備全文訪問權限）
pref-api-key-wiley = Wiley TDM 客戶端令牌
pref-api-key-wiley-placeholder =
    .placeholder = https://onlinelibrary.wiley.com/tdm（透過 TDM 表單申請）

# ========== PDF 下載 ==========
pref-pdf-download-title = PDF 下載
pref-pdf-download-batch-workers-label = 批量下載並行數
pref-institutional-webvpn-title = WebVPN
pref-institutional-webvpn-school-label = 學校
pref-institutional-webvpn-login = 登入
pref-institutional-webvpn-logout = 登出
pref-institutional-carsi-title = CARSI
pref-institutional-carsi-idp-label = 機構
pref-institutional-carsi-login = 登入
pref-institutional-carsi-logout = 登出
pref-institutional-ezproxy-title = EZproxy
pref-institutional-ezproxy-url-label = URL
pref-institutional-ezproxy-login = 登入
pref-institutional-ezproxy-logout = 登出
pref-institutional-login-success = { $type } 登入成功
pref-institutional-login-failed = { $type } 登入失敗：{ $reason }
pref-institutional-login-timeout = { $type } 登入逾時
pref-institutional-login-cancelled = { $type } 登入已取消
pref-institutional-logout-confirm = 清除 { $type } 工作階段？快取的 PDF 將被清除。
pref-institutional-logout-success = { $type } 已登出

# ========== 定時任務 ==========
pref-cron-title = 定時任務排程器
pref-cron-desc = 啟用背景定時任務。輪詢間隔控制排程器檢查到期任務的頻率。
pref-cron-enabled = 啟用定時任務排程器
pref-cron-poll-interval = 輪詢間隔（毫秒）

# ========== Hooks ==========
pref-hooks-title = Hooks
pref-hooks-desc = 設定事件鉤子。每個鉤子是包含 event、action 和 enabled 欄位的 JSON 物件。
pref-hooks-config = Hook 設定
pref-hooks-placeholder = Hook JSON 陣列（event、action、enabled）

# ========== 安全補充 ==========
pref-security-auto-approve-label = 自動審批唯讀操作
pref-security-remote-exec-label = 啟用遠端執行
pref-security-codeexec-whitelist-label = 程式碼執行白名單
pref-security-codeexec-whitelist-placeholder = 模式 JSON 陣列，如 *.pdf


# === MCP 伺服器（向外部代理暴露工具） ===
pref-mcp-server-title = MCP 伺服器
pref-mcp-server-enabled = 透過本機 HTTP 向外部 AI 代理（Claude Code、Codex…）暴露 Leadero 工具
pref-mcp-server-port = 連接埠
pref-mcp-server-token = 存取權杖（Bearer）
pref-mcp-server-allow-write = 允許透過 MCP 執行寫入工具（危險）
pref-mcp-server-allow-write-warning = 預設唯讀。開啟後寫入工具將在無審核對話框的情況下修改你的文獻庫；execute-code 與 reset-data 永遠禁止。修改後需重新啟動 Zotero 生效。
