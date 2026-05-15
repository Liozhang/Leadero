// AI Provider settings
pref("ai.provider", "glmcoding");
pref("ai.openai.apiKey", "");
pref("ai.openai.model", "gpt-4o");
pref("ai.openai.baseUrl", "https://api.openai.com/v1");
pref("ai.claude.apiKey", "");
pref("ai.claude.model", "claude-sonnet-4-20250514");
pref("ai.claude.baseUrl", "https://api.anthropic.com");
pref("ai.zhipu.apiKey", "");
pref("ai.zhipu.model", "glm-4");
pref("ai.zhipu.baseUrl", "https://open.bigmodel.cn/api/paas/v4");

// OpenAI-Compatible Providers
pref("ai.deepseek.apiKey", "");
pref("ai.deepseek.model", "deepseek-chat");
pref("ai.deepseek.baseUrl", "https://api.deepseek.com");
pref("ai.moonshot.apiKey", "");
pref("ai.moonshot.model", "moonshot-v1-8k");
pref("ai.moonshot.baseUrl", "https://api.moonshot.cn/v1");
pref("ai.qwen.apiKey", "");
pref("ai.qwen.model", "qwen-turbo");
pref("ai.qwen.baseUrl", "https://dashscope.aliyuncs.com/compatible-mode/v1");
pref("ai.groq.apiKey", "");
pref("ai.groq.model", "llama-3.3-70b-versatile");
pref("ai.groq.baseUrl", "https://api.groq.com/openai/v1");
pref("ai.together.apiKey", "");
pref("ai.together.model", "meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo");
pref("ai.together.baseUrl", "https://api.together.xyz/v1");

// Special Providers
pref("ai.gemini.apiKey", "");
pref("ai.gemini.model", "gemini-1.5-pro");
pref("ai.gemini.baseUrl", "https://generativelanguage.googleapis.com");

// Local Provider
pref("ai.local.baseUrl", "http://localhost:11434");
pref("ai.local.model", "llama3");

// GLM Coding Plan - uses coding-specific base URL
pref("ai.glmcoding.apiKey", "");
pref("ai.glmcoding.model", "glm-coding");
pref("ai.glmcoding.baseUrl", "https://open.bigmodel.cn/api/coding/paas/v4");

// ========== Multi-Provider Feature Selection (新增) ==========
// 自定义供应商列表（JSON 数组）
pref("ai.customProviders", "[]");

// Feature-based provider selection
pref("ai.selection.chat", "openai");
pref("ai.selection.agent", "glmcoding");
pref("ai.selection.vision", "openai");
pref("ai.selection.metadata", "claude");
pref("ai.selection.embedding", "openai");

// Common settings
pref("ai.temperature", 0.7);
pref("ai.maxIterations", 100);
pref("ai.toolConcurrency", 3);
pref("ai.streaming", true);

// Thinking mode (extended reasoning)
pref("ai.thinking.enabled", false);
pref("ai.thinking.model", "");

// Context management
pref("ai.model.maxContext", 128000);
pref("ai.compact.threshold", 90);
pref("ai.chat.contextRounds", 5);

// Soul settings
pref("soul.active", "default");

// Channel settings
pref("channel.chat.enabled", true);
pref("channel.telegram.enabled", false);
pref("channel.telegram.botToken", "");
pref("channel.telegram.chatId", "");
pref("channel.telegram.soulId", "default");
pref("channel.wecom.enabled", false);
pref("channel.wecom.webhookUrl", "");
pref("channel.wecom.soulId", "default");
pref("channel.discord.enabled", false);
pref("channel.discord.botToken", "");
pref("channel.discord.clientId", "");
pref("channel.discord.soulId", "default");
pref("channel.slack.enabled", false);
pref("channel.slack.botToken", "");
pref("channel.slack.appToken", "");
pref("channel.slack.soulId", "default");

// New IM channels
pref("channel.matrix.enabled", false);
pref("channel.matrix.homeserver", "https://matrix.org");
pref("channel.matrix.accessToken", "");
pref("channel.matrix.soulId", "default");
pref("channel.dingtalk.enabled", false);
pref("channel.dingtalk.webhookUrl", "");
pref("channel.dingtalk.secret", "");
pref("channel.dingtalk.relayUrl", "");
pref("channel.dingtalk.soulId", "default");
pref("channel.line.enabled", false);
pref("channel.line.accessToken", "");
pref("channel.line.relayUrl", "");
pref("channel.line.soulId", "default");

