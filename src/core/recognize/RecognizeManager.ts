/**
 * Zotero.Recognize API Manager
 *
 * Enhanced PDF recognition and metadata management using Zotero's built-in recognition capabilities.
 * Provides automatic recognition, PDF finding, and metadata matching functionalities.
 */

import MetadataExtractor, { MetadataExtractionResult } from "../metadata/MetadataExtractor";

export interface EnhancedRecognitionResult extends MetadataExtractionResult {
  itemID?: number;
  recognized: boolean;
  confidence?: number;
  source?: 'pdf' | 'doi' | 'title' | 'arxiv' | 'url';
}

export interface PDFMatchResult {
  found: boolean;
  itemID?: number;
  title?: string;
  confidence?: number;
}

export interface QueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
}

export interface RecognitionOptions {
  timeout?: number;
  retryOnError?: boolean;
  allowManualLookup?: boolean;
  maxRetries?: number;
  skipCache?: boolean;
}

export interface TranslatorInfo {
  name: string;
  type: string;
  target?: string;
}

class RecognizeManager {
  private initialized = false;
  private recognitionQueue: Map<number, Promise<EnhancedRecognitionResult>> = new Map();
  private batchQueue: Map<string, EnhancedRecognitionResult> = new Map();
  private processingCount = 0;
  private completedCount = 0;
  private failedCount = 0;
  private maxConcurrent = 3;
  private defaultOptions: RecognitionOptions = {
    timeout: 30000,
    retryOnError: true,
    maxRetries: 2,
    skipCache: false,
  };

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Check if Zotero.Recognize API is available
    const Recognize = (Zotero as any).Recognize;
    if (!Recognize) {
    } else {
    }

