/**
 * Zotero 8 ItemTreeManager Integration
 *
 * Adds custom columns to item tree for AI status display
 */

import { log } from "../utils/logger";

/**
 * AI status types for items
 */
export type AIStatus = "none" | "analyzing" | "analyzed" | "error";

/**
 * Item AI data cache
 */
const itemAIData: Map<number, {
  status: AIStatus;
  summary?: string;
  keywords?: string[];
  lastAnalyzed?: number;
}> = new Map();

/**
 * Register custom columns using ItemTreeManager
 */
export function registerItemTreeColumns(): void {
  const ItemTreeManager = (Zotero as any).ItemTreeManager;

  if (!ItemTreeManager) {
    log("ItemTreeManager not available");
    return;
  }

  try {
    // Register AI Status column
    ItemTreeManager.registerColumn({
      dataKey: "zoteroclaw-ai-status",
      label: "AI Status",
      pluginID: addon.data.config.addonID,
      enabledTreeIDs: ["main"],
      dataProvider: (item: Zotero.Item, data: Record<string, any>) => {
        const aiData = itemAIData.get(item.id);
        if (!aiData) return "";

        switch (aiData.status) {
          case "analyzing":
            return "🔄";
          case "analyzed":
            return "✓";
          case "error":
            return "⚠";
          default:
            return "";
        }
      },
      renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
        const aiData = itemAIData.get(item.id);
        if (!aiData) {
          cell.textContent = "";
          cell.classList.add("zoteroclaw-cell-empty");
          return;
        }

        cell.classList.add("zoteroclaw-ai-cell");
        cell.dataset.status = aiData.status;

        switch (aiData.status) {
          case "analyzing":
            cell.textContent = "🔄";
            cell.title = "AI analyzing...";
            cell.classList.add("zoteroclaw-analyzing");
            break;
          case "analyzed":
            cell.textContent = "✓";
            cell.title = `Analyzed: ${(aiData.summary || "").substring(0, 50) || "No summary"}`;
            cell.classList.add("zoteroclaw-analyzed");
            break;
          case "error":
            cell.textContent = "⚠";
            cell.title = "Analysis failed";
            cell.classList.add("zoteroclaw-error");
            break;
        }
      },
      // Column is sortable
      sortBy: "data",
      // Column is filterable
      filterable: true,
    });

    // Register AI Keywords column
    ItemTreeManager.registerColumn({
      dataKey: "zoteroclaw-keywords",
      label: "AI Keywords",
      pluginID: addon.data.config.addonID,
      enabledTreeIDs: ["main"],
      dataProvider: (item: Zotero.Item) => {
        const aiData = itemAIData.get(item.id);
        if (!aiData || !aiData.keywords || aiData.keywords.length === 0) {
          return "";
        }
        return aiData.keywords.slice(0, 3).join(", ");
      },
      renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
        const aiData = itemAIData.get(item.id);
        cell.classList.add("zoteroclaw-keywords-cell");

        if (!aiData || !aiData.keywords || aiData.keywords.length === 0) {
          cell.textContent = "";
          return;
        }

        // Create keyword tags
        cell.innerHTML = "";
        const fragment = doc.createDocumentFragment();

        aiData.keywords.slice(0, 3).forEach((keyword) => {
          const tag = doc.createElement("span");
          tag.className = "zoteroclaw-keyword-tag";
          tag.textContent = keyword;
          fragment.appendChild(tag);
        });

        if (aiData.keywords.length > 3) {
          const more = doc.createElement("span");
          more.className = "zoteroclaw-keyword-more";
          more.textContent = `+${aiData.keywords.length - 3}`;
          fragment.appendChild(more);
        }

        cell.appendChild(fragment);
      },
    });

    // Register Related Count column
    ItemTreeManager.registerColumn({
      dataKey: "zoteroclaw-related-count",
      label: "Related",
      pluginID: addon.data.config.addonID,
      enabledTreeIDs: ["main"],
      dataProvider: (item: Zotero.Item) => {
        const relatedCount = (item as any).getRelatedItems?.()?.length || 0;
        return relatedCount > 0 ? String(relatedCount) : "";
      },
      renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
        const relatedCount = (item as any).getRelatedItems?.()?.length || 0;
        cell.classList.add("zoteroclaw-related-cell");

        if (relatedCount === 0) {
          cell.textContent = "";
          return;
        }

        cell.textContent = String(relatedCount);
        cell.title = `${relatedCount} related items`;
        cell.classList.add("zoteroclaw-has-related");
      },
    });

    log("ItemTree columns registered");
  } catch (e) {
    log("Failed to register ItemTree columns:", e);
  }
}

/**
 * Update AI status for an item
 */
export function setItemAIStatus(
  itemID: number,
  status: AIStatus,
  data?: {
    summary?: string;
    keywords?: string[];
  }
): void {
  const existing = itemAIData.get(itemID) || {};
  itemAIData.set(itemID, {
    ...existing,
    status,
    ...data,
    lastAnalyzed: Date.now(),
  });

  // Trigger tree refresh
  triggerTreeRefresh();
}

/**
 * Get AI data for an item
 */
export function getItemAIData(itemID: number): typeof itemAIData extends Map<number, infer T> ? T | undefined : undefined {
  return itemAIData.get(itemID);
}

/**
 * Clear AI data for an item
 */
export function clearItemAIData(itemID: number): void {
  itemAIData.delete(itemID);
  triggerTreeRefresh();
}

/**
 * Get all items with specific AI status
 */
export function getItemsByStatus(status: AIStatus): number[] {
  const results: number[] = [];
  for (const [itemID, data] of itemAIData.entries()) {
    if (data.status === status) {
      results.push(itemID);
    }
  }
  return results;
}

/**
 * Trigger tree refresh to update column display
 */
function triggerTreeRefresh(): void {
  // Force refresh of item tree
  const win = Zotero.getMainWindow();
  if (win && win.ZoteroPane) {
    const itemTree = win.ZoteroPane.getItemTree();
    if (itemTree && itemTree.refresh) {
      itemTree.refresh();
    }
  }
}

/**
 * Batch update AI status for multiple items
 */
export function batchSetAIStatus(
  itemIDs: number[],
  status: AIStatus,
  data?: {
    summary?: string;
    keywords?: string[];
  }
): void {
  for (const itemID of itemIDs) {
    itemAIData.set(itemID, {
      status,
      ...data,
      lastAnalyzed: Date.now(),
    });
  }
  triggerTreeRefresh();
}

/**
 * Get AI statistics
 */
export function getAIStats(): {
  total: number;
  analyzing: number;
  analyzed: number;
  error: number;
} {
  let analyzing = 0;
  let analyzed = 0;
  let error = 0;

  for (const data of itemAIData.values()) {
    switch (data.status) {
      case "analyzing":
        analyzing++;
        break;
      case "analyzed":
        analyzed++;
        break;
      case "error":
        error++;
        break;
    }
  }

  return {
    total: itemAIData.size,
    analyzing,
    analyzed,
    error,
  };
}

/**
 * Clean up old AI data (older than 30 days)
 */
export function cleanupOldAIData(): void {
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const toDelete: number[] = [];

  for (const [itemID, data] of itemAIData.entries()) {
    if (data.lastAnalyzed && now - data.lastAnalyzed > thirtyDays) {
      toDelete.push(itemID);
    }
  }

  for (const itemID of toDelete) {
    itemAIData.delete(itemID);
  }

  if (toDelete.length > 0) {
    log(`Cleaned up ${toDelete.length} old AI data entries`);
    triggerTreeRefresh();
  }
}
