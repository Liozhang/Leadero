pref-title = Zotero Claw 设置
pref-help = { $name } v{ $version } 构建于 { $time }

# 分区标题
pref-tab-ai = AI 提供商
pref-tab-soul = Soul 人格
pref-tab-chat = 聊天设置
pref-tab-channels = 通讯渠道
pref-tab-shortcuts = 快捷键
pref-tab-mcp = MCP 服务器
pref-tab-advanced = 高级设置

# AI 提供商
pref-ai-provider-label = AI 提供商
pref-ai-apikey-label = API 密钥
pref-ai-model-label = 模型
pref-ai-baseurl-label = Base URL
pref-ai-temperature-label = 温度
pref-ai-maxtokens-label = 最大 Token 数
pref-enable-streaming =
  .label = 启用流式响应（如果支持）
pref-test-connection = 测试连接
pref-test-connection-testing = 测试中...
pref-test-connection-success = ✓ 连接成功
pref-test-connection-error = ✗ 连接失败
pref-ai-model-agent-label = Agent 模型
pref-chat-rounds-label = Chat 对话轮次
pref-chat-max-context-label = 模型最大上下文 (tokens)
pref-chat-compact-threshold-label = Compact 阈值 (%)
pref-thinking-enabled-label =
  .label = 启用深度思考（Chat 模式）
pref-thinking-model-label = 思考模型
pref-soul-select-hint = 选择一个灵魂以查看其描述
pref-soul-system-prompt-label = 系统提示词
pref-soul-preset-edit-hint = 当前为预设 Soul，编辑将自动创建副本
pref-soul-import-btn = 选择 .md 文件...
pref-prompts-title = 提示词模板
pref-prompts-description = 配置自定义提示词模板目录。目录中的 .md 文件将作为可选模板加载到 Chat 的 Prompts 下拉菜单中。
pref-prompts-custom-dir-label = 自定义模板目录
pref-prompts-custom-dir-placeholder =
    .placeholder = 留空只使用内置模板
pref-prompts-browse = 浏览...
pref-prompts-refresh = 刷新列表
pref-scihub-title = Sci-Hub 设置
pref-scihub-description = 配置 Sci-Hub 镜像列表。多个镜像用逗号分隔，按顺序尝试。留空使用内置默认列表。
pref-scihub-mirrors-label = 镜像列表
pref-api-keys-title = API 密钥
pref-api-keys-description = 配置搜索服务的 API 密钥（留空则使用无密钥模式或跳过该服务）
pref-api-keys-web-search = 网页搜索
pref-api-keys-academic-search = 学术搜索
pref-mcp-port-label = 端口
pref-mcp-status-unknown = 状态：未知
pref-shortcuts-reset = 恢复默认
pref-shortcuts-edit = 编辑选中
pref-skills-custom-dir-placeholder =
    .placeholder = 留空使用默认目录

# 聊天
pref-chat-remember-position =
  .label = 记住聊天窗口位置和大小
pref-chat-show-sidebar =
  .label = 默认显示侧边栏
pref-chat-auto-focus =
  .label = 打开聊天时自动聚焦输入框
pref-chat-display = 消息显示
pref-chat-markdown =
  .label = 启用 Markdown 渲染
pref-chat-code-highlight =
  .label = 启用代码语法高亮
pref-chat-history = 最大保留会话数
pref-chat-max-messages = 每会话最大消息数
pref-chat-auto-cleanup =
  .label = 自动清理过期会话

# 聊天窗口快捷键
pref-chat-shortcuts = 聊天窗口快捷键
pref-chat-shortcut-open = 打开聊天
pref-chat-shortcut-new-session = 新建会话
pref-chat-shortcut-search = 搜索
pref-chat-shortcut-clear = 清空输入
pref-chat-shortcut-export = 导出会话
pref-chat-shortcut-toggle-sidebar = 切换侧边栏
pref-chat-shortcut-focus-input = 聚焦输入框
pref-chat-shortcut-switch-soul = 切换 Soul

