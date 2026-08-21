/**
 * Zotero 8 ItemTreeManager Integration
 *
 * Adds custom columns to item tree for AI status display
 */

import { getString } from "../utils/locale";
import { getPrefDynamic } from "../utils/prefs";
import { AIStatus } from "../types/ai";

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
      // Pack status + summary into JSON for renderCell. Empty string keeps
      // sort/filter behavior clean for items without AI data.
      dataProvider: (item: Zotero.Item, _dataKey: string) => {
        const aiData = itemAIData.get(item.id);
        if (!aiData) return "";
        return JSON.stringify({
          s: aiData.status,
          m: (aiData.summary || "").substring(0, 50),
        });
      },
      // Zotero signature: (index, data, column, isFirstColumn, doc) => HTMLElement.
      // Item is no longer passed; we re-resolve via dataProvider's value.
      renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
        const span = doc.createElement("span");
        span.className = `cell ${column.className || ""} leadero-ai-cell`;

        if (!data) {
          span.classList.add("leadero-cell-empty");
          return span;
        }

        try {
          const parsed = JSON.parse(data) as { s: string; m?: string };
          span.dataset.status = parsed.s;
          switch (parsed.s) {
            case "analyzing":
              span.textContent = "🔄";
              span.title = getString("itemtree-analyzing");
              span.classList.add("leadero-analyzing");
              break;
            case "analyzed":
              span.textContent = "✓";
              span.title = `${getString("itemtree-status-analyzed")}: ${parsed.m || getString("context-pane-no-summary")}`;
              span.classList.add("leadero-analyzed");
              break;
            case "error":
              span.textContent = "⚠";
              span.title = getString("itemtree-analysis-failed");
              span.classList.add("leadero-error");
              break;
          }
        } catch (e) {
          Zotero.debug("[Leadero] src\modules\itemTree: " + e);
          // Non-JSON data (legacy/external); fall back to plain text.
          span.textContent = data;
        }
        return span;
      },
      sortBy: "data",
      filterable: true,
    });

    ItemTreeManager.registerColumn({
      dataKey: "leadero-keywords",
      label: getString("itemtree-keywords-label"),
      pluginID: addon.data.config.addonID,
      enabledTreeIDs: ["main"],
      // Pack keyword list (top 3) + total count into JSON for renderCell.
      dataProvider: (item: Zotero.Item, _dataKey: string) => {
        const aiData = itemAIData.get(item.id);
        if (!aiData || !aiData.keywords || aiData.keywords.length === 0) {
          return "";
        }
        return JSON.stringify({
          k: aiData.keywords.slice(0, 3),
          n: aiData.keywords.length,
        });
      },
      renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
        const span = doc.createElement("span");
        span.className = `cell ${column.className || ""} leadero-keywords-cell`;

        if (!data) {
          return span;
        }

        let keywords: string[];
        let total: number;
        try {
          const parsed = JSON.parse(data) as { k: string[]; n: number };
          keywords = parsed.k || [];
          total = parsed.n || 0;
        } catch (e) {
          Zotero.debug("[Leadero] src\modules\itemTree: " + e);
          // Legacy plain-text fallback: split by ", ".
          keywords = data.split(", ");
          total = keywords.length;
        }

        if (keywords.length === 0) {
          return span;
        }

        const fragment = doc.createDocumentFragment();

        keywords.forEach((keyword) => {
          const tag = doc.createElement("span");
          tag.className = "leadero-keyword-tag";
          tag.textContent = keyword;
          fragment.appendChild(tag);
        });

        if (total > keywords.length) {
          const more = doc.createElement("span");
          more.className = "leadero-keyword-more";
          more.textContent = `+${total - keywords.length}`;
          fragment.appendChild(more);
        }

        span.appendChild(fragment);
        return span;
      },
    });

    ItemTreeManager.registerColumn({
      dataKey: "leadero-related-count",
      label: getString("itemtree-related-items"),
      pluginID: addon.data.config.addonID,
      enabledTreeIDs: ["main"],
      dataProvider: (item: Zotero.Item, _dataKey: string) => {
        const relatedCount = (item as any).getRelatedItems?.()?.length ?? 0;
        return relatedCount > 0 ? String(relatedCount) : "";
      },
      renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
        const span = doc.createElement("span");
        span.className = `cell ${column.className || ""} leadero-related-cell`;

        if (data) {
          span.textContent = data;
          span.classList.add("leadero-has-related");
          const count = Number(data);
          if (!Number.isNaN(count)) {
            span.title = `${count} ${getString("itemtree-items-count", { args: { count } })}`;
          }
        }
        return span;
      },
    });

    // JCR Impact Factor column — gated by preferences toggle
    const showMetricsColumns = getPrefDynamic("itemMetrics.showColumns") === true;
    if (showMetricsColumns) {
      ItemTreeManager.registerColumn({
        dataKey: "leadero-jif",
        label: getString("itemtree-jif-label"),
        pluginID: addon.data.config.addonID,
        enabledTreeIDs: ["main"],
        flex: 0.5,
        staticWidth: true,
        dataProvider: (item: Zotero.Item, _dataKey: string) => {
          const metrics = _metricsProvider?.get(item.id);
          return metrics?.jif != null ? metrics.jif.toFixed(1) : "";
        },
        renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
          const span = doc.createElement("span");
          span.className = `cell ${column.className || ""} leadero-jif-cell`;
          span.style.textAlign = "right";

          if (data) {
            span.textContent = data;
            span.title = `${getString("itemtree-jif-label")}: ${data}`;
          }
          return span;
        },
      });

      ItemTreeManager.registerColumn({
        dataKey: "leadero-jcr-quartile",
        label: getString("itemtree-quartile-label"),
        pluginID: addon.data.config.addonID,
        enabledTreeIDs: ["main"],
        flex: 0.5,
        staticWidth: true,
        dataProvider: (item: Zotero.Item, _dataKey: string) => {
          const metrics = _metricsProvider?.get(item.id);
          if (!metrics?.jifQuartile) return "";
          // Pack quartile + isWarning flag into JSON for renderCell.
          return JSON.stringify({ q: metrics.jifQuartile, w: !!metrics.isWarning });
        },
        renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
          const span = doc.createElement("span");
          span.className = `cell ${column.className || ""} leadero-quartile-cell`;

          if (data) {
            try {
              const parsed = JSON.parse(data) as { q: string; w?: boolean };
              span.textContent = parsed.q;
              span.dataset.quartile = parsed.q;
              if (parsed.w) span.dataset.warning = "true";
              span.title = `${getString("itemtree-quartile-label")}: ${parsed.q}`;
            } catch (e) {
              Zotero.debug("[Leadero] src\modules\itemTree: " + e);
              // Fall back to raw text if not JSON (legacy/edited data).
              span.textContent = data;
            }
          }
          return span;
        },
      });

      // Citations count column
      ItemTreeManager.registerColumn({
        dataKey: "leadero-citations",
        label: getString("itemtree-citations-label"),
        pluginID: addon.data.config.addonID,
        enabledTreeIDs: ["main"],
        flex: 0.5,
        staticWidth: true,
        // Return plain numeric string for correct Zotero numeric sort
        // (JSON would break sort order; reference: JIF column returns toFixed string)
        dataProvider: (item: Zotero.Item, _dataKey: string) => {
          const metrics = _metricsProvider?.get(item.id);
          return metrics?.citationCount != null ? String(metrics.citationCount) : "";
        },
        renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
          const span = doc.createElement("span");
          span.className = `cell ${column.className || ""} leadero-citations-cell`;
          span.style.textAlign = "right";

          if (data) {
            const n = Number(data);
            if (!Number.isNaN(n)) {
              span.textContent = n.toLocaleString();
              span.title = `${getString("itemtree-citations-label")}: ${n.toLocaleString()}`;
            }
          }
          return span;
        },
      });

      // CASS Quartile column — gated by preferences toggle
      const showCASColumns = getPrefDynamic("itemMetrics.showCASColumns") === true;
      if (showCASColumns) {
        ItemTreeManager.registerColumn({
          dataKey: "leadero-cass-quartile",
          label: getString("itemtree-cass-quartile-label"),
          pluginID: addon.data.config.addonID,
          enabledTreeIDs: ["main"],
          flex: 0.5,
          staticWidth: true,
          dataProvider: (item: Zotero.Item, _dataKey: string) => {
            const metrics = _metricsProvider?.get(item.id);
            if (!metrics?.cassQuartile) return "";
            // Pack CASS info into JSON: quartile, isTop, category (locale-aware).
            const category = Zotero.locale?.startsWith("zh")
              ? metrics.cassCategory
              : metrics.cassCategoryEn;
            return JSON.stringify({
              q: String(metrics.cassQuartile),
              t: !!metrics.cassIsTop,
              c: category || "",
            });
          },
          renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
            const span = doc.createElement("span");
            span.className = `cell ${column.className || ""} leadero-cass-cell`;

            if (data) {
              try {
                const parsed = JSON.parse(data) as { q: string; t?: boolean; c?: string };
                let text = parsed.q;
                if (parsed.t) {
                  span.classList.add("leadero-cass-top");
                  text += "T";
                }
                span.textContent = text;
                span.dataset.cassQuartile = parsed.q;
                span.title = `${parsed.q} — ${parsed.c || ""}`;
              } catch (e) {
                Zotero.debug("[Leadero] src\modules\itemTree: " + e);
                span.textContent = data;
              }
            }
            return span;
          },
        });
      }

      // Warning column — gated by preferences toggle
      const showWarningColumn = getPrefDynamic("itemMetrics.showWarningColumn") === true;
      if (showWarningColumn) {
        ItemTreeManager.registerColumn({
          dataKey: "leadero-warning",
          label: getString("itemtree-warning-label"),
          pluginID: addon.data.config.addonID,
          enabledTreeIDs: ["main"],
          flex: 0.5,
          staticWidth: true,
          dataProvider: (item: Zotero.Item, _dataKey: string) => {
            const metrics = _metricsProvider?.get(item.id);
            if (!metrics?.isWarning) return "";
            // Pack warning year + reason into JSON for tooltip.
            return JSON.stringify({
              y: metrics.warningYear,
              r: metrics.warningLevel || "",
            });
          },
          renderCell: (_index: number, data: string, column: { dataKey: string; className: string }, _isFirstColumn: boolean | null, doc: Document): HTMLElement => {
            const span = doc.createElement("span");
            span.className = `cell ${column.className || ""} leadero-warning-cell`;

            if (data) {
              span.textContent = "!";
              span.classList.add("leadero-has-warning");
              try {
                const parsed = JSON.parse(data) as { y?: number; r?: string };
                const reason = parsed.r || "";
                const year = parsed.y ?? "";
                span.title = `${getString("itemtree-warning-label")} (${year})${reason ? ": " + reason : ""}`;
              } catch (e) {
                Zotero.debug("[Leadero] src\modules\itemTree: " + e);
                span.title = getString("itemtree-warning-label");
              }
            }
            return span;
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

  // LRU: 超过 5000 条时按 lastAnalyzed 升序删 10%（最老的先删）
  if (itemAIData.size > 5000) {
    const entries = [...itemAIData.entries()]
      .sort((a, b) => (a[1].lastAnalyzed ?? 0) - (b[1].lastAnalyzed ?? 0));
    const deleteCount = Math.ceil(entries.length * 0.1);
    for (let i = 0; i < deleteCount; i++) {
      itemAIData.delete(entries[i][0]);
    }
  }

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
      } catch (e) {
        Zotero.debug("[Leadero] src\modules\itemTree: " + e);
        // itemsView may not have refresh in all contexts
      }
    }
  }
}
