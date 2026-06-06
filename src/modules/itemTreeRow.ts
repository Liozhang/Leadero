/**
 * Zotero 8 ItemTree Row Rendering Integration
 *
 * Custom row rendering with complex layouts for AI-enhanced item display
 */

import { getItemAIData } from "./itemTree";
import { getString } from "../utils/locale";
import { escapeHtml } from "../utils/escapeHtml";
import { AIStatus } from "../types/ai";

export function registerCustomRow(): void {
  const ItemTreeManager = (Zotero as any).ItemTreeManager;

  if (!ItemTreeManager || !ItemTreeManager.registerRow) {
    return;
  }

  try {
    // Register AI Status Row with complex layout
    ItemTreeManager.registerRow({
      pluginID: addon.data.config.addonID,
      typeName: "ai-status-row",
      dataKey: "leadero-ai-status-row",
      enabledTreeIDs: ["main"],

      renderRow: (doc: Document, row: Element, item: Zotero.Item) => {
        const aiData = getItemAIData(item.id);
        const status = (aiData?.status && aiData.status !== "none" ? aiData.status : "pending") as AIStatus;

        row.classList.add("leadero-row", `status-${status}`);

        row.innerHTML = `
          <div class="row-layout">
            <div class="status-indicator">
              <span class="status-dot status-${status}"></span>
              <span class="status-text">${getStatusText(status)}</span>
            </div>

            ${status === "analyzed" ? `
              <div class="summary-preview">
                <span class="summary-label">Summary:</span>
                <span class="summary-text">${escapeHtml((aiData?.summary || "").substring(0, 80))}${(aiData?.summary?.length || 0) > 80 ? "..." : ""}</span>
              </div>

              ${(aiData as any)?.confidence ? `
                <div class="confidence-meter">
                  <div class="confidence-bar">
                    <div class="confidence-fill" style="width: ${Math.round((aiData as any).confidence * 100)}%"></div>
                  </div>
                  <span class="confidence-value">${Math.round((aiData as any).confidence * 100)}%</span>
                </div>
              ` : ""}

              ${aiData?.keywords && aiData.keywords.length > 0 ? `
                <div class="keywords-mini">
                  ${aiData.keywords.slice(0, 3).map((kw: string) => `
                    <span class="keyword-chip-mini">${escapeHtml(kw)}</span>
                  `).join("")}
                  ${aiData.keywords.length > 3 ? `<span class="more-count">+${aiData.keywords.length - 3}</span>` : ""}
                </div>
              ` : ""}

              <div class="row-actions">
                <div class="row-action-btn" data-action="copy-summary" title="${getString("itemtree-copy-summary")}">
                  ${getIcon("copy")}
                </div>
                <div class="row-action-btn" data-action="refresh" title="${getString("itemtree-re-analyze")}">
                  ${getIcon("refresh")}
                </div>
                <div class="row-action-btn" data-action="view-details" title="${getString("itemtree-view-details")}">
                  ${getIcon("eye")}
                </div>
              </div>
            ` : ""}

            ${status === "analyzing" ? `
              <div class="analyzing-indicator">
                <div class="spinner"></div>
                <span class="analyzing-text">${getString("itemtree-analyzing")}</span>
              </div>
            ` : ""}

            ${status === "error" ? `
              <div class="error-indicator">
                <span class="error-icon">${getIcon("alert")}</span>
                <span class="error-text">${getString("itemtree-analysis-failed")}</span>
                <div class="row-action-btn" data-action="retry" title="${getString("itemtree-re-analyze")}">
                  ${getIcon("refresh")}
                </div>
              </div>
            ` : ""}

            ${status === "pending" ? `
              <div class="pending-indicator">
                <div class="analyze-btn-row" data-action="analyze">
                  ${getIcon("bolt")} ${getString("itemtree-analyze-btn")}
                </div>
              </div>
            ` : ""}
          </div>
        `;

        // Add event listeners for row actions
        const actionButtons = row.querySelectorAll("[data-action]");
        actionButtons.forEach((btn: Element) => {
          btn.addEventListener("click", (e: Event) => {
            e.stopPropagation();
            const action = btn.getAttribute("data-action");
            handleRowAction(action, item.id).catch(() => {});
          });
        });
      },

      // Optional: provide row-specific data
      getRowData: (item: Zotero.Item) => {
        const aiData = getItemAIData(item.id);
        return {
          status: aiData?.status || "pending",
          hasSummary: !!(aiData?.summary),
          confidence: (aiData as any)?.confidence || 0,
          keywordCount: aiData?.keywords?.length || 0,
        };
      },

      // Optional: custom sorting
      compareRows: (itemA: Zotero.Item, itemB: Zotero.Item): number => {
        const dataA = getItemAIData(itemA.id);
        const dataB = getItemAIData(itemB.id);

        // Prioritize: analyzed > analyzing > pending/none > error
        const statusOrder: Record<AIStatus, number> = { analyzed: 0, analyzing: 1, pending: 2, none: 2, error: 3 };
        const statusA = statusOrder[dataA?.status as keyof typeof statusOrder] ?? 2;
        const statusB = statusOrder[dataB?.status as keyof typeof statusOrder] ?? 2;

        if (statusA !== statusB) {
          return statusA - statusB;
        }

        // Then by confidence (descending)
        const confA = (dataA as any)?.confidence || 0;
        const confB = (dataB as any)?.confidence || 0;
        return confB - confA;
      },
    });

    // Register Reading Progress Row with visual progress bar
    ItemTreeManager.registerRow({
      pluginID: addon.data.config.addonID,
      typeName: "reading-progress-row",
      dataKey: "leadero-reading-row",
      enabledTreeIDs: ["main"],

      renderRow: (doc: Document, row: Element, item: Zotero.Item) => {
        const progress = getReadingProgress(item.id);

        row.classList.add("leadero-row", "reading-row");

        row.innerHTML = `
          <div class="row-layout reading-layout">
            <div class="reading-icon">
              ${getIcon("book-open")}
            </div>

            <div class="reading-info">
              <span class="reading-label">${getString("itemtree-reading-progress")}:</span>
              <span class="reading-stats">${getString("itemtree-reading-stats", { args: { annotations: progress.annotationCount, notes: progress.noteCount } })}</span>
            </div>

            <div class="progress-bar-container">
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${progress.percent}%"></div>
              </div>
              <span class="progress-text">${Math.round(progress.percent)}%</span>
            </div>

            <div class="reading-actions">
              <div class="row-action-btn" data-action="open-pdf" title="${getString("itemtree-open-pdf")}">
                ${getIcon("external-link")}
              </div>
              <div class="row-action-btn" data-action="add-note" title="${getString("itemtree-add-note")}">
                ${getIcon("plus")}
              </div>
            </div>
          </div>
        `;

        const actionButtons = row.querySelectorAll("[data-action]");
        actionButtons.forEach((btn: Element) => {
          btn.addEventListener("click", (e: Event) => {
            e.stopPropagation();
            const action = btn.getAttribute("data-action");
            handleReadingAction(action, item.id);
          });
        });
      },

      getRowData: (item: Zotero.Item) => {
        return getReadingProgress(item.id);
      },
    });

    // Register Related Items Row with expandable list
    ItemTreeManager.registerRow({
      pluginID: addon.data.config.addonID,
      typeName: "related-items-row",
      dataKey: "leadero-related-row",
      enabledTreeIDs: ["main"],

      renderRow: (doc: Document, row: Element, item: Zotero.Item) => {
        const relatedKeys: string[] = item.relatedItems || [];
        const relatedItems = relatedKeys
          .map((key) => Zotero.Items.getByLibraryAndKey(item.libraryID, key))
          .filter(Boolean) as Zotero.Item[];
        const hasRelated = relatedItems.length > 0;

        row.classList.add("leadero-row", "related-row");

        row.innerHTML = `
          <div class="row-layout related-layout">
            <div class="related-icon">
              ${getIcon("link")}
            </div>

            <div class="related-info">
              <span class="related-label">${getString("itemtree-related-items")}:</span>
              <span class="related-count">${relatedItems.length} ${getString("itemtree-items-count", { args: { count: relatedItems.length } })}</span>
            </div>

            ${hasRelated ? `
              <div class="related-preview">
                ${relatedItems.slice(0, 2).map((related: Zotero.Item) => {
                  const title = related.getField("title") || "Untitled";
                  return `<span class="related-item-mini" title="${escapeHtml(title)}">${escapeHtml(title.substring(0, 30))}${title.length > 30 ? "..." : ""}</span>`;
                }).join("")}
                ${relatedItems.length > 2 ? `<span class="more-related">+${relatedItems.length - 2} ${getString("itemtree-more")}</span>` : ""}
              </div>
            ` : `
              <div class="no-related">
                <span class="no-related-text">${getString("itemtree-no-related")}</span>
              </div>
            `}

            <div class="related-actions">
              <div class="row-action-btn" data-action="find-related" title="${getString("itemtree-find-related")}">
                ${getIcon("search")}
              </div>
              ${hasRelated ? `
                <div class="row-action-btn" data-action="show-all-related" title="${getString("itemtree-show-all")}">
                  ${getIcon("list")}
                </div>
              ` : ""}
            </div>
          </div>
        `;

        const actionButtons = row.querySelectorAll("[data-action]");
        actionButtons.forEach((btn: Element) => {
          btn.addEventListener("click", (e: Event) => {
            e.stopPropagation();
            const action = btn.getAttribute("data-action");
            handleRelatedAction(action, item.id).catch(() => {});
          });
        });
      },

      getRowData: (item: Zotero.Item) => {
        const relatedKeys: string[] = item.relatedItems || [];
        return {
          relatedCount: relatedKeys.length,
          hasRelated: relatedKeys.length > 0,
        };
      },
    });

  } catch (e) {
    Zotero.debug("[Leadero] Custom row registration error: " + e);
  }
}

