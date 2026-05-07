/**
 * Zotero 8 Item Pane Section — AI Insights
 *
 * Displays AI-generated notes and quick-action buttons in the library item pane.
 */

import { getLocaleID, getString } from "../utils/locale";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import { setHtmlContent } from "./_dom";

let currentRenderItemId: number | null = null;

export async function registerItemPaneSection(): Promise<void> {
  Zotero.ItemPaneManager.registerSection({
    paneID: "leadero-ai-pane",
    pluginID: _globalThis.addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("item-section-ai-pane-head-text"),
      icon: "chrome://zotero/skin/16/universal/chat.svg",
    },
    sidenav: {
      l10nID: getLocaleID("item-section-ai-pane-sidenav-tooltip"),
      icon: "chrome://zotero/skin/20/universal/chat.svg",
    },
    onItemChange: ({ item, setEnabled }: any) => {
      if (!item || item.isNote() || item.isAttachment() || item.isAnnotation()) {
        setEnabled(false);
        return true;
      }
      setEnabled(true);
      return true;
    },
    onRender: ({ body, item }: any) => {
      renderAIContentPane(body, item);
    },
  });
}

async function renderAIContentPane(body: HTMLElement, item: Zotero.Item): Promise<void> {
  currentRenderItemId = item.id;

  const aiNote = findAINote(item);

  setHtmlContent(body, `
    <div class="leadero-ai-pane">
      <div class="leadero-pane-note-content">
        ${aiNote
          ? `<div class="leadero-pane-note-header">${getString("ai-pane-has-note")}</div>`
          : `<div class="leadero-pane-placeholder">${getString("ai-pane-no-note")}</div>`
        }
      </div>
      <div class="leadero-pane-actions">
        <div class="leadero-pane-btn" data-action="summarize">${getString("ai-pane-summarize")}</div>
        <div class="leadero-pane-btn leadero-pane-btn-primary" data-action="open-in-chat">${getString("ai-pane-open-chat")}</div>
        <div class="leadero-pane-btn" data-action="generate-note">${getString("ai-pane-generate-note")}</div>
      </div>
    </div>
  `);

  if (aiNote) {
    renderNoteContent(body, aiNote);
  }

  body.addEventListener("click", async (e: Event) => {
    const target = e.target as HTMLElement;
    const actionEl = target.closest("[data-action]") as HTMLElement | null;
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    if (!action) return;

    if (currentRenderItemId !== item.id) return;

    await handleAction(action, item, body);
  });
}

function findAINote(item: Zotero.Item): Zotero.Item | null {
  const noteIDs = item.getNotes();
  for (const noteID of noteIDs) {
    const note = Zotero.Items.get(noteID);
    if (!note || !note.isNote()) continue;
    const tags: Array<{ tag: string }> = (note as any).getTags?.() || [];
    if (tags.some((t) => t.tag === "AI-Summary")) return note;
  }
  return null;
}

function renderNoteContent(container: HTMLElement, note: Zotero.Item): void {
  const noteHtml = (note as any).getNote?.() || "";
  if (!noteHtml) return;

  const contentArea = container.querySelector(".leadero-pane-note-content");
  if (!contentArea) return;

  const parser = new DOMParser();
  const parsed = parser.parseFromString(noteHtml, "text/html");
  const imported = container.ownerDocument!.importNode(parsed.body, true);

  while (imported.firstChild) {
    contentArea.appendChild(imported.firstChild);
  }
}

async function handleAction(action: string, item: Zotero.Item, body: HTMLElement): Promise<void> {
  if (action === "open-in-chat") {
    chatWindowManager.openChat({ context: { itemId: item.id } });
    return;
  }

  const AgentEngine = (await import("../core/agent/AgentEngine")).default;
  const actionsArea = body.querySelector(".leadero-pane-actions") as HTMLElement | null;
  const savedFragment = actionsArea?.ownerDocument?.createDocumentFragment();
  if (savedFragment && actionsArea) {
    while (actionsArea.firstChild) savedFragment.appendChild(actionsArea.firstChild);
  }

  if (actionsArea) {
    setHtmlContent(actionsArea, `<div class="leadero-pane-status">${getString("ai-pane-generating")}</div>`);
  }

  try {
    if (action === "summarize") {
      await AgentEngine.execute({
        message: "Summarize this paper: key findings, methodology, contributions, and limitations.",
        context: { itemId: item.id } as any,
      });
    } else if (action === "generate-note") {
      await AgentEngine.execute({
        message: "Generate an AI summary note for this paper with sections: Summary, Key Findings, Methodology, Limitations. Save it as a Zotero note tagged 'AI-Summary'.",
        context: { itemId: item.id } as any,
      });
    }
  } catch {
    // Agent execution may fail silently
  }

  if (actionsArea && currentRenderItemId === item.id && savedFragment) {
    while (actionsArea.firstChild) actionsArea.removeChild(actionsArea.firstChild);
    actionsArea.appendChild(savedFragment);
  }

  refreshItemPane();
}

function refreshItemPane(): void {
  const ItemPaneManager = (Zotero as any).ItemPaneManager;
  if (ItemPaneManager && ItemPaneManager.refresh) {
    ItemPaneManager.refresh("leadero-ai-pane");
  }
}
