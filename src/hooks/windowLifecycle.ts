import {
  registerStyleSheet,
  unregisterStyleSheet,
  registerToolbarButton,
  unregisterToolbarButton,
} from "../modules/ui";
import { registerMenus, unregisterMenus, registerToolsMenu, unregisterToolsMenu } from "../modules/menuManager";
import { registerCollectionMenu, unregisterCollectionMenu } from "../ui/MenuRegistration";
import { registerSidebar, unregisterSidebar } from "../modules/sidebar";
import { registerReaderSections, unregisterReaderSections } from "../modules/readerSections";
import { registerReaderContextMenu } from "../modules/readerContextMenu";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import shortcutManager, { registerDefaultShortcuts } from "../ui/shortcuts/ShortcutManager";
import ReaderIntegration from "../ui/ReaderIntegration";
import { safeRegister } from "../utils/safeRegister";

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

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  win.MozXULElement.insertFTLIfNeeded(
    `${_globalThis.addon.data.config.addonRef}-addon.ftl`,
  );

  // Each registration is isolated so one failure can't abort the rest of
  // window setup (host fault tolerance). Reader.registerEventListener is
  // version-sensitive — guard with feature detection via safeRegister.
  await safeRegister("StyleSheet", () => registerStyleSheet(win));
  await safeRegister("ToolbarButton", () => registerToolbarButton(win));
  await safeRegister("Sidebar", () => registerSidebar(win));
  await safeRegister("ReaderSections", () => registerReaderSections(win));
  await safeRegister("Menus", () => registerMenus(win));
  await safeRegister("ToolsMenu", () => registerToolsMenu(win));
  await safeRegister("ReaderIntegration", () => ReaderIntegration.registerAll());
  await safeRegister("ReaderContextMenu", () => registerReaderContextMenu());

  await safeRegister("CollectionMenu", () => registerCollectionMenu(win));

  // NOTE: CSS is loaded per-window via registerStyleSheet(win) above.
  // Removed global AUTHOR_SHEET registration to prevent CSS leaking into
  // other plugins' documents and Zotero's native UI.

  // Pre-load React bundle in main window (shared by chat windows)
  preloadReactBundle(win);

  await safeRegister("ChatWindowManager", () => chatWindowManager.initialize());
  await safeRegister("ShortcutManager", () => {
    shortcutManager.initialize();
    registerDefaultShortcuts();
  });

  // Initialize reading time tracker for this window
  try {
    const readingTimeTracker = (await import("../core/reading/ReadingTimeTracker")).default;
    readingTimeTracker.initializeWindow(win);
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeTracker window init failed: " + e);
  }
}

async function onMainWindowUnload(win: Window): Promise<void> {
  try {
    const readingTimeTracker = (await import("../core/reading/ReadingTimeTracker")).default;
    readingTimeTracker.destroyWindow(win);
  } catch (e) { Zotero.debug("[Leadero] ReadingTimeTracker window cleanup error: " + e); }

  // H-13: Gecko's nsWindowMediator unregisters a window only AFTER
  // OnCloseWindow fires, so during this unload callback the closing window
  // is STILL in getMainWindows() — the old `length === 0` check never held
  // and the quit flush never ran. Exclude the closing window instead.
  const otherMainWindows = Zotero.getMainWindows().filter((w: any) => w !== win);
  const isLastWindow = otherMainWindows.length === 0;

  unregisterSidebar(win);
  // M-12: reader sections and ReaderIntegration register on process-global
  // singletons (Zotero.Reader) — unregistering them from ANY window's unload
  // would strip reader UI from all remaining windows. Only tear them down
  // when the LAST main window is closing.
  if (isLastWindow) {
    unregisterReaderSections();
  }
  unregisterToolbarButton(win);
  unregisterStyleSheet(win);
  unregisterToolsMenu(win);
  unregisterMenus(win);
  unregisterCollectionMenu(win);
  if (isLastWindow) {
    ReaderIntegration.unregisterAll();
  }

  // On the last main window closing, the application is quitting. The plugin's
  // shutdown() is skipped for APP_SHUTDOWN (bootstrap.js returns early), so
  // flush the in-memory data buffers and stop the remote-exec daemon here to
  // avoid losing buffered data / orphaning the daemon. The OS reclaims the rest
  // (memory, listeners, handles) on process exit.
  try {
    if (isLastWindow) {
      await flushCriticalState();
    }
  } catch (e) { Zotero.debug("[Leadero] Critical flush on quit failed: " + e); }
}

/**
 * Flush in-memory data buffers to the DB and stop the remote-exec daemon.
 * Safe to call on the normal quit path (last window unload) and also used as a
 * fallback for the APP_SHUTDOWN bypass. Best-effort — each step is isolated.
 */
async function flushCriticalState(): Promise<void> {
  // Token usage buffer
  try {
    const tokenUsageStore = (await import("../core/ai/TokenUsageStore")).default;
    if (tokenUsageStore && typeof tokenUsageStore.destroy === "function") {
      await tokenUsageStore.destroy();
    }
  } catch (e) { Zotero.debug("[Leadero] TokenUsageStore flush error: " + e); }

  // Reading time buffer
  try {
    const readingTimeStore = (await import("../core/reading/ReadingTimeStore")).default;
    if (readingTimeStore && typeof readingTimeStore.destroy === "function") {
      await readingTimeStore.destroy();
    }
  } catch (e) { Zotero.debug("[Leadero] ReadingTimeStore flush error: " + e); }

  // AI cache periodic save
  try {
    const AICache = (await import("../core/cache/AICache")).default;
    if (AICache && typeof AICache.flushNow === "function") {
      await AICache.flushNow();
    } else if (AICache && typeof AICache.stopPeriodicSave === "function") {
      AICache.stopPeriodicSave();
    }
  } catch (e) { Zotero.debug("[Leadero] AICache flush error: " + e); }

  // Remote-exec daemon (only if it was ever started)
  try {
    const { default: remoteExecManager } = await import("../core/remote/RemoteExecManager");
    if (remoteExecManager && typeof remoteExecManager.destroy === "function") {
      await remoteExecManager.destroy();
    }
  } catch (e) { Zotero.debug("[Leadero] RemoteExec flush error: " + e); }
}

export { onMainWindowLoad, onMainWindowUnload };