# Soul
pref-soul-active-label = 当前灵魂
pref-soul-import = 导入自定义 Soul

# Skills
pref-tab-skills = 技能管理
pref-skills-custom-dir = 自定义技能目录
pref-skills-browse = 浏览...
pref-skills-enable-all = 全部启用
pref-skills-disable-all = 全部禁用
pref-skills-import = 导入技能...
pref-skills-refresh = 刷新列表
pref-skills-builtin = 内置
pref-skills-preset = 预设
pref-skills-custom-tag = 自定义

# MCP
pref-mcp-label = MCP 服务器
pref-mcp-tools = MCP 工具
pref-mcp-client = MCP 客户端
pref-mcp-servers = 服务器配置
pref-mcp-relay-url = Relay URL
pref-mcp-auto-update =
  .label = 自动更新 MCP 安装器

# 自动分析
pref-tab-auto-analysis = 自动分析
pref-auto-new =
  .label = 新建条目时自动分析
pref-auto-tag =
  .label = 标签变更时重新分析
pref-auto-annotation =
  .label = 添加标注时分析
pref-auto-delay = 分析延迟 (ms)

# 命令模式
pref-tab-command = 命令模式
pref-command-enabled =
  .label = 启用命令模式
pref-command-auto-confirm =
  .label = 自动确认执行
pref-command-show-thinking =
  .label = 显示思考过程
pref-command-concurrent = 最大并发步骤
pref-command-timeout = 命令超时 (ms)

# 语义搜索 & 视觉
pref-tab-semantic = 语义搜索 & 视觉
pref-embedding-model = Embedding 模型
pref-search-threshold = 搜索相似度阈值
pref-duplicate-threshold = 去重相似度阈值
pref-vision-enabled =
  .label = 启用视觉分析（图像输入）

# Claude Code
pref-tab-claude-code = Claude Code 集成
pref-cc-enabled =
  .label = 启用 Claude Code 集成
pref-cc-import-config =
  .label = 导入 API 配置
pref-cc-import-skills =
  .label = 导入 Skills
pref-cc-import-soul =
  .label = 导入 CLAUDE.md 作为 Soul
pref-cc-import = 导入
pref-cc-status = 检查状态

# 高级
pref-advanced-label = 高级设置
pref-enable-debug =
  .label = 启用调试日志
pref-timeout-label = 请求超时（毫秒）
pref-max-retries = 最大重试次数
pref-queue-concurrency = 并发请求数

# 快捷键
pref-shortcuts-desc = 自定义 Zotero Claw 操作的键盘快捷键

# 数据管理
pref-data-management = 数据管理
pref-clear-cache = 清除 AI 缓存
pref-export-data = 导出数据
pref-import-data = 导入数据

# 关于
pref-about = 关于

# 聊天历史操作
pref-chat-clear-history = 清除聊天历史
pref-chat-export-history = 导出聊天历史

# Soul 描述
soul-personality = 性格
soul-values = 价值观
soul-constraints = 约束

# 渠道
channel-no-config = 暂无额外配置

# ========== 供應商/模型管理 ==========
pref-provider-section = AI 供應商
pref-provider-desc = 管理 AI 供應商連線設定
pref-provider-add = + 新增
pref-provider-name-label = 名稱
pref-provider-adapter-label = 協定
pref-provider-baseurl-label = Base URL
pref-provider-apikey-label = API 金鑰
pref-provider-delete-confirm = 確定要刪除此供應商嗎？
pref-provider-delete-models = 該供應商下的 { $count } 個模型也將被刪除。
pref-provider-no-models = 該供應商下尚未設定模型
pref-provider-select-required = 請先從列表中選擇一個供應商
pref-provider-add-confirm = 確認添加
pref-provider-save = 保存
pref-provider-cancel = 取消
pref-provider-testing = 測試中...
pref-provider-fields-required = 名稱和 Base URL 為必填項
pref-provider-added-success = 供應商添加成功
pref-provider-saved = 設置已保存