async function handleRowAction(action: string | null, itemID: number): Promise<void> {
  if (!action) return;


  switch (action) {
    case "copy-summary":
      await copySummary(itemID);
      break;
    case "refresh":
    case "retry":
    case "analyze":
      await triggerAnalysis(itemID);
      break;
    case "view-details":
      showAnalysisDetails(itemID);
      break;
    default:
  }
}

function handleReadingAction(action: string | null, itemID: number): void {
  if (!action) return;


  switch (action) {
    case "open-pdf":
      openPDF(itemID);
      break;
    case "add-note":
      createNoteForItem(itemID);
      break;
  }
}

async function handleRelatedAction(action: string | null, itemID: number): Promise<void> {
  if (!action) return;


  switch (action) {
    case "find-related":
      await findRelatedItems(itemID);
      break;
    case "show-all-related":
      showAllRelatedItems(itemID);
      break;
  }
}

async function triggerAnalysis(itemID: number): Promise<void> {

  try {
    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    await AgentEngine.execute({
      message: "Please analyze this paper and provide a summary and key topics.",
      context: { itemId: itemID } as any
    });
  } catch (e) {
    Zotero.debug("[Leadero] Trigger analysis error: " + e);
  }
}

async function copySummary(itemID: number): Promise<void> {
  const aiData = getItemAIData(itemID);
  if (!aiData?.summary) return;

  const text = `Summary: ${aiData.summary}\n\nKeywords: ${(aiData.keywords || []).join(", ")}`;

  try {
    const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
    if (clipboard) {
      await clipboard.writeText(text);
    }
  } catch (e) {
    Zotero.debug("[Leadero] Copy summary error: " + e);
  }
}

