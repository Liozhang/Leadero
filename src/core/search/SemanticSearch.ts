/**
 * SemanticSearch - AI-powered semantic search for Zotero items
 *
 * Provides similarity-based search using vector embeddings.
 * Finds items, notes, and detects duplicates based on semantic similarity.
 *
 * @module core/search/SemanticSearch
 */

import EmbeddingsManager, { type SimilarItem } from '../ai/EmbeddingsManager';
import { truncate } from '../../utils/truncate';
import EmbeddingStore from './EmbeddingStore';
import PdfChunkStore from './PdfChunkStore';
import type { IndexEntry } from './VectorIndex';
import { cosineSimilarity } from '../../utils/cosineSimilarity';
import { SAFE_BATCH_SIZE } from '../../utils/constants';

import { rewriteQuery } from './QueryRewriter';

export interface SemanticSearchResult {
  itemID: number;
  similarity: number;
  title?: string;
  type?: string;
  dateAdded?: string;
}

export interface FullTextSearchResult {
  itemID: number;
  similarity: number;
  title?: string;
  type?: string;
  dateAdded?: string;
  sectionCategory?: string;
  sectionName?: string;
  /** First ~200 chars of the highest-scoring chunk for quick preview */
  snippet?: string;
  parseMethod?: string;
}

