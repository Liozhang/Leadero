pref-title = Leadero Settings
# Section titles
# AI Provider
pref-prompts-title = Prompt Templates
pref-prompts-custom-dir-label = Custom Templates Directory
pref-prompts-custom-dir-placeholder =
    .placeholder = Leave empty to use built-in templates only
pref-prompts-default-dir = (built-in)
pref-prompts-browse = Browse...
pref-prompts-refresh = Refresh List
pref-prompts-modal-title = Prompt Template Details
pref-scihub-title = Sci-Hub Settings
pref-scihub-mirrors-label = Mirror List
pref-api-keys-title = API Keys
pref-api-keys-description = Configure API keys for search services (leave empty to use unauthenticated mode or skip the service)
pref-api-keys-web-search = Web Search
pref-api-keys-academic-search = Academic Search
pref-api-keys-patent = Patent Search
pref-api-key-uspto = USPTO ODP API Key
pref-api-key-epo-consumer = EPO OPS Consumer Key
pref-api-key-epo-secret = EPO OPS Consumer Secret
pref-api-key-lens = Lens.org Token
pref-api-key-pqai = PQAI Token
pref-api-key-jpo = JPO API Key (optional)
pref-api-key-kipris = KIPRIS API Key (optional)
pref-api-key-uspto-placeholder =
    .placeholder = Register at https://data.uspto.gov/apis/getting-started
pref-api-key-epo-consumer-placeholder =
    .placeholder = Register at https://developers.epo.org
pref-api-key-epo-secret-placeholder =
    .placeholder = Paired with Consumer Key
pref-api-key-lens-placeholder =
    .placeholder = Register at https://www.lens.org
pref-api-key-pqai-placeholder =
    .placeholder = Free academic token: sam@projectpq.ai
pref-api-key-jpo-placeholder =
    .placeholder = https://www.jpo.go.jp (trial API)
pref-api-key-kipris-placeholder =
    .placeholder = http://plus.kipris.or.kr
# Soul
pref-soul-desc = Configure system prompt templates for different scenarios
pref-soul-col-name = Name
# Tools
pref-tab-tools = Tools
pref-tools-enable-all = Enable All
pref-tools-disable-all = Disable All
pref-list-col-name = Name

# MCP
hub-settings-mcp-client-title = MCP Client
hub-settings-mcp-server-title = MCP Servers
hub-settings-pdf-backend-title = Backend Priority
pref-mcp-client = MCP Client
pref-mcp-servers = Server Configuration
pref-mcp-relay-url = Relay URL
# Auto Analysis
pref-tab-auto-analysis = Auto Analysis
pref-auto-new-label = Auto analyze on new item
pref-auto-tag-label = Re-analyze on tag change
pref-auto-annotation-label = Analyze on annotation
pref-auto-delay = Analysis delay (ms)

# Auto Scan
pref-auto-scan-enabled-label = Auto-scan item metadata
pref-tab-auto-scan = Auto Scan
pref-auto-scan-desc = Automatically scan item metadata for enhanced context.
pref-auto-scan-create-note-label = Auto-create scan notes

# Item List Columns
prefs-item-columns-title = Item List Columns
prefs-item-columns-desc = Show or hide journal quality columns in the Zotero item tree.
prefs-item-columns-jcr = JCR Impact Factor & Quartile
prefs-item-columns-cass = CAS Quartile (Chinese Academy of Sciences)
prefs-item-columns-warning = Journal Warning List

# Auto Actions (no LLM)
pref-auto-actions-title = Auto Actions (no AI)
pref-auto-actions-desc = Automated actions that don't consume AI tokens: retraction check, tag sync, and duplicate detection.
pref-auto-actions-retraction-check-label = Check retraction status for new items
pref-auto-actions-annotation-tag-sync-label = Sync annotation tags to parent item
pref-auto-actions-duplicate-check-label = Check for duplicates on new items
pref-auto-actions-citation-resolve-label = Auto-resolve citations for new items (no AI)
pref-auto-actions-delay = Action delay (ms)

# Semantic

