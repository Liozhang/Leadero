import { config } from "../package.json";
import { getString, initLocale } from "./utils/locale";
import { showFeedback, PREFIX } from "./modules/prefs/prefUtils";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { registerNotifier, registerPrefs, unregisterNotifierObserver } from "./modules/basic";
import mcpClient from "./core/mcp/MCPClient";
import { MCPManager } from "./core/mcp/MCPManager";
import appStateManager from "./core/state/AppStateManager";
import itemMetricsTracker from "./core/metrics/ItemMetricsTracker";
import {
  registerStyleSheet,
  unregisterStyleSheet,
  registerToolbarButton,
  unregisterToolbarButton,
} from "./modules/ui";
import { registerMenus, unregisterMenus, registerToolsMenu, unregisterToolsMenu } from "./modules/menuManager";
import { registerCollectionMenu, unregisterCollectionMenu } from "./ui/MenuRegistration";
import { registerSidebar, unregisterSidebar } from "./modules/sidebar";
import { registerReaderSections, unregisterReaderSections } from "./modules/readerSections";
import { registerItemTreeColumns } from "./modules/itemTree";
import { registerAIInfoRows } from "./modules/infoRow";
import { registerCustomRow } from "./modules/itemTreeRow";
import noteTemplate from "./modules/noteTemplate";
import { registerReaderContextMenu } from "./modules/readerContextMenu";
import AICache from "./core/cache/AICache";
import EmbeddingStore from "./core/search/EmbeddingStore";
import pdfRecognizer from "./core/pdf/PDFRecognizer";
import readerStateManager from "./core/reader/ReaderState";
import attachmentConverter from "./core/attachments/AttachmentConverter";

import chatHistoryStore from "./core/memory/ChatHistoryStore";
import chatWindowManager from "./ui/chat/ChatWindowManager";
import shortcutManager, { registerDefaultShortcuts } from "./ui/shortcuts/ShortcutManager";

// Additional API managers (kept - used by other modules)
import progressWindowManager from "./core/progress/ProgressWindowManager";

// Newly implemented Zotero 8 API managers
import fileManager from "./core/files/FileManager";
import fulltextManager from "./core/fulltext/FulltextManager";
import citeManager from "./core/citation/CiteManager";

// Cron, Agent Router
import cronScheduler from "./core/cron/CronScheduler";
import agentRouter from "./core/routing/AgentRouter";

import AIProviderRegistry from "./core/ai/AIProviderRegistry";
import ConfigManager from "./utils/config/ConfigManager";
import AgentEngine from "./core/agent/AgentEngine";
import SoulManager from "./core/soul/SoulManager";
import ToolManager from "./core/tool/ToolManager";
import promptTemplateManager from "./core/prompt/PromptTemplateManager";
import TaskManager from "./core/task/TaskManager";
import MemoryManager from "./core/memory/MemoryManager";
import ReaderIntegration from "./ui/ReaderIntegration";
import RelationManager from "./core/relations/RelationManager";
import FulltextSearch from "./core/search/FulltextSearch";
import AutoAnalyzer from "./core/AutoAnalyzer";
import AutoActions from "./core/AutoActions";

// Multi-Agent System
import AgentSessionManager from "./core/agent/AgentSessionManager";
import { getPref, setPrefDynamic, getPrefDynamic } from "./utils/prefs";
import { registerCaptchaHandlers } from "./core/metadata/CaptchaRegistration";

import providerHealthChecker from "./core/search/ProviderHealthChecker";
import hookManager from "./core/hooks/HookManager";
import { handleShortcut } from "./shortcuts";

