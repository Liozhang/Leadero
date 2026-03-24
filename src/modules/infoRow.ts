/**
 * Zotero 8 ItemPane InfoRow Integration
 *
 * Displays AI summary and analysis in item info section
 */

import { log } from "../utils/logger";
import { getItemAIData, setItemAIStatus } from "./itemTree";

/**
 * Register AI summary info row
 */
export function registerAIInfoRows(): void {
  const ItemPaneManager = (Zotero as any).ItemPaneManager;

  if (!ItemPaneManager || !ItemPaneManager.registerInfoRow) {
    log("ItemPaneManager.registerInfoRow not available");
    return;
  }

  try {
    // Register AI Summary info row
    ItemPaneManager.registerInfoRow({
      pluginID: addon.data.config.addonID,
      typeName: "ai-summary-info",
      headerLabel: "AI Summary",
      getLabel: (item: Zotero.Item) => {
        const aiData = getItemAIData(item.id);
        if (aiData?.summary) {
          return aiData.summary.substring(0, 50) + (aiData.summary.length > 50 ? "..." : "");
        }
        return "No AI Summary";
      },
      getRowHTML: (item: Zotero.Item) => {
        const aiData = getItemAIData(item.id);
        const hasData = aiData?.status === "analyzed";

        if (!hasData) {
          return `
            <div class="zoteroclaw-infosummary">
              <div class="no-data-placeholder">
                <span class="placeholder-text">No AI analysis</span>
                <button class="analyze-btn" data-action="analyze">
                  ${getIcon("bolt")} Analyze
                </button>
              </div>
            </div>
          `;
        }

        return `
          <div class="zoteroclaw-infosummary has-data">
            <div class="summary-section">
              <div class="summary-header">
                <span class="summary-label">AI Summary</span>
                <div class="summary-actions">
                  <button class="action-btn" data-action="copy" title="Copy Summary">
                    ${getIcon("copy")}
                  </button>
                  <button class="action-btn" data-action="refresh" title="Re-analyze">
                    ${getIcon("refresh")}
                  </button>
                </div>
              </div>
              <p class="summary-text">${escapeHtml(aiData?.summary || "No summary available")}</p>
            </div>

            ${aiData?.keywords && aiData.keywords.length > 0 ? `
              <div class="keywords-section">
                <span class="keywords-label">Keywords:</span>
                <div class="keywords-list">
                  ${aiData.keywords.slice(0, 5).map((kw: string) => `
                    <span class="keyword-chip">${escapeHtml(kw)}</span>
                  `).join("")}
                  ${aiData.keywords.length > 5 ? `<span class="more-count">+${aiData.keywords.length - 5}</span>` : ""}
                </div>
              </div>
            ` : ""}

            <div class="meta-info">
              <span class="meta-item">
                ${getIcon("clock")} ${formatDate(aiData?.lastAnalyzed)}
              </span>
              ${(aiData as any)?.confidence ? `
                <span class="meta-item">
                  ${getIcon("chart")} ${Math.round((aiData as any).confidence * 100)}% confidence
                </span>
              ` : ""}
            </div>
          </div>
        `;
      },
    });

    // Register Related Items info row
    ItemPaneManager.registerInfoRow({
      pluginID: addon.data.config.addonID,
      typeName: "ai-related-info",
      headerLabel: "AI Related",
      getLabel: (item: Zotero.Item) => {
        const relatedCount = (item as any).getRelatedItems?.()?.length || 0;
        if (relatedCount > 0) {
          return `${relatedCount} Related`;
        }
        return "No Related Items";
      },
      getRowHTML: async (item: Zotero.Item) => {
        const relatedItems = (item as any).getRelatedItems?.() || [];

        if (relatedItems.length === 0) {
          return `
            <div class="zoteroclaw-inforelated">
              <div class="no-data-placeholder">
                <span class="placeholder-text">No related items</span>
                <button class="find-btn" data-action="find-related">
                  ${getIcon("search")} Find Related
                </button>
              </div>
            </div>
          `;
        }

        // Show top 3 related items
        const topRelated = relatedItems.slice(0, 3);

        return `
          <div class="zoteroclaw-inforelated has-data">
            <div class="related-header">
              <span class="related-label">AI Suggested Related:</span>
              <button class="show-all-btn" data-action="show-all">
                Show All (${relatedItems.length})
              </button>
            </div>
            <ul class="related-list">
              ${topRelated.map((related: Zotero.Item) => {
                const title = related.getField("title") || "Untitled";
                const creators = related.getCreators?.()?.slice(0, 2).map((c: any) => {
                  return c.lastName || c.firstName || "";
                }).filter(Boolean).join(", ") || "Unknown";

                return `
                  <li class="related-item" data-item-id="${related.id}">
                    <div class="item-title">${escapeHtml(title.substring(0, 60))}${title.length > 60 ? "..." : ""}</div>
                    <div class="item-creators">${escapeHtml(creators)}</div>
                  </li>
                `;
              }).join("")}
            </ul>
          </div>
        `;
      },
    });

    // Register Reading Stats info row
    ItemPaneManager.registerInfoRow({
      pluginID: addon.data.config.addonID,
      typeName: "reading-stats-info",
      headerLabel: "Reading Progress",
      getLabel: (item: Zotero.Item) => {
        const attachment = getMainPDFAttachment(item);
        if (attachment) {
          const pageCount = (attachment as any).attachmentCharset || 0;
          return `Reading (${pageCount} pages)`;
        }
        return "No PDF";
      },
      getRowHTML: async (item: Zotero.Item) => {
        const attachment = getMainPDFAttachment(item);
        if (!attachment) {
          return `<div class="zoteroclaw-reading">No PDF attachment</div>`;
        }

        // Get annotation count
        const annotations = await getAnnotationCount(item.id);
        const notes = item.getNotes();

        return `
          <div class="zoteroclaw-reading has-data">
            <div class="reading-stats">
              <div class="stat-item">
                <span class="stat-icon">${getIcon("message")}</span>
                <span class="stat-value">${annotations} annotations</span>
              </div>
              <div class="stat-item">
                <span class="stat-icon">${getIcon("file-text")}</span>
                <span class="stat-value">${notes.length} notes</span>
              </div>
              <div class="stat-item">
                <button class="reading-progress-btn" data-action="show-progress">
                  ${getIcon("bar-chart")} Show Progress
                </button>
              </div>
            </div>
          </div>
        `;
      },
    });

    log("AI InfoRows registered successfully");
  } catch (e) {
    log("Failed to register InfoRows:", e);
  }
}