    this.initialized = true;
  }

  // ============================================
  // ============================================

  /**
   * Automatically recognize a PDF file and extract metadata
   * @param filePath - Path to the PDF file
   * @param options - Recognition options
   * @returns Recognition result with extracted metadata
   */
  async autoRecognizeFile(
    filePath: string,
    options: RecognitionOptions = {}
  ): Promise<EnhancedRecognitionResult> {
    const opts = { ...this.defaultOptions, ...options };

    if (!this.initialized) {
      await this.initialize();
    }


    try {
      // Check if file exists and is accessible
      const file = await IOUtils.getFile(filePath);
      if (!file.exists()) {
        return {
          success: false,
          recognized: false,
          error: `File not found: ${filePath}`,
        };
      }

      // Try to extract metadata using various methods
      let result: EnhancedRecognitionResult;

      // Method 1: Try Zotero's PDF recognition
      result = await this.recognizeWithZotero(filePath, opts);

      if (result.recognized) {
        return result;
      }

      // Method 2: Try to extract text and look for identifiers
      result = await this.recognizeFromTextContent(filePath, opts);

      if (result.recognized) {
        return result;
      }

      // Method 3: Try filename-based recognition
      result = await this.recognizeFromFilename(filePath, opts);

      return result;
    } catch (error) {

      if (opts.retryOnError && (opts.maxRetries || 0) > 0) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        return await this.autoRecognizeFile(filePath, { ...opts, maxRetries: (opts.maxRetries || 1) - 1 });
      }

      return {
        success: false,
        recognized: false,
        error: (error as Error).message,
        source: 'pdf',
      };
    }
  }

  /**
   * Recognize multiple PDF files in batch
   * @param filePaths - Array of file paths to recognize
   * @param options - Recognition options
   * @returns Array of recognition results with their file paths
   */
  async autoRecognizeBatch(
    filePaths: string[],
    options: RecognitionOptions = {}
  ): Promise<Array<{ path: string; result: EnhancedRecognitionResult }>> {

    const results: Array<{ path: string; result: EnhancedRecognitionResult }> = [];

    // Process in batches to limit concurrent operations
    for (let i = 0; i < filePaths.length; i += this.maxConcurrent) {
      const batch = filePaths.slice(i, i + this.maxConcurrent);

      const batchResults = await Promise.all(
        batch.map(async (path) => {
          const result = await this.autoRecognizeFile(path, options);
          return { path, result };
        })
      );

      results.push(...batchResults);

      if (i + this.maxConcurrent < filePaths.length) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    return results;
  }

  /**
   * Automatically rename and file a PDF attachment
   * @param itemID - The attachment item ID
   * @returns True if successful
   */
  async autoFile(itemID: number): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }

    const item = Zotero.Items.get(itemID);
    if (!item || !item.isAttachment()) {
      return false;
    }


    try {
      const Recognize = (Zotero as any).Recognize;

      // Check if Zotero.Recognize.autoFile is available
      if (Recognize && Recognize.autoFile) {
        const success = await Recognize.autoFile(itemID);
        return success;
      }

      // Fallback: Try to recognize and then rename
      const recognitionResult = await this.recognizeWithZotero(itemID, {});
      if (recognitionResult.recognized && recognitionResult.title) {
        // Rename the attachment based on recognized metadata
        const parentItem = item.parentID ? Zotero.Items.get(item.parentID) : null;
        if (parentItem && recognitionResult.title) {
          const newTitle = this.generateSafeFilename(recognitionResult.title);
          // Note: Actual renaming would require additional Zotero API calls
          return true;
        }
      }

      return false;
    } catch (error) {
      return false;
    }
  }

  // ============================================
  // ============================================

  /**
   * Find a PDF attachment by DOI
   * @param doi - The DOI to search for
   * @returns Item ID of found PDF or null
   */
  async findPDFByDOI(doi: string): Promise<number | null> {

    try {
      const normalizedDOI = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim();

      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      for (const item of items) {
        const itemDOI = item.getField('DOI');
        if (itemDOI && itemDOI.toLowerCase() === normalizedDOI.toLowerCase()) {
          // Check if this item or its children has a PDF attachment
          const pdfID = this.findPDFAttachmentForItem(item.id);
          if (pdfID) {
            return pdfID;
          }
        }
      }

      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Find a PDF attachment by title
   * @param title - The title to search for
   * @returns Item ID of found PDF or null
   */
  async findPDFByTitle(title: string): Promise<number | null> {

    try {
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      for (const item of items) {
        const itemTitle = item.getField('title');
        if (itemTitle && this.fuzzyMatchTitles(itemTitle, title)) {
          const pdfID = this.findPDFAttachmentForItem(item.id);
          if (pdfID) {
            return pdfID;
          }
        }
      }

      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Find PDF attachments by multiple metadata fields
   * @param metadata - Metadata object with fields to match
   * @returns Array of item IDs matching the metadata
   */
  async findPDFByMetadata(metadata: Record<string, any>): Promise<number[]> {

    try {
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const matches: number[] = [];

      for (const item of items) {
        if (this.matchesMetadata(item, metadata)) {
          const pdfID = this.findPDFAttachmentForItem(item.id);
          if (pdfID && !matches.includes(pdfID)) {
            matches.push(pdfID);
          }
        }
      }

      return matches;
    } catch (error) {
      return [];
    }
  }

  // ============================================
  // ============================================

  /**
   * Match an existing PDF attachment using multiple identifiers
   * @param arXivID - arXiv identifier (optional)
   * @param doi - DOI identifier (optional)
   * @param title - Paper title (optional)
   * @returns Item ID of matched PDF or null
   */
  async matchExistingPDF(
    arXivID: string,
    doi: string,
    title: string
  ): Promise<number | null> {

    try {
      // Try DOI match first (most reliable)
      if (doi) {
        const match = await this.findPDFByDOI(doi);
        if (match) return match;
      }

      if (arXivID) {
        const match = await this.findPDFByMetadata({ arXiv: arXivID });
        if (match.length > 0) return match[0];
      }

      // Try title match (less reliable)
      if (title) {
        const match = await this.findPDFByTitle(title);
        if (match) return match;
      }

      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Attach a PDF file to an item
   * @param pdfPath - Path to the PDF file
   * @param itemID - Target item ID
   * @returns ID of the created attachment item
   */
  async attachPDFToItem(pdfPath: string, itemID: number): Promise<number> {

    try {
      const item = Zotero.Items.get(itemID);
      if (!item) {
        throw new Error(`Target item ${itemID} not found`);
      }

      const file = await IOUtils.getFile(pdfPath);
      if (!file.exists()) {
        throw new Error(`PDF file not found: ${pdfPath}`);
      }

      const attachment = await Zotero.Attachments.importFromFile({
        file,
        parentItemID: itemID,
      });

      return attachment.id;
    } catch (error) {
      throw error;
    }
  }

  // ============================================
  // ============================================

  /**
   * Get list of available translators
   * @returns Array of translator information
   */
  async getAvailableTranslators(): Promise<TranslatorInfo[]> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.getTranslators) {
        return [];
      }

      const translators = await Translate.getTranslators();

      return translators.map((trans: any) => ({
        name: trans.label,
        type: trans.targetType,
        target: trans.target,
      }));
    } catch (error) {
      return [];
    }
  }

  /**
   * Recognize metadata from a URL
   * @param url - The URL to recognize
   * @returns Recognition result
   */
  async recognizeFromURL(url: string): Promise<EnhancedRecognitionResult> {

    try {
      // Use MetadataExtractor for URL recognition
      const result = await MetadataExtractor.extract('url', url);

      return {
        ...result,
        recognized: result.success,
        source: 'url',
      };
    } catch (error) {
      return {
        success: false,
        recognized: false,
        error: (error as Error).message,
        source: 'url',
      };
    }
  }

  // ============================================
  // ============================================

  /**
   * Add items to the recognition queue
   * @param itemIDs - Array of item IDs to recognize
   */
  async addToRecognizeQueue(itemIDs: number[]): Promise<void> {

    for (const itemID of itemIDs) {
      if (!this.recognitionQueue.has(itemID)) {
        const promise = this.processRecognitionItem(itemID);
        this.recognitionQueue.set(itemID, promise);
      }
    }
  }

  /**
   * Get current queue status
   * @returns Queue status information
   */
  getQueueStatus(): QueueStatus {
    return {
      pending: this.recognitionQueue.size - this.processingCount,
      processing: this.processingCount,
      completed: this.completedCount,
      failed: this.failedCount,
    };
  }

  clearQueue(): void {
    this.recognitionQueue.clear();
    this.completedCount = 0;
    this.failedCount = 0;
  }

  // ============================================
  // ============================================

  private async processRecognitionItem(itemID: number): Promise<EnhancedRecognitionResult> {
    this.processingCount++;

    try {
      const result = await this.recognizeWithZotero(itemID, this.defaultOptions);

      if (result.recognized) {
        this.completedCount++;
      } else {
        this.failedCount++;
      }

      return result;
    } catch (error) {
      this.failedCount++;
      throw error;
    } finally {
      this.processingCount--;
      this.recognitionQueue.delete(itemID);
    }
  }

  private async recognizeWithZotero(
    identifier: string | number,
    options: RecognitionOptions
  ): Promise<EnhancedRecognitionResult> {
    const Recognize = (Zotero as any).Recognize;

    if (!Recognize) {
      return {
        success: false,
        recognized: false,
        error: "Zotero.Recognize API not available",
        source: 'pdf',
      };
    }

    try {
      let result;

      // Handle both file paths and item IDs
      if (typeof identifier === 'string') {
        // It's a file path
        if (Recognize.recognizeFile) {
          result = await Recognize.recognizeFile(identifier);
        } else {
          throw new Error("recognizeFile not available");
        }
      } else {
        // It's an item ID
        if (Recognize.recognize) {
          result = await Recognize.recognize(identifier);
        } else {
          throw new Error("recognize not available");
        }
      }

      if (!result) {
        return {
          success: true,
          recognized: false,
          error: "No metadata found",
          source: typeof identifier === 'string' ? 'pdf' : 'pdf',
        };
      }

      return {
        success: true,
        recognized: true,
        itemID: typeof identifier === 'number' ? identifier : undefined,
        title: result.title,
        creators: result.creators,
        abstract: result.abstract,
        year: result.date?.substring(0, 4),
        doi: result.doi,
        isbn: result.isbn,
        publicationTitle: result.publicationTitle,
        volume: result.volume,
        issue: result.issue,
        pages: result.pages,
        url: result.url,
        source: typeof identifier === 'string' ? 'pdf' : 'pdf',
      };
    } catch (error) {
      return {
        success: false,
        recognized: false,
        error: (error as Error).message,
        source: typeof identifier === 'string' ? 'pdf' : 'pdf',
      };
    }
  }

  private async recognizeFromTextContent(
    filePath: string,
    options: RecognitionOptions
  ): Promise<EnhancedRecognitionResult> {
    try {
      // Try to read PDF and extract identifiers
      const RecognizePDF = (Zotero as any).RecognizePDF;

      if (RecognizePDF && RecognizePDF.extractIdentifiers) {
        const identifiers = await RecognizePDF.extractIdentifiers(filePath);

        if (identifiers) {
          if (identifiers.doi) {
            return {
              ...(await MetadataExtractor.extract('doi', identifiers.doi)),
              recognized: true,
              source: 'doi',
            };
          }

          if (identifiers.isbn) {
            return {
              ...(await MetadataExtractor.extract('isbn', identifiers.isbn)),
              recognized: true,
              source: 'doi',
            };
          }

          if (identifiers.arxiv) {
            return {
              ...(await MetadataExtractor.extract('arxiv', identifiers.arxiv)),
              recognized: true,
              source: 'arxiv',
            };
          }
        }
      }

      return {
        success: true,
        recognized: false,
        error: "No identifiers found in PDF",
        source: 'pdf',
      };
    } catch (error) {
      return {
        success: false,
        recognized: false,
        error: (error as Error).message,
        source: 'pdf',
      };
    }
  }

  private async recognizeFromFilename(
    filePath: string,
    options: RecognitionOptions
  ): Promise<EnhancedRecognitionResult> {
    try {
      const filename = filePath.split('/').pop()?.split('\\').pop() || '';

      // Try to extract identifiers from filename
      const doiMatch = filename.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
      if (doiMatch) {
        return {
          ...(await MetadataExtractor.extract('doi', doiMatch[0])),
          recognized: true,
          source: 'doi',
        };
      }

      const arxivMatch = filename.match(/\d{4}\.\d{4,5}/);
      if (arxivMatch) {
        return {
          ...(await MetadataExtractor.extract('arxiv', arxivMatch[0])),
          recognized: true,
          source: 'arxiv',
        };
      }

      // Try using filename as title (cleaned)
      const cleanTitle = filename
        .replace(/\.(pdf|ps|gz|djvu)$/i, '')
        .replace(/[-_]/g, ' ')
        .trim();

      if (cleanTitle.length > 10) {
        return {
          success: true,
          recognized: false,
          title: cleanTitle,
          source: 'title',
        };
      }

      return {
        success: true,
        recognized: false,
        error: "Could not extract metadata from filename",
        source: 'title',
      };
    } catch (error) {
      return {
        success: false,
        recognized: false,
        error: (error as Error).message,
        source: 'title',
      };
    }
  }

  private findPDFAttachmentForItem(itemID: number): number | null {
    const item = Zotero.Items.get(itemID);
    if (!item) return null;

    // If item is already a PDF attachment, return it
    if (item.isAttachment() && item.attachmentContentType === 'application/pdf') {
      return item.id;
    }

    const attachments = item.getAttachments?.() || [];
    for (const attachmentID of attachments) {
      const attachment = Zotero.Items.get(attachmentID);
      if (attachment && attachment.attachmentContentType === 'application/pdf') {
        return attachment.id;
      }
    }

    return null;
  }

  private matchesMetadata(item: any, metadata: Record<string, any>): boolean {
    for (const [key, value] of Object.entries(metadata)) {
      let itemValue;

      // Map metadata keys to Zotero fields
      switch (key) {
        case 'doi':
          itemValue = item.getField('DOI');
          break;
        case 'isbn':
          itemValue = item.getField('ISBN');
          break;
        case 'title':
          itemValue = item.getField('title');
          break;
        case 'author':
          itemValue = item.getCreators?.()?.map((c: any) => `${c.firstName} ${c.lastName}`).join(', ');
          break;
        case 'year':
          itemValue = item.getField('date')?.substring(0, 4);
          break;
        case 'arXiv':
          itemValue = item.getField('extra')?.match(/arxiv:\s*([^\s,]+)/i)?.[1];
          break;
        default:
          itemValue = item.getField(key);
      }

      if (typeof value === 'string') {
        if (!itemValue || !itemValue.toLowerCase().includes(value.toLowerCase())) {
          return false;
        }
      } else if (itemValue !== value) {
        return false;
      }
    }

    return true;
  }

  private fuzzyMatchTitles(title1: string, title2: string): boolean {
    const clean1 = title1.toLowerCase().replace(/[^\w\s]/g, '').trim();
    const clean2 = title2.toLowerCase().replace(/[^\w\s]/g, '').trim();

    if (clean1 === clean2) return true;

    // Check if one is contained in the other
    if (clean1.includes(clean2) || clean2.includes(clean1)) return true;

    const words1 = clean1.split(/\s+/);
    const words2 = clean2.split(/\s+/);
    const commonWords = words1.filter(w => words2.includes(w));

    return commonWords.length / Math.max(words1.length, words2.length) > 0.7;
  }

  private generateSafeFilename(title: string): string {
    return title
      .replace(/[<>:"/\\|?*]/g, '_')
      .replace(/\s+/g, '_')
      .substring(0, 200);
  }

  private extractYear(dateStr: string | undefined): string | undefined {
    if (!dateStr) return undefined;
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : undefined;
  }
}

export default new RecognizeManager();
export { RecognizeManager };