// Planned channels (require relay server)
pref("channel.qq.enabled", false);
pref("channel.qq.relayUrl", "");
pref("channel.qq.soulId", "default");
pref("channel.wechat.enabled", false);
pref("channel.wechat.relayUrl", "");
pref("channel.wechat.soulId", "default");
pref("channel.whatsapp.enabled", false);
pref("channel.whatsapp.relayUrl", "");
pref("channel.whatsapp.soulId", "default");
pref("channel.signal.enabled", false);
pref("channel.signal.relayUrl", "");
pref("channel.signal.soulId", "default");

// Relay server configuration
pref("channel.relay.token", "");
pref("channel.relay.pollInterval", 5000);
pref("channel.relay.timeout", 10000);

// Common channel settings
pref("channel.commandPrefix", "/");
pref("channel.mentionPrefix", "@Leadero");
pref("channel.messageFormat", "markdown");
pref("channel.rateLimit", 30);
pref("channel.rateWindow", 60000);

// MCP Client settings
pref("mcp.client.enabled", false);
pref("mcp.client.servers", "");
pref("mcp.client.relayUrl", "");
pref("mcp.client.relayToken", "");

// MCP Server settings
pref("mcp.enabled", false);
pref("mcp.port", 45823);
pref("mcp.installer.autoUpdate", false);

// Auto-analysis settings
pref("autoAnalyze.new", false);
pref("autoAnalyze.tagChange", false);
pref("autoAnalyze.annotation", false);
pref("autoAnalyze.delay", 2000);

// Auto-scan settings
pref("autoScan.enabled", false);
pref("autoScan.createNote", true);

// Command mode settings
pref("command.enabled", true);
pref("command.autoConfirm", false);
pref("command.showThinking", true);
pref("command.maxConcurrentSteps", 3);
pref("command.timeout", 30000);

// Advanced settings
pref("advanced.debugLog", false);
pref("advanced.timeout", 300000);

// Chat window settings
pref("chat.window.rememberPosition", true);
pref("chat.window.defaultX", 100);
pref("chat.window.defaultY", 100);
pref("chat.window.defaultWidth", 800);
pref("chat.window.defaultHeight", 600);
pref("chat.window.showSidebar", true);
pref("chat.window.autoFocus", true);

// Reader sidebar settings
pref("reader.sidebar.width", 400);

// Chat history settings
pref("chat.history.maxSessions", 100);
pref("chat.history.maxMessages", 50);
pref("chat.history.autoCleanup", true);

// Keyboard shortcuts (empty = use default)
pref("chat.shortcuts.openChat", "");
pref("chat.shortcuts.newSession", "");
pref("chat.shortcuts.search", "");
pref("chat.shortcuts.clear", "");
pref("chat.shortcuts.export", "");
pref("chat.shortcuts.toggleSidebar", "");
pref("chat.shortcuts.focusInput", "");
pref("chat.shortcuts.switchSoul", "");

// Chat display settings
pref("chat.display.markdown", true);
pref("chat.display.codeHighlight", true);

// Advanced retry settings
pref("advanced.maxRetries", 3);
pref("advanced.queueConcurrency", 3);

// Claude Code integration settings
pref("claudeCode.enabled", true);
pref("claudeCode.importConfig", true);
pref("claudeCode.importSkills", true);
pref("claudeCode.importSoul", false);
pref("claudeCode.configPath", "");  // Custom path to Claude Code settings.json

// Semantic search settings
pref("semantic.embedding.model", "text-embedding-3-small");
pref("semantic.search.threshold", 0.75);
pref("semantic.duplicate.threshold", 0.90);

// Vision settings
pref("vision.enabled", false);
pref("vision.maxImages", 10);                    // Max images per analysis (cost control)
pref("vision.maxImageSizeKB", 5120);            // Max image size in KB (5MB default)
pref("vision.defaultModel", "");                // Empty = use provider's default vision model
pref("vision.autoResize", true);                // Auto-resize large images
pref("vision.maxDimension", 1024);              // Max width/height for resized images

// Paper analysis defaults
pref("paper.defaultLanguage", "zh-CN");         // Default translation target
pref("paper.extractKeywords", true);            // Auto-extract keywords on paper view
pref("paper.autoScore", false);                 // Auto-score new papers

// Command history settings
pref("command.history", "[]");

// Skills settings
pref("skills.customDir", "");          // 自定义技能目录路径
pref("skills.disabled", "[]");         // 已禁用的技能 ID 列表 (JSON array)

// Prompt templates settings
pref("prompts.customDir", "");         // 自定义提示词模板目录路径

// Sci-Hub settings
pref("scihub.mirrors", "");            // Sci-Hub 镜像列表（CSV 格式），留空使用内置默认值