/**
 * Handle InfoRow action button clicks
 */
export async function handleInfoRowAction(action: string, item: Zotero.Item): Promise<void> {
  switch (action) {
    case "analyze":
      await triggerAnalysis(item.id);
      break;
    case "copy":
      await copySummary(item.id);
      break;
    case "refresh":
      await triggerAnalysis(item.id);
      break;
    case "find-related":
      await findRelatedItems(item.id);
      break;
    case "show-all":
      showAllRelatedItems(item.id);
      break;
    case "show-progress":
      showReadingProgress(item.id);
      break;
    default:
      log(`Unknown InfoRow action: ${action}`);
  }
}

/**
 * Trigger AI analysis for an item
 */
async function triggerAnalysis(itemID: number): Promise<void> {
  log(`Triggering AI analysis for item ${itemID}`);

  // Update status to analyzing
  setItemAIStatus(itemID, "analyzing");

  // Trigger analysis via AgentEngine
  try {
    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    await AgentEngine.execute({
      message: "Please analyze this paper and provide a summary and key topics.",
      context: { itemId: itemID } as any
    });
  } catch (e) {
    log("Analysis failed:", e);
    setItemAIStatus(itemID, "error");
  }
}

/**
 * Copy summary to clipboard
 */
async function copySummary(itemID: number): Promise<void> {
  const aiData = getItemAIData(itemID);
  if (!aiData?.summary) return;

  const text = `Summary: ${aiData.summary}\n\nKeywords: ${(aiData.keywords || []).join(", ")}`;

  try {
    const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
    if (clipboard) {
      await clipboard.writeText(text);
      log("Summary copied to clipboard");
    }
  } catch (e) {
    log("Failed to copy summary:", e);
  }
}

/**
 * Find related items using AI
 */
async function findRelatedItems(itemID: number): Promise<void> {
  log(`Finding related items for ${itemID}`);

  try {
    const FulltextSearch = (await import("../core/search/FulltextSearch")).default;
    const related = await FulltextSearch.findSimilar(itemID, 5);

    log(`Found ${related.length} related items`);
    // Update Relations with AI suggestions
    const RelationManager = (await import("../core/relations/RelationManager")).default;
    await RelationManager.addAIRelations(
      itemID,
      related.map(r => ({ relatedItemID: r.itemID, confidence: r.similarity }))
    );
  } catch (e) {
    log("Failed to find related items:", e);
  }
}

/**
 * Show all related items
 */
function showAllRelatedItems(itemID: number): void {
  log(`Show all related items for ${itemID}`);
  // Could open a dialog or navigate to a collection
}

/**
 * Show reading progress
 */
function showReadingProgress(itemID: number): void {
  log(`Show reading progress for ${itemID}`);
  // Could open a progress dialog or navigate to Reader
}

/**
 * Get main PDF attachment for an item
 */
function getMainPDFAttachment(item: Zotero.Item): Zotero.Item | null {
  const attachments = item.getAttachments();
  for (const attID of attachments) {
    const att = Zotero.Items.get(attID);
    if (att && att.isAttachment() && att.attachmentContentType === "application/pdf") {
      return att;
    }
  }
  return null;
}

/**
 * Get annotation count for an item
 */
async function getAnnotationCount(itemID: number): Promise<number> {
  try {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) as count FROM itemAnnotations WHERE itemID = ?`,
      [itemID]
    ) as Array<{ count: number }>;
    return rows[0]?.count || 0;
  } catch {
    return 0;
  }
}

/**
 * Format date to readable string
 */
function formatDate(timestamp?: number): string {
  if (!timestamp) return "Unknown";

  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;

  return date.toLocaleDateString();
}

/**
 * Get icon HTML
 */
function getIcon(name: string): string {
  const icons: Record<string, string> = {
    bolt: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12z"/></svg>`,
    copy: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="5" y="5" rx="2" ry="2"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4"/></svg>`,
    refresh: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 1 9 9 9 9 0 0 1-6.74 2.74L21 16"/><path d="M16 16h5v-5"/></svg>`,
    search: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    clock: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 12 12"/></svg>`,
    chart: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 3v18"/><path d="m12 8 4 4-4"/></svg>`,
    message: `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4z"/><path d="m3 7 4 3-4"/></svg>`,
    "file-text": `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12.5a20 20 0 0 0 10 0 10 0 0 0-10 0Z"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/></svg>`,
    "bar-chart": `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  };

  return icons[name] || "";
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text: string): string {
  const div = (globalThis as any).document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Export for use in hooks
export default { registerAIInfoRows, handleInfoRowAction };
