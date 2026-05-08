/**
 * Zotero 8 ItemPane InfoRow Integration
 *
 * Displays AI summary and analysis in item info section
 */

import { getItemAIData } from "./itemTree";

export function registerAIInfoRows(): void {
  const ItemPaneManager = (Zotero as any).ItemPaneManager;

  if (!ItemPaneManager || !ItemPaneManager.registerInfoRow) {
    return;
  }

  try {
    ItemPaneManager.registerInfoRow({
      rowID: "ai-summary-info",
      pluginID: addon.data.config.addonID,
      label: { l10nID: "ai-summary-label" },
      position: "end",
      multiline: true,
      onGetData: ({ item }: any) => {
        const aiData = getItemAIData(item.id);
        if (aiData?.summary) {
          return aiData.summary.substring(0, 200) + (aiData.summary.length > 200 ? "..." : "");
        }
        return "";
      },
    });

    ItemPaneManager.registerInfoRow({
      rowID: "ai-keywords-info",
      pluginID: addon.data.config.addonID,
      label: { l10nID: "ai-keywords-label" },
      position: "end",
      onGetData: ({ item }: any) => {
        const aiData = getItemAIData(item.id);
        if (aiData?.keywords && aiData.keywords.length > 0) {
          return aiData.keywords.slice(0, 5).join(", ");
        }
        return "";
      },
    });

  } catch (e) {
    Zotero.debug("[Leadero] AI info row registration error: " + e);
  }
}

export default { registerAIInfoRows };