# Local Embedding Model
pref-embedding-config-title = Embedding Configuration
pref-embedding-local-model-label = Local model
pref-embedding-local-desc = Runs an ONNX model on your machine. Four tiers available: E5 Small (384-dim, ~120MB, bilingual ZH+EN, default & recommended), MiniLM (384-dim, ~22MB, English), MPNet (768-dim, ~280MB, multilingual), E5-large (1024-dim, ~560MB, multilingual). Multi-mirror fallback (HuggingFace + hf-mirror + ModelScope). Switching embedding model requires re-indexing the library (vectors are not cross-compatible).
pref-embedding-local-download = Download model
pref-embedding-local-delete = Delete
pref-embedding-local-delete-confirm = Delete the downloaded model? You can re-download anytime.
pref-embedding-local-success = Model downloaded successfully. Re-index the library to apply.
pref-embedding-local-failed = Download failed. Check your network or try a different mirror.
pref-embedding-local-delete-success = Model deleted. Re-download when needed.
pref-embedding-local-reindex-title = Re-index required
# Advanced
pref-enable-debug-label = Enable debug logging
pref-ui-globe-animated-label = Animate globe on home page
pref-timeout-label = Request timeout (ms)
# Shortcuts
pref-shortcuts-desc = Customize keyboard shortcuts for Leadero actions

# Data Management
pref-clear-cache-desc = Remove cached AI responses and temporary data
# Reset all data
pref-reset-all-desc = Delete all database tables and configuration settings
# WebDAV Cloud Backup
pref-webdav-backup-title = WebDAV Cloud Backup
pref-webdav-backup-desc = Backup Leadero data using Zotero's WebDAV storage. Requires WebDAV storage configured in Zotero Preferences → Sync.
pref-webdav-backup-auto = Auto backup after Zotero sync
pref-webdav-backup-content-label = Backup content
pref-webdav-backup-group-chat = Chat History
pref-webdav-backup-group-memory = AI Memory
pref-webdav-backup-group-brain = Knowledge Graph
pref-webdav-backup-group-agent = Agent
pref-webdav-backup-group-experience = Experience
pref-webdav-backup-group-token = Token Usage
pref-webdav-backup-group-embeddings = Embeddings
pref-webdav-backup-group-embeddings-desc = Can be regenerated from library
pref-webdav-backup-group-reading = Reading Data
pref-webdav-backup-group-refs = Reference Matching
pref-webdav-backup-group-notes = Note Versions
pref-webdav-backup-group-discovery = Discovery
pref-webdav-backup-group-cron = Cron Tasks
pref-webdav-backup-group-datasource = Datasource Library (JCR/CASS/Bealls/Warning + Audit)
pref-webdav-backup-now = Backup Now
pref-webdav-backup-restore = Restore Backup
pref-webdav-backup-delete = Delete Remote Backup
pref-webdav-backup-not-configured = Zotero WebDAV not detected. Please configure WebDAV storage in Zotero Preferences → Sync.
pref-webdav-backup-exporting = Exporting data…
pref-webdav-backup-uploading = Uploading…
pref-webdav-backup-downloading = Downloading…
pref-webdav-backup-importing = Importing…
pref-webdav-backup-prepare-restore = Preparing restore (backing up local data)…
pref-webdav-backup-no-remote = No backup file found on remote.
pref-webdav-backup-restore-confirm = Restore will overwrite all local Leadero data. This action cannot be undone. Continue?
pref-webdav-backup-delete-confirm = Are you sure you want to delete all remote Leadero backup files?
# About
pref-about-name = Leadero
# Chat History Actions
pref-chat-clear-history = Clear Chat History
pref-chat-clear-confirm = Are you sure you want to clear all chat history? This action cannot be undone.
pref-chat-export-history = Export Chat History
# Soul description

# Translation
pref-translate-maxchars = Max Characters
pref-translate-section-enabled = Show translation panel in reader sidebar
pref-translate-auto = Auto-translate selected text
pref-translate-engine-type = Translation Engine
pref-research-citation-style = Citation Style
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
pref-translate-engine-zotero-pdf-translate-missing = Zotero PDF Translate (not installed)
pref-translate-engine-zotero-pdf-translate-desc =
    Translation provided by zotero-pdf-translate plugin. Configure API keys and engines in its preferences.

