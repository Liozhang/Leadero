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

export function registerRightClickMenuItem() {
  const doc = Zotero.getMainWindow()?.document;
  if (!doc) return;

  const menuIcon = `chrome://${addon.data.config.addonRef}/content/icons/icon.svg`;
  const itemMenuPopup = doc.querySelector("#zotero-itemmenu") as XUL.MenuPopup;
  if (!itemMenuPopup) return;

  // Create separator
  const separator = doc.createXULElement("menuseparator");
  separator.setAttribute("id", "zotero-itemmenu-zoteroclaw-sep");
  itemMenuPopup.appendChild(separator);

  // Create parent menu
  const menu = doc.createXULElement("menu");
  menu.setAttribute("id", "zotero-itemmenu-zoteroclaw");
  menu.setAttribute("label", getString("menuitem-claw-label"));
  menu.setAttribute("image", menuIcon);
  itemMenuPopup.appendChild(menu);

  const menupopup = doc.createXULElement("menupopup");
  menu.appendChild(menupopup);

  const menuItems = [
    { id: "ask-claw", label: getString("menuitem-ask-claw"), action: "askClaw" },
    { id: "summarize", label: getString("menuitem-summarize"), action: "summarize" },
    { id: "generate-notes", label: getString("menuitem-generate-notes"), action: "generateNotes" },
    { id: "find-related", label: getString("menuitem-find-related"), action: "findRelated" },
  ];

  for (const mi of menuItems) {
    const menuitem = doc.createXULElement("menuitem");
    menuitem.setAttribute("id", `zotero-itemmenu-zoteroclaw-${mi.id}`);
    menuitem.setAttribute("label", mi.label);
    menuitem.addEventListener("command", () => addon.hooks.onShortcuts(mi.action));
    menupopup.appendChild(menuitem);
  }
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
