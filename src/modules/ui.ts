import { getLocaleID, getString } from "../utils/locale";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { ensureSidebarVisible, toggleSidebar } from "./sidebar";
import { setHtmlContent } from "./_dom";

export { registerItemPaneSection } from "./itemPaneSection";
export { registerNoteEditSection } from "./noteEditSection";

/** Track created stylesheet elements per window for cleanup */
const windowStyleSheets = new WeakMap<Window, HTMLLinkElement[]>();

/** Track created toolbar button elements per window for cleanup */
const windowToolbarButtons = new WeakMap<Window, Element[]>();

/** Track reader pane event listener to avoid duplication */
let readerPaneListenerAttached = false;

export function registerStyleSheet(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;
  const sheets: HTMLLinkElement[] = [];

  const styles = doc.createElement("link");
  styles.type = "text/css";
  styles.rel = "stylesheet";
  styles.href = `chrome://${_globalThis.addon.data.config.addonRef}/content/chat/react/leadero.css`;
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

export async function registerReaderItemPaneSection() {
  Zotero.ItemPaneManager.registerSection({
    paneID: "leadero-reader",
    pluginID: _globalThis.addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("item-section-reader-head-text"),
      icon: "chrome://leadero/content/icons/icon.svg",
    },
    sidenav: {
      l10nID: getLocaleID("item-section-reader-sidenav-tooltip"),
      icon: "chrome://leadero/content/icons/icon.svg",
    },
    onItemChange: ({ item, setEnabled, tabType }) => {
      setEnabled(tabType === "reader");
      return true;
    },
    onRender: ({ body, item }) => {
      setHtmlContent(body, `<div class="leadero-reader-container" data-item-id="${item.id}">
        <p>${getString("reader-hint")}</p>
        <div class="leadero-pane-actions">
          <div class="leadero-pane-btn leadero-pane-btn-primary" data-action="send-selection">${getString("reader-send-selection")}</div>
          <div class="leadero-pane-btn" data-action="ask-about-paper">${getString("reader-ask-about-paper")}</div>
        </div>
      </div>`);

      // Event delegation at document level — avoid listener accumulation on re-render
      if (!readerPaneListenerAttached) {
        readerPaneListenerAttached = true;
        (globalThis as any).document?.addEventListener("click", async (e: Event) => {
          const container = (e.target as HTMLElement).closest(".leadero-reader-container") as HTMLElement | null;
          if (!container) return;
          const actionEl = (e.target as HTMLElement).closest("[data-action]") as HTMLElement | null;
          if (!actionEl) return;
          const action = actionEl.dataset.action;
          const itemId = parseInt(container.dataset.itemId || "0", 10);
          if (!itemId) return;

          if (action === "send-selection") {
            try {
              const win = Zotero.getMainWindow();
              const tabID = (win as any).Zotero_Tabs?.selectedID;
              const reader = (Zotero as any).Reader.getByTabID(tabID);
              if (!reader?._iframeWindow) return;
              const sel = reader._iframeWindow.getSelection();
              const text = sel?.toString()?.trim();
              if (!text) return;
              ensureSidebarVisible(win, 'reader');
              win.dispatchEvent(new win.CustomEvent('leadero:readerAction', {
                detail: { action: 'ask', text, itemId },
              }));
            } catch {
              // Reader access may fail
            }
          } else if (action === "ask-about-paper") {
            try {
              const win = Zotero.getMainWindow();
              ensureSidebarVisible(win, 'reader');
              win.dispatchEvent(new win.CustomEvent('leadero:readerAction', {
                detail: { action: 'ask', text: '', itemId },
              }));
            } catch {}
          }
        });
      }
    },
  });
}

export function registerToolbarButton(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;

  const tabsToolbar = doc.getElementById("zotero-tabs-toolbar");
  if (!tabsToolbar) {
    return;
  }

  // Prevent duplicate buttons on hot-reload or multiple window loads
  if (doc.getElementById("leadero-toolbar-button")) {
    return;
  }

  const btn = doc.createXULElement("toolbarbutton");
  btn.setAttribute("id", "leadero-toolbar-button");
  btn.setAttribute("class", "zotero-tb-button");
  btn.setAttribute("tooltiptext", getString("tools-open-chat") || "Open Leadero Chat");
  // Use embedded addon icon instead of Zotero chrome URL
  btn.setAttribute(
    "style",
    "list-style-image: url('chrome://leadero/content/icons/icon.svg')",
  );

  let clickTimer: ReturnType<typeof setTimeout> | null = null;
  btn.addEventListener("click", (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.detail === 2) {
      // Double-click → open standalone window
      if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; }
      chatWindowManager.openChat();
    } else if (clickTimer) {
      // Rapid second click, treat as double-click
      clearTimeout(clickTimer);
      clickTimer = null;
      chatWindowManager.openChat();
    } else {
      // Single click (with delay to detect potential double-click)
      clickTimer = setTimeout(() => {
        clickTimer = null;
        const location = (win as any).Zotero_Tabs?.selectedType === 'library' ? 'library' : 'reader';
        toggleSidebar(win, location);
      }, 250);
    }
  });

  tabsToolbar.appendChild(btn);
  windowToolbarButtons.set(win, [btn]);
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
