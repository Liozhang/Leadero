/**
 * Zotero 8 PDF Recognition Integration
 *
 * Automatic PDF metadata recognition using Zotero's built-in recognizer
 */

import { log } from "../../utils/logger";

/**
 * Recognition result
 */
export interface RecognitionResult {
  success: boolean;
  itemID: number;
  recognized: boolean;
  title?: string;
  creators?: Array<{
    firstName: string;
    lastName: string;
    creatorType: string;
  }>;
  abstract?: string;
  year?: string;
  doi?: string;
  isbn?: string;
  error?: string;
}

/**
 * Recognition options
 */
export interface RecognitionOptions {
  retryOnError?: boolean;
  timeout?: number;
  allowManualLookup?: boolean;
}

/**
 * PDF Recognizer class
 */
class PDFRecognizer {
  private recognitionQueue: Map<number, Promise<RecognitionResult>> = new Map();
  private defaultOptions: RecognitionOptions = {
    retryOnError: true,
    timeout: 30000,
    allowManualLookup: true,
  };

  /**
   * Recognize a PDF attachment's metadata
   */
  async recognizePDF(
    itemID: number,
    options: RecognitionOptions = {}
  ): Promise<RecognitionResult> {
    const opts = { ...this.defaultOptions, ...options };

    // Check if already processing
    if (this.recognitionQueue.has(itemID)) {
      log(`Recognition already in progress for item ${itemID}`);
      return await this.recognitionQueue.get(itemID)!;
    }

    log(`Recognizing PDF for item ${itemID}`);

    const recognitionPromise = this.doRecognition(itemID, opts);
    this.recognitionQueue.set(itemID, recognitionPromise);

    try {
      const result = await recognitionPromise;
      return result;
    } finally {
      this.recognitionQueue.delete(itemID);
    }
  }

  /**
   * Perform the actual recognition
   */
  private async doRecognition(
    itemID: number,
    options: RecognitionOptions
  ): Promise<RecognitionResult> {
    const item = Zotero.Items.get(itemID);
    if (!item) {
      return {
        success: false,
        itemID,
        recognized: false,
        error: "Item not found",
      };
    }

    // Check if item is a PDF attachment
    if (!item.isAttachment() || item.attachmentContentType !== "application/pdf") {
      return {
        success: false,
        itemID,
        recognized: false,
        error: "Item is not a PDF attachment",
      };
    }

    try {
      // Try Zotero 8's RecognizePDF API
      const RecognizePDF = (Zotero as any).RecognizePDF;
      if (RecognizePDF && RecognizePDF.recognize) {
        return await this.recognizeWithZotero8(itemID, RecognizePDF, options);
      }

      // Fallback: use Zotero's general recognition
      return await this.recognizeWithFallback(itemID);
    } catch (e) {
      log(`PDF recognition failed for item ${itemID}:`, e);

      if (options.retryOnError) {
        log(`Retrying recognition for item ${itemID}`);
        await new Promise((resolve) => (globalThis as any).setTimeout(resolve, 2000));
        return await this.recognizeWithFallback(itemID);
      }

      return {
        success: false,
        itemID,
        recognized: false,
        error: (e as Error).message,
      };
    }
  }

  /**
   * Recognize using Zotero 8's RecognizePDF API
   */
  private async recognizeWithZotero8(
    itemID: number,
    RecognizePDF: any,
    options: RecognitionOptions
  ): Promise<RecognitionResult> {
    try {
      log(`Using Zotero 8 RecognizePDF API for item ${itemID}`);

      const recognized = await RecognizePDF.recognize(itemID);

      if (!recognized) {
        return {
          success: true,
          itemID,
          recognized: false,
          error: "No metadata found",
        };
      }

      // Get the updated item data
      const item = Zotero.Items.get(itemID);
      if (!item) {
        return {
          success: false,
          itemID,
          recognized: false,
          error: "Item not found after recognition",
        };
      }

      // Extract recognized metadata
      const creators = item.getCreators?.() || [];
      const result: RecognitionResult = {
        success: true,
        itemID,
        recognized: true,
        title: item.getField("title") || undefined,
        creators: creators.map((c: any) => ({
          firstName: c.firstName || "",
          lastName: c.lastName || "",
          creatorType: c.creatorType || "author",
        })),
        abstract: item.getField("abstractNote") || undefined,
        year: this.extractYear(item.getField("date") || ""),
        doi: item.getField("DOI") || undefined,
        isbn: item.getField("ISBN") || undefined,
      };

      log(`Successfully recognized PDF for item ${itemID}:`, result.title);
      return result;
    } catch (e) {
      log(`Zotero 8 recognition failed:`, e);
      throw e;
    }
  }