// Translation settings (独立翻译模型配置)
pref("translate.enabled", true);
pref("translate.defaultTarget", "zh-CN");
pref("translate.defaultModel", "glm-4.5-flash");  // 默认智谱 GLM-4.5-Flash
pref("translate.showOriginal", false);
pref("translate.maxChars", 10000);

// Clipboard settings
pref("clipboard.enabled", true);

// LaTeX rendering settings (P0-3)
pref("latex.enabled", true);

// Mermaid diagram rendering settings
pref("diagram.enabled", true);

// Missing prefs found during audit
pref("chat.sidebar.groupBy", "none");
pref("syncMonitor.enabled", true);
pref("syncMonitor.analyzeAfterSync", true);
pref("syncManager.enabled", false);
pref("syncManager.interval", 3600);
pref("syncManager.onSync", "auto");

// Cron settings
pref("cron.enabled", false);
pref("cron.pollInterval", 60000);

// Agent routing settings
pref("routing.enabled", true);
pref("routing.defaultAgent", "default");

// SkillHub settings
pref("skillhub.enabled", true);
pref("skillhub.registryUrl", "https://raw.githubusercontent.com/openclaw/skills/main/index.json");
pref("skillhub.cacheExpiry", 3600000);
pref("skillhub.autoUpdate", false);

// ==================== Multi-Agent System ====================
// Follower agent limits
pref("ai.agent.follower.max", 5);                    // Max concurrent followers
pref("ai.agent.follower.maxIterations", 10);        // Max iterations per follower
pref("ai.agent.follower.timeout", 300000);          // Follower timeout (ms)
pref("ai.agent.follower.retry", 3);                 // Max retry count
pref("ai.agent.follower.retryBackoff", 1000);       // Retry base delay (ms)

// Scheduler
pref("ai.agent.scheduler.enabled", true);           // Enable auto-scheduling

// Session management
pref("ai.agent.session.maxHistory", 150);           // Max messages per session

// Permission bridge
pref("ai.agent.permission.timeout", 60000);        // Permission approval timeout (ms)

// UI settings
pref("ai.agent.ui.showProgress", true);            // Show detailed progress
pref("ai.agent.ui.compactMode", false);            // Compact UI mode

// ==================== Code Execution Security ====================
pref("security.codeExec.enabled", false);           // Master switch for code execution
pref("security.codeExec.timeout", 300000);           // Default timeout (ms), 300s
pref("security.codeExec.whitelist", "[]");           // JSON array of {pattern: "language:glob"}
pref("security.codeExec.maxOutputLength", 100000);   // Max stdout/stderr chars before truncation

// ==================== Dictionary Settings ====================
pref("dict.selection", '{"enabled":["builtin-academic-cn","builtin-academic-en"],"customWords":[],"imported":[]}');

// ==================== MinerU PDF Parser Settings ====================
pref("pdfParser.mineru.enabled", false);
pref("pdfParser.mineru.serverUrl", "");
pref("pdfParser.mineru.apiKey", "");
pref("pdfParser.mineru.backend", "auto");
pref("pdfParser.mineru.parseMethod", "auto");
pref("pdfParser.mineru.lang", "ch");
pref("pdfParser.mineru.formulaEnable", true);
pref("pdfParser.mineru.tableEnable", true);
pref("pdfParser.mineru.returnImages", false);
pref("pdfParser.mineru.timeout", 60);
pref("pdfParser.mineru.autoWatch", false);

// ==================== Native PDF Parser (Built-in) ====================
pref("pdfParser.native.enabled", true);

// ==================== Advanced PDF Analysis (pdf.js-based) ====================
pref("pdfAnalysis.enabled", true);
pref("pdfAnalysis.columnDetection", true);
pref("pdfAnalysis.tableDetection", true);
pref("pdfAnalysis.formulaDetection", true);
pref("pdfAnalysis.chartDetection", true);
pref("pdfAnalysis.headerFooterFilter", true);
pref("pdfAnalysis.citationDetection", true);
pref("pdfAnalysis.cacheTTL", 24);  // hours

// ==================== Chat Font Scale ====================
pref("chat.fontScale", 100);

// ==================== Search Query Rewrite ====================
pref("search.queryRewrite", true);
pref("search.web.defaultProvider", "duckduckgo");

// ==================== Context Budget ====================
pref("context.budget.maxItems", 5);
pref("context.budget.abstractTokens", 500);
pref("context.budget.fulltextTokens", 2000);

// ==================== Auto Actions (LLM-free) ====================
pref("autoActions.retractionCheck", false);
pref("autoActions.annotationTagSync", false);
pref("autoActions.duplicateCheck", false);
pref("autoActions.delay", 3000);
pref("autoActions.retractionTagName", "retracted");

