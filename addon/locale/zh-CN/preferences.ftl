pref-title = Leadero 设置
# 分区标题
# AI 提供商
pref-prompts-title = 提示词模板
pref-prompts-custom-dir-label = 自定义模板目录
pref-prompts-custom-dir-placeholder =
    .placeholder = 留空只使用内置模板
pref-prompts-default-dir = （内置）
pref-prompts-browse = 浏览...
pref-prompts-refresh = 刷新列表
pref-prompts-modal-title = 提示词模板详情
pref-scihub-title = Sci-Hub 设置
pref-scihub-mirrors-label = 镜像列表
pref-api-keys-title = API 密钥
pref-api-keys-description = 配置搜索服务的 API 密钥（留空则使用无密钥模式或跳过该服务）
pref-api-keys-web-search = 网页搜索
pref-api-keys-academic-search = 学术搜索
pref-api-keys-patent = 专利搜索
pref-api-key-uspto = USPTO ODP API 密钥
pref-api-key-epo-consumer = EPO OPS 消费者密钥
pref-api-key-epo-secret = EPO OPS 消费者秘钥
pref-api-key-lens = Lens.org 令牌
pref-api-key-pqai = PQAI 令牌
pref-api-key-jpo = JPO API 密钥（可选）
pref-api-key-kipris = KIPRIS API 密钥（可选）
pref-api-key-uspto-placeholder =
    .placeholder = 在 https://data.uspto.gov/apis/getting-started 注册
pref-api-key-epo-consumer-placeholder =
    .placeholder = 在 https://developers.epo.org 注册
pref-api-key-epo-secret-placeholder =
    .placeholder = 与消费者密钥配对使用
pref-api-key-lens-placeholder =
    .placeholder = 在 https://www.lens.org 注册
pref-api-key-pqai-placeholder =
    .placeholder = 学术免费令牌：sam@projectpq.ai
pref-api-key-jpo-placeholder =
    .placeholder = https://www.jpo.go.jp（试用 API）
pref-api-key-kipris-placeholder =
    .placeholder = http://plus.kipris.or.kr
# Soul
pref-soul-desc = 配置系统提示词模板，为不同场景选择合适的 Soul
pref-soul-col-name = 名称
# Tools
pref-tab-tools = 工具管理
pref-tools-enable-all = 全部启用
pref-tools-disable-all = 全部禁用
pref-list-col-name = 名称

# MCP
hub-settings-mcp-client-title = MCP 客户端
hub-settings-mcp-server-title = MCP 服务器
hub-settings-pdf-backend-title = 解析后端优先级
pref-mcp-client = MCP 客户端
pref-mcp-servers = 服务器配置
pref-mcp-relay-url = Relay URL
# 自动分析
pref-tab-auto-analysis = 自动分析
pref-auto-new-label = 新建条目时自动分析
pref-auto-tag-label = 标签变更时重新分析
pref-auto-annotation-label = 添加标注时分析
pref-auto-delay = 分析延迟 (ms)

# 自动扫描
pref-auto-scan-enabled-label = 自动扫描条目元数据
pref-tab-auto-scan = 自动扫描
pref-auto-scan-desc = 自动扫描条目元数据以获取增强上下文。
pref-auto-scan-create-note-label = 自动创建扫描笔记

# 条目列表列
prefs-item-columns-title = 条目列表列
prefs-item-columns-desc = 在 Zotero 条目列表中显示或隐藏期刊质量指标列。
prefs-item-columns-jcr = JCR 影响因子与分区
prefs-item-columns-cass = 中科院分区
prefs-item-columns-warning = 期刊预警名单

# 自动操作（无 AI）
pref-auto-actions-title = 自动操作（无 AI）
pref-auto-actions-desc = 不消耗 AI Token 的自动化操作：撤稿检查、标签同步和重复检测。
pref-auto-actions-retraction-check-label = 新建条目时检查撤稿状态
pref-auto-actions-annotation-tag-sync-label = 标注标签同步到父条目
pref-auto-actions-duplicate-check-label = 新建条目时检查重复
pref-auto-actions-citation-resolve-label = 新建条目时自动解析参考文献（无 AI）
pref-auto-actions-delay = 操作延迟 (ms)

# 语义搜索
pref-vision-enabled-label = 启用视觉分析（图像输入）