async function onStartup() {

  await Promise.allSettled([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();
  registerCaptchaHandlers();

  // Register all services with AppStateManager for health tracking
  const allServices = [
    "MemoryManager", "ChatHistoryStore", "SoulManager", "TaskManager",
    "AICache", "EmbeddingStore", "NoteTemplate",
    "ToolManager", "PromptTemplateManager", "HookManager", "AgentSessionManager",
    "ProviderHealthChecker", "MCPClient", "PipelineEngine",
    "AIEnhancements", "Zotero8BaseAPIs", "Zotero8APIManagers", "MathRenderer",
    "AgentRouter", "CronScheduler",
  ];
  for (const svc of allServices) {
    appStateManager.registerService(svc);
  }

  // AppState is initialized automatically on import
  const initialState = appStateManager.app.getState();

  // === Phase 1: Independent DB + store initialization (parallel) ===
  const phase1Names = [
    "MemoryManager", "ChatHistoryStore", "SoulManager", "TaskManager",
    "AICache", "EmbeddingStore", "NoteTemplate",
    "BrainSchema", "AcademicBrainStore", "TokenUsageStore",
    "DomainSchema", "DomainEntityStore", "ReadingTimeStore",
    "PendingRefStore", "JCRSchema", "JCRStore",
    "ItemMetricsSchema", "CASSSchema", "CASSStore",
    "WarningListSchema", "WarningListStore",
    "BeallsListSchema",
  ];
  const brainSchema = (await import("./core/brain/schema")).default;
  const academicBrainStore = (await import("./core/brain/AcademicBrainStore")).default;
  const tokenUsageStore = (await import("./core/ai/TokenUsageStore")).default;
  const domainSchema = (await import("./core/discovery/DomainSchema")).default;
  const domainEntityStore = (await import("./core/discovery/DomainEntityStore")).default;
  const readingTimeStore = (await import("./core/reading/ReadingTimeStore")).default;
  const pendingRefStore = (await import("./core/citation/PendingRefStore")).default;
  const jcrSchema = (await import("./core/data/JCRSchema")).default;
  const jcrStore = (await import("./core/data/JCRStore")).default;
  const itemMetricsSchema = (await import("./core/data/ItemMetricsSchema")).default;
  const cassSchema = (await import("./core/data/CASSSchema")).default;
  const cassStore = (await import("./core/data/CASSStore")).default;
  const warningListSchema = (await import("./core/data/WarningListSchema")).default;
  const warningListStore = (await import("./core/data/WarningListStore")).default;
  const beallsListSchema = (await import("./core/data/BeallsListSchema")).default;
  const phase1Results = await Promise.allSettled([
    MemoryManager.initialize(),
    chatHistoryStore.initialize(),
    SoulManager.initialize(),
    TaskManager.init(),
    AICache.initialize(),
    EmbeddingStore.initialize(),
    (async () => {
      const [{ default: PdfChunkStore }, { default: EmbeddingsManager }] = await Promise.all([
        import('./core/search/PdfChunkStore'),
        import('./core/ai/EmbeddingsManager'),
      ]);
      // initialize() no longer takes a dimension — it's inferred from the
      // first embedding (storeChunks) or DB rows (loadIndexFromDB).
      await PdfChunkStore.initialize();
      await PdfChunkStore.loadIndexFromDB(EmbeddingsManager.getModelInfo().name);
    })(),
    noteTemplate.initialize(),
    brainSchema.initialize(),
    academicBrainStore.initialize(),
    tokenUsageStore.initialize(),
    domainSchema.initialize(),
    domainEntityStore.initialize(),
    readingTimeStore.initialize(),
    pendingRefStore.initialize(),
    jcrSchema.initialize(),
    jcrStore.initialize(),
    itemMetricsSchema.initialize(),
    cassSchema.initialize(),
    cassStore.initialize(),
    warningListSchema.initialize(),
    warningListStore.initialize(),
    beallsListSchema.initialize(),
  ]);
  for (const [i, result] of phase1Results.entries()) {
    if (result.status === "rejected") {
      const svcName = phase1Names[i];
      Zotero.debug(`[Leadero] Phase 1 service ${svcName} failed: ${result.reason}`);
      appStateManager.setServiceStatus(svcName, "failed");
    }
  }

  // 1.0.0 Background: import journal quality data sequentially (fire-and-forget)
  // Serialized to avoid SQLite write lock contention between three large imports.
  // Data is externalized as JSON under addon/data/ (see scripts/export-data-json.cjs)
  // to keep it out of the main leadero.js bundle. Loaded lazily on first import.
  (async () => {
    const { loadDataFile } = await import("./core/data/DataLoader");

    // 1. JCR data
    try {
      const jcrStore = (await import("./core/data/JCRStore")).default;
      const jcr = await loadDataFile<{ year: number; data: (string | number | null)[][] }>("jcr-2024.json");
      const latestYear = await jcrStore.getLatestYear();
      if (latestYear !== jcr.year) {
        const count = await jcrStore.importData(jcr.data);
        Zotero.debug(`[Leadero] JCR data imported: ${count} records (year ${jcr.year})`);
      }
    } catch (e) { Zotero.debug("[Leadero] JCR data import failed: " + e); }

    // 2. CASS quartile data
    try {
      const cassStore = (await import("./core/data/CASSStore")).default;
      const cass = await loadDataFile<{ year: number; data: (string | number | null)[][] }>("cass-2025.json");
      const latestYear = await cassStore.getLatestYear();
      if (latestYear !== cass.year) {
        const count = await cassStore.importData(cass.data);
        Zotero.debug(`[Leadero] CASS data imported: ${count} records (year ${cass.year})`);
      }
    } catch (e) { Zotero.debug("[Leadero] CASS data import failed: " + e); }

    // 3. Warning list data
    try {
      const warningStore = (await import("./core/data/WarningListStore")).default;
      const warning = await loadDataFile<{ data: (string | number | null)[][] }>("warning.json");
      const count = await warningStore.getCount();
      if (count === 0) {
        const imported = await warningStore.importData(warning.data);
        Zotero.debug(`[Leadero] Warning data imported: ${imported} records`);
      }
    } catch (e) { Zotero.debug("[Leadero] Warning data import failed: " + e); }

    // 4. Beall's list data (predatory journals/publishers/misleading metrics)
    try {
      const beallsStore = (await import("./core/data/BeallsListStore")).default;
      const counts = await beallsStore.getCounts();
      if (counts.journals === 0 && counts.publishers === 0 && counts.metrics === 0) {
        const bealls = await loadDataFile<{
          standalone: (string | null)[][];
          publishers: (string | null)[][];
          hijacked: (string | null)[][];
          misleading: (string | null)[][];
        }>("bealls.json");
        const imported = await beallsStore.importData({
          standalone: bealls.standalone,
          publishers: bealls.publishers,
          hijacked: bealls.hijacked,
          misleading: bealls.misleading,
        });
        Zotero.debug(
          `[Leadero] Bealls data imported: ${imported.journals} journals, ${imported.publishers} publishers, ${imported.metrics} misleading metrics`,
        );
      }
    } catch (e) { Zotero.debug("[Leadero] Bealls data import failed: " + e); }
  })();

  // 1.0.1 Background: detect stale facts (fire-and-forget)
  (async () => {
    try {
      const { default: driftDetector } = await import("./core/memory/DriftDetector");
      const result = await driftDetector.detectDrift();
      if (result.markedStale > 0) {
        Zotero.debug(`[Leadero] DriftDetector: ${result.markedStale} facts marked stale`);
      }
    } catch (e) { Zotero.debug("[Leadero] DriftDetector startup failed: " + e); }
  })();

  // 1.1.1 Background: extract missing session summaries (fire-and-forget)
  (async () => {
    try {
      const { default: backgroundExtractor } = await import("./core/memory/SessionSummaryBackfiller");
      const count = await backgroundExtractor.extractMissingSummaries();
      if (count > 0) {
        Zotero.debug(`[Leadero] BackgroundExtractor: extracted ${count} missing summaries`);
      }
    } catch (e) { Zotero.debug("[Leadero] BackgroundExtractor startup failed: " + e); }
  })();

  // 1.1.2 Background: initialize Brain triggers (fire-and-forget)
  (async () => {
    try {
      const { default: brainTriggers } = await import("./core/brain/BrainTriggers");
      await brainTriggers.initialize();
    } catch (e) { Zotero.debug("[Leadero] BrainTriggers startup failed: " + e); }
  })();

  // 2. AI Providers are now dynamically managed via ConfigManager
  //    No static registration needed — getProviderForFeature() resolves on demand

  // Sync AppState with actual soul (SoulManager may have failed, guard it)
  try {
    const activeSoulId = SoulManager.getActiveSoulId();
    appStateManager.setCurrentSoul(activeSoulId);
  } catch (e) {
    Zotero.debug("[Leadero] Failed to sync active soul: " + e);
    appStateManager.setServiceStatus("SoulManager", "failed");
  }

  // 3.5.1 Initialize HookManager (subscribe to agent events)
  try { hookManager.initialize(); } catch (e) {
    Zotero.debug("[Leadero] HookManager init failed: " + e);
    appStateManager.setServiceStatus("HookManager", "failed");
  }

  // 3.6. Multi-Agent System (AgentSessionManager)
  try {
    await AgentSessionManager.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] AgentSessionManager init failed: " + e);
    appStateManager.setServiceStatus("AgentSessionManager", "failed");
  }

  // === Phase 2: Systems that depend on Phase 1 ===
  const phase2Names = ["ToolManager", "PromptTemplateManager"];
  const phase2Results = await Promise.allSettled([
    ToolManager.initialize(),
    promptTemplateManager.initialize(),
  ]);
  for (const [i, result] of phase2Results.entries()) {
    if (result.status === "rejected") {
      const svcName = phase2Names[i];
      Zotero.debug(`[Leadero] Phase 2 service ${svcName} failed: ${result.reason}`);
      appStateManager.setServiceStatus(svcName, "failed");
    }
  }

  // 4.0.1 Run provider health checks so API-based search tools become visible
  try { await providerHealthChecker.runAllTests(); } catch (e) {
    Zotero.debug("[Leadero] Provider health check failed: " + e);
    appStateManager.setServiceStatus("ProviderHealthChecker", "failed");
  }

  // 4.1 MCP Client — connect to external MCP servers (optional)
  let mcpManager: MCPManager | null = null;
  if (getPrefDynamic("mcp.client.enabled")) {
    try {
      await mcpClient.initialize();
      mcpManager = new MCPManager(mcpClient);
    } catch (e) {
      Zotero.debug("[Leadero] MCP client init failed: " + e);
      appStateManager.setServiceStatus("MCPClient", "failed");
    }
  }

  // 4.2 Research system (PipelineEngine)
  try {
    const PipelineEngineModule = await import("./core/pipeline/PipelineEngine");
    await PipelineEngineModule.default.getInstance().initialize();
  } catch (e) {
    Zotero.debug("[Leadero] Research system init failed: " + e);
    appStateManager.setServiceStatus("PipelineEngine", "failed");
  }

  // 6.5 Initialize AI enhancements
  try {
    RelationManager; // Initialize relation manager
    FulltextSearch; // Initialize fulltext search
    AutoAnalyzer.updateConfig({
      analyzeOnNew: getPref("autoAnalyze.new") || false,
      analyzeOnTagChange: getPref("autoAnalyze.tagChange") || false,
      analyzeOnAnnotation: getPref("autoAnalyze.annotation") || false,
      delay: getPref("autoAnalyze.delay") ?? 2000,
      autoScan: getPref("autoScan.enabled") as boolean,
      autoScanCreateNote: getPref("autoScan.createNote") as boolean,
      autoMinerU: getPref("pdfParser.mineru.autoWatch") as boolean,
    });

    AutoActions.updateConfig({
      retractionCheckOnNew: getPref("autoActions.retractionCheck") as boolean,
      annotationTagSync: getPref("autoActions.annotationTagSync") as boolean,
      duplicateCheckOnNew: getPref("autoActions.duplicateCheck") as boolean,
      citationResolveOnNew: getPref("autoActions.citationResolve") as boolean,
      delay: getPref("autoActions.delay") as number ?? 3000,
      retractionTagName: getPref("autoActions.retractionTagName") as string ?? "retracted",
    });
  } catch (e) {
    Zotero.debug("[Leadero] AI enhancements config failed: " + e);
    appStateManager.setServiceStatus("AIEnhancements", "failed");
  }

  // 6.6 Initialize additional Zotero 8 APIs
  try {
    pdfRecognizer; // Initialize PDF recognizer
    readerStateManager; // Initialize reader state manager
    attachmentConverter; // Initialize attachment converter
  } catch (e) {
    Zotero.debug("[Leadero] Zotero 8 base APIs init failed: " + e);
    appStateManager.setServiceStatus("Zotero8BaseAPIs", "failed");
  }

  // 6.8 Initialize newly implemented API managers
  try {
    fileManager;

    // Full-text indexing and search
    if (fulltextManager.initialize) {
      await fulltextManager.initialize();
    }

    // Citation and bibliography generation
    citeManager;

  } catch (e) {
    Zotero.debug("[Leadero] Zotero 8 API managers init failed: " + e);
    appStateManager.setServiceStatus("Zotero8APIManagers", "failed");
  }

  // 6.9 Initialize P0 utilities (Clipboard + MathRenderer + DiagramRenderer)
  // These are lazy-loaded on first use, but we pre-load to catch errors early
  // ClipboardManager: loaded on demand in ChatWindow/ReaderIntegration
  // MathRenderer: loaded on demand in ChatWindow
  try {
    const { MathRenderer } = await import("./core/utils/MathRenderer");
    const renderer = MathRenderer.getInstance();
    await renderer.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] MathRenderer init failed: " + e);
    appStateManager.setServiceStatus("MathRenderer", "failed");
  }

  // DiagramRenderer: loaded on demand in ChatWindow (needs iframe HTML document)

  // 6.10 Initialize Agent Router (after SoulManager)
  try {
    await agentRouter.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] Agent Router init failed: " + e);
    appStateManager.setServiceStatus("AgentRouter", "failed");
  }

  // 6.11 Initialize Cron Scheduler (after Agent Router)
  if (getPref("cron.enabled")) {
    try {
      await cronScheduler.initialize();
      cronScheduler.start();
    } catch (e) {
      Zotero.debug("[Leadero] Cron Scheduler init failed: " + e);
      appStateManager.setServiceStatus("CronScheduler", "failed");
    }
  }

  registerPrefs();
  registerNotifier();
  // registerMenus() moved to onMainWindowLoad (needs window for XUL DOM)
  registerItemTreeColumns();
  registerAIInfoRows();
  registerCustomRow();

  // Initialize item metrics tracker (auto-fetch JCR data for new items)
  // Tracker always runs for background scoring; column visibility is controlled by pref
  try {
    await itemMetricsTracker.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] ItemMetricsTracker init failed: " + e);
  }

  // Initialize reading time tracker (registers Notifier observer + attaches to existing windows)
  try {
    const readingTimeTracker = (await import("./core/reading/ReadingTimeTracker")).default;
    readingTimeTracker.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeTracker global init failed: " + e);
  }

  await Promise.allSettled(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  // Only mark initialized if critical systems (DB, sessions, souls) succeeded
  if (!appStateManager.isCriticalReady()) {
    const failed = appStateManager.getFailedServices();
    Zotero.debug(`[Leadero] Startup completed with critical init failures: ${failed.join(", ")} — initialized = false`);
    // Show error notification to the user via progressWindow
    try {
      const pwId = progressWindowManager.create({ title: "Leadero" });
      progressWindowManager.addLines(pwId, [
        { type: "error", text: `Critical services failed: ${failed.join(", ")}` },
        { type: "default", text: "Plugin functionality may be limited. Please restart Zotero." },
      ]);
    } catch (_) { /* progressWindow may not be available during early startup */ }
  } else {
    _globalThis.addon.data.initialized = true;
    // Report non-critical degraded services (if any)
    const failedNonCritical = appStateManager.getFailedServices();
    if (failedNonCritical.length > 0) {
      Zotero.debug(`[Leadero] Non-critical services failed: ${failedNonCritical.join(", ")}`);
    }
  }

  // Expose singletons via addon.api for cross-module access (avoid circular imports)
  (_globalThis as any).addon.api.configManager = ConfigManager;
  (_globalThis as any).addon.api.aiProviderRegistry = AIProviderRegistry;
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  win.MozXULElement.insertFTLIfNeeded(
    `${_globalThis.addon.data.config.addonRef}-mainWindow.ftl`,
  );

  registerStyleSheet(win);
  registerToolbarButton(win);
  registerSidebar(win);
  registerReaderSections(win);
  registerMenus(win);
  registerToolsMenu(win);
  ReaderIntegration.registerAll();
  await registerReaderContextMenu();

  registerCollectionMenu(win);

  // NOTE: CSS is loaded per-window via registerStyleSheet(win) above.
  // Removed global AUTHOR_SHEET registration to prevent CSS leaking into
  // other plugins' documents and Zotero's native UI.

  // Pre-load React bundle in main window (shared by chat windows)
  preloadReactBundle(win);

  await chatWindowManager.initialize();
  shortcutManager.initialize();
  registerDefaultShortcuts();

  // Initialize reading time tracker for this window
  try {
    const readingTimeTracker = (await import("./core/reading/ReadingTimeTracker")).default;
    readingTimeTracker.initializeWindow(win);
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeTracker window init failed: " + e);
  }
}