  /**
   * Fallback recognition method
   */
  private async recognizeWithFallback(itemID: number): Promise<RecognitionResult> {
    try {
      // Try to use Zotero's general item retrieval and update
      const item = Zotero.Items.get(itemID);
      if (!item) {
        return {
          success: false,
          itemID,
          recognized: false,
          error: "Item not found",
        };
      }

      // For attachments, get the parent item
      const parentID = item.parentID;
      const parentItem = parentID ? Zotero.Items.get(parentID) : null;

      log(`Fallback recognition for item ${itemID} (parent: ${parentID})`);

      // Check if item already has metadata
      const title = item.getField("title") || parentItem?.getField("title");
      const rawCreators = item.getCreators?.() || parentItem?.getCreators?.() || [];
      const creators = rawCreators.map((c: any) => ({
        firstName: c.firstName || "",
        lastName: c.lastName || "",
        creatorType: c.creatorType || "author",
      }));

      if (title && creators.length > 0) {
        // Item already has metadata
        return {
          success: true,
          itemID,
          recognized: true,
          title,
          creators,
          abstract: item.getField("abstractNote") || undefined,
        };
      }

      return {
        success: true,
        itemID,
        recognized: false,
        error: "No metadata available",
      };
    } catch (e) {
      return {
        success: false,
        itemID,
        recognized: false,
        error: (e as Error).message,
      };
    }
  }

  /**
   * Batch recognize multiple PDFs
   */
  async recognizeBatch(
    itemIDs: number[],
    options: RecognitionOptions = {}
  ): Promise<RecognitionResult[]> {
    log(`Batch recognizing ${itemIDs.length} PDFs`);

    const results: RecognitionResult[] = [];
    const batchSize = 3; // Process 3 at a time

    for (let i = 0; i < itemIDs.length; i += batchSize) {
      const batch = itemIDs.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map((id) => this.recognizePDF(id, options))
      );
      results.push(...batchResults);

      // Small delay between batches
      if (i + batchSize < itemIDs.length) {
        await new Promise((resolve) => (globalThis as any).setTimeout(resolve, 500));
      }
    }

    return results;
  }

  /**
   * Check if an item needs recognition
   */
  needsRecognition(itemID: number): boolean {
    const item = Zotero.Items.get(itemID);
    if (!item) return false;

    // Check if it's a PDF attachment
    if (!item.isAttachment() || item.attachmentContentType !== "application/pdf") {
      return false;
    }

    // Check if it has metadata
    const title = item.getField("title");
    const creators = item.getCreators?.();

    // Needs recognition if no title or no creators
    return !title || (creators && creators.length === 0);
  }

  /**
   * Get recognition status for an item
   */
  getRecognitionStatus(itemID: number): {
    isPDF: boolean;
    isRecognized: boolean;
    isInProgress: boolean;
  } {
    const item = Zotero.Items.get(itemID);
    const isPDF = item?.isAttachment() && item.attachmentContentType === "application/pdf";

    if (!isPDF) {
      return { isPDF: false, isRecognized: false, isInProgress: false };
    }

    const isRecognized = !this.needsRecognition(itemID);
    const isInProgress = this.recognitionQueue.has(itemID);

    return { isPDF: true, isRecognized, isInProgress };
  }

  /**
   * Extract year from date string
   */
  private extractYear(dateStr: string): string | undefined {
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : undefined;
  }

  /**
   * Cancel pending recognition
   */
  cancelRecognition(itemID: number): boolean {
    // Note: We can't actually cancel the promise, but we can remove it from the queue
    return this.recognitionQueue.delete(itemID);
  }

  /**
   * Cancel all pending recognitions
   */
  cancelAll(): void {
    this.recognitionQueue.clear();
  }

  /**
   * Get pending recognition count
   */
  getPendingCount(): number {
    return this.recognitionQueue.size;
  }
}

// Singleton instance
const pdfRecognizer = new PDFRecognizer();

// Export
export default pdfRecognizer;
export { PDFRecognizer };
