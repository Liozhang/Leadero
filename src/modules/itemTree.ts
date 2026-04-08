/**
 * Zotero 8 ItemTreeManager Integration
 *
 * Adds custom columns to item tree for AI status display
 */

import { getString } from "../utils/locale";

export type AIStatus = "none" | "analyzing" | "analyzed" | "error";

const itemAIData: Map<number, {
  status: AIStatus;
  summary?: string;
  keywords?: string[];
  lastAnalyzed?: number;
}> = new Map();

export function registerItemTreeColumns(): void {
  const ItemTreeManager = (Zotero as any).ItemTreeManager;

  if (!ItemTreeManager) {
    return;
  }

  try {
    ItemTreeManager.registerColumn({
      dataKey: "zoteroclaw-ai-status",
      label: getString("itemtree-status-label"),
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
            cell.title = getString("itemtree-analyzing");
            cell.classList.add("zoteroclaw-analyzing");
            break;
          case "analyzed":
            cell.textContent = "✓";
            cell.title = `${getString("itemtree-status-analyzed")}: ${(aiData.summary || "").substring(0, 50) || getString("context-pane-no-summary")}`;
            cell.classList.add("zoteroclaw-analyzed");
            break;
          case "error":
            cell.textContent = "⚠";
            cell.title = getString("itemtree-analysis-failed");
            cell.classList.add("zoteroclaw-error");
            break;
        }
      },
      sortBy: "data",
      filterable: true,
    });

    ItemTreeManager.registerColumn({
      dataKey: "zoteroclaw-keywords",
      label: getString("itemtree-keywords-label"),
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

    ItemTreeManager.registerColumn({
      dataKey: "zoteroclaw-related-count",
      label: getString("itemtree-related-items"),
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
        cell.title = `${relatedCount} ${getString("itemtree-items-count", { args: { count: relatedCount } })}`;
        cell.classList.add("zoteroclaw-has-related");
      },
    });

  } catch (e) {
  }
}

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

  triggerTreeRefresh();
}

export function getItemAIData(itemID: number): typeof itemAIData extends Map<number, infer T> ? T | undefined : undefined {
  return itemAIData.get(itemID);
}

export function clearItemAIData(itemID: number): void {
  itemAIData.delete(itemID);
  triggerTreeRefresh();
}

export function getItemsByStatus(status: AIStatus): number[] {
  const results: number[] = [];
  for (const [itemID, data] of itemAIData.entries()) {
    if (data.status === status) {
      results.push(itemID);
    }
  }
  return results;
}

function triggerTreeRefresh(): void {
  const win = Zotero.getMainWindow();
  if (win && win.ZoteroPane) {
    const itemTree = win.ZoteroPane.getItemTree();
    if (itemTree && itemTree.refresh) {
      itemTree.refresh();
    }
  }
}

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
    triggerTreeRefresh();
  }
}