# 本地 Embedding 模型
pref-embedding-config-title = Embedding 配置
pref-embedding-local-model-label = 本地模型
pref-embedding-local-desc = 在本机运行 ONNX 模型。提供四档可选：E5 Small（384 维，~120MB，中英双语，默认推荐）、MiniLM（384 维，~22MB，英文）、MPNet（768 维，~280MB，多语言）、E5-large（1024 维，~560MB，多语言）。多镜像容错（HuggingFace + hf-mirror + ModelScope）。切换嵌入模型需要重建文库索引（向量不兼容）。
pref-embedding-local-download = 下载模型
pref-embedding-local-delete = 删除
pref-embedding-local-delete-confirm = 删除已下载的模型？可随时重新下载。
pref-embedding-local-success = 模型下载完成，请重建文库索引以应用。
pref-embedding-local-failed = 下载失败。请检查网络或尝试其他镜像。
pref-embedding-local-delete-success = 模型已删除。需要时可重新下载。
pref-embedding-local-reindex-title = 需要重建索引
# 高级
pref-enable-debug-label = 启用调试日志
pref-ui-globe-animated-label = 首页地球仪动画
pref-timeout-label = 请求超时（毫秒）
# 快捷键
pref-shortcuts-desc = 自定义 Leadero 操作的键盘快捷键

# 数据管理
pref-clear-cache-desc = 清除缓存的 AI 响应和临时数据
# 重置所有数据
pref-reset-all-desc = 删除所有数据库表和配置设置
# WebDAV 云备份
pref-webdav-backup-title = WebDAV 云备份
pref-webdav-backup-desc = 使用 Zotero 的 WebDAV 存储备份 Leadero 数据。需要先在 Zotero 首选项 → 同步中配置 WebDAV 存储。
pref-webdav-backup-auto = Zotero 同步后自动备份
pref-webdav-backup-content-label = 备份内容
pref-webdav-backup-group-chat = 对话记录
pref-webdav-backup-group-memory = AI 记忆
pref-webdav-backup-group-brain = 知识图谱
pref-webdav-backup-group-agent = Agent
pref-webdav-backup-group-experience = 经验学习
pref-webdav-backup-group-token = Token 用量
pref-webdav-backup-group-embeddings = Embeddings
pref-webdav-backup-group-embeddings-desc = 可从文献库重新生成
pref-webdav-backup-group-reading = 阅读数据
pref-webdav-backup-group-refs = 引用匹配
pref-webdav-backup-group-notes = 笔记版本
pref-webdav-backup-group-discovery = Discovery
pref-webdav-backup-group-cron = 定时任务
pref-webdav-backup-group-datasource = 数据源库（JCR/CASS/Bealls/预警 + 审计）
pref-webdav-backup-now = 立即备份
pref-webdav-backup-restore = 恢复备份
pref-webdav-backup-delete = 删除远程备份
pref-webdav-backup-not-configured = 未检测到 Zotero WebDAV 配置。请先在 Zotero 首选项 → 同步中配置 WebDAV 存储。
pref-webdav-backup-exporting = 正在导出数据…
pref-webdav-backup-uploading = 正在上传…
pref-webdav-backup-downloading = 正在下载…
pref-webdav-backup-importing = 正在导入…
pref-webdav-backup-prepare-restore = 正在准备恢复（备份本地数据）…
pref-webdav-backup-no-remote = 远程没有找到备份文件。
pref-webdav-backup-restore-confirm = 恢复将覆盖本地所有 Leadero 数据。建议先备份当前数据。此操作不可撤销，是否继续？
pref-webdav-backup-delete-confirm = 确定要删除远程的所有 Leadero 备份文件吗？
# 关于
pref-about-name = Leadero
# 聊天历史操作
pref-chat-clear-history = 清除聊天历史
pref-chat-clear-confirm = 确定要清空所有聊天记录吗？此操作无法撤销。
pref-chat-export-history = 导出聊天历史
# Soul 描述
# 渠道 (reserved)

# 翻译
pref-translate-maxchars = 最大字符数
pref-translate-section-enabled = 在阅读器侧边栏显示翻译面板
pref-translate-auto = 选中文本自动翻译
pref-translate-engine-type = 翻译引擎
pref-research-citation-style = 引用样式
pref-translate-engine-ai = AI 模型
pref-translate-engine-google = Google 翻译
pref-translate-engine-bing = Bing 翻译
pref-translate-engine-deepl = DeepL
pref-translate-engine-custom = 自定义 API
pref-translate-engine-google-key = Google API 密钥
pref-translate-engine-bing-key = Bing API 密钥
pref-translate-engine-bing-region = Bing 区域
pref-translate-engine-deepl-key = DeepL API 密钥
pref-translate-engine-deepl-free = 使用 DeepL 免费端点
pref-translate-engine-custom-url = 自定义 API 地址
pref-translate-engine-custom-key = 自定义 API 密钥
pref-translate-engine-custom-model = 自定义模型名称
pref-translate-engine-zotero-pdf-translate = Zotero PDF Translate
pref-translate-engine-zotero-pdf-translate-missing = Zotero PDF Translate（未安装）
pref-translate-engine-zotero-pdf-translate-desc =
    翻译由 zotero-pdf-translate 插件提供，请在该插件的设置中配置 API Key 和引擎。

