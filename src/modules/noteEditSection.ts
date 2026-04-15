/**
 * Note Edit Section — AI-powered note editing with diff preview
 *
 * Registers an item pane section that appears when a note item is selected.
 * Users can select text from the note, provide an instruction, and see
 * a diff preview before accepting AI-generated changes.
 */

import { getLocaleID, getString } from "../utils/locale";
import { computeDiff, diffToHtml } from "../utils/diffPreview";
import chatWindowManager from "../ui/chat/ChatWindowManager";
import AgentEngine from "../core/agent/AgentEngine";

let currentNoteId: number | null = null;
let originalText: string = "";
let rewrittenText: string = "";
let sectionBody: HTMLElement | null = null;

export async function registerNoteEditSection(): Promise<void> {
  Zotero.ItemPaneManager.registerSection({
    paneID: "leadero-note-edit",
    pluginID: _globalThis.addon.data.config.addonID,
    header: {
      l10nID: getLocaleID("note-edit-section-head"),
      icon: "chrome://zotero/skin/16/universal/pencil.svg",
    },
    sidenav: {
      l10nID: getLocaleID("note-edit-section-sidenav-tooltip"),
      icon: "chrome://zotero/skin/20/universal/pencil.svg",
    },
    onItemChange: ({ item, setEnabled }: any) => {
      if (!item || !item.isNote()) {
        setEnabled(false);
        return true;
      }
      setEnabled(true);
      return true;
    },
    onRender: ({ body, item }: any) => {
      sectionBody = body;
      renderNoteEditPane(body, item);
    },
  });

  // Event delegation at section level — avoid listener accumulation on re-render
  // Note: ItemPaneManager renders the section within its own container,
  // so we listen on the document and filter by our section's paneID
  const doc = (globalThis as any).document;
  if (doc) {
    doc.addEventListener("click", handleSectionClick);
  }
}

function handleSectionClick(e: Event): void {
  const container = (e.target as HTMLElement).closest(".leadero-note-edit-container");
  if (!container || !sectionBody || !sectionBody.contains(container)) return;

  const actionEl = (e.target as HTMLElement).closest("[data-action]") as HTMLElement | null;
  if (!actionEl) return;

  const item = Zotero.Items.get(currentNoteId!);
  if (!item) return;

  const action = actionEl.dataset.action;
  if (!action) return;

  if (action === "edit-with-ai") {
    handleEditWithAI(item, sectionBody);
  } else if (action === "accept") {
    handleAccept(item, sectionBody);
  } else if (action === "reject") {
    handleReject(sectionBody);
  }
}

function renderNoteEditPane(body: HTMLElement, item: Zotero.Item): void {
  currentNoteId = item.id;

  const hasDiff = originalText && rewrittenText;
  const noteHtml = (item as any).getNote?.() || "";
  const hasNoteContent = stripHtml(noteHtml).length > 0;

  body.innerHTML = `
    <div class="leadero-note-edit-container">
      <div class="leadero-note-edit-actions">
        <div class="leadero-pane-btn leadero-pane-btn-primary"
             data-action="edit-with-ai"
             style="${!hasNoteContent ? 'opacity:0.5;pointer-events:none' : ''}">
          ${getString("note-edit-btn")}
        </div>
      </div>

      ${hasDiff ? renderDiffSection() : ''}

      ${!hasDiff && hasNoteContent ? `
        <div class="leadero-note-edit-hint">
          ${getString("note-edit-instruction-placeholder")}
        </div>
      ` : ''}

      ${!hasNoteContent ? `
        <div class="leadero-note-edit-hint">
          ${getString("note-edit-no-text")}
        </div>
      ` : ''}
    </div>
  `;
}

function renderDiffSection(): string {
  const diff = computeDiff(originalText, rewrittenText);
  const diffHtml = diffToHtml(diff);

  return `
    <div class="leadero-diff-preview">${diffHtml}</div>
    <div class="leadero-pane-actions">
      <div class="leadero-pane-btn leadero-pane-btn-primary" data-action="accept">
        ${getString("note-edit-accept")}
      </div>
      <div class="leadero-pane-btn" data-action="reject">
        ${getString("note-edit-reject")}
      </div>
    </div>
  `;
}

