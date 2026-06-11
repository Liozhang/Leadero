import { getString } from "../../utils/locale";
import shortcutManager from "../../ui/shortcuts/ShortcutManager";
import { PREFIX, createXUL } from "./prefUtils";

export function updateShortcutsUI(doc: Document) {
  const shortcutsList = doc.getElementById(`${PREFIX}-shortcuts-list`);
  if (!shortcutsList) return;

  while (shortcutsList.firstChild) {
    shortcutsList.removeChild(shortcutsList.firstChild);
  }

  const shortcuts = shortcutManager.getAllShortcuts();

  const grouped = new Map<string, typeof shortcuts>();
  for (const shortcut of shortcuts) {
    const category = shortcut.category || getString("pref-shortcut-category-other");
    if (!grouped.has(category)) {
      grouped.set(category, []);
    }
    grouped.get(category)!.push(shortcut);
  }

  for (const [category, items] of grouped) {
    const headerItem = createXUL(doc, "richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerDiv = doc.createElement("div");
    headerDiv.className = "list-empty";
    headerDiv.style.fontWeight = "600";
    headerDiv.textContent = category;
    headerItem.appendChild(headerDiv);
    shortcutsList.appendChild(headerItem);

    for (const shortcut of items) {
      const item = createXUL(doc, "richlistitem");
      (item as any).value = shortcut.id;

      const wrapper = doc.createElement("div");
      wrapper.style.display = "flex";
      wrapper.style.alignItems = "center";

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = shortcut.name;
      nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

      const keySpan = doc.createElement("span");
      keySpan.textContent = formatShortcutKey(shortcut.currentKey);
      keySpan.style.cssText = "width: 120px; font-family: monospace; font-size: 12px; white-space: nowrap; text-align: center;";

      wrapper.appendChild(nameSpan);
      wrapper.appendChild(keySpan);
      item.appendChild(wrapper);
      shortcutsList.appendChild(item);
    }
  }
}

export function formatShortcutKey(keyCombo: string): string {
  return keyCombo
    .split(",")
    .map((k) => {
      const key = k.trim().toLowerCase();
      switch (key) {
        case "control":
        case "ctrl":
          return "Ctrl";
        case "meta":
          return "Cmd";
        case "shift":
          return "Shift";
        case "alt":
          return "Alt";
        default:
          return key.charAt(0).toUpperCase() + key.slice(1);
      }
    })
    .join(" + ");
}