# ========== 统一模型配置 ==========
# 详情面板分区标题
pref-detail-features-desc = 勾选此模型支持的功能（用于功能分配筛选）

# 供应商信息展示
# 预设供应商快速添加
# 供应商下拉分组标签
# AI 高级设置
# 功能标签缩写
# 供应商/模型管理（保留兼容）
pref-provider-desc = 管理 AI 供应商连接配置
pref-model-tab-embedding = Embedding
pref-model-tab-pdf-parser = PDF 解析器
pref-model-temperature-label = 温度
pref-model-contextwindow-label = 上下文窗口
pref-tool-concurrency-label = 工具并发数
pref-max-iterations-label = 最大迭代次数
pref-model-thinking-enabled = 启用深度思考
pref-model-thinking-model-label = 思考模型
pref-model-thinking-model-placeholder = 例如：thinking
# ========== 多供应商功能分配 ==========
pref-ai-feature-chat-label = 聊天 (Chat)
pref-ai-feature-chat-desc = 对话与通用文本任务：解释、总结、结构化提取
pref-ai-feature-translation-label = 快速翻译 (Translate)
pref-ai-feature-translation-desc = 阅读器中选中文本快速翻译
pref-ai-feature-agent-label = 智能体 (Agent)
pref-ai-feature-agent-desc = 规划与编程任务（复杂工作流分解）
pref-ai-feature-vision-label = 视觉 (Vision)
pref-ai-feature-vision-desc = 图像分析与 OCR
pref-ai-feature-metadata-desc = 论文元数据提取与结构化分析
pref-ai-feature-embedding-label = 嵌入 (Embedding)
pref-ai-feature-embedding-desc = 语义搜索的嵌入模型。可分配任何 OpenAI 兼容模型（API/vLLM/Ollama），或使用本地 ONNX 模型作为离线降级。


# ========== 发现与推荐 ==========
pref-discovery-title = 发现与推荐
pref-discovery-desc = AI 驱动的关联论文发现和科研方向建议。分析您库中的论文概念，自动推荐相关研究。
pref-discovery-autoExtract-label = 自动提取概念（分析新论文时）
pref-search-query-rewrite-label = AI 查询重写
pref-discovery-blacklist-title = 搜索排除列表
pref-discovery-blacklist-desc = 排除低质量来源。搜索结果中来自这些域名或期刊的论文将被自动过滤。每行一个。
pref-discovery-blacklist-domains-label = 排除域名
pref-discovery-blacklist-journals-label = 排除期刊

# ========== 分类标题 ==========
pref-category-models-desc = 配置 AI 模型、嵌入向量和功能分配
pref-category-chat-desc = 聊天界面、翻译、助手、工具和提示模板
pref-category-search-desc = 文献搜索、PDF 分析和发现设置

pref-category-apikeys-desc = 网络搜索、学术数据库、TDM 和专利 API 密钥配置

pref-category-automation-desc = MCP 客户端、自动分析、自动操作和代码执行
pref-category-brain-desc = AI 驱动的学术知识提取与管理
pref-brain-title = 学术脑设置
pref-brain-token-warning = ⚠️ 学术脑功能将消耗大量 AI tokens。启用前请确认您的 token 预算充足。
pref-brain-token-accepted = 我已了解 token 消耗风险
pref-brain-enabled = 启用学术脑
pref-brain-manual-only = 仅手动触发（不自动学习）
pref-brain-source-papers = 论文全文
pref-brain-source-annotations = 批注与高亮
pref-brain-source-notes = 用户笔记
pref-brain-infer-relations = 推断概念间关系（消耗额外 Token）
pref-brain-batch-limit = 单次提取上限
pref-brain-confidence = 最低置信度
pref-brain-abstraction = 最低抽象层级
brain-level-L1 = L1 — 实例级
  .label = L1 — 实例级
  .value = L1
