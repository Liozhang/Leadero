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

import { atom } from 'jotai';
import type { QuoteData } from '../hooks/useReaderTextSelection';

/** Action dispatched from PDF reader context menu (explain, summarize, ask) */
export interface ReaderAction {
  action: 'explain' | 'summarize' | 'ask';
  text: string;
  itemId?: number;
}

/** Pending reader action awaiting processing by ChatPane */
export const readerPendingActionAtom = atom<ReaderAction | null>(null);

/** Reader sidebar view mode */
export const readerViewModeAtom = atom<'chat' | 'translate' | 'paperGraph'>('chat');

/** Pending translate request data */
export interface TranslateRequest {
  text: string;
  itemId?: number;
}

export const pendingTranslateAtom = atom<TranslateRequest | null>(null);

/** Current sidebar context location */
export const sidebarLocationAtom = atom<'library' | 'reader'>('library');

/** The Zotero item ID of the PDF currently open in the reader tab */
export const readerItemAtom = atom<number | null>(null);

/**
 * Buffer for quote data when ChatInput is not yet mounted.
 * useReaderTextSelection writes here; ChatInput reads + clears on mount.
 */
export const pendingQuotesAtom = atom<QuoteData[]>([]);
