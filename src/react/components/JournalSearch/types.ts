/**
 * Shared types + helpers for the Journal Search dashboard.
 *
 * Re-exports the bridge types from src/types/journalSearch (shared between
 * React iframe and Zotero main-script bridge). Adds UI-only helpers.
 *
 * @module react/components/JournalSearch/types
 */

export type {
  JournalDataSource,
  JournalMinorCategory,
  JournalMetric,
  JournalListItem,
  JournalSearchMode,
  JournalSortBy,
  JournalSearchPayload,
  JournalSearchResult,
} from '../../../types/journalSearch';

import type { JournalSearchMode, JournalSortBy } from '../../../types/journalSearch';

export const MODE_OPTIONS: { id: JournalSearchMode; labelKey: string }[] = [
  { id: 'metric', labelKey: 'journal-mode-metric' },
  { id: 'discover', labelKey: 'journal-mode-discover' },
  { id: 'library', labelKey: 'journal-mode-library' },
];

export const DISCOVER_SORT_OPTIONS: { value: JournalSortBy; labelKey: string }[] = [
  { value: 'relevance', labelKey: 'journal-sort-relevance' },
  { value: 'jif', labelKey: 'journal-sort-jif' },
  { value: 'works', labelKey: 'journal-sort-works' },
  { value: 'h5', labelKey: 'journal-sort-h5' },
];

export const LIBRARY_SORT_OPTIONS: { value: JournalSortBy; labelKey: string }[] = [
  { value: 'library', labelKey: 'journal-sort-library' },
  { value: 'jif', labelKey: 'journal-sort-jif' },
];

/**
 * Normalize a quartile value to a numeric 1-4 (or undefined).
 * Accepts numeric CASS quartile (1-4) or JCR quartile string ("Q1".."Q4").
 */
export function normalizeQuartile(quartile: number | string | undefined | null): number | undefined {
  if (quartile == null || quartile === '') return undefined;
  const q = typeof quartile === 'number'
    ? quartile
    : parseInt(String(quartile).replace(/[^0-9]/g, ''), 10);
  return (q >= 1 && q <= 4) ? q : undefined;
}

/**
 * Quartile badge color. Accepts a numeric CASS quartile (1-4) or a JCR
 * quartile string ("Q1".."Q4"). Token usage mirrors getSimilarityColor.
 *
 * @deprecated Use `data-quartile` attr on the element + CSS `[data-quartile="N"]`
 *   rules instead of inline color. Retained for any non-CSS consumers.
 */
export function getQuartileColor(quartile: number | string | undefined | null): string {
  const q = normalizeQuartile(quartile);
  if (q === 1) return 'var(--accent-green)';
  if (q === 2) return 'var(--accent-teal)';
  if (q === 3) return 'var(--accent-yellow)';
  if (q === 4) return 'var(--accent-orange)';
  return 'var(--fill-secondary)';
}

/** Format a quartile value for display: numeric 1 → "Q1", "Q1" → "Q1". */
export function formatQuartile(quartile: number | string | undefined | null): string {
  if (quartile == null || quartile === '') return '';
  if (typeof quartile === 'string') return quartile.toUpperCase();
  return `Q${quartile}`;
}