brain-level-L2 = L2 — 概念级（推荐）
  .label = L2 — 概念级（推荐）
  .value = L2
brain-level-L3 = L3 — 模式级
  .label = L3 — 模式级
  .value = L3
brain-level-L4 = L4 — 范式级
  .label = L4 — 范式级
  .value = L4
brain-level-L5 = L5 — 元范式级
  .label = L5 — 元范式级
  .value = L5
brain-knowledge-type-method = 方法
brain-knowledge-type-theory = 理论
brain-knowledge-type-fact = 事实
brain-knowledge-type-metric = 指标
brain-knowledge-type-problem = 问题
brain-knowledge-type-tool = 工具
brain-group-by-type = 知识类型
pref-brain-excluded-label = 排除概念
pref-brain-exclusions-desc = 排除特定概念（每行一个），这些概念不会被自动提取。
pref-brain-extractL1 = 提取 L1 实例细节
pref-brain-extractL1-desc = 提取具体超参数、硬件配置、训练细节等 L1 级实例参数。会增加 Token 消耗。
pref-brain-management = 知识管理
pref-brain-export = 导出知识
pref-brain-clear = 清空所有知识
pref-brain-clear-confirm = 这将永久删除所有已提取的概念、关系和处理日志。确定要继续吗？
pref-brain-clear-success = 所有知识数据已清空。
pref-brain-clear-failed = 清空知识失败：{ $error }
pref-brain-export-title = 导出学术脑知识
pref-brain-export-failed = 导出知识失败：{ $error }
pref-category-system-desc = 快捷键、显示列、备份、数据管理和高级设置

# 搜索服务商 API 密钥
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
    .placeholder = Google Cloud API 密钥
pref-api-key-google-cx = Google Custom Search ID (cx)
pref-api-key-google-cx-placeholder =
    .placeholder = 搜索引擎 ID
pref-api-key-serper = Serper.dev Key
pref-api-key-perplexity = Perplexity Key
pref-api-key-exa = Exa.ai Key
pref-api-key-exa-placeholder =
    .placeholder = https://exa.ai
pref-api-key-bing = Bing Search Key
pref-api-key-bing-placeholder =
    .placeholder = https://www.microsoft.com/en-us/bing/apis
pref-api-key-searxng = SearXNG 实例地址
pref-api-key-searxng-placeholder =
    .placeholder = https://searx.space
pref-api-key-core = CORE API Key（可选）
pref-api-key-semanticscholar = Semantic Scholar API Key（可选）
pref-api-key-openalex = OpenAlex Email（可选）
pref-api-key-dimensions = Dimensions API Key（可选）
pref-api-key-dimensions-placeholder =
    .placeholder = https://www.dimensions.ai
pref-api-key-pubmed = PubMed API Key（可选）
pref-api-key-github = GitHub Token（可选）

# 动态列表占位文本
# 认证（OAuth 供应商）
pref-copilot-device-code = 授权页面已在浏览器中打开。请输入代码：{ $code } — 授权完成后点击确定。
pref-codex-device-code = 授权页面已在浏览器中打开。请输入代码：{ $code } — 授权完成后点击确定。
# ========== 模型列表列 ==========
# ========== PDF 布局分析 ==========

# ========== OpenDataLoader PDF ==========
prefs-opendataloader-pdf-enable = 启用 PDF 解析（OpenDataLoader）
prefs-opendataloader-pdf-timeout = 超时（秒）
prefs-opendataloader-pdf-table = 表格方法
prefs-opendataloader-pdf-table-default = 默认
prefs-opendataloader-pdf-table-cluster = 聚类（更好的检测效果）
prefs-opendataloader-pdf-desc =
    选择主要的 PDF 解析引擎。OpenDataLoader 通过本地 Java 运行，无需网络；MinerU 是远端 API（云端或本地部署），公式和表格检测效果更好。基础设施错误时可自动切换到另一个引擎。
# ========== PDF 引擎选择 ==========
prefs-pdf-backend-desc =
    选择优先使用的 PDF 解析引擎。主引擎不可用时（Java 缺失、网络超时、额度耗尽），可自动切换到另一个引擎。
prefs-pdf-backend-priority = 优先使用
prefs-pdf-backend-opendataloader = OpenDataLoader（本地 Java，无需网络）
prefs-pdf-backend-mineru = MinerU（云端 API / 本地部署）
prefs-pdf-backend-fallback = 引擎不可用时自动切换到另一个
prefs-pdf-backend-fallback-desc = 仅对基础设施错误生效（Java 缺失、网络超时、Token 无效）。内容错误（空文件/扫描件）不触发切换。
prefs-pdf-section-pdf-parser = PDF 解析器配置
prefs-pdf-section-mineru = MinerU 配置

