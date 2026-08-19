import { getString } from "../utils/locale";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { toggleSidebar } from "./sidebar";

/** Track created stylesheet elements per window for cleanup */
const windowStyleSheets = new WeakMap<Window, Element[]>();

/** Track created toolbar button elements per window for cleanup */
const windowToolbarButtons = new WeakMap<Window, Element[]>();

const HTML_NS = "http://www.w3.org/1999/xhtml";

export function registerStyleSheet(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;
  const sheets: Element[] = [];

  const markdownStyles = doc.createElementNS(HTML_NS, "link");
  markdownStyles.setAttribute("type", "text/css");
  markdownStyles.setAttribute("rel", "stylesheet");
  markdownStyles.setAttribute(
    "href",
    `chrome://${_globalThis.addon.data.config.addonRef}/content/css/markdown.css`,
  );
  doc.documentElement?.appendChild(markdownStyles);
  sheets.push(markdownStyles);

  // Item tree columns render in the XUL main window (not iframe),
  // so they need a separate CSS file without .leadero-root prefix.
  const itemTreeStyles = doc.createElementNS(HTML_NS, "link");
  itemTreeStyles.setAttribute("type", "text/css");
  itemTreeStyles.setAttribute("rel", "stylesheet");
  itemTreeStyles.setAttribute(
    "href",
    `chrome://${_globalThis.addon.data.config.addonRef}/content/css/leadero-itemtree.css`,
  );
  doc.documentElement?.appendChild(itemTreeStyles);
  sheets.push(itemTreeStyles);

  // Split-view resizer renders in the XUL tab container (not iframe);
  // same no-prefix constraint as the item tree styles.
  const splitViewStyles = doc.createElementNS(HTML_NS, "link");
  splitViewStyles.setAttribute("type", "text/css");
  splitViewStyles.setAttribute("rel", "stylesheet");
  splitViewStyles.setAttribute(
    "href",
    `chrome://${_globalThis.addon.data.config.addonRef}/content/css/leadero-splitview.css`,
  );
  doc.documentElement?.appendChild(splitViewStyles);
  sheets.push(splitViewStyles);

  // KaTeX CSS is NOT registered in the XUL main window — it triggers
  // "XML Parsing Error: not well-formed" because Gecko parses chrome://
  // stylesheets referenced from XUL documents as XML, and the large base64
  // data URIs (60+ embedded woff2 fonts) break XML well-formedness.
  // The iframe path (loadKatexStyles → XHR → <style> injection) is the
  // sole loading mechanism and works correctly because HTML documents
  // parse CSS as plain text.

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
  btn.setAttribute("tooltiptext", getString("tools-open-chat"));
  // Use toolbar-specific SVG (20x20) with context-fill for theme adaptation
  btn.setAttribute(
    "style",
    "list-style-image: url('chrome://leadero/content/icons/toolbar.svg'); " +
      "fill: currentColor; -moz-context-properties: fill, fill-opacity;",
  );

  let clickTimer: ReturnType<typeof setTimeout> | null = null;
  btn.addEventListener("click", (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.detail === 2) {
      // Double-click → open standalone window
      if (clickTimer) {
        clearTimeout(clickTimer);
        clickTimer = null;
      }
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
        const location =
          (win as any).Zotero_Tabs?.selectedType === "library"
            ? "library"
            : "reader";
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
