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
   * Heuristic check for whether extracted PDF text is real content vs
   * binary/OCR garbage. Uses two signals on the first 1000 chars:
   *  - ratio of Unicode letters+digits (< 0.5 = garbage, e.g. decoded
   *    binary noise where most chars are control/symbol)
   *  - average token length when split on whitespace (> 50 = a single
   *    unbroken run, typical of failed OCR or font-subset gibberish)
   *
   * Conservative: real text passes easily (English abstracts are ~80%
   * letters, CJK ~95%). The threshold only triggers on genuinely broken
   * extraction.
   */
  static isLikelyGarbage(text: string): boolean {
    const sample = text.slice(0, 1000);
    if (sample.length === 0) return true;

    const real = (sample.match(/[\p{L}\p{N}]/gu) || []).length;
    if (real / sample.length < 0.5) return true;

    const tokens = sample.split(/\s+/).filter((t) => t.length > 0);
    if (tokens.length === 0) return true;
    const avgTokenLen = sample.length / tokens.length;
    if (avgTokenLen > 50) return true;

    return false;
  }

  /**
   * Read PDF attachment file mtime (ms). Returns 0 on any failure — callers
   * treat 0 as "force rebuild" via isIndexFresh, which is the safe default.
   */
  private async getAttachmentMtime(attachmentId: number): Promise<number> {
    try {
      const att = Zotero.Items.get(attachmentId);
      if (!att) return 0;
      const mtime = await (att as any).attachmentModificationTime;
      return typeof mtime === 'number' ? mtime : 0;
    } catch (e) {
      Zotero.debug("[Leadero] PdfChunkIndexer.getAttachmentMtime(" + attachmentId + ") failed: " + e);
      return 0;
    }
  }

  /**
   * Index a single Zotero item (regular item with a PDF attachment).
   * Replaces any existing chunks for this item+model atomically.
   *
   * @param prebuiltMtime - Optional cached mtime from caller (avoids re-reading
   *                        when buildIndexBatch already fetched it for the
   *                        isIndexFresh check).
   */
  async buildIndexForItem(itemId: number, prebuiltMtime?: number): Promise<SingleItemResult> {
    const model = EmbeddingsManager.getModelInfo().name;

    const attachmentId = getFirstPdfAttachment(itemId);
    if (!attachmentId) {
      return { skipped: true, reason: 'no-pdf-attachment' };
    }

    const pdfMtime = prebuiltMtime ?? (await this.getAttachmentMtime(attachmentId));

    let pdfResult;
    try {
      pdfResult = await getPdfFullText(attachmentId, null);
    } catch (e) {
      // Batch semantics: log the parse failure (incl. PdfParseError reason)
      // and skip this item — the batch continues.
      Zotero.debug(
        `[Leadero] PdfChunkIndexer: getPdfFullText failed for item ${itemId}: ${e instanceof Error ? e.message : e}`,
      );
      return { skipped: true, reason: 'extraction-failed' };
    }

    // Garbage-text guard: PDF text extractors occasionally return binary
    // noise decoded as a string (failed OCR, encrypted PDFs). Embedding such
    // "text" pollutes the vector index with nonsense vectors that surface as
    // noise in search results. Skip when the letter/digit ratio is too low
    // or when the text is one huge unbroken token.
    if (PdfChunkIndexerClass.isLikelyGarbage(pdfResult.text)) {
      return { skipped: true, reason: 'low-quality-text' };
    }

    const parsed = parseSections(pdfResult.text);
    if (parsed.chunks.length === 0) {
      return { skipped: true, reason: 'empty-parse' };
    }

    const texts = parsed.chunks.map((c) => c.chunkText);
    let embeddings: number[][];
    try {
      embeddings = await EmbeddingsManager.embedBatch(texts);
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
      pdfMtime,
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
        // Incremental: skip items whose chunks exist for this model AND
        // whose stored pdf_mtime matches the current PDF's mtime. PDF
        // replacements / OCR passes change the file mtime, triggering a
        // rebuild; legacy rows (mtime=0) also force rebuild.
        const attachmentId = getFirstPdfAttachment(itemId);
        if (!attachmentId) {
          result.skipped++;
          result.skippedDetails.push({ itemId, reason: 'no-pdf-attachment' });
          continue;
        }
        const pdfMtime = await this.getAttachmentMtime(attachmentId);
        const fresh = await PdfChunkStore.isIndexFresh(itemId, model, pdfMtime);
        if (fresh) {
          result.skipped++;
          result.skippedDetails.push({ itemId, reason: 'already-indexed' });
          continue;
        }

        // Pass prebuilt mtime so buildIndexForItem doesn't re-stat the file.
        const r = await this.buildIndexForItem(itemId, pdfMtime);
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

    // Fast skip: if Zotero's full-text index hasn't changed since last build
    // and there are many candidates (>50), skip the entire rebuild
    if (candidateIds.length > 50) {
      try {
        const currentVersion = await (Zotero as any).FullText?.getLibraryVersion(Zotero.Libraries.userLibraryID);
        if (currentVersion !== undefined && currentVersion !== null) {
          const { getPrefDynamic } = await import('../../utils/prefs');
          const lastVersion = getPrefDynamic('pdfIndexer.lastFullTextVersion') as number | null;
          if (lastVersion === currentVersion) {
            Zotero.debug(
              `[Leadero] PdfChunkIndexer: skipping — fullTextVersion unchanged (${currentVersion})`,
            );
            onProgress?.({ current: candidateIds.length, total: candidateIds.length, phase: 'done' });
            return { processed: 0, skipped: candidateIds.length, errors: 0, skippedDetails: [] };
          }
          // Store version for next time
          const { setPrefDynamic } = await import('../../utils/prefs');
          await setPrefDynamic('pdfIndexer.lastFullTextVersion', currentVersion);
        }
      } catch (e) {
        Zotero.debug("[Leadero] PdfChunkIndexer.buildIndexForItem: version check failed, proceeding with full build: " + e);
        // Non-critical — proceed with full build if version check fails
      }
    }

    return this.buildIndexBatch(candidateIds, onProgress, shouldCancel);
  }
}

export default new PdfChunkIndexerClass();
export { PdfChunkIndexerClass };
