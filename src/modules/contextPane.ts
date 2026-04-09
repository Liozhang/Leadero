/**
 * Zotero 8 ContextPane Integration
 *
 * Displays AI analysis results in the right sidebar
 */

import { getLocaleID, getString } from "../utils/locale";

import { getItemAIData } from "./itemTree";

export function registerContextPane(): void {
  const ContextPane = (Zotero as any).ContextPane;

  if (!ContextPane) {
    return;
  }

  try {
    ContextPane.registerSection({
      paneID: "zoteroclaw-analysis",
      pluginID: addon.data.config.addonID,
      header: {
        label: getString("context-pane-analysis-label"),
        icon: "chrome://zotero/skin/16/universal/chat.svg",
      },
      sidenav: {
        tooltip: getString("context-pane-analysis-tooltip"),
        icon: "chrome://zotero/skin/20/universal/chat.svg",
      },
      onItemChange: ({ item, setEnabled }: any) => {
        try {
          // Only enable for items with PDF attachments
          const attachments = item.getAttachments ? item.getAttachments() : [];
          const hasPDF = attachments.some((attID: number) => {
            const att = Zotero.Items.get(attID);
            return att && att.isAttachment() && att.attachmentContentType === "application/pdf";
          });
          setEnabled(hasPDF);
        } catch (e) {
          setEnabled(false);
        }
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
        label: getString("context-pane-related-label"),
        icon: "chrome://zotero/skin/16/universal/link.svg",
      },
      sidenav: {
        tooltip: getString("context-pane-related-tooltip"),
        icon: "chrome://zotero/skin/20/universal/link.svg",
      },
      onItemChange: ({ item, setEnabled }: any) => {
        const aiData = getItemAIData(item.id);
        setEnabled(!!aiData && aiData.status === "analyzed");
        return true;
      },
      onRender: async ({ body, item }: any) => {
        renderRelatedItems(body, item);
      },
    });

  } catch (e) {
  }
}

async function renderAIAnalysis(body: HTMLElement, item: Zotero.Item): Promise<void> {
  const aiData = getItemAIData(item.id);

  body.innerHTML = `
    <div class="zoteroclaw-context-pane">
      ${aiData ? renderAnalyzedContent(item, aiData) : renderNotAnalyzedContent(item)}
    </div>
  `;

  const analyzeBtn = body.querySelector(".zoteroclaw-analyze-btn");
  if (analyzeBtn) {
    analyzeBtn.addEventListener("click", () => startAnalysis(item));
  }
}

function renderAnalyzedContent(item: Zotero.Item, aiData: any): string {
  const summary = aiData.summary || getString("context-pane-no-summary");
  const keywords = aiData.keywords || [];

  return `
    <div class="zoteroclaw-analyzed">
      <div class="zoteroclaw-summary-section">
        <h4>${getString("context-pane-summary-heading")}</h4>
        <p class="zoteroclaw-summary-text">${summary}</p>
      </div>

      ${keywords.length > 0 ? `
        <div class="zoteroclaw-keywords-section">
          <h4>${getString("context-pane-keywords-heading")}</h4>
          <div class="zoteroclaw-keywords-list">
            ${keywords.map((kw: string) => `
              <span class="zoteroclaw-keyword-chip">${escapeHtml(kw)}</span>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div class="zoteroclast-actions-section">
        <div class="zoteroclaw-action-btn" data-action="reanalyze">
          ${getString("context-pane-reanalyze")}
        </div>
        <div class="zoteroclaw-action-btn" data-action="copy">
          ${getString("context-pane-copy-summary")}
        </div>
      </div>
    </div>
  `;
}

function renderNotAnalyzedContent(item: Zotero.Item): string {
  const abstract = item.getField("abstract");
  const hasAbstract = abstract && abstract.length > 0;

  return `
    <div class="zoteroclaw-not-analyzed">
      <div class="zoteroclaw-placeholder">
        <div class="zoteroclaw-placeholder-icon">🤖</div>
        <p class="zoteroclaw-placeholder-text">
          ${getString("context-pane-placeholder-text")}
        </p>
      </div>

      ${hasAbstract ? `
        <div class="zoteroclaw-preview-section">
          <h4>${getString("context-pane-abstract-heading")}</h4>
          <p class="zoteroclaw-preview-text">${escapeHtml(abstract.substring(0, 300))}${abstract.length > 300 ? "..." : ""}</p>
        </div>
      ` : ""}

      <div class="zoteroclaw-analyze-btn">
        ${getString("context-pane-analyze-btn")}
      </div>
    </div>
  `;
}

async function renderRelatedItems(body: HTMLElement, item: Zotero.Item): Promise<void> {
  // Get related items from Zotero relations
  const relatedItems = (item as any).getRelatedItems?.() || [];

  if (relatedItems.length === 0) {
    body.innerHTML = `
      <div class="zoteroclaw-no-related">
        <p class="zoteroclaw-empty-text">${getString("context-pane-no-related")}</p>
        <div class="zoteroclaw-find-related-btn">${getString("context-pane-find-related")}</div>
      </div>
    `;
  } else {
    body.innerHTML = `
      <div class="zoteroclaw-related-list">
        <h4>${getString("context-pane-related-heading", { args: { count: relatedItems.length } })}</h4>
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
          <div class="zoteroclaw-show-all-btn">${getString("context-pane-show-all", { args: { count: relatedItems.length } })}</div>
        ` : ""}
      </div>
    `;
  }

  // Add event listener for "Find Related with AI" button
  const findRelatedBtn = body.querySelector(".zoteroclaw-find-related-btn");
  if (findRelatedBtn) {
    findRelatedBtn.addEventListener("click", async () => {
      findRelatedBtn.textContent = getString("context-pane-searching");
      try {
        const AgentEngine = (await import("../core/agent/AgentEngine")).default;
        const title = item.getField("title") || "";
        await AgentEngine.execute({
          message: `Find related papers for: "${title}"`,
          context: { itemId: item.id } as any,
        });
        updateContextPane(item.id);
      } catch (e) {
        findRelatedBtn.textContent = getString("context-pane-find-related");
      }
    });
  }
}

async function startAnalysis(item: Zotero.Item): Promise<void> {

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
  }
}

function escapeHtml(text: string): string {
  const div = (globalThis as any).document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

export function updateContextPane(itemID: number): void {
  const ContextPane = (Zotero as any).ContextPane;
  if (ContextPane && ContextPane.refresh) {
    ContextPane.refresh();
  }
}
