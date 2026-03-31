/**
 * Zotero 8 ContextPane Integration
 *
 * Displays AI analysis results in the right sidebar
 */

import { getLocaleID, getString } from "../utils/locale";
import { log } from "../utils/logger";
import { getItemAIData } from "./itemTree";

/**
 * Register ContextPane section for AI analysis
 */
export function registerContextPane(): void {
  const ContextPane = (Zotero as any).ContextPane;

  if (!ContextPane) {
    log("ContextPane not available");
    return;
  }

  try {
    ContextPane.registerSection({
      paneID: "zoteroclaw-analysis",
      pluginID: addon.data.config.addonID,
      header: {
        label: "AI Analysis",
        icon: "chrome://zotero/skin/16/universal/chat.svg",
      },
      sidenav: {
        tooltip: "Show AI analysis",
        icon: "chrome://zotero/skin/20/universal/chat.svg",
      },
      onItemChange: ({ item, setEnabled }: any) => {
        // Only enable for items with PDF attachments
        const hasPDF = item.getPDFAttachments().some((att: Zotero.Item) => {
          return att.isFileAttachment();
        });
        setEnabled(hasPDF);
        return true;
      },
      onRender: async ({ body, item }: any) => {
        renderAIAnalysis(body, item);
      },
    });

    // Register second section for related items
    ContextPane.registerSection({
      paneID: "zoteroclaw-related",
      pluginID: addon.data.config.addonID,
      header: {
        label: "AI Related",
        icon: "chrome://zotero/skin/16/universal/link.svg",
      },
      sidenav: {
        tooltip: "Show AI-suggested related items",
        icon: "chrome://zotero/skin/20/universal/link.svg",
      },
      onItemChange: ({ item, setEnabled }: any) => {
        // Enable if item has AI data
        const aiData = getItemAIData(item.id);
        setEnabled(!!aiData && aiData.status === "analyzed");
        return true;
      },
      onRender: async ({ body, item }: any) => {
        renderRelatedItems(body, item);
      },
    });

    log("ContextPane sections registered");
  } catch (e) {
    log("Failed to register ContextPane sections:", e);
  }
}

/**
 * Render AI analysis content
 */
async function renderAIAnalysis(body: HTMLElement, item: Zotero.Item): Promise<void> {
  // Get AI data
  const aiData = getItemAIData(item.id);

  body.innerHTML = `
    <div class="zoteroclaw-context-pane">
      ${aiData ? renderAnalyzedContent(item, aiData) : renderNotAnalyzedContent(item)}
    </div>
  `;

  // Add event listeners
  const analyzeBtn = body.querySelector(".zoteroclaw-analyze-btn");
  if (analyzeBtn) {
    analyzeBtn.addEventListener("click", () => startAnalysis(item));
  }
}

/**
 * Render content for analyzed items
 */
