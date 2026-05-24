import { config } from "../../../package.json";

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
  if (!el) return;
  el.textContent = message;
  el.setAttribute("style", `font-size: 12px; margin-left: 8px; color: ${isError ? "var(--color-danger, #dc3545)" : "var(--color-accent)"};`);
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

export { logError, safeJsonParse, createXUL, showFeedback, showConnectionResultGeneric, clearTestStatus, reapplyListFilter };
