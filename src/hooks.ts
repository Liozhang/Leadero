import { config } from "../package.json";
import { getString, initLocale } from "./utils/locale";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { registerNotifier, registerPrefs } from "./modules/basic";
import { registerShortcuts } from "./modules/keys";
import mcpClient from "./core/mcp/MCPClient";
import { MCPManager } from "./core/mcp/MCPManager";
import appStateManager from "./core/state/AppStateManager";
import {
  registerStyleSheet,
  unregisterStyleSheet,
  registerItemPaneSection,
  registerNoteEditSection,
  registerToolbarButton,
  unregisterToolbarButton,
} from "./modules/ui";
import { registerMenus, unregisterMenus, registerToolsMenu, unregisterToolsMenu } from "./modules/menuManager";
import { registerCollectionMenu, unregisterCollectionMenu } from "./ui/MenuRegistration";
import { registerSidebar, unregisterSidebar } from "./modules/sidebar";
import { registerItemTreeColumns } from "./modules/itemTree";
import { registerAIInfoRows } from "./modules/infoRow";
import { registerCustomRow } from "./modules/itemTreeRow";
import noteTemplate from "./modules/noteTemplate";
import { registerReaderContextMenu } from "./modules/readerContextMenu";
import AICache from "./core/cache/AICache";
import EmbeddingStore from "./core/search/EmbeddingStore";
import syncMonitor from "./core/sync/SyncMonitor";
import pdfRecognizer from "./core/pdf/PDFRecognizer";
import readerStateManager from "./core/reader/ReaderState";
import attachmentConverter from "./core/attachments/AttachmentConverter";

import chatHistoryStore from "./core/memory/ChatHistoryStore";
import chatWindowManager from "./ui/chat/ChatWindowManager";
import shortcutManager, { registerDefaultShortcuts } from "./ui/shortcuts/ShortcutManager";

import SemanticSearchPanel from "./ui/semantic/SemanticSearchPanel";

// Additional API managers (kept - used by other modules)
import progressWindowManager from "./core/progress/ProgressWindowManager";

// Newly implemented Zotero 8 API managers
import fileManager from "./core/files/FileManager";
import fulltextManager from "./core/fulltext/FulltextManager";
import translateManager from "./core/translate/TranslateManager";
import citeManager from "./core/cite/CiteManager";
import syncManager from "./core/sync/SyncManager";

// Cron, Agent Router, SkillHub
import cronScheduler from "./core/cron/CronScheduler";
import agentRouter from "./core/routing/AgentRouter";
import skillHub from "./core/skillhub/SkillHub";

import AIProviderRegistry from "./core/ai/AIProviderRegistry";
import ConfigManager from "./utils/config/ConfigManager";
import AgentEngine from "./core/agent/AgentEngine";
import SoulManager from "./core/soul/SoulManager";
import SkillManager from "./core/skill/SkillManager";
import promptTemplateManager from "./core/prompt/PromptTemplateManager";
import TaskManager from "./core/task/TaskManager";
import MemoryManager from "./core/memory/MemoryManager";
import ChannelManager from "./core/channel/ChannelManager";
import ReaderIntegration from "./ui/ReaderIntegration";
import RelationManager from "./core/relations/RelationManager";
import FulltextSearch from "./core/search/FulltextSearch";
import AutoAnalyzer from "./core/AutoAnalyzer";
import AutoActions from "./core/AutoActions";

// Multi-Agent System
import AgentSessionManager from "./core/agent/AgentSessionManager";
import { getPref, setPrefDynamic, getPrefDynamic } from "./utils/prefs";

import ClaudeCodeAdapter from "./core/claude/ClaudeCodeAdapter";
import providerHealthChecker from "./core/search/ProviderHealthChecker";
import hookManager from "./core/hooks/HookManager";
import { registerContextPane } from "./modules/contextPane";
import { handleShortcut } from "./shortcuts";