# ========== Unified Model Configuration ==========
# Detail panel section titles
pref-detail-features-desc = Check the features this model supports (used to filter feature assignment)

# Provider info display
# Preset provider quick add
# Provider dropdown group labels
# AI Advanced Settings
# Feature badge labels
# Provider / Model Management (retained for compatibility)
pref-provider-desc = Manage AI provider connection settings
pref-model-tab-embedding = Embedding
pref-model-tab-pdf-parser = PDF Parser
pref-model-temperature-label = Temperature
pref-model-contextwindow-label = Context Limit
pref-tool-concurrency-label = Tool Concurrency
pref-max-iterations-label = Max Iterations
pref-model-thinking-enabled = Enable Deep Thinking

# ========== Multi-Provider Feature Assignment ==========
pref-ai-feature-chat-label = Chat
pref-ai-feature-chat-desc = Chat and general text tasks: explain, summarize, structured extraction
pref-ai-feature-translation-label = Quick Translate
pref-ai-feature-translation-desc = Translate selected text in reader
pref-ai-feature-agent-label = Agent
pref-ai-feature-agent-desc = Planning & coding tasks (complex workflow decomposition)
pref-ai-feature-vision-label = Vision
pref-ai-feature-vision-desc = Image analysis & OCR
pref-ai-feature-metadata-desc = Paper metadata extraction & structured analysis
pref-ai-feature-embedding-label = Embedding
pref-ai-feature-embedding-desc = Embedding model for semantic search. Assign any OpenAI-compatible model (API, vLLM, Ollama), or use a local ONNX model as offline fallback.


# ========== Discovery & Recommendations ==========
pref-discovery-title = Discovery & Recommendations
pref-discovery-desc = AI-driven paper discovery and research direction suggestions. Analyzes concepts from your library and recommends related research.
pref-discovery-autoExtract-label = Auto-extract concepts (when analyzing new papers)
pref-search-query-rewrite-label = AI query rewrite
pref-discovery-blacklist-title = Search Exclusion List
pref-discovery-blacklist-desc = Exclude low-quality sources. Papers from these domains or journals are automatically filtered from results. One per line.
pref-discovery-blacklist-domains-label = Excluded Domains
pref-discovery-blacklist-journals-label = Excluded Journals

# ========== Category Headers ==========
pref-category-models-desc = Configure AI models, embedding, and feature assignments
pref-category-chat-desc = Chat interface, translation, agents, tools, and prompt templates
pref-category-search-desc = Literature search, PDF analysis, and discovery settings

pref-category-apikeys-desc = Web search, academic, TDM, and patent API key configurations

pref-category-automation-desc = MCP client, automatic analysis, auto actions, and code execution
pref-category-brain-desc = AI-driven academic knowledge extraction and management
pref-brain-title = Academic Brain Settings
pref-brain-token-warning = ⚠️ The Academic Brain feature consumes significant AI tokens. Ensure sufficient token budget before enabling.
pref-brain-token-accepted = I understand the token consumption risk
pref-brain-enabled = Enable Academic Brain
pref-brain-manual-only = Manual trigger only (no auto-learning)
pref-brain-source-papers = Paper full text
pref-brain-source-annotations = Annotations & highlights
pref-brain-source-notes = User notes
pref-brain-infer-relations = Infer concept relations (costs extra tokens)
pref-brain-batch-limit = Batch extraction limit
pref-brain-confidence = Minimum confidence
pref-brain-abstraction = Minimum abstraction level
brain-level-L1 = L1 — Instance
  .label = L1 — Instance
  .value = L1
brain-level-L2 = L2 — Concept (Recommended)
  .label = L2 — Concept (Recommended)
  .value = L2
brain-level-L3 = L3 — Pattern
  .label = L3 — Pattern
  .value = L3
brain-level-L4 = L4 — Paradigm
  .label = L4 — Paradigm
  .value = L4
brain-level-L5 = L5 — Meta-Paradigm
  .label = L5 — Meta-Paradigm
  .value = L5
