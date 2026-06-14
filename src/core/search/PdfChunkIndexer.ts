/**
 * PdfChunkIndexer — Build full-text chunk indexes from PDF attachments.
 *
 * Pipeline per item:
 *   attachment lookup → text extraction → section parse → concurrent
 *   embedding → PdfChunkStore.storeChunks (DB + VectorIndex dual-write)
 *
 * Skips: items without PDF attachment, scanned PDFs (no extractable text),
 * already-indexed items (incremental). Errors on one item do not abort the
 * batch; they are counted and recorded for the UI to surface.
 *
 * @module core/search/PdfChunkIndexer
 */

import { getPdfFullText, getFirstPdfAttachment } from '../pdf/PdfTextProvider';
import { parseSections } from './sectionParser';
import PdfChunkStore, { type ChunkInput } from './PdfChunkStore';
import EmbeddingsManager from '../ai/EmbeddingsManager';

export type IndexPhase =
  | 'extracting'
  | 'parsing'
  | 'embedding'
  | 'storing'
  | 'done';

export interface IndexProgress {
  current: number;
  total: number;
  phase: IndexPhase;
  currentItem?: number;
}

export interface BuildResult {
  processed: number;
  skipped: number;
  errors: number;
  skippedDetails: Array<{ itemId: number; reason: string }>;
}

export interface SingleItemResult {
  skipped: boolean;
  reason?: string;
  chunksStored?: number;
}

/** Inter-batch delay to avoid sustained API rate-limit while embedBatch
 *  already parallelizes within an item. */
const BATCH_DELAY_MS = 50;

class PdfChunkIndexerClass {
  /**
   * Index a single Zotero item (regular item with a PDF attachment).
   * Replaces any existing chunks for this item+model atomically.
   */
  async buildIndexForItem(itemId: number): Promise<SingleItemResult> {
    const model = EmbeddingsManager.getModelInfo().name;

    const attachmentId = getFirstPdfAttachment(itemId);
    if (!attachmentId) {
      return { skipped: true, reason: 'no-pdf-attachment' };
    }

    let pdfResult;
    try {
      pdfResult = await getPdfFullText(attachmentId, null);
    } catch (e) {
      Zotero.debug(
        `[Leadero] PdfChunkIndexer: getPdfFullText failed for item ${itemId}: ${e}`,
      );
      return { skipped: true, reason: 'extraction-failed' };
    }
    // Scanned PDFs / image-only PDFs yield no text
    if (!pdfResult || !pdfResult.text || pdfResult.text.trim().length === 0) {
      return { skipped: true, reason: 'no-text' };
    }

    const parsed = parseSections(pdfResult.text);
    if (parsed.chunks.length === 0) {
      return { skipped: true, reason: 'empty-parse' };
    }

    const texts = parsed.chunks.map((c) => c.chunkText);
    let embeddings: number[][];
    try {
      embeddings = await EmbeddingsManager.embedBatch(texts, 5);
    } catch (e) {
      Zotero.debug(
        `[Leadero] PdfChunkIndexer: embedBatch failed for item ${itemId}: ${e}`,
      );
      throw e;
    }

    // Guard: embedding API must return one vector per input
    if (embeddings.length !== texts.length) {
      throw new Error(
        `Embedding count mismatch: ${embeddings.length} vs ${texts.length} texts`,
      );
    }

    const chunkInputs: ChunkInput[] = parsed.chunks.map((c, i) => ({
      chunkIndex: i,
      sectionCategory: c.sectionCategory,
      sectionName: c.sectionName,
      parseMethod: parsed.method,
      chunkText: c.chunkText,
      charCount: c.charCount,
      embedding: embeddings[i],
    }));

    await PdfChunkStore.storeChunks(itemId, model, chunkInputs);
    return { skipped: false, chunksStored: chunkInputs.length };
  }

  /**
   * Index a batch of items. Incremental: skips items that already have
   * chunks for the current model. Cancels cleanly when shouldCancel returns
   * true (already-committed items are kept).
   */
  async buildIndexBatch(
    itemIds: number[],
    onProgress?: (p: IndexProgress) => void,
    shouldCancel?: () => boolean,
  ): Promise<BuildResult> {
    const model = EmbeddingsManager.getModelInfo().name;
    const result: BuildResult = {
      processed: 0,
      skipped: 0,
      errors: 0,
      skippedDetails: [],
    };

    for (let i = 0; i < itemIds.length; i++) {
      if (shouldCancel?.()) {
        Zotero.debug(
          `[Leadero] PdfChunkIndexer: cancelled at ${i}/${itemIds.length}`,
        );
        break;
      }
      const itemId = itemIds[i];
      onProgress?.({
        current: i + 1,
        total: itemIds.length,
        phase: 'extracting',
        currentItem: itemId,
      });

      try {
        // Incremental: skip items already indexed for this model
        const has = await PdfChunkStore.hasChunks(itemId, model);
        if (has) {
          result.skipped++;
          result.skippedDetails.push({ itemId, reason: 'already-indexed' });
          continue;
        }

        const r = await this.buildIndexForItem(itemId);
        if (r.skipped) {
          result.skipped++;
          result.skippedDetails.push({ itemId, reason: r.reason || 'unknown' });
        } else {
          result.processed++;
        }
      } catch (e: any) {
        Zotero.debug(
          `[Leadero] PdfChunkIndexer: error indexing item ${itemId}: ${e}`,
        );
        result.errors++;
        result.skippedDetails.push({
          itemId,
          reason: `error: ${(String(e?.message || e) || '').slice(0, 120)}`,
        });
        // Continue with next item — one failure must not abort the batch
      }

      // Gentle pacing between items; embedBatch already paces within an item
      if (i < itemIds.length - 1) {
        await Zotero.Promise.delay(BATCH_DELAY_MS);
      }
    }

    onProgress?.({
      current: itemIds.length,
      total: itemIds.length,
      phase: 'done',
    });
    return result;
  }

  /**
   * Index every regular item in the user library that has a PDF attachment.
   * Used by the "Build Full-Text Index" button in SemanticSearchPanel.
   */
  async buildFullLibraryIndex(
    onProgress?: (p: IndexProgress) => void,
    shouldCancel?: () => boolean,
  ): Promise<BuildResult> {
    // asIDs=true avoids loading full item objects
    const allIds = (await Zotero.Items.getAll(
      Zotero.Libraries.userLibraryID,
      false,
      false,
      true,
    )) as number[];

    // Pre-filter to regular items that actually have a PDF attachment —
    // avoids no-op iterations and useless "skipped: no-pdf-attachment" rows
    const candidateIds: number[] = [];
    for (const id of allIds) {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) continue;
      if (getFirstPdfAttachment(id)) {
        candidateIds.push(id);
      }
    }

    Zotero.debug(
      `[Leadero] PdfChunkIndexer: full library build — ${candidateIds.length} candidates out of ${allIds.length} items`,
    );

    return this.buildIndexBatch(candidateIds, onProgress, shouldCancel);
  }
}

export default new PdfChunkIndexerClass();
export { PdfChunkIndexerClass };
