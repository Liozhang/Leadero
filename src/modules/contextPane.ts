/**
 * Zotero Item Pane Section Integration
 *
 * Displays AI analysis, related items, and chat entry in the item pane.
 * Uses Zotero.ItemPaneManager.registerSection (Zotero 9+ API).
 */

import { getLocaleID, getString } from "../utils/locale";
import { escapeHtml } from "../utils/escapeHtml";

import { getItemAIData } from "./itemTree";
import { ensureSidebarVisible } from "./sidebar";
import { setHtmlContent } from "./_dom";

export function registerContextPane(): void {
  const ItemPaneManager = (Zotero as any).ItemPaneManager;
  if (!ItemPaneManager) return;

  try {
    ItemPaneManager.registerSection({
      paneID: "leadero-analysis",
      pluginID: addon.data.config.addonID,
      header: {
        l10nID: getLocaleID("context-pane-analysis-label"),
        icon: "chrome://leadero/content/icons/icon.svg",
      },
      sidenav: {
        l10nID: getLocaleID("context-pane-analysis-tooltip"),
        icon: "chrome://leadero/content/icons/icon.svg",
      },
      onItemChange: ({ item, setEnabled }: any) => {
        try {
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
      onRender: ({ body, item }: any) => {
        renderAIAnalysis(body, item);
      },
    });

    // Register second section for related items
    ItemPaneManager.registerSection({
      paneID: "leadero-related",
      pluginID: addon.data.config.addonID,
      header: {
        l10nID: getLocaleID("context-pane-related-label"),
        icon: "chrome://zotero/skin/default/zotero/16/universal/link.svg",
      },
      sidenav: {
        l10nID: getLocaleID("context-pane-related-tooltip"),
        icon: "chrome://zotero/skin/default/zotero/20/universal/note.svg",
      },
      onItemChange: ({ item, setEnabled }: any) => {
        const aiData = getItemAIData(item.id);
        setEnabled(!!aiData && aiData.status === "analyzed");
        return true;
      },
      onRender: ({ body, item }: any) => {
        renderRelatedItems(body, item);
      },
    });

    // Register AI Chat section — opens the React sidebar chat
    ItemPaneManager.registerSection({
      paneID: "leadero-chat",
      pluginID: addon.data.config.addonID,
      header: {
        l10nID: getLocaleID("context-pane-chat-label"),
        icon: "chrome://leadero/content/icons/icon.svg",
      },
      sidenav: {
        l10nID: getLocaleID("context-pane-chat-tooltip"),
        icon: "chrome://leadero/content/icons/icon.svg",
      },
      onItemChange: ({ setEnabled }: any) => {
        setEnabled(true);
        return true;
      },
      onRender: ({ body, item }: any) => {
        renderChatEntry(body, item);
      },
    });
  } catch (e) {
    Zotero.debug("[Leadero] Context pane registration error: " + e);
  }
}

async function renderAIAnalysis(body: HTMLElement, item: Zotero.Item): Promise<void> {
  const aiData = getItemAIData(item.id);

  setHtmlContent(body, `
    <div class="leadero-context-pane">
      ${aiData ? renderAnalyzedContent(item, aiData) : renderNotAnalyzedContent(item)}
    </div>
  `);

  const analyzeBtn = body.querySelector(".leadero-analyze-btn");
  if (analyzeBtn) {
    analyzeBtn.addEventListener("click", () => startAnalysis(item));
  }
}

function renderAnalyzedContent(item: Zotero.Item, aiData: any): string {
  const summary = aiData.summary || getString("context-pane-no-summary");
  const keywords = aiData.keywords || [];

  return `
    <div class="leadero-analyzed">
      <div class="leadero-summary-section">
        <h4>${getString("context-pane-summary-heading")}</h4>
        <p class="leadero-summary-text">${summary}</p>
      </div>

      ${keywords.length > 0 ? `
        <div class="leadero-keywords-section">
          <h4>${getString("context-pane-keywords-heading")}</h4>
          <div class="leadero-keywords-list">
            ${keywords.map((kw: string) => `
              <span class="leadero-keyword-chip">${escapeHtml(kw)}</span>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <div class="zoteroclast-actions-section">
        <div class="leadero-action-btn" data-action="reanalyze">
          ${getString("context-pane-reanalyze")}
        </div>
        <div class="leadero-action-btn" data-action="copy">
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
    <div class="leadero-not-analyzed">
      <div class="leadero-placeholder">
        <div class="leadero-placeholder-icon">🤖</div>
        <p class="leadero-placeholder-text">
          ${getString("context-pane-placeholder-text")}
        </p>
      </div>

      ${hasAbstract ? `
        <div class="leadero-preview-section">
          <h4>${getString("context-pane-abstract-heading")}</h4>
          <p class="leadero-preview-text">${escapeHtml(abstract.substring(0, 300))}${abstract.length > 300 ? "..." : ""}</p>
        </div>
      ` : ""}

      <div class="leadero-analyze-btn">
        ${getString("context-pane-analyze-btn")}
      </div>
    </div>
  `;
}

async function renderRelatedItems(body: HTMLElement, item: Zotero.Item): Promise<void> {
  // Get related items from Zotero relations
  const relatedItems = (item as any).getRelatedItems?.() || [];

  if (relatedItems.length === 0) {
    setHtmlContent(body, `
      <div class="leadero-no-related">
        <p class="leadero-empty-text">${getString("context-pane-no-related")}</p>
        <div class="leadero-find-related-btn">${getString("context-pane-find-related")}</div>
      </div>
    `);
  } else {
    setHtmlContent(body, `
      <div class="leadero-related-list">
        <h4>${getString("context-pane-related-heading", { args: { count: relatedItems.length } })}</h4>
        <ul class="leadero-related-items">
          ${relatedItems.slice(0, 5).map((related: Zotero.Item) => {
            const title = related.getField("title") || "Untitled";
            const creators = related.getCreators?.()?.slice(0, 2).map((c: any) => {
              return c.lastName || c.firstName || "";
            }).join(", ") || "Unknown";

            return `
              <li class="leadero-related-item" data-item-id="${related.id}">
                <div class="leadero-related-title">${escapeHtml(title)}</div>
                <div class="leadero-related-creators">${escapeHtml(creators)}</div>
              </li>
            `;
          }).join("")}
        </ul>
        ${relatedItems.length > 5 ? `
          <div class="leadero-show-all-btn">${getString("context-pane-show-all", { args: { count: relatedItems.length } })}</div>
        ` : ""}
      </div>
    `);
  }

  // Add event listener for "Find Related with AI" button
  const findRelatedBtn = body.querySelector(".leadero-find-related-btn");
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
    Zotero.debug("[Leadero] Start analysis error: " + e);
  }
}

function renderChatEntry(body: HTMLElement, item: Zotero.Item): void {
  setHtmlContent(body, `
    <div class="leadero-context-pane">
      <div class="leadero-chat-entry">
        <div class="leadero-placeholder">
          <div class="leadero-placeholder-icon">
            <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
          </div>
          <p class="leadero-placeholder-text">${getString("context-pane-chat-text")}</p>
        </div>
        <div class="leadero-chat-open-btn" data-action="open-chat">${getString("context-pane-chat-open")}</div>
      </div>
    </div>
  `);

  const openBtn = body.querySelector(".leadero-chat-open-btn");
  if (openBtn) {
    openBtn.addEventListener("click", () => {
      try {
        const win = Zotero.getMainWindow();
        ensureSidebarVisible(win, 'reader');
      } catch {}
    });
  }
}

export function updateContextPane(_itemID?: number): void {
  // Zotero 9 ItemPaneManager doesn't expose a public refresh for sections.
  // Sections auto-refresh on item change via onItemChange/onRender hooks.
}
