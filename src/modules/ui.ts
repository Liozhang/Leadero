import { getString } from "../utils/locale";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { toggleSidebar } from "./sidebar";

/** Track created stylesheet elements per window for cleanup */
const windowStyleSheets = new WeakMap<Window, HTMLLinkElement[]>();

/** Track created toolbar button elements per window for cleanup */
const windowToolbarButtons = new WeakMap<Window, Element[]>();

export function registerStyleSheet(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;
  const sheets: HTMLLinkElement[] = [];

  const markdownStyles = doc.createElement("link");
  markdownStyles.type = "text/css";
  markdownStyles.rel = "stylesheet";
  markdownStyles.href = `chrome://${_globalThis.addon.data.config.addonRef}/content/css/markdown.css`;
  doc.documentElement?.appendChild(markdownStyles);
  sheets.push(markdownStyles);

  // Item tree columns render in the XUL main window (not iframe),
  // so they need a separate CSS file without .leadero-root prefix.
  const itemTreeStyles = doc.createElement("link");
  itemTreeStyles.type = "text/css";
  itemTreeStyles.rel = "stylesheet";
  itemTreeStyles.href = `chrome://${_globalThis.addon.data.config.addonRef}/content/css/leadero-itemtree.css`;
  doc.documentElement?.appendChild(itemTreeStyles);
  sheets.push(itemTreeStyles);

  // KaTeX CSS for LaTeX formula rendering in Zotero notes
  // Loaded via <link> as a best-effort enhancement — the iframe path
  // (loadKatexStyles → XHR → <style>) is the primary loading mechanism.
  // Silently ignore load errors to avoid spamming XML parsing errors
  // when the chrome URL resource fails to resolve.
  const katexStyles = doc.createElement("link");
  katexStyles.type = "text/css";
  katexStyles.rel = "stylesheet";
  katexStyles.href = `chrome://${_globalThis.addon.data.config.addonRef}/content/css/katex-bundled.css`;
  katexStyles.onerror = () => { katexStyles.remove(); };
  doc.documentElement?.appendChild(katexStyles);
  sheets.push(katexStyles);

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
  btn.setAttribute("tooltiptext", getString("tools-open-chat") || "Open Leadero Chat");
  // Use toolbar-specific SVG (20x20) with context-fill for theme adaptation
  btn.setAttribute(
    "style",
    "list-style-image: url('chrome://leadero/content/icons/toolbar.svg'); "
      + "fill: currentColor; -moz-context-properties: fill, fill-opacity;",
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