async function onStartup() {

  await Promise.allSettled([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();

  // Register all services with AppStateManager for health tracking
  const allServices = [
    "MemoryManager", "ChatHistoryStore", "SoulManager", "TaskManager",
    "AICache", "EmbeddingStore", "NoteTemplate", "SyncMonitor", "ChannelManager",
    "SkillManager", "PromptTemplateManager", "HookManager", "AgentSessionManager",
    "ProviderHealthChecker", "MCPClient", "ResearchOrchestrator", "DictionaryManager",
    "AIEnhancements", "Zotero8BaseAPIs", "Zotero8APIManagers", "MathRenderer",
    "AgentRouter", "CronScheduler", "SkillHub", "ClaudeCodeAdapter",
  ];
  for (const svc of allServices) {
    appStateManager.registerService(svc);
  }

  // AppState is initialized automatically on import
  const initialState = appStateManager.app.getState();

  // === Phase 1: Independent DB + store initialization (parallel) ===
  const phase1Names = [
    "MemoryManager", "ChatHistoryStore", "SoulManager", "TaskManager",
    "AICache", "EmbeddingStore", "NoteTemplate", "SyncMonitor", "ChannelManager",
    "BrainSchema", "AcademicBrainStore", "TokenUsageStore",
  ];
  const brainSchema = (await import("./core/brain/schema")).default;
  const academicBrainStore = (await import("./core/brain/AcademicBrainStore")).default;
  const tokenUsageStore = (await import("./core/ai/TokenUsageStore")).default;
  const phase1Results = await Promise.allSettled([
    MemoryManager.initialize(),
    chatHistoryStore.initialize(),
    SoulManager.initialize(),
    TaskManager.init(),
    AICache.initialize(),
    EmbeddingStore.initialize(),
    noteTemplate.initialize(),
    syncMonitor.initialize(),
    ChannelManager.initialize(),
    brainSchema.initialize(),
    academicBrainStore.initialize(),
    tokenUsageStore.initialize(),
  ]);
  for (const [i, result] of phase1Results.entries()) {
    if (result.status === "rejected") {
      const svcName = phase1Names[i];
      Zotero.debug(`[Leadero] Phase 1 service ${svcName} failed: ${result.reason}`);
      appStateManager.setServiceStatus(svcName, "failed");
    }
  }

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
      const { default: backgroundExtractor } = await import("./core/memory/BackgroundExtractor");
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
  const phase2Names = ["SkillManager", "PromptTemplateManager"];
  const phase2Results = await Promise.allSettled([
    SkillManager.initialize(),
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

  // 4.2 Research system (AutoDeepResearch)
  try {
    const ResearchOrchestratorModule = await import("./core/research/ResearchOrchestrator");
    await ResearchOrchestratorModule.default.getInstance().initialize();

    // 4.3 Dictionary manager for segmentation
    const DictionaryManagerModule = await import("./core/research/DictionaryManager");
    await DictionaryManagerModule.default.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] Research system init failed: " + e);
    appStateManager.setServiceStatus("ResearchOrchestrator", "failed");
    appStateManager.setServiceStatus("DictionaryManager", "failed");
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
      delay: getPref("autoActions.delay") as number ?? 3000,
      retractionTagName: getPref("autoActions.retractionTagName") as string ?? "retracted",
    });
  } catch (e) {
    Zotero.debug("[Leadero] AI enhancements config failed: " + e);
    appStateManager.setServiceStatus("AIEnhancements", "failed");
  }

  // 6.6 Initialize additional Zotero 8 APIs
  try {
    await syncMonitor.initialize(); // Sync data monitor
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

    // Translator framework and URL recognition
    if (translateManager.initialize) {
      await translateManager.initialize();
    }

    // Citation and bibliography generation
    // CiteManager doesn't have initialize method, just reference it
    citeManager;

    if (syncManager.initialize) {
      await syncManager.initialize();
    }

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

  // 6.12 Initialize SkillHub
  try {
    await skillHub.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] SkillHub init failed: " + e);
    appStateManager.setServiceStatus("SkillHub", "failed");
  }

  // 6.13 Initialize Claude Code integration (if enabled)
  if (getPref("claudeCode.enabled")) {
    try {
      const isAvailable = await ClaudeCodeAdapter.isAvailable();
      if (isAvailable) {
        if (getPref("claudeCode.importConfig")) {
          await ClaudeCodeAdapter.importConfig();

          // Re-configure active provider after importing keys
          const activeId = AIProviderRegistry.getActiveId();
          if (activeId) {
            AIProviderRegistry.setActive(activeId);
          }
        }

        if (getPref("claudeCode.importSkills")) {
          const skillsCount = await ClaudeCodeAdapter.importSkills();
        }

        if (getPref("claudeCode.importSoul")) {
          await ClaudeCodeAdapter.importSoul();
        }

      } else {
      }
    } catch (e) {
      Zotero.debug("[Leadero] Claude Code integration init failed: " + e);
      appStateManager.setServiceStatus("ClaudeCodeAdapter", "failed");
    }
  }

  registerPrefs();
  registerNotifier();
  // registerMenus() moved to onMainWindowLoad (needs window for XUL DOM)
  registerShortcuts();
  // registerReaderItemPaneSection() — disabled: reader sidebar section removed
  registerItemTreeColumns();
  // registerContextPane() — disabled: placeholder sections removed
  registerAIInfoRows();
  registerCustomRow();

  await ChannelManager.startAllEnabled();

  await Promise.all(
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

  // Initialize Enhanced UI components
  SemanticSearchPanel.initialize(win);
}

async function onMainWindowUnload(win: Window): Promise<void> {
  SemanticSearchPanel.destroy();
  unregisterSidebar(win);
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

  // Destroy P0 utility singletons (if initialized)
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

  try { cronScheduler.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { AgentSessionManager.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { agentRouter.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { skillHub.destroy(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { await ChannelManager.stopAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  try { await syncMonitor.shutdown(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }
  try { await syncManager.shutdown?.(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }
  readerStateManager.cleanup();
  progressWindowManager.closeAll();

  try { AICache.stopPeriodicSave?.(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

  // Cancel pending auto-analyses
  try { AutoAnalyzer.cancelAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }
  try { AutoActions.cancelAll(); } catch (e) { Zotero.debug("[Leadero] Shutdown cleanup error: " + e); }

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
      }
      break;

    case "clearChatHistory":
      try {
        await chatHistoryStore.clearAllHistory();
      } catch (e) {
        // Ignore clear history errors
      }
      break;

    case "exportChatHistory":
      try {
        const { saveFile } = await import("./utils/filePicker");
        const exported = await chatHistoryStore.exportAllSessions("", "json");
        const filePath = await saveFile({
          title: "Export Chat History",
          defaultName: `leadero-chat-export-${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          const output = Zotero.File.pathToFile(filePath as string);
          await Zotero.File.putContentsAsync(output, exported);
        }
      } catch (e) {
        // Ignore export errors
      }
      break;

    case "testConnection":
      // Connection test is handled by preferences scripts
      break;

    case "clearCache":
      try {
        const AICache = (await import("./core/cache/AICache")).default;
        await AICache.clear();
      } catch (e) {
        // Ignore cache clear errors
      }
      break;

    case "openBrainDashboard": {
      const { default: brainWindowManager } = await import("./ui/brain/BrainWindowManager");
      await brainWindowManager.openBrain();
      break;
    }

    case "openTokenUsage": {
      const { default: usageWindowManager } = await import("./ui/usage/UsageWindowManager");
      await usageWindowManager.openUsage();
      break;
    }

    case "brainExportKnowledge": {
      const { default: brainStore } = await import("./core/brain/AcademicBrainStore");
      const { saveFile } = await import("./utils/filePicker");
      const exported = await brainStore.exportKnowledge(undefined, 'json');
      const filePath = await saveFile({
        title: "Export Brain Knowledge",
        defaultName: `leadero-brain-export-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (filePath) {
        const output = Zotero.File.pathToFile(filePath as string);
        await Zotero.File.putContentsAsync(output, JSON.stringify(exported, null, 2));
      }
      break;
    }

    case "brainClearKnowledge": {
      const ps = (Zotero as any).getActiveZoteroPane()?.document?.defaultView
        || (Zotero as any).getMainWindow();
      const confirmed = ps?.confirm(
        ps instanceof Window ? ps : undefined,
        'Clear All Knowledge',
        'This will permanently delete all extracted concepts, relations, and processing logs. Are you sure?',
      );
      if (!confirmed) break;

      const { default: brainStore } = await import("./core/brain/AcademicBrainStore");
      await brainStore.clearAll();
      ps?.alert('Done', 'All brain knowledge has been cleared.');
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

/** Register leadero.css globally via nsIStyleSheetService (AUTHOR_SHEET) */
function loadGlobalStylesheet(): void {
  try {
    const sss = Components.classes['@mozilla.org/content/style-sheet-service;1']
      .getService(Components.interfaces.nsIStyleSheetService);
    const ios = Components.classes['@mozilla.org/network/io-service;1']
      .getService(Components.interfaces.nsIIOService);
    const cssURI = ios.newURI('chrome://leadero/content/chat/react/leadero.css');
    // Unregister first to prevent duplicates on window reload
    if (sss.sheetRegistered(cssURI, sss.AUTHOR_SHEET)) {
      sss.unregisterSheet(cssURI, sss.AUTHOR_SHEET);
    }
    sss.loadAndRegisterSheet(cssURI, sss.AUTHOR_SHEET);
  } catch (e) { Zotero.debug("[Leadero] Global stylesheet registration failed: " + e); }
}

/** Pre-load React bundle in the main window (shared by all chat windows) */
function preloadReactBundle(win: Window): void {
  if ((win as any).LeaderoReact) return; // already loaded
  const script = win.document.createElement('script');
  script.type = 'text/javascript';
  script.src = 'chrome://leadero/content/reactBundle.js';

  script.onload = () => {
    // React bundle loaded — mount sidebars if containers exist
    const LeaderoReact = (win as any).LeaderoReact;
    if (!LeaderoReact || typeof LeaderoReact.renderSidebar !== 'function') return;

    const libraryRoot = win.document.getElementById('leadero-react-root');
    if (libraryRoot) {
      LeaderoReact.renderSidebar(libraryRoot, 'library');
    }

    const readerRoot = win.document.getElementById('leadero-react-root-reader');
    if (readerRoot) {
      LeaderoReact.renderSidebar(readerRoot, 'reader');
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
