import { config } from "../package.json";
import { getString, initLocale } from "./utils/locale";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { registerNotifier, registerPrefs } from "./modules/basic";
import { registerShortcuts } from "./modules/keys";
import appStateManager from "./core/state/AppStateManager";
import {
  registerStyleSheet,
  unregisterStyleSheet,
  registerItemPaneSection,
  registerReaderItemPaneSection,
  registerToolbarButton,
  unregisterToolbarButton,
} from "./modules/ui";
import { registerMenus, unregisterMenus, registerToolsMenu, unregisterToolsMenu } from "./modules/menuManager";
import { registerReaderListeners, registerCollectionMenu } from "./ui/MenuRegistration";
import { registerItemTreeColumns } from "./modules/itemTree";
import { registerContextPane } from "./modules/contextPane";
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

// MCP modules - temporarily disabled
// import MCPServer from "./core/mcp/MCPServer";
// import mcpClient from "./core/mcp/MCPClient";
// import mcpInstaller from "./core/mcp/MCPInstaller";

// Chat window system
import chatHistoryStore from "./core/memory/ChatHistoryStore";
import chatWindowManager from "./ui/chat/ChatWindowManager";
import shortcutManager, { registerDefaultShortcuts } from "./ui/shortcuts/ShortcutManager";

// Enhanced UI components
import CommandInput from "./ui/command/CommandInput";
import SemanticSearchPanel from "./ui/semantic/SemanticSearchPanel";

// Additional API managers (kept - used by other modules)
import metadataExtractor from "./core/metadata/MetadataExtractor";
import httpStreamingManager from "./http/HTTPStreaming";
import advancedSearch from "./core/search/AdvancedSearch";
import progressWindowManager from "./core/progress/ProgressWindowManager";

// Newly implemented Zotero 8 API managers
import fileManager from "./core/files/FileManager";
import recognizeManager from "./core/recognize/RecognizeManager";
import fulltextManager from "./core/fulltext/FulltextManager";
import translateManager from "./core/translate/TranslateManager";
import citeManager from "./core/cite/CiteManager";
import syncManager from "./core/sync/SyncManager";

// Cron, Agent Router, SkillHub
import cronScheduler from "./core/cron/CronScheduler";
import agentRouter from "./core/routing/AgentRouter";
import skillHub from "./core/skillhub/SkillHub";

// Core system imports
import AIProviderRegistry from "./core/ai/AIProviderRegistry";
import { OpenAIProvider } from "./core/ai/providers/OpenAIProvider";
import { ClaudeProvider } from "./core/ai/providers/ClaudeProvider";
import { ZhipuProvider } from "./core/ai/providers/ZhipuProvider";
import { LocalProvider } from "./core/ai/providers/LocalProvider";
import {
  DeepSeekProvider,
  MoonshotProvider,
  QwenProvider,
  GroqProvider,
  TogetherProvider,
} from "./core/ai/providers/OpenAICompatibleProvider";
import { GeminiProvider } from "./core/ai/providers/GeminiProvider";
import { GLMCodingProvider } from "./core/ai/providers/GLMCodingProvider";
import AgentEngine from "./core/agent/AgentEngine";
import SoulManager from "./core/soul/SoulManager";
import SkillManager from "./core/skill/SkillManager";
import TaskManager from "./core/task/TaskManager";
import MemoryManager from "./core/memory/MemoryManager";
import ChannelManager from "./core/channel/ChannelManager";
import ReaderIntegration from "./ui/ReaderIntegration";
import RelationManager from "./core/relations/RelationManager";
import FulltextSearch from "./core/search/FulltextSearch";
import AutoAnalyzer from "./core/AutoAnalyzer";
import { getPref, setPrefDynamic, getPrefDynamic } from "./utils/prefs";
import { log, logError } from "./utils/logger";
import { createProgressQueue, updateProgress, completeQueue } from "./utils/progressQueue";

// Claude Code integration
import ClaudeCodeAdapter from "./core/claude/ClaudeCodeAdapter";

