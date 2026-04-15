/**
 * InputController — input handling, attachments, and image previews
 * extracted from ChatWindow.
 *
 * Manages:
 * - Input history (up/down arrow navigation)
 * - Pending images (paste/drop)
 * - Zotero item attachments
 * - Textarea auto-resize
 */

import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { escapeHtml } from "./utils";
import type { ChatWindowContext } from "./ChatWindowContext";

export interface AttachedItem {
  id: number;
  title: string;
  creators: string;
  year: string;
  abstract: string;
  itemType: string;
}

export class InputController {
  private ctx: ChatWindowContext;

  // Input history state
  private inputHistory: string[] = [];
  private inputHistoryIndex: number = -1;
  private inputDraft: string = "";

  // Attachment state
  private pendingImages: Array<{ dataUrl: string; name: string }> = [];
  private attachedItems: AttachedItem[] = [];
  private pendingItemIds: number[] = [];

  constructor(ctx: ChatWindowContext) {
    this.ctx = ctx;
  }

  // ── Input History ─────────────────────────────────────────────

  loadInputHistory(): void {
    try {
      const raw = getPrefDynamic("chat.input.history");
      if (typeof raw === "string") {
        this.inputHistory = JSON.parse(raw);
      }
    } catch {
      this.inputHistory = [];
    }
    this.inputHistoryIndex = this.inputHistory.length;
  }

  private saveInputHistory(): void {
    const trimmed = this.inputHistory.filter((h) => h.length > 0).slice(-50);
    setPrefDynamic("chat.input.history", JSON.stringify(trimmed));
  }

  addToInputHistory(msg: string): void {
    const text = msg.slice(0, 500);
    if (!text) return;
    if (
      this.inputHistory.length > 0 &&
      this.inputHistory[this.inputHistory.length - 1] === text
    ) {
      return;
    }
    this.inputHistory.push(text);
    if (this.inputHistory.length > 50) {
      this.inputHistory = this.inputHistory.slice(-50);
    }
    this.saveInputHistory();
    this.inputHistoryIndex = this.inputHistory.length;
  }

  navigateInputHistory(dir: "up" | "down"): void {
    const el = this.ctx.inputElement;
    if (!el) return;

    if (dir === "up") {
      if (this.inputHistoryIndex === this.inputHistory.length) {
        this.inputDraft = el.value;
      }
      if (this.inputHistoryIndex > 0) {
        this.inputHistoryIndex--;
        el.value = this.inputHistory[this.inputHistoryIndex];
        el.style.height = "auto";
        el.style.height = Math.min(el.scrollHeight, 120) + "px";
      }
    } else {
      if (this.inputHistoryIndex < this.inputHistory.length) {
        this.inputHistoryIndex++;
        if (this.inputHistoryIndex === this.inputHistory.length) {
          el.value = this.inputDraft;
        } else {
          el.value = this.inputHistory[this.inputHistoryIndex];
        }
        el.style.height = "auto";
        el.style.height = Math.min(el.scrollHeight, 120) + "px";
      }
    }
  }

  // ── Textarea Height ───────────────────────────────────────────

  adjustHeightInput(): void {
    const el = this.ctx.inputElement;
    if (!el) return;
    el.style.height = "auto";
    const scrollHeight = el.scrollHeight;
    el.style.height = Math.min(scrollHeight, 120) + "px";
  }

  // ── Image Attachments ─────────────────────────────────────────

  addImageFromFile(file: File): void {
    const reader = new FileReader();
    reader.onload = (e: any) => {
      this.pendingImages.push({
        dataUrl: e.target.result as string,
        name: file.name,
      });
      this.renderImagePreview();
    };
    reader.readAsDataURL(file);
  }

  removePendingImage(index: number): void {
    this.pendingImages.splice(index, 1);
    this.renderImagePreview();
  }

  clearPendingImages(): void {
    this.pendingImages = [];
    this.renderImagePreview();
  }

  getPendingImages(): Array<{ dataUrl: string; name: string }> {
    return this.pendingImages;
  }

  renderImagePreview(): void {
    const previewArea = this.ctx.container?.querySelector(
      ".attachment-preview-area"
    ) as HTMLElement;
    if (!previewArea) return;

    while (previewArea.firstChild) {
      previewArea.removeChild(previewArea.firstChild);
    }

    if (this.pendingImages.length === 0) {
      previewArea.style.display = "none";
      return;
    }

    previewArea.style.display = "flex";

    this.pendingImages.forEach((img, idx) => {
      const wrapper = previewArea.ownerDocument.createElement("div");
      wrapper.style.cssText =
        "position:relative;display:inline-block;margin:4px;border-radius:6px;overflow:hidden;border:1px solid var(--chat-border, #e0e0e0);";

      const imgEl = previewArea.ownerDocument.createElement("img");
      imgEl.src = img.dataUrl;
      imgEl.style.cssText =
        "width:60px;height:60px;object-fit:cover;display:block;";
      imgEl.alt = img.name;

      const removeBtn = previewArea.ownerDocument.createElement("div");
      removeBtn.textContent = "\u00d7";
      removeBtn.style.cssText =
        "position:absolute;top:2px;right:2px;width:18px;height:18px;background:rgba(0,0,0,0.6);color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:12px;line-height:1;";
      removeBtn.addEventListener("click", () => this.removePendingImage(idx));

      wrapper.appendChild(imgEl);
      wrapper.appendChild(removeBtn);
      previewArea.appendChild(wrapper);
    });
  }