function showAnalysisDetails(_itemID: number): void {
  // noop - was placeholder for future dialog
}

function openPDF(itemID: number): void {
  const item = Zotero.Items.get(itemID);
  if (!item) return;

  const attachments = item.getAttachments();
  for (const attID of attachments) {
    const att = Zotero.Items.get(attID);
    if (att && att.isPDFAttachment()) {
      Zotero.Reader.open(attID);
      return;
    }
  }
}

function createNoteForItem(itemID: number): void {
  const item = Zotero.Items.get(itemID);
  if (!item) return;

  const note = new Zotero.Item("note");
  note.parentID = itemID;
  note.setNote("<p>Click to edit this note</p>");
  note.saveTx();

}

async function findRelatedItems(itemID: number): Promise<void> {

  try {
    const FulltextSearch = (await import("../core/search/FulltextSearch")).default;
    const related = await FulltextSearch.findSimilar(itemID, 5);


    const RelationManager = (await import("../core/relations/RelationManager")).default;
    await RelationManager.addAIRelations(
      itemID,
      related.map(r => ({ relatedItemID: r.itemID, confidence: r.similarity }))
    );
  } catch (e) {
    Zotero.debug("[Leadero] Find related items error: " + e);
  }
}

function showAllRelatedItems(_itemID: number): void {
  // noop - was placeholder for future navigation
}

function getReadingProgress(itemID: number): {
  annotationCount: number;
  noteCount: number;
  percent: number;
} {
  const item = Zotero.Items.get(itemID);
  if (!item) {
    return { annotationCount: 0, noteCount: 0, percent: 0 };
  }

  const notes = item.getNotes();
  const attachments = item.getAttachments();

  let annotationCount = 0;
  for (const attID of attachments) {
    const att = Zotero.Items.get(attID);
    if (att && att.isAttachment()) {
      // Count annotations (child items of attachment)
      const childIDs = att.getNotes();
      annotationCount += childIDs.length;
    }
  }

  // Simple progress calculation: annotations + notes as percentage
  // This is a heuristic - actual implementation might need more sophisticated logic
  const progress = Math.min(100, (annotationCount + notes.length * 5));

  return {
    annotationCount,
    noteCount: notes.length,
    percent: progress,
  };
}

function getStatusText(status: AIStatus): string {
  const statusTexts: Record<AIStatus, string> = {
    none: getString("itemtree-status-pending"),
    pending: getString("itemtree-status-pending"),
    analyzing: getString("itemtree-analyzing"),
    analyzed: getString("itemtree-status-analyzed"),
    error: getString("itemtree-analysis-failed"),
  };
  return statusTexts[status] || getString("itemtree-status-unknown");
}

function getIcon(name: string): string {
  const icons: Record<string, string> = {
    bolt: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12z"/></svg>`,
    copy: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="5" y="5" rx="2" ry="2"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4"/></svg>`,
    refresh: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 1 9 9 9.75 9.75 0 0 1-6.74 2.74L21 16"/><path d="M16 16h5v-5"/></svg>`,
    eye: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
    alert: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
    search: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    list: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
    "book-open": `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
    "external-link": `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
    plus: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
    link: `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`,
  };

  return icons[name] || "";
}

export default { registerCustomRow } as const;
