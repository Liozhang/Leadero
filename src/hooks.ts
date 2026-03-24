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
import { registerMenus } from "./modules/menuManager";
import { registerItemTreeColumns } from "./modules/itemTree";
import { registerContextPane } from "./modules/contextPane";
import { registerAIInfoRows } from "./modules/infoRow";
import { registerCustomRow } from "./modules/itemTreeRow";
import noteTemplate from "./modules/noteTemplate";
import { registerReaderContextMenu } from "./modules/readerContextMenu";
import AICache from "./core/cache/AICache";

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
import MCPServer from "./core/mcp/MCPServer";
import ReaderIntegration from "./ui/ReaderIntegration";
import RelationManager from "./core/relations/RelationManager";
import FulltextSearch from "./core/search/FulltextSearch";
import AutoAnalyzer from "./core/AutoAnalyzer";
import { getPref } from "./utils/prefs";
import { log, logError } from "./utils/logger";

async function onStartup() {
  log("=== Zotero Claw Startup Begin ===");

  await Promise.all([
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

  registerStyleSheet(win);
  registerMenus();
  ReaderIntegration.registerAll();
  await registerReaderContextMenu();
}

async function onMainWindowUnload(win: Window): Promise<void> {
  addon.data.ztoolkit?.unregisterAll();
  addon.data.dialog?.window?.close();
}

async function onShutdown(): Promise<void> {
  // Stop all channels
  await ChannelManager.stopAll();

  // Stop MCP server
  await MCPServer.stop();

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
  switch (type) {
    case "load":
      registerPrefsScripts(data.window);
      break;
    default:
      return;
  }
}

async function onShortcuts(type: string) {
  log("Claw action triggered:", type);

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
      case "askClaw": {
        // Open chat panel with context about the selected item
        log(`Ask Claw about item: ${title} (${itemId})`);
        // TODO: Focus chat panel and pre-fill context
        break;
      }

      case "summarize": {
        log(`Summarizing item: ${title} (${itemId})`);
        // Execute summarize via AgentEngine
        const result = await AgentEngine.execute({
          message: `Please summarize this item: "${title}". Include the key points, methodology, and conclusions.`,
          context: { itemId },
        });
        // Show result in a new note or dialog
        log("Summary completed:", result.content?.substring(0, 100));
        break;
      }

      case "generateNotes": {
        log(`Generating notes for: ${title} (${itemId})`);
        // Get existing notes first
        const notes = await Zotero.Items.get(itemId)?.getNotes();
        const existingContent = notes?.length > 0
          ? `\n\nExisting notes:\n${notes.map((n: any) => n.note).join("\n\n")}`
          : "";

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
        // Use search to find related items by creators, tags, or title keywords
        const creators = item.getCreators()?.map((c: any) => c.firstName + " " + c.lastName).filter(Boolean);
        const tags = item.getTags()?.map((t: any) => t.tag);
        const type = item.getField("type");

        let searchQuery = `type:${type}`;
        if (tags && tags.length > 0) {
          searchQuery += ` tag:"${tags[0]}"`;
        }

        const result = await AgentEngine.execute({
          message: `Find items related to "${title}" in the library. Search for: ${searchQuery}`,
          context: { itemId },
        });
        log("Related items search:", result.content?.substring(0, 100));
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
