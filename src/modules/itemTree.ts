/**
 * Zotero 8 ItemTreeManager Integration
 *
 * Adds custom columns to item tree for AI status display
 */

import { getString } from "../utils/locale";
import { getPrefDynamic } from "../utils/prefs";
import { AIStatus } from "../types/ai";

export type { AIStatus };

const itemAIData: Map<number, {
  status: AIStatus;
  summary?: string;
  keywords?: string[];
  lastAnalyzed?: number;
}> = new Map();

/** Set by ItemMetricsTracker to provide synchronous cached reads to dataProvider */
import type { ItemMetrics } from "../core/data/ItemMetricsStore";

let _metricsProvider: { get: (id: number) => ItemMetrics | undefined } | null = null;

export function setMetricsCacheProvider(provider: typeof _metricsProvider): void {
  _metricsProvider = provider;
}

export function registerItemTreeColumns(): void {
  const ItemTreeManager = (Zotero as any).ItemTreeManager;

  if (!ItemTreeManager) {
    return;
  }

  try {
    ItemTreeManager.registerColumn({
      dataKey: "leadero-ai-status",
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
          cell.classList.add("leadero-cell-empty");
          return;
        }

        cell.classList.add("leadero-ai-cell");
        cell.dataset.status = aiData.status;

        switch (aiData.status) {
          case "analyzing":
            cell.textContent = "🔄";
            cell.title = getString("itemtree-analyzing");
            cell.classList.add("leadero-analyzing");
            break;
          case "analyzed":
            cell.textContent = "✓";
            cell.title = `${getString("itemtree-status-analyzed")}: ${(aiData.summary || "").substring(0, 50) || getString("context-pane-no-summary")}`;
            cell.classList.add("leadero-analyzed");
            break;
          case "error":
            cell.textContent = "⚠";
            cell.title = getString("itemtree-analysis-failed");
            cell.classList.add("leadero-error");
            break;
        }
      },
      sortBy: "data",
      filterable: true,
    });

    ItemTreeManager.registerColumn({
      dataKey: "leadero-keywords",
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
        cell.classList.add("leadero-keywords-cell");

        if (!aiData || !aiData.keywords || aiData.keywords.length === 0) {
          cell.textContent = "";
          return;
        }

        while (cell.firstChild) cell.removeChild(cell.firstChild);
        const fragment = doc.createDocumentFragment();

        aiData.keywords.slice(0, 3).forEach((keyword) => {
          const tag = doc.createElement("span");
          tag.className = "leadero-keyword-tag";
          tag.textContent = keyword;
          fragment.appendChild(tag);
        });

        if (aiData.keywords.length > 3) {
          const more = doc.createElement("span");
          more.className = "leadero-keyword-more";
          more.textContent = `+${aiData.keywords.length - 3}`;
          fragment.appendChild(more);
        }

        cell.appendChild(fragment);
      },
    });

    ItemTreeManager.registerColumn({
      dataKey: "leadero-related-count",
      label: getString("itemtree-related-items"),
      pluginID: addon.data.config.addonID,
      enabledTreeIDs: ["main"],
      dataProvider: (item: Zotero.Item) => {
        const relatedCount = (item as any).getRelatedItems?.()?.length || 0;
        return relatedCount > 0 ? String(relatedCount) : "";
      },
      renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
        const relatedCount = (item as any).getRelatedItems?.()?.length || 0;
        cell.classList.add("leadero-related-cell");

        if (relatedCount === 0) {
          cell.textContent = "";
          return;
        }

        cell.textContent = String(relatedCount);
        cell.title = `${relatedCount} ${getString("itemtree-items-count", { args: { count: relatedCount } })}`;
        cell.classList.add("leadero-has-related");
      },
    });

    // JCR Impact Factor column — gated by preferences toggle
    const showMetricsColumns = getPrefDynamic("itemMetrics.showColumns") !== false;
    if (showMetricsColumns) {
      ItemTreeManager.registerColumn({
        dataKey: "leadero-jif",
        label: getString("itemtree-jif-label"),
        pluginID: addon.data.config.addonID,
        enabledTreeIDs: ["main"],
        flex: 0.5,
        staticWidth: true,
        dataProvider: (item: Zotero.Item) => {
          const metrics = _metricsProvider?.get(item.id);
          return metrics?.jif != null ? metrics.jif.toFixed(3) : "";
        },
        renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
          const metrics = _metricsProvider?.get(item.id);
          cell.classList.add("leadero-jif-cell");
          if (!metrics || metrics.jif == null) {
            cell.textContent = "";
            return;
          }
          cell.textContent = metrics.jif.toFixed(3);
          cell.style.textAlign = "right";
          cell.title = `${getString("itemtree-jif-label")}: ${metrics.jif.toFixed(3)}`;
        },
      });

      ItemTreeManager.registerColumn({
        dataKey: "leadero-jcr-quartile",
        label: getString("itemtree-quartile-label"),
        pluginID: addon.data.config.addonID,
        enabledTreeIDs: ["main"],
        flex: 0.5,
        staticWidth: true,
        dataProvider: (item: Zotero.Item) => {
          const metrics = _metricsProvider?.get(item.id);
          return metrics?.jifQuartile ?? "";
        },
        renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
          const metrics = _metricsProvider?.get(item.id);
          cell.classList.add("leadero-quartile-cell");
          if (!metrics?.jifQuartile) {
            cell.textContent = "";
            return;
          }
          cell.textContent = metrics.jifQuartile;
          cell.dataset.quartile = metrics.jifQuartile;
          if (metrics.isWarning) cell.dataset.warning = "true";
          cell.title = `${getString("itemtree-quartile-label")}: ${metrics.jifQuartile}`;
        },
      });

      // CASS Quartile column — gated by preferences toggle
      const showCASColumns = getPrefDynamic("itemMetrics.showCASColumns") !== false;
      if (showCASColumns) {
        ItemTreeManager.registerColumn({
          dataKey: "leadero-cass-quartile",
          label: getString("itemtree-cass-quartile-label"),
          pluginID: addon.data.config.addonID,
          enabledTreeIDs: ["main"],
          flex: 0.5,
          staticWidth: true,
          dataProvider: (item: Zotero.Item) => {
            const metrics = _metricsProvider?.get(item.id);
            if (!metrics?.cassQuartile) return "";
            let text = String(metrics.cassQuartile);
            if (metrics.cassIsTop) text += "T";
            return text;
          },
          renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
            const metrics = _metricsProvider?.get(item.id);
            cell.classList.add("leadero-cass-cell");
            if (!metrics?.cassQuartile) {
              cell.textContent = "";
              return;
            }
            let text = String(metrics.cassQuartile);
            if (metrics.cassIsTop) {
              cell.classList.add("leadero-cass-top");
              text += "T";
            }
            cell.textContent = text;
            cell.dataset.cassQuartile = String(metrics.cassQuartile);
            // Tooltip: show category name (switch locale between CN/EN)
            const category = Zotero.locale?.startsWith("zh") ? metrics.cassCategory : metrics.cassCategoryEn;
            cell.title = `${metrics.cassQuartile} — ${category || ""}`;
          },
        });
      }

      // Warning column — gated by preferences toggle
      const showWarningColumn = getPrefDynamic("itemMetrics.showWarningColumn") !== false;
      if (showWarningColumn) {
        ItemTreeManager.registerColumn({
          dataKey: "leadero-warning",
          label: getString("itemtree-warning-label"),
          pluginID: addon.data.config.addonID,
          enabledTreeIDs: ["main"],
          flex: 0.5,
          staticWidth: true,
          dataProvider: (item: Zotero.Item) => {
            const metrics = _metricsProvider?.get(item.id);
            return metrics?.isWarning ? "!" : "";
          },
          renderCell: (doc: Document, cell: HTMLElement, item: Zotero.Item) => {
            const metrics = _metricsProvider?.get(item.id);
            cell.classList.add("leadero-warning-cell");
            if (!metrics?.isWarning) {
              cell.textContent = "";
              return;
            }
            cell.textContent = "!";
            cell.classList.add("leadero-has-warning");
            const reason = metrics.warningLevel || "";
            cell.title = `${getString("itemtree-warning-label")} (${metrics.warningYear})${reason ? ": " + reason : ""}`;
          },
        });
      }
    }

  } catch (e) {
    Zotero.debug("[Leadero] Item tree column registration error: " + e);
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

function triggerTreeRefresh(): void {
  const win = Zotero.getMainWindow();
  if (win && win.ZoteroPane) {
    const itemsView = win.ZoteroPane.itemsView;
    if (itemsView) {
      try {
        itemsView.refresh();
      } catch {
        // itemsView may not have refresh in all contexts
      }
    }
  }
}
