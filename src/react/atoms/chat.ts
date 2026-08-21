/**
 * Chat atoms — Jotai state for React UI.
 *
 * These atoms are used by both the independent chat window and the sidebar.
 * Shared via Zotero.__leaderoJotaiStore for cross-window consistency.
 */

import { atom } from "jotai";
import type { ChatMessage, ProgressStep } from "../../types/chat";

/** Current session messages */
export const messagesAtom = atom<ChatMessage[]>([]);

/** Active session ID */
export const activeSessionIdAtom = atom<string>("");

/** Active soul ID */
export const activeSoulIdAtom = atom<string>("default");

/** Input box text */
export const inputTextAtom = atom<string>("");

// Expose on window for cross-bundle access (native ReaderIntegration → Jotai).
// The atom reference is a stable JS object; store.set(atom, value) works across bundles.
if (typeof window !== "undefined") {
  (window as any).__leaderoInputTextAtom = inputTextAtom;
}

/** Whether agent is currently executing */
export const isExecutingAtom = atom<boolean>(false);

/** Live progress steps during agent execution */
export { type ProgressStep } from "../../types/chat";
export const progressStepsAtom = atom<ProgressStep[]>([]);

/** Message ID currently showing raw source (markdown) */
export const showSourceMessageIdAtom = atom<string | null>(null);

/** Toast notifications queue */
export interface ToastEntry {
  id: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  duration?: number;
  action?: { label: string; onClick: () => void };
  /** UX-M33: 同文案去重时刷新的时间戳 — ToastItem 以此为 dep 重置倒计时 */
  refreshedAt?: number;
}
export const toastsAtom = atom<ToastEntry[]>([]);

/** UX-M33: 同屏最多显示条数（超出移除最老，与 Base UI Toast 的 limit=5 对齐） */
export const TOAST_MAX_VISIBLE = 5;

/** Write-only: add a toast
 *  UX-M33: ① 同 message+severity 的 toast 去重 — 保留原条目并刷新 refreshedAt
 *  （ToastItem 监听 refreshedAt 重启倒计时，不重挂载不闪烁）；② 上限 5 条。 */
export const addToastAtom = atom(
  null,
  (get, set, toast: Omit<ToastEntry, "id">) => {
    const current = get(toastsAtom);
    const existing = current.findIndex(
      (t) => t.message === toast.message && t.severity === toast.severity,
    );
    if (existing >= 0) {
      const next = current.map((t, i) =>
        i === existing ? { ...t, ...toast, refreshedAt: Date.now() } : t,
      );
      set(toastsAtom, next);
      return;
    }
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const appended = [...current, { ...toast, id }];
    set(
      toastsAtom,
      appended.length > TOAST_MAX_VISIBLE
        ? appended.slice(appended.length - TOAST_MAX_VISIBLE)
        : appended,
    );
  },
);

/** Write-only: remove a toast by ID */
export const removeToastAtom = atom(null, (get, set, id: string) => {
  set(
    toastsAtom,
    get(toastsAtom).filter((t) => t.id !== id),
  );
});

/** Auto-synced Zotero item selections from the main thread */
export interface ZoteroSelectionItem {
  id: number;
  title: string;
  itemType: string;
}
export const zoteroSelectionAtom = atom<ZoteroSelectionItem[]>([]);

/** Auto-synced Zotero collection context from the main thread */
export interface ZoteroCollectionContext {
  id: number;
  name: string;
  itemCount: number;
}
export const zoteroCollectionAtom = atom<ZoteroCollectionContext | null>(null);

/** Pending assistant message — bridges the gap between execution_end clearing UI state
 *  and reloadMessages fetching the final message. Prevents content flash. */
export const pendingAssistantAtom = atom<{
  content: string;
  timeline: ProgressStep[];
  sessionId: string;
} | null>(null);

/** Streaming content (growing text, cleared when execution ends) */
export const streamingContentAtom = atom<string>("");

/** Whether streaming output is active */
export const isStreamingAtom = atom<boolean>(false);

/** Number of visible message runs in the chat thread (pagination) */
export const visibleMessageCountAtom = atom(50);

/** Whether the first-use slash command hint has been shown (persisted in localStorage) */
function safeReadLS(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    // Zotero chrome iframe 中 localStorage 恒不可用（NS_ERROR_NOT_AVAILABLE）
    // ——预期场景，静默降级默认值，不再刷 debug 输出
    return null;
  }
}
export const hasSeenSlashHintAtom = atom<boolean>(
  safeReadLS("leadero-slash-hint-seen") === "1",
);
