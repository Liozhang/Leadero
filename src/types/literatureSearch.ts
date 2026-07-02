/**
 * Shared types for Literature Search — imported by both:
 *   - React iframe side (src/react/components/LiteratureSearch/types.ts)
 *   - Zotero main-script bridge (src/ui/literature-search/LiteratureSearchWindowBridge.ts)
 *
 * Lives under src/types/ so it is reachable from both tsconfig scopes.
 *
 * @module types/literatureSearch
 */

export interface ArticleResult {
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  citationCount?: number;
  pdfUrl?: string;
  isOpenAccess: boolean;
  abstract?: string;
  source: string;
}

export interface ImportResult {
  success: boolean;
  itemId?: number;
  title: string;
  error?: string;
  imported: boolean;
}