# ========== MinerU PDF ==========
prefs-mineru-mode = 部署模式
prefs-mineru-mode-cloud = 云端 API（mineru.net）
prefs-mineru-mode-local = 本地部署
prefs-mineru-api-token = API Token
prefs-mineru-api-token-placeholder = sk-...
prefs-mineru-server-url = 服务地址
prefs-mineru-model = 模型
prefs-mineru-model-vlm = VLM（高精度，较慢）
prefs-mineru-model-pipeline = Pipeline（快速，较轻量）
prefs-mineru-language = 文档语言
prefs-mineru-test = 测试连接
prefs-mineru-testing = 正在测试…
prefs-mineru-test-ok = MinerU 连接成功
prefs-mineru-test-fail = MinerU 连接失败
prefs-mineru-quota = 今日已用：{ $used } 页（每日 1000 页最高优先级，超出降速）
prefs-mineru-health-online = 在线
prefs-mineru-health-offline = 无法连接
prefs-mineru-privacy-cloud = ℹ PDF 文件将上传到 MinerU 云端处理。
prefs-mineru-privacy-local = ℹ PDF 文件在本地处理，数据不会离开本机。

# ========== Java 运行时（OpenDataLoader 依赖） ==========
prefs-java-runtime-status-label = Java 运行时
prefs-java-runtime-checking = 检测中…
prefs-java-runtime-ready = 已检测到 Java { $version }
prefs-java-runtime-not-found = 未检测到 Java。点击「下载安装」自动安装（无需管理员权限），或手动安装后点「重新检测」。
prefs-java-runtime-download = 下载安装
prefs-java-runtime-installing = 安装中…
prefs-java-runtime-recheck = 重新检测
prefs-java-runtime-installed-ok = Java 安装完成，现在可以使用「翻译并分屏」了。
prefs-java-runtime-install-failed = Java 安装失败

# ========== 自定义 PDF 源 ==========
prefs-custom-pdf-title = 自定义 PDF 源
prefs-custom-pdf-desc = 通过 JSON 配置添加自定义 PDF 解析源。
# ========== 代码执行 ==========
pref-code-exec-title = 代码执行
pref-code-exec-desc = 允许 AI 在对话中执行 JavaScript、Python、R、Node.js、Bash 等代码。需要在 security.codeExec.whitelist 中配置白名单或每次手动确认。
pref-code-exec-enabled-label = 启用代码执行
pref-code-exec-timeout = 执行超时（毫秒）
pref-code-exec-max-output = 最大输出长度

# ========== 工具审批 ==========
pref-tool-approval-title = 工具审批
pref-tool-approval-desc = 配置工具调用的确认行为。启用跳过模式后，所选工具将无需用户确认即可执行。
pref-tool-approval-bypass-label = 跳过工具审批
pref-tool-approval-bypass-warning = 警告：启用后 AI Agent 可不经确认删除条目、清空会话、修改笔记，并执行所选的所有工具。
pref-tool-approval-mode-all = 跳过全部
pref-tool-approval-mode-whitelist = 自定义白名单
pref-tool-approval-whitelist-desc = 选择在跳过模式下哪些工具无需确认即可执行。
pref-tool-approval-enable-confirm = 启用跳过模式后，AI 将无需确认即可执行所选工具，包括删除条目、清空会话、修改数据等破坏性操作。确定要启用吗？

# ========== Agent 配置 ==========
pref-agent-desc = 配置智能体：绑定 Soul 人格、选择可用工具、设置参数。Agent 可在聊天窗口 Toolbar 中切换。
# ========== 模型杂项字段 ==========
pref-model-maxoutput-label = 最大输出上下文
pref-model-maxoutput-placeholder = auto
# ========== MCP 复选框 ==========
pref-mcp-client-enabled = 启用 MCP 客户端


# ========== 功能列头 ==========
# ========== Agent 操作 ==========
pref-agent-clone-name = 副本
pref-scihub-mirrors-placeholder =
    .placeholder = 如：sci-hub.se,sci-hub.st,sci-hub.ru（留空使用默认）
pref-discovery-blacklist-domains-placeholder =
    .placeholder = 如：mdpi.com,hindawi.com（每行一个）
