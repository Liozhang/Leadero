/**
 * Shared types, helpers, and constants for Semantic Dashboard.
 *
 * Extracted from SemanticDashboard.tsx to keep the main component focused on
 * state management and rendering orchestration.
 *
 * @module react/components/Semantic/types
 */

export type TabId = 'search' | 'similar' | 'duplicates';

export interface SearchResult {
  itemID: number;
  similarity: number;
  title?: string;
  type?: string;
  /** Zotero item dateAdded (ISO-ish string), for date sorting. */
  dateAdded?: string;
  /** Full-text preview: first ~200 chars of the highest-scoring chunk.
   *  Only present for full-text (useFullText=true) searches. */
  snippet?: string;
  /** Section name (e.g. "Methods") of the highest-scoring chunk.
   *  Only present for full-text searches. */
  sectionName?: string;
  /** Section category key (e.g. "method", "intro"). Used for filtering
   *  and badge display. Only present for full-text searches. */
  sectionCategory?: string;
}

export interface DuplicateGroup {
  itemID: number;
  duplicateIDs: number[];
  title: string;
  confidence: number;
}

export interface ModelInfo {
  name: string;
  dimension: number;
  hasStaleChunks: boolean;
}

/** Similarity color thresholds matching the old XUL panel */
export function getSimilarityColor(similarity: number): string {
  if (similarity >= 0.9) return 'var(--accent-green)';
  if (similarity >= 0.8) return 'var(--accent-teal)';
  if (similarity >= 0.7) return 'var(--accent-yellow)';
  if (similarity >= 0.6) return 'var(--accent-orange)';
  return 'var(--accent-red)';
}

export const TAB_OPTIONS: { id: TabId; labelKey: string }[] = [
  { id: 'search', labelKey: 'semantic-tab-search' },
  { id: 'similar', labelKey: 'semantic-tab-similar' },
  { id: 'duplicates', labelKey: 'semantic-tab-duplicates' },
];

export const SECTION_OPTIONS: { value: string | undefined; labelKey: string }[] = [
  { value: undefined, labelKey: 'semantic-section-any' },
  { value: 'introduction', labelKey: 'semantic-section-intro' },
  { value: 'method', labelKey: 'semantic-section-method' },
  { value: 'results', labelKey: 'common-results' },
  { value: 'discussion', labelKey: 'semantic-section-discussion' },
  { value: 'conclusion', labelKey: 'semantic-section-conclusion' },
];
