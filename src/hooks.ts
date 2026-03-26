import { config } from "../package.json";
import { getString, initLocale } from "./utils/locale";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { createZToolkit } from "./utils/ztoolkit";
import { registerNotifier, registerPrefs } from "./modules/basic";
import { registerShortcuts } from "./modules/keys";
import {
  registerStyleSheet,
  registerItemPaneSection,
  registerReaderItemPaneSection,
} from "./modules/ui";
import { registerMenus, registerToolsMenu, unregisterToolsMenu } from "./modules/menuManager";
import { registerContextMenu, registerReaderListeners } from "./ui/MenuRegistration";
import { registerItemTreeColumns } from "./modules/itemTree";
import { registerContextPane } from "./modules/contextPane";
import { registerAIInfoRows } from "./modules/infoRow";
import { registerCustomRow } from "./modules/itemTreeRow";
import noteTemplate from "./modules/noteTemplate";
import { registerReaderContextMenu } from "./modules/readerContextMenu";
import AICache from "./core/cache/AICache";
import syncMonitor from "./core/sync/SyncMonitor";
import pdfRecognizer from "./core/pdf/PDFRecognizer";
import readerStateManager from "./core/reader/ReaderState";
import attachmentConverter from "./core/attachments/AttachmentConverter";

// MCP modules
import MCPServer from "./core/mcp/MCPServer";
import mcpClient from "./core/mcp/MCPClient";
import mcpInstaller from "./core/mcp/MCPInstaller";

// Chat window system
import chatHistoryStore from "./core/memory/ChatHistoryStore";
import chatWindowManager from "./ui/chat/ChatWindowManager";
import shortcutManager, { registerDefaultShortcuts } from "./ui/shortcuts/ShortcutManager";

// Enhanced UI components
import CommandInput from "./ui/command/CommandInput";
import SemanticSearchPanel from "./ui/semantic/SemanticSearchPanel";

// Additional API managers
import quickCopyManager from "./core/export/QuickCopyManager";
import metadataExtractor from "./core/metadata/MetadataExtractor";
import annotationsManager from "./core/annotations/AnnotationsManager";
import collectionsManager from "./core/collections/CollectionsManager";
import notesAdvancedManager from "./core/notes/NotesAdvanced";
import feedsManager from "./core/feeds/FeedsManager";
import groupsManager from "./core/groups/GroupsManager";
import reportsManager from "./core/reports/ReportsManager";
import stylesManager from "./core/styles/StylesManager";
import httpStreamingManager from "./http/HTTPStreaming";
import tagsAdvancedManager from "./utils/tagsAdvanced";
import localeManager from "./utils/localeAdvanced";
import pluginsManager from "./core/plugins/PluginsManager";
import progressWindowManager from "./core/progress/ProgressWindowManager";
import advancedSearch from "./core/search/AdvancedSearch";