function renderAnalyzedContent(item: Zotero.Item, aiData: any): string {
  const summary = aiData.summary || "No summary available";
  const keywords = aiData.keywords || [];

  return `
    <div class="zoteroclaw-analyzed">
      <div class="zoteroclaw-summary-section">
        <h4>AI Summary</h4>
        <p class="zoteroclaw-summary-text">${summary}</p>
      </div>

      ${keywords.length > 0 ? `
        <div class="zoteroclaw-keywords-section">
          <h4>Keywords</h4>
          <div class="zoteroclaw-keywords-list">
            ${keywords.map((kw: string) => `
              <span class="zoteroclaw-keyword-chip">${escapeHtml(kw)}</span>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div class="zoteroclast-actions-section">
        <button class="zoteroclaw-action-btn" data-action="reanalyze">
          Re-analyze
        </button>
        <button class="zoteroclaw-action-btn" data-action="copy">
          Copy Summary
        </button>
      </div>
    </div>
  `;
}

/**
 * Render content for not-yet-analyzed items
 */
function renderNotAnalyzedContent(item: Zotero.Item): string {
  const abstract = item.getField("abstract");
  const hasAbstract = abstract && abstract.length > 0;

  return `
    <div class="zoteroclaw-not-analyzed">
      <div class="zoteroclaw-placeholder">
        <div class="zoteroclaw-placeholder-icon">🤖</div>
        <p class="zoteroclaw-placeholder-text">
          Get AI-powered insights about this item
        </p>
      </div>

      ${hasAbstract ? `
        <div class="zoteroclaw-preview-section">
          <h4>Abstract Preview</h4>
          <p class="zoteroclaw-preview-text">${escapeHtml(abstract.substring(0, 300))}${abstract.length > 300 ? "..." : ""}</p>
        </div>
      ` : ""}

      <button class="zoteroclaw-analyze-btn">
        Analyze with AI
      </button>
    </div>
  `;
}

/**
 * Render related items
 */
async function renderRelatedItems(body: HTMLElement, item: Zotero.Item): Promise<void> {
  // Get related items from Zotero relations
  const relatedItems = (item as any).getRelatedItems?.() || [];

  if (relatedItems.length === 0) {
    body.innerHTML = `
      <div class="zoteroclaw-no-related">
        <p class="zoteroclaw-empty-text">No related items found</p>
        <button class="zoteroclaw-find-related-btn">Find Related with AI</button>
      </div>
    `;
  } else {
    body.innerHTML = `
      <div class="zoteroclaw-related-list">
        <h4>${relatedItems.length} Related Items</h4>
        <ul class="zoteroclaw-related-items">
          ${relatedItems.slice(0, 5).map((related: Zotero.Item) => {
            const title = related.getField("title") || "Untitled";
            const creators = related.getCreators?.()?.slice(0, 2).map((c: any) => {
              return c.lastName || c.firstName || "";
            }).join(", ") || "Unknown";

            return `
              <li class="zoteroclaw-related-item" data-item-id="${related.id}">
                <div class="zoteroclaw-related-title">${escapeHtml(title)}</div>
                <div class="zoteroclaw-related-creators">${escapeHtml(creators)}</div>
              </li>
            `;
          }).join("")}
        </ul>
        ${relatedItems.length > 5 ? `
          <button class="zoteroclaw-show-all-btn">Show all ${relatedItems.length}</button>
        ` : ""}
      </div>
    `;
  }

  // Add event listener for "Find Related with AI" button
  const findRelatedBtn = body.querySelector(".zoteroclaw-find-related-btn");
  if (findRelatedBtn) {
    findRelatedBtn.addEventListener("click", async () => {
      findRelatedBtn.textContent = "Searching...";
      try {
        const AgentEngine = (await import("../core/agent/AgentEngine")).default;
        const title = item.getField("title") || "";
        await AgentEngine.execute({
          message: `Find related papers for: "${title}"`,
          context: { itemId: item.id } as any,
        });
        updateContextPane(item.id);
      } catch (e) {
        log("Failed to find related items:", e);
        findRelatedBtn.textContent = "Find Related with AI";
      }
    });
  }
}

/**
 * Start AI analysis for an item
 */
async function startAnalysis(item: Zotero.Item): Promise<void> {
  log(`Starting AI analysis for item ${item.id}`);

  try {
    const AgentEngine = (await import("../core/agent/AgentEngine")).default;
    const title = item.getField("title") || "Untitled";
    const response = await AgentEngine.execute({
      message: `Analyze this paper and provide: 1) Key findings, 2) Methodology, 3) Contributions, 4) Limitations.\n\nTitle: ${title}`,
      context: { itemId: item.id } as any,
    });

    if (response?.content) {
      // Store AI result and refresh the pane
      const AICache = (await import("../core/cache/AICache")).default;
      AICache.set(`analysis-${item.id}`, response.content);
      updateContextPane(item.id);
    }
  } catch (e) {
    log("Failed to start AI analysis:", e);
  }
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text: string): string {
  const div = (globalThis as any).document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Update ContextPane for an item (trigger refresh)
 */
export function updateContextPane(itemID: number): void {
  // Force ContextPane refresh
  const ContextPane = (Zotero as any).ContextPane;
  if (ContextPane && ContextPane.refresh) {
    ContextPane.refresh();
  }
}
