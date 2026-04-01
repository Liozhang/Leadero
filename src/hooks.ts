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

import chatHistoryStore from "./core/memory/ChatHistoryStore";
import chatWindowManager from "./ui/chat/ChatWindowManager";
import shortcutManager, { registerDefaultShortcuts } from "./ui/shortcuts/ShortcutManager";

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

import { createProgressQueue, updateProgress, completeQueue } from "./utils/progressQueue";

import ClaudeCodeAdapter from "./core/claude/ClaudeCodeAdapter";

async function onStartup() {

  await Promise.allSettled([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();

  try {
    // AppState is initialized automatically on import
    // Just log the initial state for debugging
    const initialState = appStateManager.app.getState();

    // 1. Memory (creates DB tables)
    await MemoryManager.initialize();

    // 1.1 Chat History Store (creates chat-specific DB tables)
    await chatHistoryStore.initialize();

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

    AIProviderRegistry.register(new GeminiProvider());
    AIProviderRegistry.register(new GLMCodingProvider());

    const activeProvider = getPref("ai.provider") || "openai";
    AIProviderRegistry.setActive(activeProvider);

    // Sync AppState with actual provider
    appStateManager.setAIProvider(activeProvider);

    // 3. Soul system
    await SoulManager.initialize();

    // Sync AppState with actual soul
    const activeSoulId = SoulManager.getActiveSoulId();
    appStateManager.setCurrentSoul(activeSoulId);

    // 3.5. Task system
    await TaskManager.init();

    // 4. Skill system
    await SkillManager.initialize();

    // 5. Channels
    await ChannelManager.initialize();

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
    RelationManager; // Initialize relation manager
    FulltextSearch; // Initialize fulltext search
    AutoAnalyzer.updateConfig({
      analyzeOnNew: getPref("autoAnalyze.new") || false,
      analyzeOnTagChange: getPref("autoAnalyze.tagChange") || false,
      analyzeOnAnnotation: getPref("autoAnalyze.annotation") || false,
      delay: getPref("autoAnalyze.delay") || 2000,
    });

    // 6.6 Initialize new Zotero 8 API integrations
    await noteTemplate.initialize(); // Note template system
    await AICache.initialize(); // AI caching system
    await EmbeddingStore.initialize(); // Embedding storage

    // 6.7 Initialize additional Zotero 8 APIs
    await syncMonitor.initialize(); // Sync data monitor
    pdfRecognizer; // Initialize PDF recognizer
    readerStateManager; // Initialize reader state manager
    attachmentConverter; // Initialize attachment converter

    // 6.8 Initialize newly implemented API managers
    try {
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

      if (syncManager.initialize) {
        await syncManager.initialize();
      }

    } catch (e) {
    }

    // 6.10 Initialize Agent Router (after SoulManager)
    try {
      await agentRouter.initialize();
    } catch (e) {
    }

    // 6.11 Initialize Cron Scheduler (after Agent Router)
    if (getPref("cron.enabled")) {
      try {
        await cronScheduler.initialize();
        cronScheduler.start();
      } catch (e) {
      }
    }

    // 6.12 Initialize SkillHub
    try {
      await skillHub.initialize();
    } catch (e) {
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
      }
    }

  } catch (e) {
  }

  registerPrefs();
  registerNotifier();
  registerMenus();
  registerShortcuts();
  await registerItemPaneSection();
  await registerReaderItemPaneSection();
  registerItemTreeColumns();
  registerContextPane();
  registerAIInfoRows();
  registerCustomRow();

  await ChannelManager.startAllEnabled();

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  _globalThis.addon.data.initialized = true;
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  win.MozXULElement.insertFTLIfNeeded(
    `${_globalThis.addon.data.config.addonRef}-mainWindow.ftl`,
  );

  registerStyleSheet(win);
  registerToolbarButton(win);
  registerToolsMenu(win);
  ReaderIntegration.registerAll();
  await registerReaderContextMenu();

  // Register reader listeners (context menus handled by menuManager.ts)
  registerReaderListeners();
  registerCollectionMenu();

  await chatWindowManager.initialize();
  shortcutManager.initialize();
  registerDefaultShortcuts();

  // Initialize Enhanced UI components
  CommandInput.initialize(win);
  SemanticSearchPanel.initialize(win);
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
  chatWindowManager.saveWindowState();
  chatWindowManager.closeAll();
  shortcutManager.destroy();

  try { cronScheduler.destroy(); } catch (e) { logError("Error destroying cron scheduler:", e); }

  try { skillHub.destroy(); } catch (e) { logError("Error destroying skill hub:", e); }

  try { await ChannelManager.stopAll(); } catch (e) { logError("Error stopping channels:", e); }

  // Stop MCP modules - temporarily disabled
  // // Stop MCP server
  // try { await MCPServer.stop(); } catch (e) { logError("Error stopping MCP server:", e); }

  // // Disconnect MCP Client
  // try { await mcpClient.disconnectAll(); } catch (e) { logError("Error disconnecting MCP client:", e); }

  try { await syncMonitor.shutdown(); } catch (e) { logError("Error shutting down sync monitor:", e); }
  try { await syncManager.shutdown?.(); } catch (e) { logError("Error shutting down sync manager:", e); }
  readerStateManager.cleanup();
  progressWindowManager.closeAll();

  try { AICache.stopPeriodicSave?.(); } catch (e) { logError("Error stopping AI cache:", e); }

  // Cancel pending auto-analyses
  try { AutoAnalyzer.cancelAll(); } catch (e) { logError("Error cancelling auto analyzer:", e); }

  try { unregisterMenus(); } catch (e) { logError("Error unregistering menus:", e); }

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
}

// ==================== Data Export/Import Helpers ====================

const SENSITIVE_KEY_PATTERNS = ["apiKey", "token", "configPath", "secret", "password"];

// Export hooks object for addon
export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
};
