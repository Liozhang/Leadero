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

export { onMainWindowLoad, onMainWindowUnload };