export interface SimilarNoteResult {
  noteID: number;
  similarity: number;
  preview?: string;
}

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
/** Default thresholds for different search operations */
const THRESHOLD_QUERY = 0.75;       // Query-to-item: stricter to ensure relevance
const THRESHOLD_FULLTEXT = 0.7;    // Fulltext chunk: slightly relaxed for broader recall
const THRESHOLD_SIMILAR = 0.80;    // Similar items/find notes: high confidence
const THRESHOLD_DUPLICATE = 0.90;  // Duplicate detection: very high to avoid false positives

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
      threshold = THRESHOLD_QUERY,
      limit = 10,
    } = options;

    try {
      // Rewrite vague queries for better retrieval
      const effectiveQuery = await rewriteQuery(query);

      let itemIDs: number[];
      if (collectionID) {
        const collection = await Zotero.Collections.getAsync(collectionID);
        const items = collection ? await collection.getChildItems() : [];
        itemIDs = items.map(item => item.id);
      } else {
        // Use asIDs=true to avoid loading full item objects
        itemIDs = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID, false, false, true) as number[];
      }

      // Find similar items using embeddings
      const similarItems = await this.embeddings.findSimilarItems(
        effectiveQuery,
        itemIDs,
        threshold,
        limit
      );

      // Enrich results with item metadata — batch load all items at once
      // (was: per-id await in loop — N+1 anti-pattern, slow for large result sets)
      const itemIds = similarItems.map(i => i.itemID);
      const itemArray = await Zotero.Items.getAsync(itemIds);
      const itemMap = new Map<number, Zotero.Item>(
        itemArray.filter(Boolean).map((it: Zotero.Item) => [it.id, it]),
      );

      const results: SemanticSearchResult[] = [];
      for (const item of similarItems) {
        const zoteroItem = itemMap.get(item.itemID);
        results.push({
          itemID: item.itemID,
          similarity: item.similarity,
          title: zoteroItem?.getDisplayName(),
          type: zoteroItem
            ? Zotero.ItemTypes.getName(zoteroItem.itemTypeID)
            : undefined,
          dateAdded: zoteroItem ? String(zoteroItem.dateAdded) : undefined,
        });
      }

      return results;
    } catch (error: any) {
      Zotero.debug(`[Leadero] searchByQuery failed: ${error}`);
      throw error;
    }
  }

  /**
   * Search PDF full-text chunks across the library by semantic similarity.
   *
   * Unlike searchByQuery (which matches title+abstract only), this walks
   * the in-memory VectorIndex over leadero_pdf_chunks and aggregates hits
   * per item (max-score chunk wins), so a paper is returned once even if
   * many of its chunks match.
   *
   * @param query - Natural-language query, e.g. "uses contrastive loss"
   * @param options.threshold - Minimum cosine similarity (default 0.7)
   * @param options.limit - Max items to return (default 10)
   * @param options.sectionCategory - Optional filter: only search chunks
   *        tagged with this category ('method'/'intro'/'results'/...).
   *        Omit or 'any' for no filter.
   */
  async searchFullText(
    query: string,
    options: {
      threshold?: number;
      limit?: number;
      sectionCategory?: string;
    } = {},
  ): Promise<FullTextSearchResult[]> {
    const { threshold = THRESHOLD_FULLTEXT, limit = 10, sectionCategory } = options;

    const model = this.embeddings.getModelInfo().name;

    // Pre-check: if no chunks have been indexed for the current model, throw
    // a typed error so callers can distinguish "library not indexed yet"
    // from "indexed but no matches". Returning [] for both (the old
    // behaviour) caused agents to misreport "no relevant papers" when the
    // real problem was a missing index.
    const chunkCount = await PdfChunkStore.countChunks(model);
    if (chunkCount === 0) {
      const err = new Error(
        'PDF_CHUNKS_NOT_INDEXED: no full-text chunks found for the current embedding model. ' +
        'Run "Build Full-Text Index" in the semantic search panel first.',
      );
      (err as any).code = 'PDF_CHUNKS_NOT_INDEXED';
      throw err;
    }

    try {
      const queryEmbedding = await this.embeddings.embedText(query);
      const queryVec = new Float32Array(queryEmbedding);

      const index = PdfChunkStore.getIndex();

      const filter =
        sectionCategory && sectionCategory !== 'any'
          ? (entry: IndexEntry) => entry.sectionCategory === sectionCategory
          : undefined;

      // Over-fetch because per-item aggregation collapses multiple chunk
      // hits — a survey paper with many matching chunks would otherwise
      // crowd out other items. limit*5 gives headroom for that case.
      const raw = index.search(queryVec, Math.max(limit * 5, 50), filter);

      // Aggregate by itemId, keep the highest-scoring chunk per item
      const byItem = new Map<
        number,
        { score: number; chunkId: number; sectionCategory?: string }
      >();
      for (const r of raw) {
        const cur = byItem.get(r.meta.itemId);
        if (!cur || r.score > cur.score) {
          byItem.set(r.meta.itemId, {
            score: r.score,
            chunkId: r.id,
            sectionCategory: r.meta.sectionCategory,
          });
        }
      }

      const ranked = Array.from(byItem.entries())
        .filter(([, v]) => v.score >= threshold)
        .sort((a, b) => b[1].score - a[1].score)
        .slice(0, limit);

      if (ranked.length === 0) return [];

      // Fetch chunk snippets in one batch
      const chunkIds = ranked.map(([, v]) => v.chunkId);
      const chunks = await PdfChunkStore.getChunksByIds(chunkIds);
      const chunkMap = new Map(chunks.map((c) => [c.id, c]));

      // Batch-load all Zotero items at once (was: per-id await in loop — N+1).
      const itemIds = ranked.map(([id]) => id);
      const itemArray = await Zotero.Items.getAsync(itemIds);
      const itemMap = new Map<number, Zotero.Item>(
        itemArray.filter(Boolean).map((it: Zotero.Item) => [it.id, it]),
      );

      const results: FullTextSearchResult[] = [];
      for (const [itemId, v] of ranked) {
        const zoteroItem = itemMap.get(itemId);
        const chunk = chunkMap.get(v.chunkId);
        results.push({
          itemID: itemId,
          similarity: v.score,
          title: zoteroItem?.getDisplayName(),
          type: zoteroItem
            ? Zotero.ItemTypes.getName(zoteroItem.itemTypeID)
            : undefined,
          dateAdded: zoteroItem ? String(zoteroItem.dateAdded) : undefined,
          sectionCategory: v.sectionCategory,
          sectionName: chunk?.sectionName,
          snippet: chunk?.chunkText.slice(0, 200),
          parseMethod: chunk?.parseMethod,
        });
      }

      return results;
    } catch (error: any) {
      // Re-throw the typed NOT_INDEXED error so the agent sees it; only
      // swallow genuine runtime errors with debug log + empty result.
      if (error?.code === 'PDF_CHUNKS_NOT_INDEXED') throw error;
      Zotero.debug(
        `[Leadero] SemanticSearch.searchFullText failed: ${error}`,
      );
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
      threshold = THRESHOLD_SIMILAR,
      limit = 5,
      excludeSelf = true,
    } = options;

    try {
      const refItem = await Zotero.Items.getAsync(itemID);
      if (!refItem) {
        return [];
      }

      // Create search text from item metadata
      const searchText = this.createItemSearchText(refItem);

      // Get item IDs in the same library without loading full objects
      let candidateIDs = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID, false, false, true) as number[];

      if (excludeSelf) {
        candidateIDs = candidateIDs.filter(id => id !== itemID);
      }

      const similarItems = await this.embeddings.findSimilarItems(
        searchText,
        candidateIDs,
        threshold,
        limit,
      );

      // Batch-load all matched items at once (was: per-id await in loop — N+1)
      const matchedIds = similarItems.map(i => i.itemID);
      const matchedItems = await Zotero.Items.getAsync(matchedIds);
      const matchedMap = new Map<number, Zotero.Item>(
        matchedItems.filter(Boolean).map((it: Zotero.Item) => [it.id, it]),
      );

      const results: SemanticSearchResult[] = [];
      for (const item of similarItems) {
        const zoteroItem = matchedMap.get(item.itemID);
        results.push({
          itemID: item.itemID,
          similarity: item.similarity,
          title: zoteroItem?.getDisplayName(),
          type: zoteroItem
            ? Zotero.ItemTypes.getName(zoteroItem.itemTypeID)
            : undefined,
          dateAdded: zoteroItem ? String(zoteroItem.dateAdded) : undefined,
        });
      }

      return results;
    } catch (error: any) {
      Zotero.debug(`[Leadero] findSimilarItems failed: ${error}`);
      throw error;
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
      threshold = THRESHOLD_SIMILAR,
      limit = 10,
    } = options;

    try {
      const refNote = await Zotero.Items.getAsync(noteID);
      if (!refNote || !refNote.isNote()) {
        return [];
      }

      const noteContent = refNote.getNote();
      const plainText = this.stripHTML(noteContent);

      // Generate embedding for reference note
      const queryEmbedding = await this.embeddings.embedText(plainText);

      // Query only note item IDs directly from DB to avoid loading all items
      const noteIDs = await Zotero.DB.columnQueryAsync(
        `SELECT itemID FROM items WHERE itemTypeID = ? AND libraryID = ? AND itemID != ?`,
        [Zotero.ItemTypes.getID('note'), Zotero.Libraries.userLibraryID, noteID],
      ) as number[];

      // Batch load notes in chunks (avoid SQLite parameter limit)
      const NOTE_BATCH = SAFE_BATCH_SIZE;
      const model = this.embeddings.getModelInfo().name;
      const results: SimilarNoteResult[] = [];
      for (let i = 0; i < noteIDs.length; i += NOTE_BATCH) {
        const batchIDs = noteIDs.slice(i, i + NOTE_BATCH);
        const noteItems = await Zotero.Items.getAsync(batchIDs);

        for (const note of noteItems) {
          const noteContent = note.getNote();
          const notePlainText = this.stripHTML(noteContent);

          // Prefer a persisted note embedding (O(1) read); fall back to live
          // ONNX inference only on cache miss, then persist for next time.
          // Previously every call re-embedded the entire notes corpus.
          let noteEmbedding = await EmbeddingStore.getNoteEmbedding(note.id, model);
          if (!noteEmbedding) {
            noteEmbedding = new Float32Array(await this.embeddings.embedText(notePlainText));
            await EmbeddingStore.storeNoteEmbedding(note.id, noteEmbedding, model, notePlainText);
          }

          const similarity = cosineSimilarity(queryEmbedding, noteEmbedding);

          if (similarity >= threshold) {
            results.push({
              noteID: note.id,
              similarity,
              preview: truncate(notePlainText, 100),
            });
          }
        }
      }

      results.sort((a, b) => b.similarity - a.similarity);
      if (results.length > limit) {
        results.length = limit;
      }
      return results;
    } catch (error: any) {
      Zotero.debug(`[Leadero] findSimilarNotes failed: ${error}`);
      throw error;
    }
  }

  /**
   * Find potential duplicate items
   *
   * @param itemID - Item to check for duplicates
   * @param threshold - Similarity threshold (default 0.90)
   * @returns Duplicate detection results
   */
  async findDuplicates(itemID: number, threshold = THRESHOLD_DUPLICATE): Promise<DuplicateResult | null> {
    try {
      const refItem = await Zotero.Items.getAsync(itemID);
      if (!refItem) {
        return null;
      }

      const similarItems = await this.findSimilarItems(itemID, {
        threshold,
        limit: 10,
        excludeSelf: true,
      });

      if (similarItems.length === 0) {
        return null;
      }

      // Batch-load all candidate items at once (was: per-id await in loop — N+1)
      const candidateIds = similarItems.map(s => s.itemID);
      const candidateItems = await Zotero.Items.getAsync(candidateIds);
      const candidateMap = new Map<number, Zotero.Item>(
        candidateItems.filter(Boolean).map((it: Zotero.Item) => [it.id, it]),
      );

      // Determine reason for potential duplicate
      const reasons: string[] = [];
      const refTitle = refItem.getDisplayName();
      const refDOI = refItem.getField('DOI') || '';
      const refISBN = refItem.getField('ISBN') || '';

      for (const similar of similarItems) {
        const item = candidateMap.get(similar.itemID);
        if (!item) continue;
        const itemTitle = item.getDisplayName();
        const itemDOI = item.getField('DOI') || '';
        const itemISBN = item.getField('ISBN') || '';

        if (refTitle.toLowerCase() === itemTitle.toLowerCase()) {
          reasons.push('Identical title');
        }
        if (refDOI && refDOI === itemDOI) {
          reasons.push('Same DOI');
        }
        if (refISBN && refISBN === itemISBN) {
          reasons.push('Same ISBN');
        }
      }

      const duplicateIDs = similarItems.map(s => s.itemID);
      const confidence = similarItems[0]?.similarity ?? 0;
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
      Zotero.debug(`[Leadero] findDuplicates failed: ${error}`);
      throw error;
    }
  }

  /**
   * Scan entire library for duplicates using batched loading.
   *
   * Loads embeddings in configurable batch sizes to avoid memory exhaustion
   * on large libraries. Uses a sliding-window comparison: for each outer batch,
   * compares against subsequent batches.
   *
   * Default batch size: 200 embeddings (~300KB per batch for 1536-dim vectors).
   *
   * @param threshold - Similarity threshold
   * @param onProgress - Callback for progress updates
   * @param batchSize - Number of embeddings per batch (default 200)
   * @returns Array of duplicate detection results
   */
  async scanLibraryForDuplicates(
    threshold = THRESHOLD_DUPLICATE,
    onProgress?: (current: number, total: number) => void,
    batchSize = 200,
    maxResults = 200,
  ): Promise<DuplicateResult[]> {
    const results: DuplicateResult[] = [];

    try {
      // No need to load all items upfront — item names are fetched on-demand
      // only for items that actually have duplicates.

      // Resolve the current configured model name (consistent with searchFullText).
      // Previously this was hard-coded to "text-embedding-3-small", which silently
      // returned 0 embeddings when the user had switched models, making the scan
      // report "no duplicates" even when duplicates existed.
      const model = this.embeddings.getModelInfo().name;

      // Get total count first to plan batches
      const totalCount = await EmbeddingStore.getEmbeddingCount(model);
      if (totalCount === 0) return results;

      const processedIDs = new Set<number>();
      let progressCounter = 0;

      // Pre-load all batches once to avoid redundant DB reads.
      // Each batch's embedding array is ~300KB (200 * 1536 * 4 bytes),
      // so total memory is bounded by totalCount.
      const allBatches: Array<Array<{ itemId: number; embedding: Float32Array; searchText?: string }>> = [];
      for (let offset = 0; offset < totalCount; offset += batchSize) {
        const batch = await EmbeddingStore.getAllEmbeddings(model, {
          limit: batchSize,
          offset,
        });
        if (batch.length === 0) break;
        allBatches.push(batch);
      }

      // Outer loop: iterate over batches
      for (let outerIdx = 0; outerIdx < allBatches.length; outerIdx++) {
        const outerBatch = allBatches[outerIdx];

        for (let i = 0; i < outerBatch.length; i++) {
          const entry = outerBatch[i];
          if (processedIDs.has(entry.itemId)) continue;

          const duplicateIDs: number[] = [];
          let maxSimilarity = 0;

          // Compare within same batch (entries after i)
          for (let j = i + 1; j < outerBatch.length; j++) {
            const other = outerBatch[j];
            if (processedIDs.has(other.itemId)) continue;
            const sim = cosineSimilarity(entry.embedding, other.embedding);
            if (sim >= threshold) {
              duplicateIDs.push(other.itemId);
              if (sim > maxSimilarity) maxSimilarity = sim;
            }
          }

          // Compare against subsequent batches (already in memory)
          for (let innerIdx = outerIdx + 1; innerIdx < allBatches.length; innerIdx++) {
            const innerBatch = allBatches[innerIdx];
            for (const other of innerBatch) {
              if (processedIDs.has(other.itemId)) continue;
              const sim = cosineSimilarity(entry.embedding, other.embedding);
              if (sim >= threshold) {
                duplicateIDs.push(other.itemId);
                if (sim > maxSimilarity) maxSimilarity = sim;
              }
            }
          }

          if (duplicateIDs.length > 0) {
            // Lazy-load the item only when we actually have duplicates
            let displayName = `Item ${entry.itemId}`;
            try {
              const refItem = await Zotero.Items.getAsync(entry.itemId);
              if (refItem) displayName = refItem.getDisplayName();
            } catch { /* keep fallback name */ }

            results.push({
              itemID: entry.itemId,
              duplicateIDs,
              confidence: maxSimilarity,
              reason: displayName,
            });
            processedIDs.add(entry.itemId);
            duplicateIDs.forEach(id => processedIDs.add(id));

            // Early termination when enough duplicate groups found
            if (results.length >= maxResults) {
              if (onProgress) onProgress(totalCount, totalCount);
              return results;
            }
          }

          progressCounter++;
          if (onProgress && progressCounter % 10 === 0) {
            onProgress(progressCounter, totalCount);
          }
        }
      }

      if (onProgress) onProgress(totalCount, totalCount);
      return results;
    } catch (error: any) {
      Zotero.debug(`[Leadero] scanLibraryForDuplicates failed: ${error}`);
      // Return partial results already collected rather than losing everything
      // But also re-throw so the UI can display a warning
      throw error;
    }
  }

  createItemSearchText(item: Zotero.Item): string {
    const parts: string[] = [];

    // Title (most important)
    const title = item.getDisplayName();
    if (title) parts.push(title);

    const abstract = item.getField('abstractNote');
    if (abstract) parts.push(abstract);

    const creators = item.getCreators();
    if (creators.length > 0) {
      const names = creators.map(c => `${c.firstName || ''} ${c.lastName || ''}`).join(', ');
      parts.push(names);
    }

    const pubTitle = item.getField('publicationTitle');
    if (pubTitle) parts.push(pubTitle);

    const tags = item.getTags();
    if (tags.length > 0) {
      const tagNames = tags.map(t => t.tag).join(', ');
      parts.push(tagNames);
    }

    return parts.join(' ');
  }

  private stripHTML(html: string): string {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }
}

export default new SemanticSearch();
