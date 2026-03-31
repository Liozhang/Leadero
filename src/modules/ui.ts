import { getLocaleID, getString } from "../utils/locale";
import ChatPanel from "../ui/ChatPanel";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { log, logError } from "../utils/logger";

/** Track created stylesheet elements per window for cleanup */
const windowStyleSheets = new WeakMap<Window, HTMLLinkElement[]>();

/** Track created toolbar button elements per window for cleanup */
const windowToolbarButtons = new WeakMap<Window, Element[]>();

export function registerStyleSheet(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;
  const sheets: HTMLLinkElement[] = [];

  const styles = doc.createElement("link");
  styles.type = "text/css";
  styles.rel = "stylesheet";
  styles.href = `chrome://${_globalThis.addon.data.config.addonRef}/content/css/chat.css`;
  doc.documentElement?.appendChild(styles);
  sheets.push(styles);

  const markdownStyles = doc.createElement("link");
  markdownStyles.type = "text/css";
  markdownStyles.rel = "stylesheet";
  markdownStyles.href = `chrome://${_globalThis.addon.data.config.addonRef}/content/css/markdown.css`;
  doc.documentElement?.appendChild(markdownStyles);
  sheets.push(markdownStyles);

  windowStyleSheets.set(win, sheets);
}

export function unregisterStyleSheet(win: Window): void {
  const sheets = windowStyleSheets.get(win);
  if (sheets) {
    for (const sheet of sheets) {
      sheet.remove();
    }
    windowStyleSheets.delete(win);
  }
}

export async function registerItemPaneSection() {
  Zotero.ItemPaneManager.registerSection({
    paneID: "zoteroclaw-chat",
    pluginID: _globalThis.addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("item-section-chat-head-text"),
      icon: "chrome://zotero/skin/16/universal/chat.svg",
    },
    sidenav: {
      l10nID: getLocaleID("item-section-chat-sidenav-tooltip"),
      icon: "chrome://zotero/skin/20/universal/chat.svg",
    },
    onRender: ({ body, item, editable, tabType }) => {
      // Use ChatPanel component instead of static HTML
      ChatPanel.initialize(body, item);
    },
  });
}

export async function registerReaderItemPaneSection() {
  Zotero.ItemPaneManager.registerSection({
    paneID: "zoteroclaw-reader",
    pluginID: _globalThis.addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("item-section-reader-head-text"),
      icon: "chrome://zotero/skin/16/universal/annotate.svg",
    },
    sidenav: {
      l10nID: getLocaleID("item-section-reader-sidenav-tooltip"),
      icon: "chrome://zotero/skin/20/universal/annotate.svg",
    },
    onItemChange: ({ item, setEnabled, tabType }) => {
      setEnabled(tabType === "reader");
      return true;
    },
    onRender: ({ body, item }) => {
      body.innerHTML = `<div class="zoteroclaw-reader-container">
        <p>${getString("reader-hint")}</p>
      </div>`;
    },
  });
}

export function registerToolbarButton(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;

  const tabsToolbar = doc.getElementById("zotero-tabs-toolbar");
  if (!tabsToolbar) {
    log("zotero-tabs-toolbar not found, skipping toolbar button");
    return;
  }

  const btn = doc.createXULElement("toolbarbutton");
  btn.setAttribute("id", "zoteroclaw-toolbar-button");
  btn.setAttribute("class", "zotero-tb-button");
  btn.setAttribute("tooltiptext", getString("tools-open-chat") || "Open Claw Chat");
  // Use embedded addon icon instead of Zotero chrome URL
  btn.setAttribute(
    "style",
    "list-style-image: url('chrome://zoteroclaw/content/icons/icon.svg')",
  );

  btn.addEventListener("command", () => {
    chatWindowManager.openChat();
  });

  tabsToolbar.appendChild(btn);
  windowToolbarButtons.set(win, [btn]);
  log("Claw toolbar button registered");
}

export function unregisterToolbarButton(win: Window) {
  const elements = windowToolbarButtons.get(win);
  if (elements) {
    for (const el of elements) {
      el.remove();
    }
    windowToolbarButtons.delete(win);
  }
}
