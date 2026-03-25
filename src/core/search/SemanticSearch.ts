/**
 * SemanticSearch - AI-powered semantic search for Zotero items
 *
 * Provides similarity-based search using vector embeddings.
 * Finds items, notes, and detects duplicates based on semantic similarity.
 *
 * @module core/search/SemanticSearch
 */

import EmbeddingsManager, { type SimilarItem } from '../ai/EmbeddingsManager';
import { log, logError } from '../../utils/logger';
import { getEmbedding, storeEmbedding, findNearby } from '../cache/AICache';

/**
 * Search result with item and similarity score
 */
export interface SemanticSearchResult {
  itemID: number;
  similarity: number;
  title?: string;
  type?: string;
}

/**
 * Note similarity result
 */
export interface SimilarNoteResult {
  noteID: number;
  similarity: number;
  preview?: string;
}

/**
 * Duplicate detection result
 */
export interface DuplicateResult {
  itemID: number;
  duplicateIDs: number[];
  confidence: number;
  reason: string;
}

/**
 * Semantic Search Service
 * Uses embeddings to find semantically similar items
 */
export class SemanticSearch {
  private embeddings = EmbeddingsManager;

  /**
   * Search items by semantic similarity to a query
   *
   * @param query - Search query text
   * @param options - Search options
   * @returns Array of similar items with similarity scores
   */
  async searchByQuery(query: string, options: {
    collectionID?: number;
    threshold?: number;
    limit?: number;
  } = {}): Promise<SemanticSearchResult[]> {
    const {
      collectionID,
      threshold = 0.75,
      limit = 10,
    } = options;

    try {
      // Get all items to search
      let items: Zotero.Item[];
      if (collectionID) {
        const collection = await Zotero.Collections.getAsync(collectionID);
        items = collection ? await collection.getChildItems() : [];
      } else {
        items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      }

      const itemIDs = items.map(item => item.id);

      // Find similar items using embeddings
      const similarItems = await this.embeddings.findSimilarItems(
        query,
        itemIDs,
        threshold,
        limit
      );

      // Enrich results with item metadata
      const results: SemanticSearchResult[] = [];
      for (const item of similarItems) {
        const zoteroItem = await Zotero.Items.getAsync(item.itemID);
        results.push({
          itemID: item.itemID,
          similarity: item.similarity,
          title: zoteroItem.getDisplayName(),
          type: Zotero.ItemTypes.getName(zoteroItem.itemTypeID),
        });
      }

      return results;
    } catch (error: any) {
      logError('[SemanticSearch] searchByQuery error:', error);
      return [];
    }
  }

  /**
   * Find items similar to a specific item
   *
   * @param itemID - The reference item ID
   * @param options - Search options
   * @returns Array of similar items
   */
  async findSimilarItems(itemID: number, options: {
    threshold?: number;
    limit?: number;
    excludeSelf?: boolean;
  } = {}): Promise<SemanticSearchResult[]> {
    const {
      threshold = 0.80,
      limit = 5,
      excludeSelf = true,
    } = options;

    try {
      // Get the reference item
      const refItem = await Zotero.Items.getAsync(itemID);
      if (!refItem) {
        return [];
      }

      // Create search text from item metadata
      const searchText = this.createItemSearchText(refItem);

      // Get all items in the same library
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      let candidateIDs = allItems.map(item => item.id);

      // Exclude self if requested
      if (excludeSelf) {
        candidateIDs = candidateIDs.filter(id => id !== itemID);
      }

      // Find similar items
      const similarItems = await this.embeddings.findSimilarItems(
        searchText,
        candidateIDs,
        threshold,
        limit
      );

      // Enrich results
      const results: SemanticSearchResult[] = [];
      for (const item of similarItems) {
        const zoteroItem = await Zotero.Items.getAsync(item.itemID);
        results.push({
          itemID: item.itemID,
          similarity: item.similarity,
          title: zoteroItem.getDisplayName(),
          type: Zotero.ItemTypes.getName(zoteroItem.itemTypeID),
        });
      }

      return results;
    } catch (error: any) {
      logError('[SemanticSearch] findSimilarItems error:', error);
      return [];
    }
  }

  /**
   * Find similar notes based on content
   *
   * @param noteID - The reference note ID
   * @param options - Search options
   * @returns Array of similar notes
   */
  async findSimilarNotes(noteID: number, options: {
    threshold?: number;
    limit?: number;
  } = {}): Promise<SimilarNoteResult[]> {
    const {
      threshold = 0.80,
      limit = 10,
    } = options;

    try {
      // Get the reference note
      const refNote = await Zotero.Items.getAsync(noteID);
      if (!refNote || !refNote.isNote()) {
        return [];
      }

      const noteContent = refNote.getNote();
      const plainText = this.stripHTML(noteContent);

      // Generate embedding for reference note
      const queryEmbedding = await this.embeddings.embedText(plainText);

      // Get all notes
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const notes = allItems.filter(item => item.isNote() && item.id !== noteID);

      // Find similar notes
      const results: SimilarNoteResult[] = [];
      for (const note of notes) {
        const noteContent = note.getNote();
        const plainText = this.stripHTML(noteContent);

        // Check cache first
        const cached = await getEmbedding(note.id, 'text-embedding-3-small');
        let noteEmbedding: number[] | null = null;

        if (cached) {
          noteEmbedding = cached.embedding;
        } else {
          // Generate and cache
          noteEmbedding = await this.embeddings.embedText(plainText);
          await storeEmbedding(note.id, noteEmbedding, 'text-embedding-3-small');
        }

        // Calculate similarity
        const similarity = this.embeddings.cosineSimilarity(queryEmbedding, noteEmbedding);

        if (similarity >= threshold) {
          results.push({
            noteID: note.id,
            similarity,
            preview: plainText.substring(0, 100) + '...',
          });

          // Sort and limit
          results.sort((a, b) => b.similarity - a.similarity);
          if (results.length > limit) {
            results.splice(limit);
          }
        }
      }

      return results;
    } catch (error: any) {
      logError('[SemanticSearch] findSimilarNotes error:', error);
      return [];
    }
  }

