/**
 * Shared quote data structures used across reader hooks, atoms, and input components.
 */

export interface QuoteData {
  id: string;
  text: string;
  page: string;
  chapter?: string;
  itemId?: number;
  title?: string;
}