// Newly implemented Zotero 8 API managers
import fileManager from "./core/files/FileManager";
import recognizeManager from "./core/recognize/RecognizeManager";
import fulltextManager from "./core/fulltext/FulltextManager";
import translateManager from "./core/translate/TranslateManager";
import citeManager from "./core/cite/CiteManager";
import syncManager from "./core/sync/SyncManager";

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
import MemoryManager from "./core/memory/MemoryManager";
import ChannelManager from "./core/channel/ChannelManager";
import ReaderIntegration from "./ui/ReaderIntegration";
import RelationManager from "./core/relations/RelationManager";
import FulltextSearch from "./core/search/FulltextSearch";
import AutoAnalyzer from "./core/AutoAnalyzer";
import { getPref } from "./utils/prefs";
import { log, logError } from "./utils/logger";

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

    log("Step 3: Initializing SoulManager...");
    // 3. Soul system
    await SoulManager.initialize();
    log("Step 3: SoulManager initialized ✓");

    log("Step 4: Initializing SkillManager...");
    // 4. Skill system
    await SkillManager.initialize();
    log("Step 4: SkillManager initialized ✓");

    log("Step 5: Initializing ChannelManager...");
    // 5. Channels
    await ChannelManager.initialize();
    log("Step 5: ChannelManager initialized ✓");

    // 6. MCP Server (if enabled)
    if (getPref("mcp.enabled")) {
      log("Step 6: Starting MCP Server...");
      try {
        await MCPServer.start();
        log("Step 6: MCP Server started ✓");
      } catch (e) {
        logError("Failed to start MCP Server:", e);
      }
    } else {
      log("Step 6: MCP Server disabled in prefs, skipping");
    }

    // 6.1 MCP Client (if enabled)
    if (getPref("mcp.client.enabled")) {
      log("Step 6.1: Initializing MCP Client...");
      try {
        await mcpClient.initialize();
        const status = mcpClient.getStatus();
        log(`Step 6.1: MCP Client initialized ✓ (${status.length} servers connected)`);
      } catch (e) {
        logError("Failed to initialize MCP Client:", e);
      }
    } else {
      log("Step 6.1: MCP Client disabled in prefs, skipping");
    }

    // 6.2 MCP Installer (load server registry)
    log("Step 6.2: Loading MCP server registry...");
    try {
      const availableServers = await mcpInstaller.getAvailableServers();
      log(`Step 6.2: MCP server registry loaded ✓ (${availableServers.length} servers available)`);
    } catch (e) {
      logError("Failed to load MCP server registry:", e);
    }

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

    // 6.9 Initialize Claude Code integration (if enabled)
    if (getPref("claudeCode.enabled")) {
      log("Step 6.9: Initializing Claude Code integration...");
      try {
        const isAvailable = await ClaudeCodeAdapter.isAvailable();
        if (isAvailable) {
          // Import config if requested
          if (getPref("claudeCode.importConfig")) {
            await ClaudeCodeAdapter.importConfig();
            log("Step 6.9.1: Claude Code config imported ✓");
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

  addon.data.initialized = true;
  log("=== Zotero Claw initialized successfully ===");
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  addon.data.ztoolkit = createZToolkit();

  win.MozXULElement.insertFTLIfNeeded(
    `${addon.data.config.addonRef}-mainWindow.ftl`,
  );

  // Register UI components
  registerStyleSheet(win);
  registerMenus();
  registerToolsMenu(win);
  ReaderIntegration.registerAll();
  await registerReaderContextMenu();

  // Register Claw context menus and reader listeners
  registerContextMenu();
  registerReaderListeners();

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
  unregisterToolsMenu(win);
  addon.data.ztoolkit?.unregisterAll();
  addon.data.dialog?.window?.close();
}

async function onShutdown(): Promise<void> {
  // Save chat window states and close all windows
  log("Shutting down Chat Window System...");
  chatWindowManager.saveWindowState();
  chatWindowManager.closeAll();
  shortcutManager.destroy();
  log("Chat Window System shut down ✓");

  // Stop all channels
  try { await ChannelManager.stopAll(); } catch (e) { logError("Error stopping channels:", e); }

  // Stop MCP server
  try { await MCPServer.stop(); } catch (e) { logError("Error stopping MCP server:", e); }

  // Disconnect MCP Client
  try { await mcpClient.disconnectAll(); } catch (e) { logError("Error disconnecting MCP client:", e); }

  // Shutdown additional modules
  try { await syncMonitor.shutdown(); } catch (e) { logError("Error shutting down sync monitor:", e); }
  try { await syncManager.shutdown?.(); } catch (e) { logError("Error shutting down sync manager:", e); }
  readerStateManager.cleanup();
  progressWindowManager.closeAll();

  addon.data.ztoolkit?.unregisterAll();
  addon.data.dialog?.window?.close();
  addon.data.alive = false;
  // @ts-expect-error - Plugin instance is not typed
  delete Zotero[addon.data.config.addonInstance];
}

async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: any },
) {
  log("notify", event, type, ids, extraData);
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
          Zotero.File.putContentsAsync(output, exported);
          log("Chat history exported successfully");
        }
      } catch (e) {
        logError("Failed to export chat history:", e);
      }
      break;

    case "mcpToggle":
      const mcpEnabled = Zotero.Prefs.get(`${config.prefsPrefix}.mcp.enabled`, true) as boolean;
      if (mcpEnabled) {
        try {
          await MCPServer.start();
          log("MCP Server started from preferences");
        } catch (e) {
          logError("Failed to start MCP Server from preferences:", e);
        }
      } else {
        await MCPServer.stop();
        log("MCP Server stopped from preferences");
      }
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

    case "exportData":
      log("Export data requested from preferences");
      // TODO: Implement data export
      break;

    case "importData":
      log("Import data requested from preferences");
      // TODO: Implement data import
      break;

    case "claudeCodeImport":
      log("Claude Code import requested from preferences");
      try {
        const status = await ClaudeCodeAdapter.runFullImport();
        log("Claude Code import status:", status);

        // Show result to user
        const resultMessage = `
Claude Code 导入结果:
- 安装状态: ${status.claudeCodeInstalled ? "已安装" : "未找到"}
- 配置导入: ${status.configImported ? "成功" : "失败"}
- Soul 导入: ${status.soulImported ? "成功" : "失败"}
- Skills 导入: ${status.skillsImported} 个
- 自定义指令: ${status.customInstructions ? "已找到" : "未找到"}
${status.errors.length > 0 ? `错误:\n${status.errors.join("\n")}` : ""}
        `.trim();

        // Show in preferences dialog
        prefWindow?.showClaudeCodeImportResult?.(resultMessage);
      } catch (e) {
        logError("Failed to import from Claude Code:", e);
      }
      break;

    case "claudeCodeStatus":
      log("Claude Code status check requested");
      try {
        const status = await ClaudeCodeAdapter.getStatus();
        log("Claude Code status:", status);

        // Show status in preferences dialog
        prefWindow?.showClaudeCodeStatus?.(status);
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
  log("Claw action triggered:", type);

  // Special case: openChat doesn't require item selection
  if (type === "openChat") {
    await chatWindowManager.openChat();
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
    // Show alert to user
    (zoteroPane as any).prompt?.({
      title: getString("menuitem-claw-label") || "Claw",
      text: getString("error-no-selection") || "Please select an item first",
    });
    return;
  }

  const item = selectedItems[0];
  const itemId = item.id;
  const title = item.getField("title") || "Untitled";

  try {
    switch (type) {
      case "openChat": {
        // Open chat window (doesn't require item selection)
        log("Opening chat window...");
        const window = await chatWindowManager.openChat();
        break;
      }

      case "askClaw": {
        // Open chat window with context about the selected item
        log(`Ask Claw about item: ${title} (${itemId})`);
        await chatWindowManager.openChat({
          context: { itemId },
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
        (zoteroPane as any).prompt?.({
          title: getString("menuitem-summarize") || "Summarize",
          text: summaryContent,
        });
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
        (zoteroPane as any).prompt?.({
          title: getString("menuitem-find-related") || "Find Related",
          text: resultText,
        });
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
    (zoteroPane as any).prompt?.({
      title: getString("menuitem-claw-label") || "Claw",
      text: `Error: ${e.message || "Failed to execute action"}`,
    });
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
