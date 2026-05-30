// AI Provider settings (kept for backward compat / env var mapping / fallback)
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

// Feature-based provider selection (empty = not configured, user must choose)
pref("ai.selection.chat", "");
pref("ai.selection.agent", "");
pref("ai.selection.vision", "");
pref("ai.selection.metadata", "");
pref("ai.selection.embedding", "");

// Common settings
pref("ai.temperature", 0.7);
pref("ai.toolConcurrency", 3);
pref("ai.maxIterations", 100);

// Context management
pref("ai.model.maxContext", 128000);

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

// MCP Client settings
pref("mcp.client.enabled", false);
pref("mcp.client.servers", "");
pref("mcp.client.relayUrl", "");

// Auto-analysis settings
pref("autoAnalyze.new", false);
pref("autoAnalyze.tagChange", false);
pref("autoAnalyze.annotation", false);
pref("autoAnalyze.delay", 2000);

// Auto-scan settings
pref("autoScan.enabled", false);
pref("autoScan.createNote", true);

// Advanced settings
pref("advanced.debugLog", false);
pref("advanced.timeout", 300000);

// Chat window position settings
pref("chat.window.defaultX", 100);
pref("chat.window.defaultY", 100);
pref("chat.window.defaultWidth", 800);
pref("chat.window.defaultHeight", 600);

// Reader sidebar settings
pref("reader.sidebar.width", 400);

// Claude Code integration settings
pref("claudeCode.enabled", true);
pref("claudeCode.importConfig", true);
pref("claudeCode.importSkills", true);
pref("claudeCode.importSoul", false);
pref("claudeCode.configPath", "");

// Vision settings
pref("vision.enabled", false);
pref("vision.maxImageSizeKB", 5120);

// Skills settings
pref("skills.customDir", "");
pref("skills.disabled", "[]");

// Prompt templates settings
pref("prompts.customDir", "");

// Sci-Hub settings
pref("scihub.mirrors", "");

// Translation settings
pref("translate.defaultTarget", "zh-CN");
pref("translate.showOriginal", false);
pref("translate.maxChars", 10000);

// Missing prefs found during audit
pref("syncMonitor.enabled", true);
pref("syncMonitor.analyzeAfterSync", true);
pref("syncManager.enabled", false);
pref("syncManager.interval", 3600);
pref("syncManager.onSync", "auto");

// Cron settings
pref("cron.enabled", false);
pref("cron.pollInterval", 60000);

// SkillHub settings
pref("skillhub.registryUrl", "https://raw.githubusercontent.com/openclaw/skills/main/index.json");
pref("skillhub.cacheExpiry", 3600000);

// Code Execution Security
pref("security.codeExec.enabled", false);
pref("security.codeExec.timeout", 300000);
pref("security.codeExec.whitelist", "[]");
pref("security.codeExec.maxOutputLength", 100000);

// Dictionary Settings
pref("dict.selection", '{"enabled":["builtin-academic-cn","builtin-academic-en"],"customWords":[],"imported":[]}');

// MinerU PDF Parser Settings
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

// Native PDF Parser (Built-in)
pref("pdfParser.native.enabled", true);

// Advanced PDF Analysis (pdf.js-based)
pref("pdfAnalysis.enabled", true);
pref("pdfAnalysis.columnDetection", true);
pref("pdfAnalysis.tableDetection", true);
pref("pdfAnalysis.formulaDetection", true);
pref("pdfAnalysis.chartDetection", true);
pref("pdfAnalysis.headerFooterFilter", true);
pref("pdfAnalysis.citationDetection", true);

// Search Query Rewrite
pref("search.queryRewrite", true);
pref("search.web.defaultProvider", "duckduckgo");

// Context Budget
pref("context.budget.maxItems", 5);
pref("context.budget.abstractTokens", 500);

// Discovery & Recommendations
pref("discovery.autoExtract", false);
pref("discovery.blacklist", "{}");

// Keyboard Shortcuts (customized by user, empty = use default)
pref("shortcuts.chat.open", "");
pref("shortcuts.chat.quickAsk", "");
pref("shortcuts.command.openMode", "");
pref("shortcuts.chat.newSession", "");
pref("shortcuts.chat.search", "");
pref("shortcuts.chat.clear", "");
pref("shortcuts.chat.export", "");
pref("shortcuts.chat.toggleSidebar", "");
pref("shortcuts.chat.focusInput", "");
pref("shortcuts.soul.switch", "");
pref("shortcuts.item.summarize", "");
pref("shortcuts.item.generateNotes", "");
pref("shortcuts.item.findRelated", "");
pref("shortcuts.item.findPdf", "");
pref("shortcuts.item.semanticSearch", "");
pref("shortcuts.item.importArticle", "");
pref("shortcuts.item.suggestTags", "");

// Academic Brain settings
pref("brain.enabled", false);
pref("brain.tokenWarningAccepted", false);
pref("brain.manualOnly", true);
pref("brain.source.papers", true);
pref("brain.source.annotations", true);
pref("brain.source.notes", true);
pref("brain.batchLimit", 5);
pref("brain.confidenceThreshold", 0.5);
pref("brain.abstractionLevel", "L3");
pref("brain.excludedTags", "");
pref("brain.excludedCollections", "");
pref("brain.autoCleanup", false);
pref("brain.cleanupInterval", 7);
pref("brain.inferRelations", false);
pref("brain.outputLanguage", "auto");
pref("brain.schemaVersion", 0);
pref("tokenUsageSchemaVersion", 0);

// Auto Actions (LLM-free)
pref("autoActions.retractionCheck", false);
pref("autoActions.annotationTagSync", false);
pref("autoActions.duplicateCheck", false);
pref("autoActions.delay", 3000);
pref("autoActions.retractionTagName", "retracted");