pref-model-section = AI 模型
pref-model-filter-label = 篩選供應商：
pref-model-add = + 新增
pref-model-name-label = 顯示名稱
pref-model-provider-label = 所屬供應商
pref-model-id-label = 模型 ID
pref-model-temperature-label = 溫度
pref-model-maxtokens-label = 最大 Token 數
pref-model-thinking-enabled = 啟用深度思考
pref-model-thinking-model-label = 思考模型
pref-model-add-confirm = 確認新增
pref-model-save = 儲存
pref-model-testing = 測試中...
pref-model-fields-required = 名稱、供應商和模型 ID 為必填項
pref-model-added-success = 模型新增成功
pref-model-saved = 設定已儲存
pref-model-delete-confirm = 確定要刪除此模型嗎？

pref-feature-section = AI 功能分配
pref-feature-desc = 為每個功能選擇一個模型

# ========== 多供应商功能分配 (新增) ==========
pref-ai-feature-section = AI 功能分配
pref-ai-feature-desc = 为不同功能分配 AI 供应商。每个功能可使用不同的供应商。
pref-ai-feature-chat-label = 聊天 (Chat)
pref-ai-feature-chat-desc = 簡單文本任務：翻譯、解釋、總結、簡單工具呼叫
pref-ai-feature-agent-label = 智慧體 (Agent)
pref-ai-feature-agent-desc = 規劃與程式設計任務（複雜工作流分解）
pref-ai-feature-vision-label = 視覺 (Vision)
pref-ai-feature-vision-desc = 影像分析與 OCR
pref-ai-feature-synthesize-label = 綜合 (Synthesize)
pref-ai-feature-synthesize-desc = 多論文分析與跨論文問答
pref-ai-feature-embedding-label = 嵌入 (Embedding)
pref-ai-feature-embedding-desc = 語意搜尋（保留，未來可用）

# ========== 分類標題 ==========
pref-category-ai = AI 設定
pref-category-ai-desc = 設定 AI 供應商和功能分配
pref-category-chat = 聊天與互動
pref-category-chat-desc = 聊天設定、翻譯、Soul 人格、技能和提示詞模板
pref-category-search = 搜尋與整合
pref-category-search-desc = 外部服務、API 金鑰和通訊頻道
pref-category-automation = 自動化與進階
pref-category-automation-desc = 自動分析、語意搜尋和進階選項
pref-category-system = 系統與維護
pref-category-system-desc = 快捷鍵、資料管理和關於

# 搜尋服務商 API 金鑰
pref-search-default-provider = 預設搜尋引擎
pref-api-key-serpapi = SerpAPI Key
pref-api-key-brave = Brave Search Key
pref-api-key-tavily = Tavily Key
pref-api-key-google = Google API Key
pref-api-key-google-cx = Google Custom Search ID (cx)
pref-api-key-serper = Serper.dev Key
pref-api-key-perplexity = Perplexity Key
pref-api-key-exa = Exa.ai Key
pref-api-key-bing = Bing Search Key
pref-api-key-searxng = SearXNG 執行個體位址
pref-api-key-core = CORE API Key（選填）
pref-api-key-semanticscholar = Semantic Scholar API Key（選填）
pref-api-key-openalex = OpenAlex Email（選填）
pref-api-key-dimensions = Dimensions API Key（選填）
pref-api-key-pubmed = PubMed API Key（選填）

pref-list-filter-placeholder = 篩選...

# 翻譯與剪貼板
pref-tab-translation = 翻譯與剪貼板
pref-translate-enabled = 啟用翻譯
pref-clipboard-enabled = 啟用剪貼板讀取
pref-translate-target = 目標語言
pref-translate-model = 翻譯模型
pref-translate-maxchars = 最大字元數
pref-translate-show-original = 翻譯時顯示原文
pref-latex-enabled = 啟用 LaTeX 渲染
pref-latex-checkbox = 在聊天中渲染 LaTeX 公式（首次載入 KaTeX 需要網路）
pref-diagram-enabled = 啟用 Mermaid 圖表
pref-diagram-checkbox = 在聊天中渲染 Mermaid 圖表（首次載入 Mermaid 需要網路）
