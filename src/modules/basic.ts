import { getString } from "../utils/locale";

import AutoAnalyzer from "../core/AutoAnalyzer";
import AutoActions from "../core/AutoActions";

export function registerPrefs() {
  Zotero.PreferencePanes.register({
    pluginID: addon.data.config.addonID,
    src: rootURI + "content/preferences.xhtml",
    label: getString("prefs-title"),
    image: `chrome://${addon.data.config.addonRef}/content/icons/icon.svg`,
  });
}

export function registerNotifier() {
  const callback: { notify: (event: string, type: string, ids: (string | number)[], extraData: { [key: string]: any }) => Promise<void> } = {
    notify: async (
      event: string,
      type: string,
      ids: (string | number)[],
      extraData: { [key: string]: any },
    ) => {
      if (!addon?.data.alive) {
        Zotero.Notifier.unregisterObserver(notifierID);
        return;
      }

      // Log important events for debugging
      if (event === "add" || event === "modify") {
      }

      if (type === "item-tag" && event === "add") {
        const itemIDs = ids as number[];
        AutoAnalyzer.onTagChanged(itemIDs);
      }

      if (type === "item" && event === "add") {
        const itemIDs = ids as number[];
        // Check if this is an annotation being added
        for (const id of itemIDs) {
          const item = await Zotero.Items.getAsync(id);
          if (item && item.isAnnotation()) {
            const parentID = item.parentID;
            if (parentID) {
              AutoAnalyzer.onAnnotationAdded(parentID);
              AutoActions.onAnnotationAdded(parentID);
            }
          }
        }
      }

      if (type === "item" && event === "add") {
        const itemIDs = ids as number[];
        // Filter out annotations (they're handled separately)
        const nonAnnotationItems: number[] = [];
        for (const id of itemIDs) {
          const item = await Zotero.Items.getAsync(id);
          if (item && !item.isAnnotation()) {
            nonAnnotationItems.push(id);
          }
        }
        if (nonAnnotationItems.length > 0) {
          AutoAnalyzer.onItemAdded(nonAnnotationItems);
          AutoActions.onItemAdded(nonAnnotationItems);
        }
      }

      addon.hooks.onNotify(event, type, ids, extraData);
    },
  };

  // Extended event types for comprehensive monitoring
  const notifierID = Zotero.Notifier.registerObserver(callback, [
    "tab",           // Tab events
    "item",          // Item events (add, modify, delete, move)
    "file",          // File events
    "collection",    // Collection events
    "search",        // Saved search events
    "share",         // Share events
    "trash",         // Trash events
    "collection-item", // Items in collections
    "item-tag",      // Tag assignments
    "relation",      // Item relations
  ] as any);

  Zotero.Plugins.addObserver({
    shutdown: ({ id }) => {
      if (id === addon.data.config.addonID) {
        Zotero.Notifier.unregisterObserver(notifierID);
        AutoAnalyzer.cancelAll();
        AutoActions.cancelAll();
      }
    },
  });

}
