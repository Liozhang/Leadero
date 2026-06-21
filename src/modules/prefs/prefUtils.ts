import { config } from "../../../package.json";
import ConfigManager from "../../utils/config/ConfigManager";
import { ALL_FEATURES } from "./prefProviderConstants";
import type { AIFeature } from "../../types/config";

export const PREFIX = `zotero-prefpane-${config.addonRef}`;

/** Null window proxy — Zotero's Services.prompt expects mozIDOMWindowProxy but accepts null. */
export const NULL_WIN = null as any;

// Local logger for preferences window context (isolated JS context)
function logError(...args: any[]) {
  Zotero.debug(`[Leadero Prefs ERROR] ${args.map(String).join(" ")}`, 1);
}

function safeJsonParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

function createXUL(doc: Document, tag: string) { return (doc as any).createXULElement(tag); }

function showFeedback(doc: Document, id: string, message: string, isError: boolean) {
  const el = doc.getElementById(id);
  if (!el) {
    Zotero.debug(`[Leadero Prefs] showFeedback: element "${id}" not found in document`);
    return;
  }
  el.textContent = message;
  el.setAttribute("style", `font-size: 12px; margin-left: 8px; color: ${isError ? "var(--color-danger)" : "var(--color-accent)"};`);
  setTimeout(() => { el.textContent = ""; el.removeAttribute("style"); }, 3000);
}

function showConnectionResultGeneric(doc: Document, statusElId: string, messageElId: string, success: boolean, message: string) {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) {
    statusEl.textContent = success ? "\u2713" : "\u2717";
    statusEl.className = `connection-status ${success ? "success" : "error"}`;
  }
  if (messageEl) {
    messageEl.textContent = message;
    messageEl.className = `connection-message ${success ? "success" : "error"}`;
  }
}

function clearTestStatus(doc: Document, statusElId: string, messageElId: string) {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;
  if (statusEl) { statusEl.textContent = ""; statusEl.className = "connection-status"; }
  if (messageEl) { messageEl.textContent = ""; messageEl.className = "connection-message"; }
}

/** Close a modal overlay with optional fade-out animation. Handles reentry and prefers-reduced-motion. */
function closeModal(doc: Document, overlayId: string, onClosed?: () => void) {
  const overlay = doc.getElementById(overlayId) as HTMLElement | null;
  if (!overlay || overlay.style.display === "none") return;
  if ((overlay as any)._closing) return; // reentry guard
  const motionOk = !doc.defaultView?.matchMedia("(prefers-reduced-motion: reduce)")?.matches;
  if (motionOk) {
    (overlay as any)._closing = true;
    overlay.style.animation = "pref-modal-fadeout var(--pref-transition-fast) forwards";
    const done = () => {
      overlay.style.display = "none";
      overlay.style.animation = "";
      delete (overlay as any)._closing;
      onClosed?.();
    };
    overlay.addEventListener("animationend", done, { once: true });
    setTimeout(done, 300); // fallback
  } else {
    overlay.style.display = "none";
    onClosed?.();
  }
}

function reapplyListFilter(doc: Document, listId: string) {
  const filterInput = doc.querySelector(`[data-filter-target="${listId}"]`) as HTMLInputElement | null;
  if (!filterInput?.value) return;
  const list = doc.getElementById(listId);
  if (!list) return;
  const query = filterInput.value.toLowerCase();
  Array.from(list.children).forEach((item) => {
    const text = item.textContent?.toLowerCase() || "";
    (item as HTMLElement).style.display = text.includes(query) ? "" : "none";
  });
}

/**
 * Render a list of items grouped by category into a richlistbox.
 *
 * Each group emits a disabled header richlistitem followed by one richlistitem per item.
 * `renderItem` is responsible for filling the wrapper (which is already styled as a flex row
 * by the global `richlistitem > div` CSS rule).
 *
 * Replaces the previously duplicated grouping logic in prefTools.ts, prefToolApproval.ts,
 * and prefShortcuts.ts.
 */
function renderGroupedList<T>(
  doc: Document,
  listEl: Element,
  items: T[],
  getCategory: (item: T) => string,
  getCategoryLabel: (cat: string) => string,
  renderItem: (item: T, wrapper: HTMLElement) => void,
): void {
  // Group items by category, preserving first-seen order.
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const cat = getCategory(item);
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat)!.push(item);
  }

  for (const [category, groupItems] of grouped) {
    // Category header
    const headerItem = createXUL(doc, "richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerDiv = doc.createElement("div");
    headerDiv.className = "list-empty list-group-header";
    headerDiv.textContent = getCategoryLabel(category);
    headerItem.appendChild(headerDiv);
    listEl.appendChild(headerItem);

    // Tool/shortcut items
    for (const item of groupItems) {
      const rowItem = createXUL(doc, "richlistitem");
      (rowItem as any).value = (item as any).id;

      const wrapper = doc.createElement("div");
      wrapper.className = "list-row";

      renderItem(item, wrapper);

      rowItem.appendChild(wrapper);
      listEl.appendChild(rowItem);
    }
  }
}

export { logError, safeJsonParse, createXUL, showFeedback, showConnectionResultGeneric, clearTestStatus, reapplyListFilter, closeModal, renderGroupedList };

/**
 * Migrate feature assignments when a model's modelId changes.
 * Feature map uses modelId as the key, so any feature currently pointing
 * to oldModelId must be repointed to newModelId.
 */
export function migrateFeatureAssignments(oldModelId: string, newModelId: string): void {
  if (!oldModelId || !newModelId || oldModelId === newModelId) return;
  for (const feature of ALL_FEATURES) {
    const assigned = ConfigManager.getModelForFeature(feature as AIFeature);
    if (assigned === oldModelId) {
      ConfigManager.setModelForFeature(feature as AIFeature, newModelId);
    }
  }
}
