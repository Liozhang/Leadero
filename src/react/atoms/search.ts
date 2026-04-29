/**
 * Search atoms — Full-text search state, results, history, filters.
 */

import { atom } from 'jotai';

/** Current search query */
export const searchQueryAtom = atom<string>('');

/** Search results */
export interface SearchResult {
  sessionId: string;
  sessionTitle: string;
  messageId: string;
  matchSnippet: string;
  matchRole: string;
  matchTimestamp: number;
  score: number;
}
export const searchResultsAtom = atom<SearchResult[]>([]);

/** Current match index for next/prev navigation (-1 = none) */
export const searchMatchIndexAtom = atom<number>(-1);

/** Search history entries */
export interface SearchHistoryEntry {
  query: string;
  resultCount: number;
  timestamp: number;
}
export const searchHistoryAtom = atom<SearchHistoryEntry[]>([]);

/** Advanced search filters */
export interface AdvancedSearchOptions {
  query: string;
  soulId?: string;
  role?: string;
  startTime?: number;
  endTime?: number;
}
export const searchFiltersAtom = atom<AdvancedSearchOptions>({
  query: '',
});
