import { getLocaleID, getString } from "../utils/locale";
import ChatPanel from "../ui/ChatPanel";

export function registerStyleSheet(win: _ZoteroTypes.MainWindow) {
  const doc = win.document;
  const styles = ztoolkit.UI.createElement(doc, "link", {
    properties: {
      type: "text/css",
      rel: "stylesheet",
      href: `chrome://${addon.data.config.addonRef}/content/css/chat.css`,
    },
  });
  doc.documentElement?.appendChild(styles);

  const markdownStyles = ztoolkit.UI.createElement(doc, "link", {
    properties: {
      type: "text/css",
      rel: "stylesheet",
      href: `chrome://${addon.data.config.addonRef}/content/css/markdown.css`,
    },
  });
  doc.documentElement?.appendChild(markdownStyles);
}

export async function registerItemPaneSection() {
  Zotero.ItemPaneManager.registerSection({
    paneID: "zoteroclaw-chat",
    pluginID: addon.data.config.addonID,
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
    pluginID: addon.data.config.addonID,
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
