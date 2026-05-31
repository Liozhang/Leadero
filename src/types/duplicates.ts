/**
 * Type definitions for DuplicateAdapter
 */

/**
 * A duplicate set (group of 2+ items that are potential duplicates)
 */
export interface DuplicateSet {
  setID: number;
  items: DuplicateItem[];
  similarity: number; // 0-1 score
}

/**
 * Single item within a duplicate set
 */
export interface DuplicateItem {
  id: number;
  key: string;
  title: string;
  year: number | null;
  doi: string | null;
  isbn: string | null;
  creators: Array<{
    name: string;
    firstName: string;
    lastName: string;
    field: string;
  }>;
  itemType: string;
  url: string | null;
}

/**
 * Result of merging two items
 */
export interface MergeResult {
  success: boolean;
  primaryItemID?: number;
  error?: string;
  restored?: boolean;
  permanentlyDeleted?: boolean;
  total?: number;
  succeeded?: number;
  failed?: number;
  results?: any[];
  skippedAttachments?: string[];
}