  /**
   * Find potential duplicate items
   *
   * @param itemID - Item to check for duplicates
   * @param threshold - Similarity threshold (default 0.90)
   * @returns Duplicate detection results
   */
  async findDuplicates(itemID: number, threshold = 0.90): Promise<DuplicateResult | null> {
    try {
      // Get the reference item
      const refItem = await Zotero.Items.getAsync(itemID);
      if (!refItem) {
        return null;
      }

      // Find similar items
      const similarItems = await this.findSimilarItems(itemID, {
        threshold,
        limit: 10,
        excludeSelf: true,
      });

      if (similarItems.length === 0) {
        return null;
      }

      // Determine reason for potential duplicate
      const reasons: string[] = [];
      const refTitle = refItem.getDisplayName();
      const refDOI = refItem.getField('DOI') || '';
      const refISBN = refItem.getField('ISBN') || '';

      for (const similar of similarItems) {
        const item = await Zotero.Items.getAsync(similar.itemID);
        const itemTitle = item.getDisplayName();
        const itemDOI = item.getField('DOI') || '';
        const itemISBN = item.getField('ISBN') || '';

        // Check for exact title match
        if (refTitle.toLowerCase() === itemTitle.toLowerCase()) {
          reasons.push('Identical title');
        }
        // Check for DOI match
        if (refDOI && refDOI === itemDOI) {
          reasons.push('Same DOI');
        }
        // Check for ISBN match
        if (refISBN && refISBN === itemISBN) {
          reasons.push('Same ISBN');
        }
      }

      const duplicateIDs = similarItems.map(s => s.itemID);
      const confidence = similarItems[0]?.similarity || 0;
      const reason = reasons.length > 0
        ? reasons.join(', ')
        : `High semantic similarity (${(confidence * 100).toFixed(1)}%)`;

      return {
        itemID,
        duplicateIDs,
        confidence,
        reason,
      };
    } catch (error: any) {
      logError('[SemanticSearch] findDuplicates error:', error);
      return null;
    }
  }

  /**
   * Scan entire library for duplicates
   *
   * @param threshold - Similarity threshold
   * @param onProgress - Callback for progress updates
   * @returns Array of duplicate detection results
   */
  async scanLibraryForDuplicates(
    threshold = 0.90,
    onProgress?: (current: number, total: number) => void
  ): Promise<DuplicateResult[]> {
    const results: DuplicateResult[] = [];

    try {
      // Get all items
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const processedIDs = new Set<number>();

      for (let i = 0; i < allItems.length; i++) {
        const item = allItems[i];
        if (processedIDs.has(item.id)) {
          continue;
        }

        // Check for duplicates
        const duplicateResult = await this.findDuplicates(item.id, threshold);
        if (duplicateResult && duplicateResult.duplicateIDs.length > 0) {
          results.push(duplicateResult);
          // Mark all duplicates as processed
          processedIDs.add(item.id);
          duplicateResult.duplicateIDs.forEach(id => processedIDs.add(id));
        }

        // Progress callback
        if (onProgress) {
          onProgress(i + 1, allItems.length);
        }
      }

      return results;
    } catch (error: any) {
      logError('[SemanticSearch] scanLibraryForDuplicates error:', error);
      return results;
    }
  }

  /**
   * Create search text from item metadata
   */
  private createItemSearchText(item: Zotero.Item): string {
    const parts: string[] = [];

    // Title (most important)
    const title = item.getDisplayName();
    if (title) parts.push(title);

    // Abstract
    const abstract = item.getField('abstractNote');
    if (abstract) parts.push(abstract);

    // Creators
    const creators = item.getCreators();
    if (creators.length > 0) {
      const names = creators.map(c => `${c.firstName || ''} ${c.lastName || ''}`).join(', ');
      parts.push(names);
    }

    // Publication title
    const pubTitle = item.getField('publicationTitle');
    if (pubTitle) parts.push(pubTitle);

    // Tags
    const tags = item.getTags();
    if (tags.length > 0) {
      const tagNames = tags.map(t => t.tag).join(', ');
      parts.push(tagNames);
    }

    return parts.join(' ');
  }

  /**
   * Strip HTML tags from text
   */
  private stripHTML(html: string): string {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }
}

// Export singleton instance
export default new SemanticSearch();