async function onMainWindowUnload(win: Window): Promise<void> {
  try {
    const readingTimeTracker = (await import("./core/reading/ReadingTimeTracker")).default;
    readingTimeTracker.destroyWindow(win);
  } catch (e) { Zotero.debug("[Leadero] ReadingTimeTracker window cleanup error: " + e); }
  unregisterSidebar(win);
  unregisterReaderSections();
  unregisterToolbarButton(win);
  unregisterStyleSheet(win);
  unregisterToolsMenu(win);
  unregisterMenus(win);
  unregisterCollectionMenu(win);
  ReaderIntegration.unregisterAll();
  _globalThis.addon.data.dialog?.window?.close();
}

async function onShutdown(): Promise<void> {
  // Save chat window states and close all windows
  chatWindowManager.saveWindowState();
  chatWindowManager.closeAll();
  shortcutManager.destroy();

  // Disconnect MCP servers
  try { await mcpClient.disconnectAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Flush token usage buffer to database
  try {
    const tokenUsageStore = (await import("./core/ai/TokenUsageStore")).default;
    await tokenUsageStore.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] TokenUsageStore shutdown error: " + e);
  }

  // Flush reading time buffer and destroy tracker
  try {
    const readingTimeStore = (await import("./core/reading/ReadingTimeStore")).default;
    await readingTimeStore.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeStore shutdown error: " + e);
  }
  try {
    const readingTimeTracker = (await import("./core/reading/ReadingTimeTracker")).default;
    readingTimeTracker.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeTracker shutdown error: " + e);
  }

  // Destroy P0 utility singletons (if initialized)
  try {
    const backupManager = (await import("./core/sync/WebDAVBackupManager")).default;
    if (backupManager && typeof backupManager.destroy === "function") {
      backupManager.destroy();
    }
  } catch (e) {
    Zotero.debug("[Leadero] BackupManager shutdown error: " + e);
  }

  try {
    const { ClipboardManager } = await import("./core/utils/ClipboardManager");
    const cm = ClipboardManager.getInstance();
    if (cm && typeof cm.destroy === "function") {
      cm.destroy();
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    const { MathRenderer } = await import("./core/utils/MathRenderer");
    const mr = MathRenderer.getInstance();
    if (mr && typeof mr.destroy === "function") {
      mr.destroy();
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    const { default: DiscoveryCronManager } = await import("./core/discovery/DiscoveryCronManager");
    DiscoveryCronManager.destroy();
  } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { cronScheduler.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { hookManager.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { AgentSessionManager.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { agentRouter.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  readerStateManager.cleanup();
  progressWindowManager.closeAll();

  try { AICache.stopPeriodicSave?.(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Destroy item metrics tracker
  try { itemMetricsTracker.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Cancel pending auto-analyses
  try { AutoAnalyzer.cancelAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }
  try { AutoActions.cancelAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Remove Plugins observer to prevent zombie callback
  try { unregisterNotifierObserver(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Destroy BrainTriggers (unregister notifier observer + cancel timers)
  try {
    const { default: brainTriggers } = await import("./core/brain/BrainTriggers");
    brainTriggers.destroy();
  } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try {
    for (const win of Zotero.getMainWindows()) {
      unregisterMenus(win);
    }
  } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { ReaderIntegration.unregisterAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Remove stylesheets from all windows
  try {
    for (const win of Zotero.getMainWindows()) {
      unregisterStyleSheet(win);
    }
  } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  _globalThis.addon.data.dialog?.window?.close();
  _globalThis.addon.data.alive = false;
  // @ts-expect-error - Plugin instance is not typed
  delete Zotero[_globalThis.addon.data.config.addonInstance];
}

async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: any },
) {
}

// ==================== Preferences Event Handler ====================

/**
 * Handle events from preferences window
 */
async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  const { window: prefWindow } = data;

  switch (type) {
    case "load":
      // Preferences window loaded - initialize all button events and UI
      if (prefWindow) {
        registerPrefsScripts(prefWindow);
        // Initialize backup UI
        (async () => {
          try {
            const { initBackupUI } = await import("./modules/prefs/prefBackup");
            initBackupUI(prefWindow.document);
          } catch (e) {
            Zotero.debug(`[Leadero] Backup UI init failed: ${e}`);
          }
        })();
      }
      break;

    case "clearChatHistory":
      try {
        await chatHistoryStore.clearAllHistory();
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-chat-clear-history-success"));
      } catch (e) {
        Zotero.debug(`[Leadero] clearChatHistory failed: ${e}`);
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-chat-clear-history-failed", { args: { error: String(e) } }));
      }
      break;

    case "exportChatHistory":
      try {
        const { saveFile } = await import("./utils/filePicker");
        const exported = await chatHistoryStore.exportAllSessions("", "json");
        const filePath = await saveFile({
          title: getString("pref-chat-export-history"),
          defaultName: `leadero-chat-export-${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          const output = Zotero.File.pathToFile(filePath as string);
          await Zotero.File.putContentsAsync(output, exported);
        }
      } catch (e) {
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-chat-export-failed", { args: { error: String(e) } }));
      }
      break;

    case "testConnection":
      // Connection test is handled by preferences scripts
      break;

    case "clearCache": {
      try {
        const AICache = (await import("./core/cache/AICache")).default;
        AICache.clear();
        showFeedback(prefWindow!.document, `${PREFIX}-feedback-clear-cache`, getString("pref-clear-cache-success"), false);
      } catch (e) {
        Zotero.debug(`[Leadero] clearCache failed: ${e}`);
        showFeedback(prefWindow!.document, `${PREFIX}-feedback-clear-cache`, getString("pref-clear-cache-failed", { args: { error: String(e) } }), true);
      }
      break;
    }

    case "openBrainDashboard": {
      try {
        const { default: brainWindowManager } = await import("./ui/brain/BrainWindowManager");
        await brainWindowManager.openBrain();
      } catch (e) {
        Zotero.debug(`[Leadero] openBrainDashboard failed: ${e}`);
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-brain-dashboard-failed", { args: { error: String(e) } }));
      }
      break;
    }

    case "openTokenUsage": {
      const { default: usageWindowManager } = await import("./ui/usage/UsageWindowManager");
      await usageWindowManager.openUsage();
      break;
    }

    case "brainExportKnowledge": {
      try {
        const { default: brainStore } = await import("./core/brain/AcademicBrainStore");
        const { saveFile } = await import("./utils/filePicker");
        const exported = await brainStore.exportKnowledge(undefined, 'json');
        const filePath = await saveFile({
          title: getString("pref-brain-export-title"),
          defaultName: `leadero-brain-export-${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          const output = Zotero.File.pathToFile(filePath as string);
          await Zotero.File.putContentsAsync(output, JSON.stringify(exported, null, 2));
        }
      } catch (e) {
        Zotero.debug(`[Leadero] brainExportKnowledge failed: ${e}`);
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-brain-export-failed", { args: { error: String(e) } }));
      }
      break;
    }

    case "brainClearKnowledge": {
      try {
        const confirmed = Services.prompt.confirm(
          null as unknown as mozIDOMWindowProxy,
          "Leadero",
          getString("pref-brain-clear-confirm"),
        );
        if (!confirmed) break;

        const { default: brainStore } = await import("./core/brain/AcademicBrainStore");
        await brainStore.clearAll();
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-brain-clear-success"));
      } catch (e) {
        Zotero.debug(`[Leadero] brainClearKnowledge failed: ${e}`);
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-brain-clear-failed", { args: { error: String(e) } }));
      }
      break;
    }

    case "resetAllData": {
      try {
        // First confirmation: explain consequences
        const confirmed = Services.prompt.confirm(
          null as unknown as mozIDOMWindowProxy,
          "Leadero",
          getString("pref-reset-all-confirm"),
        );
        if (!confirmed) break;

        // Second confirmation: require typing RESET
        const input = { value: "" };
        const ok = Services.prompt.prompt(
          null as unknown as mozIDOMWindowProxy,
          "Leadero",
          getString("pref-reset-all-prompt"),
          input,
          "",
          { value: false },
        );
        if (!ok || input.value.trim() !== "RESET") break;

        // Drop all leadero_* tables (forward-compatible: query sqlite_master)
        // LIKE pattern must use bindings (Zotero DB layer requirement)
        const tables = (await Zotero.DB.columnQueryAsync(
          "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE ?",
          ["leadero_%"],
        )) as string[] | null;
        if (tables) {
          for (const table of tables) {
            const trimmed = String(table).trim();
            if (!trimmed) continue;
            await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS "${trimmed}"`);
          }
        }

        // Delete all plugin preferences in one shot
        Services.prefs.deleteBranch(`${config.prefsPrefix}.`);

        showFeedback(prefWindow!.document, `${PREFIX}-feedback-reset-all`, getString("pref-reset-all-success"), false);
      } catch (e) {
        Zotero.debug(`[Leadero] resetAllData failed: ${e}`);
        showFeedback(prefWindow!.document, `${PREFIX}-feedback-reset-all`, getString("pref-reset-all-failed", { args: { error: String(e) } }), true);
      }
      break;
    }

    case "backupNow": {
      const feedbackEl = prefWindow?.document.getElementById(
        "leadero-backup-status",
      ) as HTMLElement | null;
      try {
        const { default: backupManager, formatBytes } = await import("./core/sync/WebDAVBackupManager");
        const { getSelectedGroups } = await import("./modules/prefs/prefBackup");
        const groups = getSelectedGroups(prefWindow!.document);

        await backupManager.backup({
          groups,
          progressCallback: (phase, detail) => {
            if (feedbackEl) {
              feedbackEl.textContent = detail;
              feedbackEl.className = "connection-message";
            }
          },
        });

        const status = backupManager.getLastStatus();
        const successMsg = getString("pref-webdav-backup-success", {
          args: { size: formatBytes(status.lastMainSize ?? 0) },
        });
        if (feedbackEl) {
          feedbackEl.textContent = successMsg;
          feedbackEl.className = "connection-message success";
        }
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", successMsg);
        const { updateBackupStatusDisplay } = await import("./modules/prefs/prefBackup");
        await updateBackupStatusDisplay(prefWindow!.document);
      } catch (e) {
        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-failed", {
            args: { error: String(e) },
          });
          feedbackEl.className = "connection-message error";
        } else {
          Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", String(e));
        }
      }
      break;
    }

    case "backupRestore": {
      const feedbackEl = prefWindow?.document.getElementById(
        "leadero-backup-status",
      ) as HTMLElement | null;
      try {
        const { default: backupManager } = await import("./core/sync/WebDAVBackupManager");
        const { getSelectedGroups } = await import("./modules/prefs/prefBackup");

        if (!backupManager.isConfigured() && !(await backupManager.init())) {
          if (feedbackEl) {
            feedbackEl.textContent = getString("pref-webdav-backup-not-configured");
            feedbackEl.className = "connection-message error";
          }
          break;
        }

        const manifest = await backupManager.getManifest();
        if (!manifest) {
          if (feedbackEl) {
            feedbackEl.textContent = getString("pref-webdav-backup-no-remote");
            feedbackEl.className = "connection-message error";
          }
          break;
        }

        const confirmed = Services.prompt.confirm(
          null as unknown as mozIDOMWindowProxy,
          "Leadero",
          getString("pref-webdav-backup-restore-confirm"),
        );
        if (!confirmed) break;

        const groups = getSelectedGroups(prefWindow!.document);

        await backupManager.restore({
          groups,
          progressCallback: (phase, detail) => {
            if (feedbackEl) {
              feedbackEl.textContent = detail;
              feedbackEl.className = "connection-message";
            }
          },
        });

        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-restore-success", {
            args: { count: String(groups.length) },
          });
          feedbackEl.className = "connection-message success";
        }
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-webdav-backup-restore-success", { args: { count: String(groups.length) } }));
      } catch (e) {
        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-restore-failed", {
            args: { error: String(e) },
          });
          feedbackEl.className = "connection-message error";
        } else {
          Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", String(e));
        }
      }
      break;
    }

    case "backupDelete": {
      try {
        const confirmed = Services.prompt.confirm(
          null as unknown as mozIDOMWindowProxy,
          "Leadero",
          getString("pref-webdav-backup-delete-confirm"),
        );
        if (!confirmed) break;

        const { default: backupManager } = await import("./core/sync/WebDAVBackupManager");
        await backupManager.deleteRemoteBackup();

        const feedbackEl = prefWindow?.document.getElementById(
          "leadero-backup-status",
        ) as HTMLElement | null;
        if (feedbackEl) {
          feedbackEl.textContent = getString("pref-webdav-backup-never");
          feedbackEl.className = "connection-message";
        }
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", getString("pref-webdav-backup-delete-success"));
        const { updateBackupStatusDisplay } = await import("./modules/prefs/prefBackup");
        await updateBackupStatusDisplay(prefWindow!.document);
      } catch (e) {
        Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", String(e));
      }
      break;
    }

    default:
      // Unknown preference event - ignore
  }
}

// ==================== Shortcuts Handler ====================
// Shortcut handlers are now in src/shortcuts/ modules

/**
 * Handle keyboard shortcuts and toolbar button actions
 */
async function onShortcuts(type: string) {
  await handleShortcut(type);
}

// ==================== Data Export/Import Helpers ====================

// ==================== Global CSS & React Bundle Loading ====================

/** Pre-load React bundle in the main window (shared by all chat windows) */
function preloadReactBundle(win: Window): void {
  if ((win as any).LeaderoReact) return; // already loaded
  const script = win.document.createElement('script');
  script.type = 'text/javascript';
  script.src = 'chrome://leadero/content/reactBundle.js';

  script.onload = () => {
    // React bundle loaded — mount sidebars if containers exist
    const LeaderoReact = (win as any).LeaderoReact;
    if (!LeaderoReact || typeof LeaderoReact.renderChatSidebar !== 'function') return;

    const libraryRoot = win.document.getElementById('leadero-react-root');
    if (libraryRoot) {
      LeaderoReact.renderChatSidebar(libraryRoot, 'library');
    }

    const readerRoot = win.document.getElementById('leadero-react-root-reader');
    if (readerRoot) {
      LeaderoReact.renderChatSidebar(readerRoot, 'reader');
    }
  };

  win.document.documentElement!.appendChild(script);
}

// Export hooks object for addon
export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
  prefsScripts: registerPrefsScripts,
};