async function onStartup() {
  log("=== Zotero Claw Startup Begin ===");

  await Promise.allSettled([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  log("Zotero initialization complete");
  initLocale();
  log("Locale initialized");

  // Initialize core systems
  try {
    log("Step 0.5: Initializing AppState...");
    // AppState is initialized automatically on import
    // Just log the initial state for debugging
    const initialState = appStateManager.app.getState();
    log(`Step 0.5: AppState initialized ✓ (provider: ${initialState.ai.currentProvider}, soul: ${initialState.ai.currentSoul})`);

    log("Step 1: Initializing MemoryManager...");
    // 1. Memory (creates DB tables)
    await MemoryManager.initialize();
    log("Step 1: MemoryManager initialized ✓");

    // 1.1 Chat History Store (creates chat-specific DB tables)
    log("Step 1.1: Initializing ChatHistoryStore...");
    await chatHistoryStore.initialize();
    log("Step 1.1: ChatHistoryStore initialized ✓");

    log("Step 2: Registering AI Providers...");
    // 2. AI Providers
    AIProviderRegistry.register(new OpenAIProvider());
    AIProviderRegistry.register(new ClaudeProvider());
    AIProviderRegistry.register(new ZhipuProvider());
    AIProviderRegistry.register(new LocalProvider());

    // OpenAI-Compatible Providers
    AIProviderRegistry.register(new DeepSeekProvider());
    AIProviderRegistry.register(new MoonshotProvider());
    AIProviderRegistry.register(new QwenProvider());
    AIProviderRegistry.register(new GroqProvider());
    AIProviderRegistry.register(new TogetherProvider());

    // Special Providers
    AIProviderRegistry.register(new GeminiProvider());
    AIProviderRegistry.register(new GLMCodingProvider());

    const activeProvider = getPref("ai.provider") || "openai";
    AIProviderRegistry.setActive(activeProvider);
    log("Step 2: AI Providers registered ✓ (active: " + activeProvider + ")");

    // Sync AppState with actual provider
    appStateManager.setAIProvider(activeProvider);

    log("Step 3: Initializing SoulManager...");
    // 3. Soul system
    await SoulManager.initialize();
    log("Step 3: SoulManager initialized ✓");

    // Sync AppState with actual soul
    const activeSoulId = SoulManager.getActiveSoulId();
    appStateManager.setCurrentSoul(activeSoulId);

    log("Step 3.5: Initializing TaskManager...");
    // 3.5. Task system
    await TaskManager.init();
    log("Step 3.5: TaskManager initialized ✓");

    log("Step 4: Initializing SkillManager...");
    // 4. Skill system
    await SkillManager.initialize();
    log("Step 4: SkillManager initialized ✓");

    log("Step 5: Initializing ChannelManager...");
    // 5. Channels
    await ChannelManager.initialize();
    log("Step 5: ChannelManager initialized ✓");

    // 6. MCP modules - temporarily disabled
    // // 6. MCP Server (if enabled)
    // if (getPref("mcp.enabled")) {
    //   log("Step 6: Starting MCP Server...");
    //   try {
    //     await MCPServer.start();
    //     log("Step 6: MCP Server started ✓");
    //   } catch (e) {
    //     logError("Failed to start MCP Server:", e);
    //   }
    // } else {
    //   log("Step 6: MCP Server disabled in prefs, skipping");
    // }

    // // 6.1 MCP Client (if enabled)
    // if (getPref("mcp.client.enabled")) {
    //   log("Step 6.1: Initializing MCP Client...");
    //   try {
    //     await mcpClient.initialize();
    //     const status = mcpClient.getStatus();
    //     log(`Step 6.1: MCP Client initialized ✓ (${status.length} servers connected)`);
    //   } catch (e) {
    //     logError("Failed to initialize MCP Client:", e);
    //   }
    // } else {
    //   log("Step 6.1: MCP Client disabled in prefs, skipping");
    // }

    // // 6.2 MCP Installer (load server registry)
    // log("Step 6.2: Loading MCP server registry...");
    // try {
    //   const availableServers = await mcpInstaller.getAvailableServers();
    //   log(`Step 6.2: MCP server registry loaded ✓ (${availableServers.length} servers available)`);
    // } catch (e) {
    //   logError("Failed to load MCP server registry:", e);
    // }

    // 6.5 Initialize AI enhancements
    log("Step 6.5: Initializing AI enhancements...");
    RelationManager; // Initialize relation manager
    FulltextSearch; // Initialize fulltext search
    AutoAnalyzer.updateConfig({
      analyzeOnNew: getPref("autoAnalyze.new") || false,
      analyzeOnTagChange: getPref("autoAnalyze.tagChange") || false,
      analyzeOnAnnotation: getPref("autoAnalyze.annotation") || false,
      delay: getPref("autoAnalyze.delay") || 2000,
    });
    log("Step 6.5: AI enhancements initialized ✓");

    // 6.6 Initialize new Zotero 8 API integrations
    log("Step 6.6: Initializing new Zotero 8 API integrations...");
    await noteTemplate.initialize(); // Note template system
    await AICache.initialize(); // AI caching system
    await EmbeddingStore.initialize(); // Embedding storage
    log("Step 6.6: New Zotero 8 API integrations initialized ✓");

    // 6.7 Initialize additional Zotero 8 APIs
    log("Step 6.7: Initializing additional Zotero 8 APIs...");
    await syncMonitor.initialize(); // Sync data monitor
    pdfRecognizer; // Initialize PDF recognizer
    readerStateManager; // Initialize reader state manager
    attachmentConverter; // Initialize attachment converter
    log("Step 6.7: Additional Zotero 8 APIs initialized ✓");

    // 6.8 Initialize newly implemented API managers
    log("Step 6.8: Initializing newly implemented API managers...");
    try {
      // File operations
      fileManager;

      // PDF recognition and metadata extraction
      recognizeManager;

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

      // Synchronization management
      if (syncManager.initialize) {
        await syncManager.initialize();
      }

      log("Step 6.8: Newly implemented API managers initialized ✓");
    } catch (e) {
      logError("Failed to initialize some API managers:", e);
    }

    // 6.10 Initialize Agent Router (after SoulManager)
    log("Step 6.10: Initializing Agent Router...");
    try {
      await agentRouter.initialize();
      log("Step 6.10: Agent Router initialized ✓");
    } catch (e) {
      logError("Failed to initialize Agent Router:", e);
    }

    // 6.11 Initialize Cron Scheduler (after Agent Router)
    if (getPref("cron.enabled")) {
      log("Step 6.11: Initializing Cron Scheduler...");
      try {
        await cronScheduler.initialize();
        cronScheduler.start();
        log("Step 6.11: Cron Scheduler started ✓");
      } catch (e) {
        logError("Failed to initialize Cron Scheduler:", e);
      }
    }

    // 6.12 Initialize SkillHub
    log("Step 6.12: Initializing SkillHub...");
    try {
      await skillHub.initialize();
      log("Step 6.12: SkillHub initialized ✓");
    } catch (e) {
      logError("Failed to initialize SkillHub:", e);
    }

    // 6.13 Initialize Claude Code integration (if enabled)
    if (getPref("claudeCode.enabled")) {
      log("Step 6.9: Initializing Claude Code integration...");
      try {
        const isAvailable = await ClaudeCodeAdapter.isAvailable();
        if (isAvailable) {
          // Import config if requested
          if (getPref("claudeCode.importConfig")) {
            await ClaudeCodeAdapter.importConfig();
            log("Step 6.9.1: Claude Code config imported ✓");

            // Re-configure active provider after importing keys
            const activeId = AIProviderRegistry.getActiveId();
            if (activeId) {
              AIProviderRegistry.setActive(activeId);
              log("Step 6.9.1b: Re-configured active provider after Claude Code import ✓");
            }
          }

          // Import skills if requested
          if (getPref("claudeCode.importSkills")) {
            const skillsCount = await ClaudeCodeAdapter.importSkills();
            log(`Step 6.9.2: Claude Code skills imported ✓ (${skillsCount} skills)`);
          }

          // Import soul if requested
          if (getPref("claudeCode.importSoul")) {
            await ClaudeCodeAdapter.importSoul();
            log("Step 6.9.3: Claude Code soul imported ✓");
          }

          log("Step 6.9: Claude Code integration initialized ✓");
        } else {
          log("Step 6.9: Claude Code not found, skipping integration");
        }
      } catch (e) {
        logError("Failed to initialize Claude Code integration:", e);
      }
    }

  } catch (e) {
    logError("Core system initialization error:", e);
    logError("Stack:", (e as any).stack);
  }

  log("Step 7: Registering UI components...");
  // Register UI
  registerPrefs();
  log("Step 7.1: Preferences registered ✓");
  registerNotifier();
  log("Step 7.2: Notifier registered ✓");
  registerMenus();
  log("Step 7.2.1: Menus registered ✓");
  registerShortcuts();
  log("Step 7.3: Shortcuts registered ✓");
  await registerItemPaneSection();
  log("Step 7.4: ItemPane section registered ✓");
  await registerReaderItemPaneSection();
  log("Step 7.5: Reader section registered ✓");
  registerItemTreeColumns();
  log("Step 7.6: ItemTree columns registered ✓");
  registerContextPane();
  log("Step 7.7: ContextPane sections registered ✓");
  registerAIInfoRows();
  log("Step 7.8: InfoRows registered ✓");
  registerCustomRow();
  log("Step 7.9: Custom rows registered ✓");

  log("Step 8: Starting enabled channels...");
  // Start enabled channels
  await ChannelManager.startAllEnabled();
  log("Step 8: Channels started ✓");

  log("Step 9: Loading main windows...");
  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );
  log("Step 9: Main windows loaded ✓");

  _globalThis.addon.data.initialized = true;
  log("=== Zotero Claw initialized successfully ===");
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  win.MozXULElement.insertFTLIfNeeded(
    `${_globalThis.addon.data.config.addonRef}-mainWindow.ftl`,
  );

  // Register UI components
  registerStyleSheet(win);
  registerToolbarButton(win);
  registerToolsMenu(win);
  ReaderIntegration.registerAll();
  await registerReaderContextMenu();

  // Register reader listeners (context menus handled by menuManager.ts)
  registerReaderListeners();
  registerCollectionMenu();

  // Initialize Chat Window System
  log("Initializing Chat Window System...");
  await chatWindowManager.initialize();
  shortcutManager.initialize();
  registerDefaultShortcuts();
  log("Chat Window System initialized ✓");

  // Initialize Enhanced UI components
  log("Initializing Enhanced UI components...");
  CommandInput.initialize(win);
  SemanticSearchPanel.initialize(win);
  log("Enhanced UI components initialized ✓");
}

async function onMainWindowUnload(win: Window): Promise<void> {
  CommandInput.destroy();
  SemanticSearchPanel.destroy();
  unregisterToolbarButton(win);
  unregisterStyleSheet(win);
  unregisterToolsMenu(win);
  ReaderIntegration.unregisterAll();
  _globalThis.addon.data.dialog?.window?.close();
}

async function onShutdown(): Promise<void> {
  // Save chat window states and close all windows
  log("Shutting down Chat Window System...");
  chatWindowManager.saveWindowState();
  chatWindowManager.closeAll();
  shortcutManager.destroy();
  log("Chat Window System shut down ✓");

  // Stop cron scheduler
  try { cronScheduler.destroy(); } catch (e) { logError("Error destroying cron scheduler:", e); }

  // Destroy skill hub
  try { skillHub.destroy(); } catch (e) { logError("Error destroying skill hub:", e); }

  // Stop all channels
  try { await ChannelManager.stopAll(); } catch (e) { logError("Error stopping channels:", e); }

  // Stop MCP modules - temporarily disabled
  // // Stop MCP server
  // try { await MCPServer.stop(); } catch (e) { logError("Error stopping MCP server:", e); }

  // // Disconnect MCP Client
  // try { await mcpClient.disconnectAll(); } catch (e) { logError("Error disconnecting MCP client:", e); }

  // Shutdown additional modules
  try { await syncMonitor.shutdown(); } catch (e) { logError("Error shutting down sync monitor:", e); }
  try { await syncManager.shutdown?.(); } catch (e) { logError("Error shutting down sync manager:", e); }
  readerStateManager.cleanup();
  progressWindowManager.closeAll();

  // Stop AI cache periodic save
  try { AICache.stopPeriodicSave?.(); } catch (e) { logError("Error stopping AI cache:", e); }

  // Cancel pending auto-analyses
  try { AutoAnalyzer.cancelAll(); } catch (e) { logError("Error cancelling auto analyzer:", e); }

  // Unregister global menus
  try { unregisterMenus(); } catch (e) { logError("Error unregistering menus:", e); }

  // Unregister reader integration
  try { ReaderIntegration.unregisterAll(); } catch (e) { logError("Error unregistering reader integration:", e); }

  // Remove stylesheets from all windows
  try {
    for (const win of Zotero.getMainWindows()) {
      unregisterStyleSheet(win);
    }
  } catch (e) { logError("Error removing stylesheets:", e); }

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
  log("notify", event, type, ids, extraData);
}

// ==================== Data Export/Import Helpers ====================

const SENSITIVE_KEY_PATTERNS = ["apiKey", "token", "configPath", "secret", "password"];

/** Pref keys safe to export (exclude API keys, tokens, baseUrls, etc.) */
const EXPORTABLE_PREF_KEYS: string[] = [
  "ai.provider", "ai.temperature", "ai.maxTokens", "ai.maxIterations", "ai.streaming",
  "soul.active",
  "channel.chat.enabled", "channel.commandPrefix", "channel.mentionPrefix",
  "channel.messageFormat", "channel.rateLimit", "channel.rateWindow",
  // MCP temporarily disabled
  // "mcp.enabled", "mcp.port", "mcp.client.enabled",
  // "mcp.installer.autoUpdate", "mcp.installer.cacheExpiry",
  "autoAnalyze.new", "autoAnalyze.tagChange", "autoAnalyze.annotation", "autoAnalyze.delay",
  "command.enabled", "command.autoConfirm", "command.showThinking",
  "command.maxConcurrentSteps", "command.timeout",
  "advanced.debugLog", "advanced.timeout", "advanced.maxRetries", "advanced.queueConcurrency",
  "chat.window.rememberPosition", "chat.window.defaultX", "chat.window.defaultY",
  "chat.window.defaultWidth", "chat.window.defaultHeight",
  "chat.window.showSidebar", "chat.window.autoFocus",
  "chat.history.maxSessions", "chat.history.maxMessages", "chat.history.autoCleanup",
  "chat.sidebar.groupBy",
  "chat.display.markdown", "chat.display.codeHighlight",
  "claudeCode.enabled", "claudeCode.importConfig", "claudeCode.importSkills", "claudeCode.importSoul",
  "semantic.embedding.model", "semantic.search.threshold", "semantic.duplicate.threshold",
  "vision.enabled",
  "skills.disabled",
  "syncMonitor.enabled", "syncMonitor.analyzeAfterSync",
  "syncManager.enabled", "syncManager.interval", "syncManager.onSync",
];

function collectExportablePrefs(): Record<string, any> {
  const result: Record<string, any> = {};
  for (const key of EXPORTABLE_PREF_KEYS) {
    try {
      const value = getPrefDynamic(key);
      if (value !== undefined && value !== null) {
        result[key] = value;
      }
    } catch (e) {
      // Skip prefs that don't exist
    }
  }
  return result;
}

async function collectCustomSkills(): Promise<
  Array<{ filename: string; content: string }>
> {
  const customDir = getPref("skills.customDir") as string;
  if (!customDir) return [];
  const dir = Zotero.File.pathToFile(customDir);
  if (!dir || !dir.isDirectory()) return [];
  const files: Array<{ filename: string; content: string }> = [];
  const entries = dir.directoryEntries;
  while (entries.hasMoreElements()) {
    const entry = entries
      .getNext()
      .QueryInterface(Components.interfaces.nsIFile);
    if (entry.isFile() && entry.leafName.endsWith(".md")) {
      const content = await Zotero.File.getContentsAsync(entry.path);
      files.push({ filename: entry.leafName, content: content as string });
    }
  }
  return files;
}

async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  const { window: prefWindow } = data;

  switch (type) {
    case "load":
      await registerPrefsScripts(prefWindow);
      break;

    case "aiProviderChange":
      log("AI Provider changed in preferences");
      break;

    case "clearChatHistory":
      log("Clear chat history requested from preferences");
      try {
        await chatHistoryStore.clearAllHistory();
        log("Chat history cleared successfully");
      } catch (e) {
        logError("Failed to clear chat history:", e);
      }
      break;

    case "exportChatHistory":
      log("Export chat history requested from preferences");
      try {
        const exported = await chatHistoryStore.exportAllSessions(undefined, "json");
        const fp = Components.classes["@mozilla.org/filepicker;1"]
          .createInstance(Components.interfaces.nsIFilePicker);
        fp.init(window, "Export Chat History", Components.interfaces.nsIFilePicker.modeSave);
        fp.appendFilter("JSON", "*.json");
        fp.defaultString = `claw-chat-export-${new Date().toISOString().slice(0, 10)}.json`;
        const result = await new Promise(resolve => fp.open(resolve));
        if (result === Components.interfaces.nsIFilePicker.returnOK || result === Components.interfaces.nsIFilePicker.returnReplace) {
          const output = Zotero.File.pathToFile(fp.file.path);
          await Zotero.File.putContentsAsync(output, exported);
          log("Chat history exported successfully");
        }
      } catch (e) {
        logError("Failed to export chat history:", e);
      }
      break;

    case "mcpToggle": // MCP temporarily disabled
    //   const mcpEnabled = Zotero.Prefs.get(`${config.prefsPrefix}.mcp.enabled`, true) as boolean;
    //   if (mcpEnabled) {
    //     try {
    //       await MCPServer.start();
    //       log("MCP Server started from preferences");
    //     } catch (e) {
    //       logError("Failed to start MCP Server from preferences:", e);
    //     }
    //   } else {
    //     await MCPServer.stop();
    //     log("MCP Server stopped from preferences");
    //   }
      break;

    case "clearCache":
      log("Clear cache requested from preferences");
      try {
        await AICache.clear();
        log("AI Cache cleared from preferences");
      } catch (e) {
        logError("Failed to clear cache:", e);
      }
      break;

    case "clearEmbeddingCache":
      log("Clear embedding cache requested from preferences");
      try {
        await EmbeddingStore.clearAll();
        log("Embedding cache cleared from preferences");
      } catch (e) {
        logError("Failed to clear embedding cache:", e);
      }
      break;

    case "rebuildEmbeddingIndex":
      log("Rebuild embedding index requested from preferences");
      try {
        const EmbeddingsManager = (await import("./core/ai/EmbeddingsManager")).default;
        const SemanticSearch = (await import("./core/search/SemanticSearch")).default;

        const stats = await EmbeddingStore.getStats();
        const queueId = createProgressQueue(
          "Rebuilding Embedding Index",
          0,
          "chrome://zotero/skin/16/universal/process.svg"
        );

        const { processed, errors } = await EmbeddingStore.rebuildIndex(
          EmbeddingsManager.getModelInfo().name,
          (text: string) => EmbeddingsManager.embedText(text),
          (item: any) => SemanticSearch.createItemSearchText(item),
          (current: number, total: number) => {
            updateProgress(queueId, 0, `Processing ${current}/${total} items...`);
          },
        );

        completeQueue(queueId, `Done: ${processed} items, ${errors} errors`);
        log(`Embedding index rebuilt: ${processed} processed, ${errors} errors`);
      } catch (e) {
        logError("Failed to rebuild embedding index:", e);
      }
      break;

    case "exportData":
      log("Export data requested from preferences");
      try {
        const exportBundle = {
          version: 1,
          exportedAt: new Date().toISOString(),
          chatHistory: JSON.parse(
            await chatHistoryStore.exportAllSessions(undefined as any, "json"),
          ),
          customSouls: SoulManager.listCustomSouls().map((s) => ({
            ...s,
            isPreset: false,
          })),
          aiCache: Object.fromEntries(
            Array.from(AICache.cache.entries())
              .filter(([key]) => !key.includes("embedding"))
              .map(([key, entry]) => [
                key,
                { value: entry.value, timestamp: entry.timestamp },
              ]),
          ),
          preferences: collectExportablePrefs(),
          customSkills: await collectCustomSkills(),
        };

        const fp = Components.classes[
          "@mozilla.org/filepicker;1"
        ].createInstance(Components.interfaces.nsIFilePicker);
        fp.init(
          window,
          "Export Claw Data",
          Components.interfaces.nsIFilePicker.modeSave,
        );
        fp.appendFilter("JSON", "*.json");
        fp.defaultString = `claw-data-export-${new Date().toISOString().slice(0, 10)}.json`;
        const result = await new Promise(
          (resolve) => fp.open(resolve),
        );
        if (
          result === Components.interfaces.nsIFilePicker.returnOK ||
          result === Components.interfaces.nsIFilePicker.returnReplace
        ) {
          const output = Zotero.File.pathToFile(fp.file.path);
          await Zotero.File.putContentsAsync(
            output,
            JSON.stringify(exportBundle, null, 2),
          );
          log("Data exported successfully");
        }
      } catch (e) {
        logError("Failed to export data:", e);
      }
      break;

    case "importData":
      log("Import data requested from preferences");
      try {
        // Step 1: File picker
        const fp = Components.classes[
          "@mozilla.org/filepicker;1"
        ].createInstance(Components.interfaces.nsIFilePicker);
        fp.init(
          window,
          "Import Claw Data",
          Components.interfaces.nsIFilePicker.modeOpen,
        );
        fp.appendFilter("JSON", "*.json");
        const fpResult = await new Promise(
          (resolve) => fp.open(resolve),
        );
        if (fpResult !== Components.interfaces.nsIFilePicker.returnOK) break;

        // Step 2: Read and parse
        const fileContent = await Zotero.File.getContentsAsync(fp.file.path);
        const importData = JSON.parse(fileContent as string);

        if (!importData.version || importData.version !== 1) {
          alert("不支持的数据格式版本");
          break;
        }

        // Step 3: Show summary and confirm
        const summary = [
          `Claw 数据导入`,
          `导出时间: ${importData.exportedAt || "未知"}`,
          `聊天会话: ${importData.chatHistory?.sessions?.length ?? 0} 个`,
          `自定义 Soul: ${importData.customSouls?.length ?? 0} 个`,
          `AI 缓存条目: ${Object.keys(importData.aiCache ?? {}).length} 个`,
          `偏好设置: ${Object.keys(importData.preferences ?? {}).length} 项`,
          `自定义技能: ${importData.customSkills?.length ?? 0} 个`,
          ``,
          `导入将添加到现有数据中（不会覆盖已有聊天记录）。`,
          `确定要导入吗？`,
        ].join("\n");

        const confirmed = Services.prompt.confirm(
          null,
          "导入 Claw 数据",
          summary,
        );
        if (!confirmed) break;

        let importErrors = 0;

        // Step 4a: Import chat history
        if (importData.chatHistory?.sessions) {
          for (const session of importData.chatHistory.sessions) {
            try {
              const newSession = await chatHistoryStore.createSession(
                session.soulId || "default",
                session.title,
                session.context,
              );
              if (session.messages) {
                for (const msg of session.messages) {
                  await chatHistoryStore.addMessage(
                    newSession.id,
                    session.soulId || "default",
                    msg.role,
                    msg.content,
                    msg.metadata,
                  );
                }
              }
            } catch (e) {
              logError("Failed to import session:", e);
              importErrors++;
            }
          }
          log(`Imported ${importData.chatHistory.sessions.length} chat sessions`);
        }

        // Step 4b: Import custom souls
        if (importData.customSouls) {
          for (const soul of importData.customSouls) {
            try {
              await SoulManager.addCustomSoul({
                ...soul,
                isPreset: false,
              });
            } catch (e) {
              logError("Failed to import soul:", e);
              importErrors++;
            }
          }
          log(`Imported ${importData.customSouls.length} custom souls`);
        }

        // Step 4c: Import AI cache
        if (importData.aiCache) {
          let cacheCount = 0;
          for (const [key, entry] of Object.entries(importData.aiCache)) {
            try {
              AICache.set(key, (entry as any).value);
              cacheCount++;
            } catch (e) {
              logError("Failed to import cache entry:", e);
            }
          }
          log(`Imported ${cacheCount} cache entries`);
        }

        // Step 4d: Import preferences
        if (importData.preferences) {
          for (const [key, value] of Object.entries(importData.preferences)) {
            try {
              setPrefDynamic(key, value as string | number | boolean);
            } catch (e) {
              logError(`Failed to import pref ${key}:`, e);
              importErrors++;
            }
          }
          log(
            `Imported ${Object.keys(importData.preferences).length} preferences`,
          );
        }

        // Step 4e: Import custom skills
        if (importData.customSkills?.length) {
          const customDir = getPref("skills.customDir") as string;
          if (!customDir) {
            log("Skipped skill import: custom skills directory not set");
          } else {
            const dir = Zotero.File.pathToFile(customDir);
            if (!dir || !dir.isDirectory()) {
              dir?.create(
                Components.interfaces.nsIFile.DIRECTORY_TYPE,
                0o755,
              );
            }
            if (dir?.isDirectory()) {
              for (const skill of importData.customSkills) {
                try {
                  const file = dir.clone();
                  file.append(skill.filename);
                  await Zotero.File.putContentsAsync(file, skill.content);
                } catch (e) {
                  logError(
                    `Failed to import skill ${skill.filename}:`,
                    e,
                  );
                  importErrors++;
                }
              }
              await SkillManager.reload();
              log(
                `Imported ${importData.customSkills.length} custom skills`,
              );
            }
          }
        }

        // Step 5: Show result
        if (importErrors > 0) {
          alert(`数据导入完成，但有 ${importErrors} 个错误（详见控制台日志）`);
        } else {
          alert("数据导入成功");
        }
      } catch (e) {
        logError("Failed to import data:", e);
        alert(`导入失败: ${e instanceof Error ? e.message : String(e)}`);
      }
      break;

    case "claudeCodeImport":
      log("Claude Code import requested from preferences");
      try {
        const status = await ClaudeCodeAdapter.runFullImport();
        log("Claude Code import status:", status);

        // Show result to user
        const resultMessage = `Claude Code 导入结果:
- 安装状态: ${status.claudeCodeInstalled ? "已安装" : "未找到"}
- 配置导入: ${status.configImported ? "成功" : "失败"}
- Soul 导入: ${status.soulImported ? "成功" : "失败"}
- Skills 导入: ${status.skillsImported} 个
- 自定义指令: ${status.customInstructions ? "已找到" : "未找到"}
${status.errors.length > 0 ? `\n错误:\n${status.errors.join("\n")}` : ""}`.trim();

        alert(resultMessage);
      } catch (e) {
        logError("Failed to import from Claude Code:", e);
      }
      break;

    case "claudeCodeStatus":
      log("Claude Code status check requested");
      try {
        const status = await ClaudeCodeAdapter.getStatus();
        log("Claude Code status:", status);

        const statusStr = JSON.stringify(status, null, 2);
        alert(`Claude Code 状态:\n${statusStr}`);
      } catch (e) {
        logError("Failed to get Claude Code status:", e);
      }
      break;

    default:
      log(`Unknown preference event: ${type}`);
      return;
  }
}

