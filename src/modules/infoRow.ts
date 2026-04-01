/**
 * Zotero 8 ItemPane InfoRow Integration
 *
 * Displays AI summary and analysis in item info section
 */

import { getItemAIData, setItemAIStatus } from "./itemTree";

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
  }
}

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
  }
}

async function triggerAnalysis(itemID: number): Promise<void> {

  setItemAIStatus(itemID, "analyzing");

  // Trigger analysis via AgentEngine
  try {
    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    await AgentEngine.execute({
      message: "Please analyze this paper and provide a summary and key topics.",
      context: { itemId: itemID } as any
    });
  } catch (e) {
    setItemAIStatus(itemID, "error");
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
  }
}

async function findRelatedItems(itemID: number): Promise<void> {

  try {
    const FulltextSearch = (await import("../core/search/FulltextSearch")).default;
    const related = await FulltextSearch.findSimilar(itemID, 5);

    // Update Relations with AI suggestions
    const RelationManager = (await import("../core/relations/RelationManager")).default;
    await RelationManager.addAIRelations(
      itemID,
      related.map(r => ({ relatedItemID: r.itemID, confidence: r.similarity }))
    );
  } catch (e) {
  }
}

function showAllRelatedItems(itemID: number): void {
  // Could open a dialog or navigate to a collection
}

function showReadingProgress(itemID: number): void {
  // Could open a progress dialog or navigate to Reader
}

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

function escapeHtml(text: string): string {
  const div = (globalThis as any).document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

export default { registerAIInfoRows, handleInfoRowAction };
