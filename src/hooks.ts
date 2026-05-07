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
import { registerMenus, unregisterMenus, registerToolsMenu, unregisterToolsMenu, getSelectedItemIds } from "./modules/menuManager";
import { executeSkill } from "./core/skill/builtin/registry";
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
import RetractionAdapter from "./core/zotero/retractionAdapter";
import DuplicateAdapter from "./core/zotero/duplicateAdapter";
import AutoActions from "./core/AutoActions";

// Multi-Agent System
import AgentSessionManager from "./core/agent/AgentSessionManager";
import { getPref, setPrefDynamic, getPrefDynamic } from "./utils/prefs";

import ClaudeCodeAdapter from "./core/claude/ClaudeCodeAdapter";
import providerHealthChecker from "./core/search/ProviderHealthChecker";
import hookManager from "./core/hooks/HookManager";
import { registerContextPane } from "./modules/contextPane";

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

    // 1.1 Chat History Store (creates chat-specific DB tables)
    await chatHistoryStore.initialize();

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

    // 2. AI Providers are now dynamically managed via ConfigManager
    //    No static registration needed — getProviderForFeature() resolves on demand

    // 3. Soul system
    await SoulManager.initialize();

    // Sync AppState with actual soul
    const activeSoulId = SoulManager.getActiveSoulId();
    appStateManager.setCurrentSoul(activeSoulId);

    // 3.5. Task system
    await TaskManager.init();

    // 3.5.1 Initialize HookManager (subscribe to agent events)
    hookManager.initialize();

    // 3.6. Multi-Agent System (AgentSessionManager)
    try {
      await AgentSessionManager.initialize();
    } catch (e) {
      // Agent system optional - continue if fails
    }

    // 4. Skill system (tools + workflow skills)
    await SkillManager.initialize();

    // 4.0.1 Run provider health checks so API-based search tools become visible
    try { providerHealthChecker.runAllTests(); } catch (e) { Zotero.debug("[Leadero] Provider health check failed: " + e); }

    // 4.1 MCP Client — connect to external MCP servers (optional)
    let mcpManager: MCPManager | null = null;
    if (getPrefDynamic("mcp.client.enabled")) {
      try {
        await mcpClient.initialize();
        mcpManager = new MCPManager(mcpClient);
      } catch (e) {
        Zotero.debug("[Leadero] MCP client init failed: " + e);
      }
    }

    // 4.2 Prompt templates
    await promptTemplateManager.initialize();

    // 4.2 Research system (AutoDeepResearch)
    try {
      const ResearchOrchestratorModule = await import("./core/research/ResearchOrchestrator");
      await ResearchOrchestratorModule.default.getInstance().initialize();

      // 4.3 Dictionary manager for segmentation
      const DictionaryManagerModule = await import("./core/research/DictionaryManager");
      await DictionaryManagerModule.default.initialize();
    } catch (e) {
      Zotero.debug("[Leadero] Research system init failed: " + e);
    }

    // 5. Channels
    await ChannelManager.initialize();

    // 6.5 Initialize AI enhancements
    RelationManager; // Initialize relation manager
    FulltextSearch; // Initialize fulltext search
    AutoAnalyzer.updateConfig({
      analyzeOnNew: getPref("autoAnalyze.new") || false,
      analyzeOnTagChange: getPref("autoAnalyze.tagChange") || false,
      analyzeOnAnnotation: getPref("autoAnalyze.annotation") || false,
      delay: getPref("autoAnalyze.delay") || 2000,
      autoScan: getPref("autoScan.enabled") as boolean,
      autoScanCreateNote: getPref("autoScan.createNote") as boolean,
      autoMinerU: getPref("pdfParser.mineru.autoWatch") as boolean,
    });

    AutoActions.updateConfig({
      retractionCheckOnNew: getPref("autoActions.retractionCheck") as boolean,
      annotationTagSync: getPref("autoActions.annotationTagSync") as boolean,
      duplicateCheckOnNew: getPref("autoActions.duplicateCheck") as boolean,
      delay: getPref("autoActions.delay") as number || 3000,
      retractionTagName: getPref("autoActions.retractionTagName") as string || "retracted",
    });

    // 6.6 Initialize new Zotero 8 API integrations
    await noteTemplate.initialize(); // Note template system
    // registerContextPane() — disabled: redundant with toolbar button + sidebar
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
    }

    // DiagramRenderer: loaded on demand in ChatWindow (needs iframe HTML document)

    // 6.10 Initialize Agent Router (after SoulManager)
    try {
      await agentRouter.initialize();
    } catch (e) {
      Zotero.debug("[Leadero] Agent Router init failed: " + e);
    }

    // 6.11 Initialize Cron Scheduler (after Agent Router)
    if (getPref("cron.enabled")) {
      try {
        await cronScheduler.initialize();
        cronScheduler.start();
      } catch (e) {
        Zotero.debug("[Leadero] Cron Scheduler init failed: " + e);
      }
    }

    // 6.12 Initialize SkillHub
    try {
      await skillHub.initialize();
    } catch (e) {
      Zotero.debug("[Leadero] SkillHub init failed: " + e);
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
      }
    }

  } catch (e) {
    Zotero.debug("[Leadero] Startup subsystems initialization error: " + e);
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

  _globalThis.addon.data.initialized = true;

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

  // Register CSS globally via nsIStyleSheetService (like beaver)
  loadGlobalStylesheet();

  // Pre-load React bundle in main window (shared by chat windows, like beaver)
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
        const exported = await chatHistoryStore.exportAllSessions(undefined, "json");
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

    default:
      // Unknown preference event - ignore
  }
}

