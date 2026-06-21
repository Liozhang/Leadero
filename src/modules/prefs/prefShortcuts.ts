import { getString } from "../../utils/locale";
import shortcutManager from "../../ui/shortcuts/ShortcutManager";
import { PREFIX, createXUL, renderGroupedList } from "./prefUtils";

export function updateShortcutsUI(doc: Document) {
  const shortcutsList = doc.getElementById(`${PREFIX}-shortcuts-list`);
  if (!shortcutsList) return;

  while (shortcutsList.firstChild) {
    shortcutsList.removeChild(shortcutsList.firstChild);
  }

  const shortcuts = shortcutManager.getAllShortcuts();

  renderGroupedList(
    doc,
    shortcutsList,
    shortcuts,
    (shortcut) => shortcut.category || getString("pref-shortcut-category-other"),
    (category) => category,
    (shortcut, wrapper) => {
      const nameSpan = doc.createElement("span");
      nameSpan.textContent = shortcut.name;
      nameSpan.className = "pref-list-name";

      const keySpan = doc.createElement("span");
      keySpan.textContent = formatShortcutKey(shortcut.currentKey);
      keySpan.className = "pref-list-key";

      wrapper.appendChild(nameSpan);
      wrapper.appendChild(keySpan);
    },
  );
}

/**
 * Format a key combination string (e.g. "control,shift,c") into a human-readable label.
 * Modifier names are resolved via i18n keys so the display matches the active locale.
 */
export function formatShortcutKey(keyCombo: string): string {
  return keyCombo
    .split(",")
    .map((k) => {
      const key = k.trim().toLowerCase();
      switch (key) {
        case "control":
        case "ctrl":
          return getString("pref-shortcut-key-ctrl");
        case "meta":
          return getString("pref-shortcut-key-cmd");
        case "shift":
          return getString("pref-shortcut-key-shift");
        case "alt":
          return getString("pref-shortcut-key-alt");
        default:
          return key.charAt(0).toUpperCase() + key.slice(1);
      }
    })
    .join(" + ");
}
