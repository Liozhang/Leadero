/**
 * Reader-specific atoms for sidebar chat in Zotero PDF reader context.
 *
 * These atoms coordinate the flow:
 *   ReaderIntegration → window event → Sidebar.tsx → ChatPane.tsx
 *
 * NOTE: Since Jotai store is a global singleton shared across all mounts,
 * reader action handlers MUST gate on location === 'reader' to prevent
 * library sidebar from processing reader events.
 */

import { atom } from "jotai";
import type { QuoteData } from "../types/quote";

/** Action dispatched from PDF reader context menu (explain, summarize, ask) */
export interface ReaderAction {
  action: "explain" | "summarize" | "ask";
  text: string;
  itemId?: number;
}

/** Pending reader action awaiting processing by ChatPane */
export const readerPendingActionAtom = atom<ReaderAction | null>(null);

/** Current sidebar context location */
export const sidebarLocationAtom = atom<"library" | "reader">("library");

/** The Zotero item ID of the PDF currently open in the reader tab */
export const readerItemAtom = atom<number | null>(null);

/**
 * Buffer for quote data when ChatInput is not yet mounted.
 * useReaderTextSelection writes here; ChatInput reads + clears on mount.
 */
export const pendingQuotesAtom = atom<QuoteData[]>([]);

/**
 * 最新一条选区引用，供 SelectionActionBar（选区快捷操作条）显示。
 *
 * 与 pendingQuotesAtom（累积池，ChatInput 消费）区分：操作条只关心"刚选中的
 * 这一条"，用户点 ✕ 关闭操作条时清空此 atom，不影响 pendingQuotes 池里的
 * 引用（那些仍会出现在输入框的 QuoteChip 里）。
 */
export const latestQuoteAtom = atom<QuoteData | null>(null);