pref-discovery-blacklist-journals-placeholder =
    .placeholder = 如：IEEE Access,Sensors（每行一个）
pref-brain-excluded-placeholder =
    .placeholder = 每行一个概念

# ========== 温度说明 ==========
# ========== 安全说明 ==========
# ========== API Key 占位提示 ==========
pref-api-key-serper-placeholder =
    .placeholder = https://serper.dev（免费 2500 次/月）
pref-api-key-perplexity-placeholder =
    .placeholder = https://perplexity.ai（按 token 计费）
pref-api-key-core-placeholder =
    .placeholder = 免费注册: https://core.ac.uk/services/api
pref-api-key-semanticscholar-placeholder =
    .placeholder = 提高速率限制: 100→1000/5min
pref-api-key-openalex-placeholder =
    .placeholder = 填 email 进入 polite pool
pref-api-key-pubmed-placeholder =
    .placeholder = 提高速率: 3→10 req/sec
pref-api-key-github-placeholder =
    .placeholder = 提高速率: 10→30 req/min

# ========== 出版商 TDM API ==========
pref-api-keys-tdm = 出版商 TDM API
pref-api-key-elsevier = Elsevier API Key (TDM)
pref-api-key-elsevier-placeholder =
    .placeholder = https://dev.elsevier.com（需具备全文访问权限）
pref-api-key-wiley = Wiley TDM 客户端令牌
pref-api-key-wiley-placeholder =
    .placeholder = https://onlinelibrary.wiley.com/tdm（通过 TDM 表单申请）

# ========== 子 agent 并发上限 ==========
pref-agent-subagent-max-concurrent-label = 最大并发子 agent
pref-agent-subagent-max-concurrent-desc = 同时运行子 agent 的数量上限（1-10），同时限制 AI 请求并发。默认：3。

# ========== PDF 下载 ==========
pref-pdf-download-title = PDF 下载
pref-pdf-download-batch-workers-label = 批量下载并发数
pref-institutional-webvpn-title = WebVPN
pref-institutional-webvpn-school-label = 学校
pref-institutional-webvpn-login = 登录
pref-institutional-webvpn-logout = 登出
pref-institutional-carsi-title = CARSI
pref-institutional-carsi-idp-label = 机构
pref-institutional-carsi-login = 登录
pref-institutional-carsi-logout = 登出
pref-institutional-ezproxy-title = EZproxy
pref-institutional-ezproxy-url-label = URL
pref-institutional-ezproxy-login = 登录
pref-institutional-ezproxy-logout = 登出
pref-institutional-login-success = { $type } 登录成功
pref-institutional-login-failed = { $type } 登录失败：{ $reason }
pref-institutional-login-timeout = { $type } 登录超时
pref-institutional-login-cancelled = { $type } 登录已取消
pref-institutional-logout-confirm = 清除 { $type } 会话？缓存的 PDF 将被清除。
pref-institutional-logout-success = { $type } 已登出

# ========== 定时任务 ==========
pref-cron-title = 定时任务调度器
pref-cron-desc = 启用后台定时任务。轮询间隔控制调度器检查到期任务的频率。
pref-cron-enabled = 启用定时任务调度器
pref-cron-poll-interval = 轮询间隔（毫秒）

# ========== Hooks ==========
pref-hooks-title = Hooks
pref-hooks-desc = 配置事件钩子。每个钩子是包含 event、action 和 enabled 字段的 JSON 对象。
pref-hooks-config = Hook 配置
pref-hooks-placeholder = Hook JSON 数组（event、action、enabled）

# ========== 安全补充 ==========
pref-security-auto-approve-label = 自动审批只读操作
pref-security-remote-exec-label = 启用远程执行
pref-security-codeexec-whitelist-label = 代码执行白名单
pref-security-codeexec-whitelist-placeholder = 模式 JSON 数组，如 *.pdf

# === MCP 服务器（向外部代理暴露工具） ===
pref-mcp-server-title = MCP 服务器
pref-mcp-server-enabled = 通过本机 HTTP 向外部 AI 代理（Claude Code、Codex…）暴露 Leadero 工具
pref-mcp-server-port = 端口
pref-mcp-server-token = 访问令牌（Bearer）
pref-mcp-server-allow-write = 允许通过 MCP 执行写工具（危险）
pref-mcp-server-allow-write-warning = 默认只读。开启后写工具将在无审批对话框的情况下修改你的文库；execute-code 与 reset-data 永远禁止。修改后需重启 Zotero 生效。