async function handleEditWithAI(item: Zotero.Item, body: HTMLElement): Promise<void> {
  const noteHtml = (item as any).getNote?.() || "";
  const plainText = stripHtml(noteHtml);

  if (plainText.length < 10) return;

  originalText = plainText;

  // Show generating status
  const container = body.querySelector(".leadero-note-edit-container") as HTMLElement;
  if (container) {
    const actionsArea = container.querySelector(".leadero-note-edit-actions") as HTMLElement;
    if (actionsArea) {
      actionsArea.innerHTML = `<div class="leadero-pane-status">${getString("note-edit-generating")}</div>`;
    }
  }

  try {
    const result = await AgentEngine.execute({
      message: `Please rewrite the following note text to improve clarity, grammar, and academic style. Keep the same meaning and structure. Output ONLY the rewritten text, nothing else.\n\nOriginal text:\n${plainText.substring(0, 5000)}`,
    });

    // Guard: if user switched to a different note while AI was generating, discard result
    if (currentNoteId !== item.id || !sectionBody) return;

    if (result?.content) {
      rewrittenText = result.content.trim();
      renderNoteEditPane(sectionBody, item);
    }
  } catch {
    // AI generation failed — restore original UI
    if (sectionBody) renderNoteEditPane(sectionBody, item);
  }
}

async function handleAccept(item: Zotero.Item, body: HTMLElement): Promise<void> {
  if (!originalText || !rewrittenText) return;

  try {
    const noteHtml = (item as any).getNote?.() || "";
    const newHtml = replaceTextInNote(noteHtml, originalText, rewrittenText);

    (item as any).setNote(newHtml);
    await item.saveTx();

    originalText = "";
    rewrittenText = "";
    renderNoteEditPane(body, item);
  } catch {
    // Note save may fail
  }
}

function handleReject(body: HTMLElement): void {
  originalText = "";
  rewrittenText = "";
  const item = Zotero.Items.get(currentNoteId!);
  if (item) renderNoteEditPane(body, item);
}

/**
 * Replace text in note HTML. Uses DOM-based approach for accuracy,
 * with string fallback for edge cases.
 */
function replaceTextInNote(noteHtml: string, oldText: string, newText: string): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(noteHtml, "text/html");
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, null);

    // Strategy 1: Find the text across consecutive text nodes
    const textNodes: { node: Text; text: string }[] = [];
    while (walker.nextNode()) {
      const textNode = walker.currentNode as Text;
      if (textNode.textContent) {
        textNodes.push({ node: textNode, text: textNode.textContent });
      }
    }

    // Find contiguous text nodes that contain the old text
    const combined = textNodes.map(n => n.text).join("");
    const combinedIdx = combined.indexOf(oldText);

    if (combinedIdx >= 0) {
      // Map back to text nodes and replace
      let charOffset = 0;
      let foundStart = false;
      let charsToReplace = oldText.length;

      for (const { node } of textNodes) {
        const nodeLen = (node.textContent || "").length;

        if (!foundStart) {
          if (charOffset + nodeLen > combinedIdx) {
            // This node contains the start of the old text
            const localStart = combinedIdx - charOffset;
            const availableInNode = nodeLen - localStart;
            const replaceLen = Math.min(availableInNode, charsToReplace);

            const before = (node.textContent || "").substring(0, localStart);

            if (replaceLen >= charsToReplace) {
              // All replacement fits in this node
              node.textContent = before + newText + (node.textContent || "").substring(localStart + replaceLen);
              foundStart = true;
              break;
            } else {
              node.textContent = before + newText.substring(0, replaceLen);
              charsToReplace -= replaceLen;
              foundStart = true;
            }
          }
          charOffset += nodeLen;
        } else if (charsToReplace > 0) {
          if (nodeLen >= charsToReplace) {
            node.textContent = newText.substring(newText.length - charsToReplace) + (node.textContent || "").substring(charsToReplace);
            charsToReplace = 0;
            break;
          } else {
            node.textContent = newText.substring(newText.length - charsToReplace - nodeLen, newText.length - charsToReplace);
            charsToReplace -= nodeLen;
          }
        }
      }

      if (foundStart) {
        const serializer = new XMLSerializer();
        return serializer.serializeToString(doc.body).replace(/^<body[^>]*>/, "").replace(/<\/body>$/, "");
      }
    }

    // Strategy 2: Fallback — simple string replace on text content
    return noteHtml.replace(
      escapeRegExp(oldText),
      newText.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
    );
  } catch {
    // Strategy 3: Last resort — direct string replace
    return noteHtml.replace(escapeRegExp(oldText), newText);
  }
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripHtml(html: string): string {
  const tmp = (globalThis as any).document?.createElement("div");
  if (tmp) {
    tmp.innerHTML = html;
    return tmp.textContent || tmp.innerText || "";
  }
  return html.replace(/<[^>]*>/g, "");
}