brain-knowledge-type-method = Method
brain-knowledge-type-theory = Theory
brain-knowledge-type-fact = Fact
brain-knowledge-type-metric = Metric
brain-knowledge-type-problem = Problem
brain-knowledge-type-tool = Tool
brain-group-by-type = Knowledge Type
pref-brain-excluded-label = Excluded concepts
pref-brain-exclusions-desc = Exclude specific concepts (one per line). These concepts will not be auto-extracted.
pref-brain-extractL1 = Extract L1 Instance Details
pref-brain-extractL1-desc = Extract concrete hyperparameters, hardware configs, training details, and other L1-level instance parameters. Increases token consumption.
pref-brain-management = Knowledge Management
pref-brain-export = Export Knowledge
pref-brain-clear = Clear All Knowledge
pref-brain-clear-confirm = This will permanently delete all extracted concepts, relations, and processing logs. Are you sure?
pref-brain-clear-success = All brain knowledge has been cleared.
pref-brain-clear-failed = Failed to clear knowledge: { $error }
pref-brain-export-title = Export Brain Knowledge
pref-brain-export-failed = Failed to export knowledge: { $error }
pref-category-system-desc = Keyboard shortcuts, display columns, backup, data management, and advanced settings

# Search Provider API Keys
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
    .placeholder = Google Cloud API Key
pref-api-key-google-cx = Google Custom Search ID (cx)
pref-api-key-google-cx-placeholder =
    .placeholder = Search Engine ID
pref-api-key-serper = Serper.dev Key
pref-api-key-perplexity = Perplexity Key
pref-api-key-exa = Exa.ai Key
pref-api-key-exa-placeholder =
    .placeholder = https://exa.ai
pref-api-key-bing = Bing Search Key
pref-api-key-bing-placeholder =
    .placeholder = https://www.microsoft.com/en-us/bing/apis
pref-api-key-searxng = SearXNG Instance URL
pref-api-key-searxng-placeholder =
    .placeholder = https://searx.space
pref-api-key-core = CORE API Key (optional)
pref-api-key-semanticscholar = Semantic Scholar API Key (optional)
pref-api-key-openalex = OpenAlex Email (optional)
pref-api-key-dimensions = Dimensions API Key (optional)
pref-api-key-dimensions-placeholder =
    .placeholder = https://www.dimensions.ai
pref-api-key-pubmed = PubMed API Key (optional)
pref-api-key-github = GitHub Token (optional)

# Dynamic list placeholders
# Auth (OAuth providers)
pref-copilot-device-code = Authorization page opened in browser. Enter code: { $code } — click OK when done.
pref-codex-device-code = Authorization page opened in browser. Enter code: { $code } — click OK when done.
pref-oauth-loopback-wait = A sign-in page has opened in your browser. Complete the authorization there and Leadero will continue automatically. Click Cancel to abort.
pref-openrouter-paste-code = Authorization page opened in browser. Paste the authorization code shown on the page:
# ========== Model List Columns ==========
# ========== Advanced PDF Analysis ==========

# ========== OpenDataLoader PDF ==========
prefs-opendataloader-pdf-enable = Enable PDF parsing (OpenDataLoader)
prefs-opendataloader-pdf-timeout = Timeout (seconds)
prefs-opendataloader-pdf-table = Table Method
prefs-opendataloader-pdf-table-default = Default
prefs-opendataloader-pdf-table-cluster = Cluster (better detection)
prefs-opendataloader-pdf-desc =
    Choose the primary PDF parsing engine. OpenDataLoader runs locally via Java; MinerU is a remote API (cloud or self-hosted) with superior formula/table detection. Automatic fallback to the other engine on infrastructure errors.
# ========== PDF Backend Selection ==========
prefs-pdf-backend-desc =
    Select the primary PDF parsing engine. When the primary engine is unavailable (Java missing, network timeout, quota exceeded), Leadero can automatically fall back to the other engine.
prefs-pdf-backend-priority = Primary Engine
prefs-pdf-backend-opendataloader = OpenDataLoader (local Java, no network)
prefs-pdf-backend-mineru = MinerU (cloud API / local deployment)
prefs-pdf-backend-fallback = Auto-fallback to the other engine on errors
prefs-pdf-backend-fallback-desc = Only triggers on infrastructure errors (Java missing, network timeout, token invalid). Content errors (empty/scanned PDF) do not trigger fallback.
prefs-pdf-section-pdf-parser = PDF Parser Configuration
prefs-pdf-section-mineru = MinerU Configuration

