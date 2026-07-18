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
 * Quartile badge color. Accepts a numeric CASS quartile (1-4) or a JCR
 * quartile string ("Q1".."Q4"). Token usage mirrors getSimilarityColor.
 */
export function getQuartileColor(quartile: number | string | undefined | null): string {
  if (quartile == null || quartile === '') return 'var(--fill-secondary)';
  const q = typeof quartile === 'number'
    ? quartile
    : parseInt(String(quartile).replace(/[^0-9]/g, ''), 10);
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