async function onShortcuts(type: string) {
  console.log("[Claw Hooks] onShortcuts called with type:", type);
  log("Claw action triggered:", type);

  // Special case: openChat — check Reader selection first
  if (type === "openChat") {
    // Try to get Reader text selection as context
    try {
      const reader = (Zotero as any).Reader?._getSelectedReader?.();
      if (reader) {
        const selectedText = reader.getSelectedText?.();
        if (selectedText && selectedText.trim().length > 0) {
          const itemID = reader.itemID;
          await chatWindowManager.openChat({
            context: { itemId: itemID, selectedText },
          });
          return;
        }
      }
    } catch {
      // Reader not available, fall through
    }
    await chatWindowManager.openChat();
    return;
  }

  // Command Mode doesn't require item selection
  if (type === "commandMode") {
    const win = (Zotero as any).getActiveZoteroPane?.()?.window || window;
    const panel = win.document?.getElementById('zoteroclaw-command-panel');
    if (panel) {
      const isHidden = panel.getAttribute('hidden') === 'true';
      panel.setAttribute('hidden', String(!isHidden));
      if (isHidden) {
        const input = win.document.getElementById('zoteroclaw-command-input') as HTMLInputElement;
        if (input) input.focus();
      }
    }
    return;
  }

  // Get selected items
  const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
  if (!zoteroPane) {
    logError("Cannot access ZoteroPane");
    return;
  }

  const selectedItems = zoteroPane.getSelectedItems();
  if (!selectedItems || selectedItems.length === 0) {
    const ps = Components.classes["@mozilla.org/prompt-service;1"]
      .getService(Components.interfaces.nsIPromptService);
    ps.alert(
      null,
      getString("menuitem-claw-label") || "Claw",
      getString("error-no-selection") || "Please select an item first",
    );
    return;
  }

  const item = selectedItems[0];
  const itemId = item.id;
  const title = item.getField("title") || "Untitled";

  try {
    switch (type) {
      case "askClaw": {
        // Open chat window with context about the selected item
        // Also check for Reader text selection
        log(`Ask Claw about item: ${title} (${itemId})`);
        let readerText: string | undefined;
        try {
          const reader = (Zotero as any).Reader?._getSelectedReader?.();
          if (reader) {
            readerText = reader.getSelectedText?.();
          }
        } catch {
          // No reader available
        }
        await chatWindowManager.openChat({
          context: { itemId, ...(readerText ? { selectedText: readerText } : {}) },
        });
        break;
      }

      case "summarize": {
        log(`Summarizing item: ${title} (${itemId})`);
        const result = await AgentEngine.execute({
          message: `Please summarize this item: "${title}". Include the key points, methodology, and conclusions.`,
          context: { itemId },
        });
        // Show result in a dialog
        const summaryContent = result.content || getString("error-no-result") || "No result";
        const ps = Components.classes["@mozilla.org/prompt-service;1"]
          .getService(Components.interfaces.nsIPromptService);
        ps.alert(
          null,
          getString("menuitem-summarize") || "Summarize",
          summaryContent,
        );
        break;
      }

      case "generateNotes": {
        log(`Generating notes for: ${title} (${itemId})`);
        // Get existing notes first (getNotes returns note item IDs)
        const noteIds = await Zotero.Items.get(itemId)?.getNotes();
        let existingContent = "";
        if (noteIds && noteIds.length > 0) {
          const noteTexts = noteIds
            .map((id: number) => Zotero.Items.get(id)?.note)
            .filter(Boolean);
          if (noteTexts.length > 0) {
            existingContent = `\n\nExisting notes:\n${noteTexts.join("\n\n")}`;
          }
        }

        const result = await AgentEngine.execute({
          message: `Generate comprehensive reading notes for this item: "${title}"${existingContent}`,
          context: { itemId },
        });
        // Create new note
        const newNote = new (Zotero as any).Note();
        newNote.libraryID = item.libraryID;
        newNote.parentItemID = itemId;
        newNote.note = result.content || "";
        await newNote.saveTx();
        log("Notes generated and saved");
        break;
      }

      case "findRelated": {
        log(`Finding related items for: ${title} (${itemId})`);
        // Use Zotero search API to find related items by shared tags
        const tags = item.getTags()?.map((t: any) => t.tag) || [];
        const relatedItems: string[] = [];

        if (tags.length > 0) {
          // Search for items sharing at least one tag
          const s = new (Zotero as any).Search();
          s.addCondition("tag", "is", tags[0]);
          s.addCondition("id", "isNot", itemId);
          const results = await s.search();
          if (results && results.length > 0) {
            for (const r of results) {
              if (r.id !== itemId) {
                relatedItems.push(`• ${r.getField("title")} (${r.key})`);
              }
            }
          }
        }

        const resultText = relatedItems.length > 0
          ? relatedItems.slice(0, 10).join("\n")
          : (getString("error-no-selection") || "No related items found");
        const ps = Components.classes["@mozilla.org/prompt-service;1"]
          .getService(Components.interfaces.nsIPromptService);
        ps.alert(
          null,
          getString("menuitem-find-related") || "Find Related",
          resultText,
        );
        break;
      }

      case "openPrefs": {
        Zotero.openPreferences(config.addonID);
        break;
      }

      default:
        log(`Unknown action type: ${type}`);
    }
  } catch (e: any) {
    logError(`Error executing action ${type}:`, e);
    const ps = Components.classes["@mozilla.org/prompt-service;1"]
      .getService(Components.interfaces.nsIPromptService);
    ps.alert(
      null,
      getString("menuitem-claw-label") || "Claw",
      `Error: ${e.message || "Failed to execute action"}`,
    );
  }
}

export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
};