# ========== MinerU PDF ==========
prefs-mineru-mode = Deployment Mode
prefs-mineru-mode-cloud = Cloud API (mineru.net)
prefs-mineru-mode-local = Local Deployment
prefs-mineru-api-token = API Token
prefs-mineru-api-token-placeholder = sk-...
prefs-mineru-server-url = Server URL
prefs-mineru-model = Model
prefs-mineru-model-vlm = VLM (high precision, slower)
prefs-mineru-model-pipeline = Pipeline (faster, lighter)
prefs-mineru-language = Document Language
prefs-mineru-test = Test Connection
prefs-mineru-testing = Testing…
prefs-mineru-test-ok = MinerU connected successfully
prefs-mineru-test-fail = MinerU connection failed
prefs-mineru-quota = Today: { $used } pages used (1000 pages/day at highest priority; exceeding lowers speed)
prefs-mineru-health-online = Online
prefs-mineru-health-offline = Unreachable
prefs-mineru-privacy-cloud = ℹ PDF files are uploaded to the MinerU cloud for processing.
prefs-mineru-privacy-local = ℹ PDF files are processed locally — data never leaves your machine.

# ========== Java Runtime (for OpenDataLoader) ==========
prefs-java-runtime-status-label = Java Runtime
prefs-java-runtime-checking = Checking…
prefs-java-runtime-ready = Java { $version } detected
prefs-java-runtime-not-found = Java not detected. Click "Download & Install" to auto-install (no admin rights needed), or install manually then "Recheck".
prefs-java-runtime-download = Download & Install
prefs-java-runtime-installing = Installing…
prefs-java-runtime-recheck = Recheck
prefs-java-runtime-installed-ok = Java installed. You can now use Translate & Split.
prefs-java-runtime-install-failed = Java install failed

# ========== Custom PDF Sources ==========
prefs-custom-pdf-title = Custom PDF Sources
prefs-custom-pdf-desc = Add custom PDF parsing sources via JSON configuration.
# ========== Code Execution ==========
pref-code-exec-title = Code Execution
pref-code-exec-desc = Allow the AI to execute JavaScript, Python, R, Node.js, Bash, and other code during conversations. Configure whitelists in security.codeExec.whitelist or confirm each execution manually.
pref-code-exec-enabled-label = Enable code execution
pref-code-exec-timeout = Execution Timeout (ms)
pref-code-exec-max-output = Max Output Length

# ========== Tool Approval ==========
pref-tool-approval-title = Tool Approval
pref-tool-approval-desc = Configure tool call confirmation behavior. When bypass is enabled, selected tools will execute without requiring user confirmation.
pref-tool-approval-bypass-label = Bypass Tool Approval
pref-tool-approval-bypass-warning = Warning: AI Agent will be able to delete items, clear sessions, modify notes, and execute all selected tools without asking for your confirmation.
pref-tool-approval-mode-all = Bypass All
pref-tool-approval-mode-whitelist = Custom Whitelist
pref-tool-approval-whitelist-desc = Select which tools should bypass confirmation when Bypass Mode is active.
pref-tool-approval-enable-confirm = Enabling Bypass Mode will allow AI to execute all selected tools without your confirmation, including destructive operations like deleting items, clearing sessions, and modifying data. Are you sure?

# ========== Agent Configuration ==========
pref-agent-desc = Configure agents: bind Soul personality, select available tools, set parameters. Switch between agents in the Chat window toolbar.
# ========== Misc Model Fields ==========
pref-model-maxoutput-label = Max Output Context
pref-model-maxoutput-placeholder = auto
# ========== MCP Checkbox Labels ==========
pref-mcp-client-enabled = Enable MCP Client


# ========== Features Column ==========
# ========== Agent Actions ==========
pref-agent-clone-name = Copy
pref-scihub-mirrors-placeholder =
    .placeholder = e.g. sci-hub.se,sci-hub.st,sci-hub.ru (leave empty for defaults)
pref-discovery-blacklist-domains-placeholder =
    .placeholder = e.g. mdpi.com,hindawi.com (one per line)
pref-discovery-blacklist-journals-placeholder =
    .placeholder = e.g. IEEE Access,Sensors (one per line)