  // ── Zotero Item Attachments ───────────────────────────────────

  getAttachedItems(): AttachedItem[] {
    return this.attachedItems;
  }

  consumePendingItemIds(): number[] {
    const ids = [...this.pendingItemIds];
    this.pendingItemIds = [];
    return ids;
  }

  async attachSelectedItem(): Promise<void> {
    try {
      const pane = (Zotero as any).getActiveZoteroPane?.();
      if (!pane) {
        await this.ctx.addSystemMessage("Zotero pane not available");
        return;
      }

      const items = pane.getSelectedItems?.();
      if (!items || items.length === 0) {
        await this.ctx.addSystemMessage(
          "No item selected. Select an item in Zotero first."
        );
        return;
      }

      const MAX_ATTACH = 10;
      const attachable = items
        .filter((item: any) => item && !item.isNote() && !item.isAttachment())
        .slice(0, MAX_ATTACH);

      if (attachable.length === 0) {
        await this.ctx.addSystemMessage(
          "Please select a library item (not a note or attachment)."
        );
        return;
      }

      for (const item of attachable) {
        const creators = item
          .getCreators?.()
          ?.map((c: any) => c.ref?.lastName || c.ref?.name || "")
          ?.filter(Boolean)
          ?.slice(0, 3)
          ?.join(", ") || "Unknown";

        if (this.attachedItems.some((a) => a.id === item.id)) continue;

        this.attachedItems.push({
          id: item.id,
          title: item.getField("title") || "Untitled",
          creators,
          year: item.getField("year") || item.getField("date")?.slice(0, 4) || "",
          abstract: item.getField("abstractNote") || "",
          itemType: item.itemType || "unknown",
        });
      }

      this.renderAttachmentPreview();
    } catch (e: any) {
      await this.ctx.addSystemMessage(
        `Failed to attach: ${e.message || "Unknown error"}`
      );
    }
  }

  addAttachedItems(itemIds: number[]): void {
    const MAX_ATTACH = 10;
    let added = 0;

    for (const id of itemIds) {
      if (added >= MAX_ATTACH) break;
      if (this.attachedItems.some((a) => a.id === id)) continue;

      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) continue;

      const creators = item
        .getCreators?.()
        ?.map((c: any) => c.ref?.lastName || c.ref?.name || "")
        ?.filter(Boolean)
        ?.slice(0, 3)
        ?.join(", ") || "Unknown";

      this.attachedItems.push({
        id: item.id,
        title: item.getField("title") || "Untitled",
        creators,
        year: item.getField("year") || item.getField("date")?.slice(0, 4) || "",
        abstract: item.getField("abstractNote") || "",
        itemType: item.itemType || "unknown",
      });
      added++;
    }

    if (added > 0) {
      this.renderAttachmentPreview();
    }
  }

  renderAttachmentPreview(): void {
    const previewArea = this.ctx.container?.querySelector(
      ".attachment-preview-area"
    ) as HTMLElement;
    if (!previewArea || this.attachedItems.length === 0) return;

    const doc = this.ctx.iframeDoc;
    if (!doc) return;

    previewArea.style.display = "flex";

    while (previewArea.firstChild) {
      previewArea.removeChild(previewArea.firstChild);
    }

    const tagsHtml = this.attachedItems
      .map(
        (item, idx) => `
      <div class="item-preview-tag" data-attach-index="${idx}">
        <span class="item-preview-title">${escapeHtml(item.title, doc)}</span>
        <div class="item-preview-remove" data-attach-index="${idx}" title="Remove">✕</div>
      </div>
    `
      )
      .join("");

    const parser = new doc.defaultView!.DOMParser();
    const parsedDoc = parser.parseFromString(
      `<div>${tagsHtml}</div>`,
      "text/html"
    );
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;

    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        previewArea.appendChild(imported);
      }
    }

    previewArea.addEventListener("click", (e) => {
      const removeBtn = (e.target as HTMLElement).closest?.(
        ".item-preview-remove"
      );
      if (removeBtn) {
        const idx = parseInt(
          removeBtn.getAttribute("data-attach-index") || "0",
          10
        );
        this.attachedItems.splice(idx, 1);
        if (this.attachedItems.length === 0) {
          this.clearAttachedItems();
        } else {
          this.renderAttachmentPreview();
        }
      }
    });
  }

  clearAttachedItems(): void {
    this.attachedItems = [];
    const previewArea = this.ctx.container?.querySelector(
      ".attachment-preview-area"
    ) as HTMLElement;
    if (previewArea) {
      previewArea.style.display = "none";
      while (previewArea.firstChild) {
        previewArea.removeChild(previewArea.firstChild);
      }
    }
  }
}

export default InputController;
