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

// Unified model/provider config (JSON, managed by ConfigManager)
pref("ai.providers", "{}");
pref("ai.models", "{}");

// Feature-based provider selection (empty = not configured, user must choose)
pref("ai.selection.chat", "");
pref("ai.selection.agent", "");
pref("ai.selection.vision", "");
pref("ai.selection.metadata", "");
pref("ai.selection.synthesize", "");
pref("ai.selection.embedding", "");

// Common settings
pref("ai.temperature", 0.7);
pref("ai.toolConcurrency", 3);
pref("ai.maxIterations", 100);

// Multi-agent concurrency (shared by RequestQueue and AgentOrchestrator)
pref("agent.subAgentMaxConcurrent", 3);

// Context management
pref("ai.model.maxContext", 128000);

// Soul settings
pref("soul.active", "default");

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
pref("autoScan.createNote", false);

// Advanced settings
pref("advanced.debugLog", false);
pref("advanced.timeout", 300000);

// Reader sidebar settings
pref("reader.sidebar.width", 400);

// Vision settings
pref("vision.enabled", false);
pref("vision.maxImageSizeKB", 5120);

// Tools settings
pref("tools.disabled", "[]");

// Prompt templates settings
pref("prompts.customDir", "");

// Sci-Hub settings
pref("scihub.mirrors", "");

// PDF Finder
pref("pdfFinder.customSources", "");

// Hooks config (JSON array of user-defined hooks)
pref("hooks.config", "[]");

// UI state
pref("ui.globeAnimated", true);

// Translation settings
pref("translate.enabled", false);
pref("translate.auto", false);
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

// Code Execution Security
pref("security.codeExec.enabled", false);
pref("security.codeExec.timeout", 300000);
pref("security.codeExec.whitelist", "[]");
pref("security.codeExec.maxOutputLength", 100000);
pref("security.autoApproveReadOps", true);

// Tool Approval Bypass
pref("security.bypassMode", false);
pref("security.bypassWhitelist", "[]");
// Bypass mode kind: "all" (skip approval for every tool) or "whitelist" (only skip listed tools).
// Stored separately from bypassWhitelist so an empty whitelist is unambiguous.
pref("security.bypassModeKind", "whitelist");

// MinerU PDF Parser Settings
pref("pdfParser.mineru.enabled", false);
pref("pdfParser.mineru.serverUrl", "");
pref("pdfParser.mineru.apiKey", "");
pref("pdfParser.mineru.backend", "hybrid-auto-engine");
pref("pdfParser.mineru.parseMethod", "auto");

pref("pdfParser.mineru.formulaEnable", false);
pref("pdfParser.mineru.tableEnable", false);
pref("pdfParser.mineru.returnImages", false);
pref("pdfParser.mineru.timeout", 300);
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
pref("brain.abstractionLevel", "L2");
pref("brain.extractL1", false);
pref("brain.excludedTags", "");
pref("brain.excludedCollections", "");
pref("brain.inferRelations", false);

pref("brain.schemaVersion", 0);
pref("tokenUsageSchemaVersion", 0);

// Auto Actions (LLM-free)
pref("autoActions.retractionCheck", false);
pref("autoActions.annotationTagSync", false);
pref("autoActions.duplicateCheck", false);
pref("autoActions.citationResolve", false);
pref("autoActions.delay", 3000);
pref("autoActions.retractionTagName", "retracted");
pref("patent.enabled", false);
pref("apis.semanticScholar.apiKey", "");

// Patent search API keys
pref("apis.uspto.apiKey", "");
pref("apis.epo.consumerKey", "");
pref("apis.epo.consumerSecret", "");
pref("apis.lens.token", "");
pref("apis.pqai.token", "");
pref("apis.jpo.apiKey", "");
pref("apis.kipris.apiKey", "");
pref("backup.lastStatus", "");
pref("backup.autoOnSync", false);
pref("backup.selectedGroups", "");

// Embedding (local-only)
pref("embedding.mode", "local");
pref("embedding.local.model", "Xenova/all-MiniLM-L6-v2");

// Item Metrics display
pref("itemMetrics.showColumns", false);
pref("itemMetrics.showCASColumns", false);
pref("itemMetrics.showWarningColumn", false);

// Additional API keys used in metadata/search modules
pref("apis.unpaywall.email", "");
pref("apis.wiley.tdmToken", "");
pref("apis.elsevier.apiKey", "");
pref("apis.openalex.apiKey", "");
pref("apis.core.apiKey", "");
pref("apis.dimensions.apiKey", "");
pref("apis.pubmed.apiKey", "");
pref("apis.github.token", "");

// Web search provider API keys
pref("search.web.serpapi.apiKey", "");
pref("search.web.brave.apiKey", "");
pref("search.web.tavily.apiKey", "");
pref("search.web.google.apiKey", "");
pref("search.web.google.cx", "");
pref("search.web.serper.apiKey", "");
pref("search.web.perplexity.apiKey", "");
pref("search.web.exa.apiKey", "");
pref("search.web.bing.apiKey", "");
pref("search.web.searxng.instanceUrl", "");

// UI collapsed state
pref("ui.collapsedCategories", "{}");
pref("ui.collapsedApiGroups", "{}");
pref("ui.collapsedSections", "{}");

// Other missing prefs
pref("brain.excludedConcepts", "");
pref("discovery.whitelist", "{}");
pref("search.qualityMemory", "{}");
pref("search.qualityMemory.high", "{}");
pref("chat.search.history", "[]");
pref("chat.input.history", "[]");