pref-brain-excluded-placeholder =
    .placeholder = One concept per line

# ========== Temperature Hint ==========
# ========== Security Note ==========
# ========== API Key Placeholders ==========
pref-api-key-serper-placeholder =
    .placeholder = https://serper.dev (free 2500 requests/month)
pref-api-key-perplexity-placeholder =
    .placeholder = https://perplexity.ai (pay per token)
pref-api-key-core-placeholder =
    .placeholder = Free signup: https://core.ac.uk/services/api
pref-api-key-semanticscholar-placeholder =
    .placeholder = Increase rate limit: 100→1000/5min
pref-api-key-openalex-placeholder =
    .placeholder = Enter email to join polite pool
pref-api-key-pubmed-placeholder =
    .placeholder = Increase rate: 3→10 req/sec
pref-api-key-github-placeholder =
    .placeholder = Increase rate: 10→30 req/min

# ========== Publisher TDM APIs ==========
pref-api-keys-tdm = Publisher TDM APIs
pref-api-key-elsevier = Elsevier API Key (TDM)
pref-api-key-elsevier-placeholder =
    .placeholder = https://dev.elsevier.com (requires full-text access)
pref-api-key-wiley = Wiley TDM Client Token
pref-api-key-wiley-placeholder =
    .placeholder = https://onlinelibrary.wiley.com/tdm

# ========== Sub-agent Concurrency ==========
pref-agent-subagent-max-concurrent-label = Max Concurrent Sub-agents
pref-agent-subagent-max-concurrent-desc = Maximum number of sub-agents running in parallel (1-10). Also limits concurrent AI requests. Default: 3.

# ========== PDF Download ==========
pref-pdf-download-title = PDF Download
pref-pdf-download-batch-workers-label = Batch download concurrency
pref-institutional-webvpn-title = WebVPN
pref-institutional-webvpn-school-label = School
pref-institutional-webvpn-login = Login
pref-institutional-webvpn-logout = Logout
pref-institutional-carsi-title = CARSI
pref-institutional-carsi-idp-label = Institution
pref-institutional-carsi-login = Login
pref-institutional-carsi-logout = Logout
pref-institutional-ezproxy-title = EZproxy
pref-institutional-ezproxy-url-label = URL
pref-institutional-ezproxy-login = Login
pref-institutional-ezproxy-logout = Logout
pref-institutional-login-success = { $type } login successful
pref-institutional-login-failed = { $type } login failed: { $reason }
pref-institutional-login-timeout = { $type } login timed out
pref-institutional-login-cancelled = { $type } login cancelled
pref-institutional-logout-confirm = Clear { $type } session? Cached PDFs will be cleared.
pref-institutional-logout-success = { $type } logged out

# ========== Cron ==========
pref-cron-title = Cron Scheduler
pref-cron-desc = Enable scheduled background jobs. Poll interval controls how often the scheduler checks for due jobs.
pref-cron-enabled = Enable Cron Scheduler
pref-cron-poll-interval = Poll Interval (ms)

# ========== Hooks ==========
pref-hooks-title = Hooks
pref-hooks-desc = Configure event hooks. Each hook is a JSON object with event, action, and enabled fields.
pref-hooks-config = Hook Configuration
pref-hooks-placeholder = JSON array of hooks (event, action, enabled)

# ========== Security Additions ==========
pref-security-auto-approve-label = Auto-approve read-only operations
pref-security-remote-exec-label = Enable remote execution
pref-security-codeexec-whitelist-label = Code execution whitelist
pref-security-codeexec-whitelist-placeholder = JSON array of patterns, e.g. *.pdf

# === MCP Server (expose tools to external agents) ===
pref-mcp-server-title = MCP Server
pref-mcp-server-enabled = Expose Leadero tools to external AI agents (Claude Code, Codex…) via localhost HTTP
pref-mcp-server-port = Port
pref-mcp-server-token = Access token (Bearer)
pref-mcp-server-allow-write = Allow write tools over MCP (dangerous)
pref-mcp-server-allow-write-warning = Read-only by default. Write tools modify your library without approval dialogs; execute-code and reset-data are always blocked. Restart Zotero after changing these settings.
