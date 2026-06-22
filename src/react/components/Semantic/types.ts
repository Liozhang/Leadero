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
}

export interface DuplicateGroup {
  itemID: number;
  duplicateIDs: number[];
}

export interface ModelInfo {
  name: string;
  dimension: number;
  hasStaleChunks: boolean;
}

/** Similarity color thresholds matching the old XUL panel */
export function getSimilarityColor(similarity: number): string {
  if (similarity >= 0.9) return 'var(--accent-green, #39bf68)';
  if (similarity >= 0.8) return 'var(--accent-teal, #59adc4)';
  if (similarity >= 0.7) return 'var(--accent-yellow, #faa700)';
  if (similarity >= 0.6) return 'var(--accent-orange, #ff794c)';
  return 'var(--accent-red, #db2c3a)';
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
  { value: 'results', labelKey: 'semantic-section-results' },
  { value: 'discussion', labelKey: 'semantic-section-discussion' },
  { value: 'conclusion', labelKey: 'semantic-section-conclusion' },
];