// ==================== Shortcuts Handler ====================

/**
 * Show batch operation result in chat window
 */
async function showBatchResult(title: string, result: any): Promise<void> {
  const chatWin = await chatWindowManager.openChat();
  if (!chatWin) return;
  await new Promise(r => setTimeout(r, 500));
  const failed = result.results?.filter((r: any) => !r.success).length || 0;
  const changed = result.results?.filter((r: any) => r.changed || r.renamed || r.wasConverted).length || 0;
  await chatWin.addSystemMessage(
    `**${title}**\n\n` +
    `Total: ${result.total} | Succeeded: ${result.succeeded} | Failed: ${result.failed}` +
    (changed > 0 ? ` | Changed: ${changed}` : "") +
    (failed > 0
      ? `\n\nErrors:\n${result.results.filter((r: any) => !r.success).slice(0, 5).map((r: any) => `- [${r.itemId}] ${r.error}`).join("\n")}`
      : "\n\nAll operations completed successfully.")
  );
}

/**
 * Handle keyboard shortcuts and toolbar button actions
 */
async function onShortcuts(type: string) {
  switch (type) {
    case "openChat":
      await chatWindowManager.openChat();
      break;

    case "semanticSearch": {
      await chatWindowManager.openChat();
      const chat = chatWindowManager.getActiveChat();
      if (chat) {
        const input = (chat as any).inputElement as HTMLTextAreaElement | null;
        if (input) input.focus();
      }
      break;
    }

    case "openProfile": {
      const wm = Components.classes["@mozilla.org/appshell/window-mediator;1"]
        .getService(Components.interfaces.nsIWindowMediator);
      const mainWindow = wm.getMostRecentWindow("navigator:browser");
      if (mainWindow) {
        const profileWin = mainWindow.open(
          "chrome://leadero/content/profile/profileWindow.html",
          "leadero-profile-window",
          "chrome=yes,centerscreen,resizable,width=900,height=600",
        );
        if (profileWin) {
          profileWin.addEventListener("load", async () => {
            const { ProfileWindow } = await import("./ui/profile/ProfileWindow");
            const pw = new ProfileWindow(profileWin);
            await pw.initialize();
          }, { once: true });
        }
      }
      break;
    }

    // === Batch Operations (no AI, direct execution) ===
    case "batchNormalize": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.batchNormalizeMetadata({ itemIds: ids });
      await showBatchResult("Normalize Metadata", result);
      break;
    }
    case "batchCheckAttachments": {
      const result = await executeSkill.batchCheckAttachments({ maxResults: 200 });
      const cw1 = await chatWindowManager.openChat();
      if (!cw1) break;
      await new Promise(r => setTimeout(r, 500));
      await cw1.addSystemMessage(
        `**Attachment Check Results**\n\n` +
        `Scanned: ${result.scanned} items\n` +
        `Issues found: ${result.problemItems.length}\n` +
        `  - Missing files: ${result.issues.missing}\n` +
        `  - Empty content type: ${result.issues.emptyType}\n\n` +
        (result.problemItems.length > 0
          ? result.problemItems.slice(0, 20).map((p: any) =>
              `- [${p.parentId}] ${p.parentTitle}: ${p.attachmentTitle} (${p.issues.join(", ")})`
            ).join("\n")
          : "No issues found.")
      );
      break;
    }
    case "batchRenameAttachments": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.batchRenameAttachments({ itemIds: ids });
      await showBatchResult("Rename Attachments", result);
      break;
    }
    case "mergeDuplicates": {
      const result = await executeSkill.mergeAllDuplicates({ dryRun: true });
      const cw2 = await chatWindowManager.openChat();
      if (!cw2) break;
      await new Promise(r => setTimeout(r, 500));
      if (result.sets && result.sets.length > 0) {
        const list = result.sets.map((s: any) =>
          `Set ${s.setID}: ${s.items.map((i: any) => `[${i.id}] ${i.title} (${i.year || "N/A"})`).join(" / ")}`
        ).join("\n");
        await cw2.addSystemMessage(
          `**Duplicate Detection** (dry-run)\n\nFound ${result.total} duplicate sets:\n\n${list}\n\nTo merge, use: batch-merge-duplicates with dryRun=false`
        );
      } else {
        await cw2.addSystemMessage("**Duplicate Detection**: No duplicates found.");
      }
      break;
    }
    case "batchFormatCreators": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const Services = (globalThis as any).Services || (Zotero as any).Services;
      const prompts = Services.getStringBundle("chrome://zotero/locale/zotero.properties");
      const format = prompts?.GetStringFromName ? "1" :
        (Services as any)?.prompt?.confirm ? "0" : "0";
      const choices = [
        { key: "0", format: "last-first" as const, label: "LastName, FirstName (e.g. Smith, John)" },
        { key: "1", format: "first-last" as const, label: "FirstName LastName (e.g. John Smith)" },
        { key: "2", format: "initial-last" as const, label: "F. LastName (e.g. J. Smith)" },
      ];
      const selected = choices.find(c => c.key === format) || choices[0];
      const result = await executeSkill.batchFormatCreators({ itemIds: ids, format: selected.format });
      await showBatchResult("Format Creators", result);
      break;
    }
    case "batchReplaceField": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw4 = await chatWindowManager.openChat();
      if (!cw4) break;
      await new Promise(r => setTimeout(r, 300));
      await cw4.addSystemMessage(
        `**Batch Replace Field** — ${ids.length} item(s) selected.\n\n` +
        "Tell me what to replace:\n" +
        "- Field: title, abstractNote, DOI, url, publicationTitle, volume, issue, pages, etc.\n" +
        "- Search text and replacement text\n\n" +
        "Example: \"Replace 'old' with 'new' in the title field\""
      );
      break;
    }
    case "batchMoveAttachments": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw5 = await chatWindowManager.openChat();
      if (!cw5) break;
      await new Promise(r => setTimeout(r, 300));
      await cw5.addSystemMessage(
        `**Batch Move Attachments** — ${ids.length} item(s) selected.\n\n` +
        "Modes:\n" +
        "- **linked-to-embedded**: Convert linked files to stored copies\n" +
        "- **embedded-to-linked**: Move stored copies to linked files\n" +
        "- **relink**: Fix broken linked file paths\n\n" +
        "Example: \"Convert all attachments from embedded to linked\""
      );
      break;
    }

    // === Analysis & Recommendation (no AI, direct execution) ===
    case "suggestTags": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const results: any[] = [];
      for (const id of ids.slice(0, 20)) {
        try {
          const r = await executeSkill.suggestTags({ itemId: id });
          results.push(r);
        } catch (e: any) {
          results.push({ itemId: id, error: e.message });
        }
      }
      const cw6 = await chatWindowManager.openChat();
      if (!cw6) break;
      await new Promise(r => setTimeout(r, 500));
      const lines = results.map((r: any) => {
        const item = Zotero.Items.get(r.itemId);
        const title = item ? item.getField("title") : `Item ${r.itemId}`;
        if (r.error) return `- **${title}**: Error - ${r.error}`;
        const tags = r.suggestions.map((s: any) => `${s.tag} (${(s.score * 100).toFixed(0)}%)`).join(", ");
        return `- **${title}**: ${tags || "No suggestions"}`;
      }).join("\n");
      await cw6.addSystemMessage(`**Tag Suggestions**\n\n${lines}`);
      break;
    }
    case "findBacklinks": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const results: any[] = [];
      for (const id of ids.slice(0, 5)) {
        try {
          const r = await executeSkill.findBacklinks({ itemId: id, includeTransitive: false });
          results.push(r);
        } catch (e: any) {
          results.push({ itemId: id, error: e.message });
        }
      }
      const cw7 = await chatWindowManager.openChat();
      if (!cw7) break;
      await new Promise(r => setTimeout(r, 500));
      const lines = results.map((r: any) => {
        const item = Zotero.Items.get(r.itemId);
        const title = item ? item.getField("title") : `Item ${r.itemId}`;
        if (r.error) return `- **${title}**: Error - ${r.error}`;
        if (r.backlinks.length === 0) return `- **${title}**: No backlinks found`;
        const bl = r.backlinks.map((b: any) => `  - [${b.itemId}] ${b.title} (${b.relationType})`).join("\n");
        return `- **${title}** (${r.total} backlinks):\n${bl}`;
      }).join("\n");
      await cw7.addSystemMessage(`**Backlinks**\n\n${lines}`);
      break;
    }
    case "researchTrends": {
      const result = await executeSkill.researchTrends({});
      const cw8 = await chatWindowManager.openChat();
      if (!cw8) break;
      await new Promise(r => setTimeout(r, 500));
      let report = `**Research Trends** (${result.totalItems} items)\n\n`;
      if (result.yearDistribution) {
        report += "**Publication Years:**\n" + result.yearDistribution.map((y: any) => `${y.year}: ${y.count}`).join(" | ") + "\n\n";
      }
      if (result.typeDistribution) {
        report += "**Item Types:**\n" + result.typeDistribution.map((t: any) => `${t.type}: ${t.count}`).join(" | ") + "\n\n";
      }
      if (result.topAuthors) {
        report += "**Top Authors:**\n" + result.topAuthors.map((a: any) => `${a.name} (${a.count})`).join(", ") + "\n\n";
      }
      if (result.topTags) {
        report += "**Top Tags:**\n" + result.topTags.slice(0, 15).map((t: any) => `${t.tag} (${t.count})`).join(", ") + "\n";
      }
      await cw8.addSystemMessage(report);
      break;
    }
    case "smartRecommend": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.recommendPapers({ itemId: ids[0], strategy: "hybrid" });
      const cw9 = await chatWindowManager.openChat();
      if (!cw9) break;
      await new Promise(r => setTimeout(r, 500));
      if (result.recommendations.length === 0) {
        await cw9.addSystemMessage("**Smart Recommend**: No similar papers found.");
      } else {
        const list = result.recommendations.map((r: any) => `- [${r.itemId}] ${r.title} (${r.firstCreator}) [${r.matchedBy}]`).join("\n");
        await cw9.addSystemMessage(`**Recommended Papers** (for: ${ids[0]})\n\n${list}`);
      }
      break;
    }
    case "smartSummary": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw10 = await chatWindowManager.openChat();
      if (!cw10) break;
      await new Promise(r => setTimeout(r, 500));
      for (const id of ids.slice(0, 3)) {
        const r = await executeSkill.summarizePaper({ itemId: id, mode: "extractive" });
        await cw10.addSystemMessage(
          `**${r.title}** (${r.firstCreator}, ${r.date})\n\n${r.summary}`
        );
      }
      break;
    }
    case "buildGraph": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.buildRelationshipGraph({ seedItemIds: ids, depth: 1, maxNodes: 30 });
      const cw11 = await chatWindowManager.openChat();
      if (!cw11) break;
      await new Promise(r => setTimeout(r, 500));
      let graphMsg = `**Relationship Graph** (${result.totalNodes} nodes, ${result.totalEdges} edges)\n\n`;
      // Generate Mermaid diagram
      const typeColors: Record<string, string> = { item: "", author: "((...))", tag: "{{...}}", journal: "[[...]]", publisher: "[...]" };
      const typeStyles: Record<string, string> = {
        item: "", author: "fill:#bbf,stroke:#333,stroke-width:1px",
        tag: "fill:#f9f,stroke:#333,stroke-width:1px",
        journal: "fill:#fdb,stroke:#333,stroke-width:1px",
        publisher: "fill:#bfb,stroke:#333,stroke-width:1px",
      };
      graphMsg += "```mermaid\ngraph LR\n";
      const edgeTypes = new Set<string>();
      for (const e of result.edges.slice(0, 60)) {
        const src = result.nodes.find((n: any) => n.id === e.source);
        const tgt = result.nodes.find((n: any) => n.id === e.target);
        if (src && tgt) {
          const srcLabel = src.title.length > 25 ? src.title.substring(0, 22) + "..." : src.title;
          const tgtLabel = tgt.title.length > 25 ? tgt.title.substring(0, 22) + "..." : tgt.title;
          const srcId = src.id.replace(/[^a-zA-Z0-9]/g, "_");
          const tgtId = tgt.id.replace(/[^a-zA-Z0-9]/g, "_");
          graphMsg += `  ${srcId}["${srcLabel}"] -->|${e.type}| ${tgtId}["${tgtLabel}"]\n`;
          edgeTypes.add(e.type);
        }
      }
      graphMsg += "```\n";
      await cw11.addSystemMessage(graphMsg);
      break;
    }
    case "askPaper": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw12 = await chatWindowManager.openChat();
      if (!cw12) break;
      await new Promise(r => setTimeout(r, 300));
      await cw12.addSystemMessage(
        "**Full-text Q&A** — Ask any question about the selected paper(s).\n\n" +
        "Type your question in the chat, e.g.:\n" +
        "- \"What methodology did they use?\"\n" +
        "- \"What are the main limitations?\"\n" +
        "- \"How does this compare to prior work?\""
      );
      break;
    }
    case "scorePaper": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cwScore = await chatWindowManager.openChat();
      if (!cwScore) break;
      await new Promise(r => setTimeout(r, 500));
      for (const id of ids.slice(0, 3)) {
        const r = await executeSkill.scorePaper({ itemId: id });
        const item = Zotero.Items.get(id);
        const title = item ? item.getField("title") : `Item ${id}`;
        if (r.error) {
          await cwScore.addSystemMessage(`- **${title}**: Error - ${r.error}`);
        } else {
          const dims = r.dimensions
            ? Object.entries(r.dimensions).map(([k, v]) => `${k}: ${v}`).join(", ")
            : "";
          await cwScore.addSystemMessage(
            `**${title}** — Overall: ${r.overall ?? "N/A"} (${r.method})\n${dims ? "  " + dims : ""}`
          );
        }
      }
      break;
    }
    case "recommendJournals": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cwJ = await chatWindowManager.openChat();
      if (!cwJ) break;
      await new Promise(r => setTimeout(r, 300));
      await cwJ.addSystemMessage("**Journal Recommendation** — Analyzing selected paper(s)...\n");
      for (const id of ids.slice(0, 3)) {
        const item = Zotero.Items.get(id);
        const title = item ? item.getField("title") : `Item ${id}`;
        try {
          const r = await executeSkill.recommendJournals({ itemId: id });
          if (r.journals?.length > 0) {
            const list = r.journals.slice(0, 5).map((j: any) => `- **${j.name}** (IF: ${j.impactFactor ?? "N/A"}, ${j.matchReason ?? ""})`).join("\n");
            await cwJ.addSystemMessage(`**${title}**\n${list}`);
          } else {
            await cwJ.addSystemMessage(`**${title}**: No journals found.`);
          }
        } catch (e: any) {
          await cwJ.addSystemMessage(`**${title}**: Error - ${e.message}`);
        }
      }
      break;
    }

    // === Annotation Management (no AI, direct execution) ===
    case "syncAnnotationTags": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.syncAnnotationTagsToParent({ itemIds: ids, mode: "add" });
      const cw13 = await chatWindowManager.openChat();
      if (!cw13) break;
      await new Promise(r => setTimeout(r, 500));
      const lines = result.results.filter((r: any) => !r.error).map((r: any) => {
        const item = Zotero.Items.get(r.itemId);
        const title = item ? item.getField("title") : `Item ${r.itemId}`;
        const tags = r.newTags ? r.newTags.join(", ") : "";
        return tags ? `- **${title}**: +${tags}` : `- **${title}**: No new tags`;
      }).join("\n");
      await cw13.addSystemMessage(`**Sync Annotation Tags to Parent**\n\n${lines || "No changes needed."}`);
      break;
    }
    case "exportAnnotationsGrouped": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.exportAnnotationsGrouped({ itemIds: ids, groupBy: "color", format: "markdown" });
      const cw14 = await chatWindowManager.openChat();
      if (!cw14) break;
      await new Promise(r => setTimeout(r, 500));
      await cw14.addSystemMessage(`**Grouped Annotations** (by color, ${result.total} annotations)\n\n${result.content}`);
      break;
    }
    case "exportAnnotationsStructured": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.exportAnnotationsStructured({ itemIds: ids, format: "csv" });
      const cw15 = await chatWindowManager.openChat();
      if (!cw15) break;
      await new Promise(r => setTimeout(r, 500));
      await cw15.addSystemMessage(
        `**Structured Export** (${result.total} annotations)\n\nCSV preview (first 5 rows):\n${result.content.split("\n").slice(0, 6).join("\n")}\n\nFull export saved. Use the AI to export in other formats (markdown, json, tsv).`
      );
      break;
    }
    case "exportImageAnnotations": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const result = await executeSkill.exportImageAnnotations({ itemIds: ids });
      const cw16 = await chatWindowManager.openChat();
      if (!cw16) break;
      await new Promise(r => setTimeout(r, 500));
      const lines = result.results.map((r: any) => {
        if (r.error) return `- Item ${r.itemId}: Error - ${r.error}`;
        return `- Item ${r.itemId}: ${r.exported} image notes created`;
      }).join("\n");
      await cw16.addSystemMessage(`**Export Image Annotations**\n\n${lines}`);
      break;
    }
    case "detectExternalAnnotations": {
      const result = await executeSkill.detectExternalAnnotations({});
      const cw17 = await chatWindowManager.openChat();
      if (!cw17) break;
      await new Promise(r => setTimeout(r, 500));
      if (result.items.length === 0) {
        await cw17.addSystemMessage("**External Annotations**: No external annotations found in the 50 most recently modified items.");
      } else {
        const lines = result.items.map((i: any) =>
          `- **${i.title}**: ${i.externalCount} external annotation(s) by "${i.authorName}"`
        ).join("\n");
        await cw17.addSystemMessage(`**External Annotations Detected** (${result.total} items)\n\n${lines}`);
      }
      break;
    }

    // === Quick Actions (LLM-free) ===
    case "checkRetraction": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw18 = await chatWindowManager.openChat();
      if (!cw18) break;
      await new Promise(r => setTimeout(r, 500));
      await cw18.addSystemMessage(`**Retraction Check** — checking ${Math.min(ids.length, 20)} item(s)...\n`);
      await RetractionAdapter.checkItem(ids[0]); // triggers init internally
      const retractionResults: any[] = [];
      for (const id of ids.slice(0, 20)) {
        try {
          const r = await RetractionAdapter.checkItem(id);
          const item = Zotero.Items.get(id);
          retractionResults.push({
            id,
            title: item ? item.getField("title") : `Item ${id}`,
            isRetracted: r.isRetracted,
            reason: r.reason,
            source: r.source,
          });
        } catch (e: any) {
          retractionResults.push({ id, error: e.message });
        }
      }
      const retracted = retractionResults.filter(r => r.isRetracted);
      const clean = retractionResults.filter(r => !r.isRetracted && !r.error);
      let retMsg = `Checked: ${retractionResults.length} | Retracted: ${retracted.length} | Clean: ${clean.length}`;
      if (retracted.length > 0) {
        retMsg += `\n\n**Retracted:**\n`;
        retMsg += retracted.map(r =>
          `- [${r.id}] **${r.title}**: ${r.reason} (${r.source})`
        ).join("\n");
      } else {
        retMsg += `\n\nAll checked items are clean.`;
      }
      await cw18.addSystemMessage(retMsg);
      break;
    }
    case "findPdf": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw19 = await chatWindowManager.openChat();
      if (!cw19) break;
      await new Promise(r => setTimeout(r, 500));
      await cw19.addSystemMessage(`**Finding PDFs** for ${Math.min(ids.length, 5)} item(s)...\n`);
      for (const id of ids.slice(0, 5)) {
        try {
          const result = await executeSkill.findAndAttachPDF({ itemId: id });
          const item = Zotero.Items.get(id);
          const title = item ? item.getField("title") : `Item ${id}`;
          if (result.success) {
            await cw19.addSystemMessage(`- [${id}] **${title}**: PDF attached`);
          } else {
            await cw19.addSystemMessage(`- [${id}] **${title}**: ${result.reason || "PDF not found"}`);
          }
        } catch (e: any) {
          await cw19.addSystemMessage(`- [${id}] Error: ${e.message}`);
        }
      }
      break;
    }
    case "libraryHealthCheck": {
      const cw20 = await chatWindowManager.openChat();
      if (!cw20) break;
      await new Promise(r => setTimeout(r, 500));

      // 1. Duplicate detection
      await cw20.addSystemMessage("**Library Health Check**\n\n**1/4 Duplicates...**");
      try {
        const dupResult = await DuplicateAdapter.findDuplicates(0, 50);
        if (dupResult.length === 0) {
          await cw20.addSystemMessage("  No duplicates found.");
        } else {
          const list = dupResult.slice(0, 10).map((s: any) =>
            `  Set ${s.setID}: ${s.items.map((i: any) => `[${i.id}] ${i.title}`).join(" / ")}`
          ).join("\n");
          await cw20.addSystemMessage(`  Found ${dupResult.length} duplicate set(s):\n${list}${dupResult.length > 10 ? "\n  ..." : ""}`);
        }
      } catch (e: any) {
        await cw20.addSystemMessage(`  Failed: ${e.message}`);
      }

      // 2. Missing PDFs
      await cw20.addSystemMessage("\n**2/4 Missing PDFs...**");
      try {
        const missResult = await executeSkill.listMissingPdfs({ maxResults: 20 });
        if (missResult.total === 0) {
          await cw20.addSystemMessage("  All items have PDFs.");
        } else {
          const list = missResult.items.slice(0, 10).map((i: any) =>
            `  - [${i.id}] ${i.title} (${i.firstCreator}, ${i.year || "N/A"})`
          ).join("\n");
          await cw20.addSystemMessage(`  ${missResult.total} item(s) missing PDFs:\n${list}${missResult.total > 10 ? "\n  ..." : ""}`);
        }
      } catch (e: any) {
        await cw20.addSystemMessage(`  Failed: ${e.message}`);
      }

      // 3. Attachment health
      await cw20.addSystemMessage("\n**3/4 Attachment Health...**");
      try {
        const attResult = await executeSkill.batchCheckAttachments({ maxResults: 100 });
        if (attResult.problemItems.length === 0) {
          await cw20.addSystemMessage("  All attachments are healthy.");
        } else {
          const list = attResult.problemItems.slice(0, 10).map((p: any) =>
            `  - [${p.parentId}] ${p.parentTitle}: ${p.issues.join(", ")}`
          ).join("\n");
          await cw20.addSystemMessage(
            `  ${attResult.problemItems.length} issue(s) (missing: ${attResult.issues.missing}, empty type: ${attResult.issues.emptyType}):\n${list}${attResult.problemItems.length > 10 ? "\n  ..." : ""}`
          );
        }
      } catch (e: any) {
        await cw20.addSystemMessage(`  Failed: ${e.message}`);
      }

      // 4. Retraction scan
      await cw20.addSystemMessage("\n**4/4 Retractions...**");
      try {
        const retResult = await RetractionAdapter.scanLibrary(0);
        if (retResult.retracted === 0) {
          await cw20.addSystemMessage("  No retracted items found.");
        } else {
          const list = retResult.items.slice(0, 10).map((i: any) =>
            `  - [${i.id}] ${i.title} (${i.doi || "no DOI"}): ${i.reason}`
          ).join("\n");
          await cw20.addSystemMessage(`  ${retResult.retracted} retracted item(s):\n${list}${retResult.retracted > 10 ? "\n  ..." : ""}`);
        }
      } catch (e: any) {
        await cw20.addSystemMessage(`  Failed: ${e.message}`);
      }

      await cw20.addSystemMessage("\n**Health check complete.**");
      break;
    }

    // === Export ===
    case "exportNoteAsDocx": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const { MarkdownToDocConverter } = await import("./core/export/MarkdownToDocConverter");
      const { exportBinaryToFile } = await import("./utils/filePicker");
      for (const id of ids.slice(0, 10)) {
        try {
          const item = Zotero.Items.get(id);
          if (!item || !item.isNote()) continue;
          const noteContent = item.getNote() || "";
          const uint8array = await MarkdownToDocConverter.convert(noteContent);
          const filePath = await exportBinaryToFile(uint8array, `${item.getField("title") || "note"}.docx`);
          const cw21 = await chatWindowManager.openChat();
          if (cw21) {
            await new Promise(r => setTimeout(r, 300));
            await cw21.addSystemMessage(filePath
              ? `**Export Note**: Saved as \`${filePath}\``
              : `**Export Note**: Cancelled.`);
          }
        } catch (e: any) {
          const cw22 = await chatWindowManager.openChat();
          if (cw22) {
            await new Promise(r => setTimeout(r, 300));
            await cw22.addSystemMessage(`**Export Note**: Failed — ${e.message}`);
          }
        }
      }
      break;
    }
    case "exportNotes": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cwEN = await chatWindowManager.openChat();
      if (!cwEN) break;
      await new Promise(r => setTimeout(r, 500));
      try {
        const result = await executeSkill.exportNotes({ itemId: ids[0], format: "markdown" });
        const content = (result as any).content ?? (result as any).notes ?? "";
        await cwEN.addSystemMessage(`**Export Notes**\n\n${String(content).slice(0, 3000)}${String(content).length > 3000 ? "\n\n(truncated — use AI to export full content)" : ""}`);
      } catch (e: any) {
        await cwEN.addSystemMessage(`**Export Notes**: Failed — ${e.message}`);
      }
      break;
    }
    case "exportBibtex": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cwEB = await chatWindowManager.openChat();
      if (!cwEB) break;
      await new Promise(r => setTimeout(r, 500));
      try {
        const result = await executeSkill.exportBibtex({ itemIds: ids });
        const bibtex = (result as any).bibtex ?? "";
        await cwEB.addSystemMessage(`**BibTeX Export** (${ids.length} items)\n\n\`\`\`bibtex\n${bibtex.slice(0, 3000)}${bibtex.length > 3000 ? "\n... (truncated)" : ""}\n\`\`\``);
      } catch (e: any) {
        await cwEB.addSystemMessage(`**BibTeX Export**: Failed — ${e.message}`);
      }
      break;
    }

    // ── P2a: Broken shortcut fixes ──

    case "askLeadero": {
      const ids = getSelectedItemIds();
      const cw = await chatWindowManager.openChat();
      if (cw) {
        await new Promise(r => setTimeout(r, 300));
        if (ids.length > 0) {
          await cw.addSystemMessage(
            `**Ask About ${ids.length} Item(s)** — Type your question in the chat.`
          );
        }
      }
      break;
    }

    case "commandMode": {
      const cw = await chatWindowManager.openChat();
      if (cw) {
        await new Promise(r => setTimeout(r, 300));
        await cw.addSystemMessage(
          "**Command Mode** — This feature is coming soon.\n\n" +
          "Command mode will allow you to type direct commands (e.g., `tag:add ML`, `export:bibtex`) " +
          "without natural language wrapping."
        );
      }
      break;
    }

    case "summarize": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 500));
      for (const id of ids.slice(0, 3)) {
        const r = await executeSkill.summarizePaper({ itemId: id, mode: "extractive" });
        await cw.addSystemMessage(
          `**${r.title}** (${r.firstCreator}, ${r.date})\n\n${r.summary}`
        );
      }
      break;
    }

    case "generateNotes": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 300));
      await cw.addSystemMessage(
        `**Generating notes for ${ids.length} item(s)...**\n\nPlease wait while I create reading notes.`
      );
      break;
    }

    case "findRelated": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 500));
      for (const id of ids.slice(0, 3)) {
        const item = Zotero.Items.get(id);
        const title = item ? item.getField("title") : `Item ${id}`;
        try {
          const r = await executeSkill.findBacklinks({ itemId: id });
          const count = (r as any).backlinks?.length ?? 0;
          await cw.addSystemMessage(
            `**${title}** — ${count} backlink(s) found.`
          );
        } catch (e: any) {
          await cw.addSystemMessage(`**${title}**: ${e.message}`);
        }
      }
      break;
    }

    // ── P1: New menu item handlers ──

    case "importArticle": {
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 300));
      await cw.addSystemMessage(
        "**Import Article** — Paste a DOI, arXiv ID, PMID, ISBN, or URL to import.\n\n" +
        "Examples:\n" +
        "- `10.1038/s41586-021-03819-2`\n" +
        "- `arXiv:2301.07041`\n" +
        "- `https://doi.org/...`"
      );
      break;
    }

    case "fulltextQA": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 300));
      await cw.addSystemMessage(
        "**Full-text Q&A** — Ask any question about the selected paper(s).\n\n" +
        "Type your question in the chat, e.g.:\n" +
        "- \"What methodology did they use?\"\n" +
        "- \"What are the main limitations?\"\n" +
        "- \"How does this compare to prior work?\""
      );
      break;
    }

    case "formatCitation": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 500));
      for (const id of ids.slice(0, 5)) {
        const item = Zotero.Items.get(id);
        const title = item ? item.getField("title") : `Item ${id}`;
        try {
          const r = await executeSkill.formatCitation({ itemId: id });
          await cw.addSystemMessage(
            r.citation
              ? `**${title}**\n${r.citation}`
              : `**${title}**: Failed to generate citation.`
          );
        } catch (e: any) {
          await cw.addSystemMessage(`**${title}**: ${e.message}`);
        }
      }
      break;
    }

    case "generateBibliography": {
      const ids = getSelectedItemIds();
      if (ids.length === 0) return;
      const cw = await chatWindowManager.openChat();
      if (!cw) break;
      await new Promise(r => setTimeout(r, 500));
      try {
        const r = await executeSkill.generateBibliography({ itemIds: ids });
        await cw.addSystemMessage(
          r.bibliography
            ? `**Bibliography** (${ids.length} items, APA)\n\n${r.bibliography}`
            : `**Bibliography**: Failed to generate.`
        );
      } catch (e: any) {
        await cw.addSystemMessage(`**Bibliography**: ${e.message}`);
      }
      break;
    }

    default:
      // Unknown action type - ignore
  }
}

// ==================== Data Export/Import Helpers ====================

// ==================== Global CSS & React Bundle Loading (beaver pattern) ====================

/** Register leadero.css globally via nsIStyleSheetService (AUTHOR_SHEET, like beaver) */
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

/** Pre-load React bundle in the main window (shared by all chat windows, like beaver) */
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

  win.document.documentElement.appendChild(script);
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
