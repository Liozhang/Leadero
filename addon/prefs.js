// Unified model/provider config (JSON, managed by ConfigManager)
pref("ai.providers", "{}");
pref("ai.models", "{}");

// Feature-based provider selection (empty = not configured, user must choose)
pref("ai.selection.chat", "");
pref("ai.selection.agent", "");
pref("ai.selection.vision", "");
pref("ai.selection.translation", "");
pref("ai.selection.embedding", "");

// Common settings
pref("ai.temperature", 0.7);
pref("ai.toolConcurrency", 3);
pref("ai.maxIterations", 100);

// Multi-agent concurrency (shared by RequestQueue and AgentOrchestrator)
pref("agent.subAgentMaxConcurrent", 3);

// Deep Research investigation phase parallelism. When true (default), the
// per-dimension sub-tasks of the investigation phase run concurrently (one
// AgentEngine each, isolated mutable bags, serialized evidence). Set to false
// to force the legacy serial path — useful for bisecting regressions or for
// providers that don't tolerate concurrent requests well.
pref("research.investigationParallel", true);

// Default CSL citation style for research reports (e.g. "apa", "gb7714-2015-numeric").
// Per-document override lives on ResearchReport.citationStyle; this is the fallback.
pref("research.citationStyle", "apa");

// Context management
pref("ai.model.maxContext", 128000);

// Soul settings
pref("soul.active", "default");

// MCP Client settings
pref("mcp.client.enabled", false);
pref("mcp.client.servers", "");
pref("mcp.client.relayUrl", "");

// MCP Server settings (expose Leadero tools to external agents over
// streamable HTTP on 127.0.0.1). Read-only by default; token auto-generated.
pref("mcp.server.enabled", false);
pref("mcp.server.port", 23124);
pref("mcp.server.token", "");
pref("mcp.server.allowWrite", false);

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
// Engine selection + per-engine credentials. Defaults mirror
// src/utils/defaults.ts (single source of truth; consistency-tested).
pref("translate.engineType", "ai");
pref("translate.google.apiKey", "");
pref("translate.bing.apiKey", "");
pref("translate.bing.region", "");
pref("translate.deepl.apiKey", "");
pref("translate.deepl.useFree", false);
pref("translate.custom.apiUrl", "");
pref("translate.custom.apiKey", "");
pref("translate.custom.model", "");

// Cron settings
pref("cron.enabled", false);
pref("tracking.retentionDays", 180);
pref("cron.pollInterval", 60000);

// Code Execution Security
pref("security.codeExec.enabled", false);
pref("security.codeExec.timeout", 300000);
pref("security.codeExec.whitelist", "[]");
pref("security.codeExec.maxOutputLength", 100000);
pref("security.autoApproveReadOps", true);
pref("security.remoteExec.enabled", false);
pref("remote.daemonPort", 19521);
pref("remote.timeout", 120);

// Clipboard access gate for agent tools (default on; user can disable to block
// the clipboardRead tool from reading the system clipboard).
pref("security.clipboard.enabled", true);

// Tool Approval Bypass
pref("security.bypassMode", false);
pref("security.bypassWhitelist", "[]");
// Bypass mode kind: "all" (skip approval for every tool) or "whitelist" (only skip listed tools).
// Stored separately from bypassWhitelist so an empty whitelist is unambiguous.
pref("security.bypassModeKind", "whitelist");

// PDF Parser backend selection — primary engine + automatic fallback.
pref("pdfParser.backend", "opendataloader");          // "opendataloader" | "mineru"
pref("pdfParser.backendFallback", true);               // auto-switch on infra errors

// OpenDataLoader PDF Parser — local Java-based backend.
pref("pdfParser.opendataloader.enabled", true);
pref("pdfParser.opendataloader.tableEnable", "default");
pref("pdfParser.opendataloader.returnImages", false);
pref("pdfParser.opendataloader.timeout", 300);
pref("pdfParser.opendataloader.autoWatch", false);
pref("pdfParser.opendataloader.useStructTree", false);

// MinerU PDF Parser — remote (cloud) or local deployment backend.
pref("pdfParser.mineru.mode", "cloud");                // "cloud" | "local"
pref("pdfParser.mineru.apiToken", "");                 // cloud: sk-... Bearer token
pref("pdfParser.mineru.serverUrl", "http://127.0.0.1:8000"); // local: self-hosted endpoint
pref("pdfParser.mineru.model", "vlm");                 // "vlm" | "pipeline"
pref("pdfParser.mineru.language", "en");               // OCR / document language

// Search Query Rewrite
pref("search.queryRewrite", true);
pref("search.web.defaultProvider", "duckduckgo");

// Context Budget
pref("context.budget.maxItems", 5);
pref("context.budget.abstractTokens", 500);
pref("context.keepRecentRounds", 5);
pref("context.idleCompactThresholdMin", 5);
pref("context.idleAggressiveThresholdMin", 30);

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
pref("shortcuts.item.copyItemFiles", "");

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

// Auto Actions (LLM-free)
pref("autoActions.retractionCheck", false);
pref("autoActions.annotationTagSync", false);
pref("autoActions.duplicateCheck", false);
pref("autoActions.citationResolve", true);
pref("autoActions.delay", 3000);
pref("autoActions.retractionTagName", "retracted");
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

// Embedding (local ONNX by default — zero-config; API is opt-in)
pref("embedding.mode", "local");
pref("embedding.local.model", "Xenova/multilingual-e5-small");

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

// Other missing prefs
pref("brain.excludedConcepts", "");
pref("discovery.whitelist", "{}");
pref("search.qualityMemory", "{}");
pref("search.qualityMemory.high", "{}");
pref("chat.search.history", "[]");
pref("chat.input.history", "[]");

// P0-B PDF 下载扩展
pref("pdfDownload.batchWorkers", 5);
pref("pdfDownload.autoFetch", false);
pref("pdfDownload.publisherRateLimitMs", 2000);
pref("institutional.webvpn.school", "");
pref("institutional.carsi.idp", "");
pref("institutional.ezproxy.url", "");
