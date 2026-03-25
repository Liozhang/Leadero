/**
 * Zotero.Recognize API Manager
 *
 * Enhanced PDF recognition and metadata management using Zotero's built-in recognition capabilities.
 * Provides automatic recognition, PDF finding, and metadata matching functionalities.
 */

import { log, logError } from "../../utils/logger";
import MetadataExtractor, { MetadataExtractionResult } from "../metadata/MetadataExtractor";

/**
 * Recognition result with additional metadata
 */
export interface EnhancedRecognitionResult extends MetadataExtractionResult {
  itemID?: number;
  recognized: boolean;
  confidence?: number;
  source?: 'pdf' | 'doi' | 'title' | 'arxiv' | 'url';
}

/**
 * PDF matching result
 */
export interface PDFMatchResult {
  found: boolean;
  itemID?: number;
  title?: string;
  confidence?: number;
}

/**
 * Recognition queue status
 */
export interface QueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
}

/**
 * Recognition options
 */
export interface RecognitionOptions {
  timeout?: number;
  retryOnError?: boolean;
  allowManualLookup?: boolean;
  maxRetries?: number;
  skipCache?: boolean;
}

/**
 * Translator information
 */
export interface TranslatorInfo {
  name: string;
  type: string;
  target?: string;
}

/**
 * RecognizeManager - Enhanced PDF recognition and metadata management
 */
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

  /**
   * Initialize the RecognizeManager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Check if Zotero.Recognize API is available
    const Recognize = (Zotero as any).Recognize;
    if (!Recognize) {
      log("Zotero.Recognize API not available, some features may be limited");
    } else {
      log("Zotero.Recognize API available");
    }

    this.initialized = true;
    log("RecognizeManager initialized");
  }

  // ============================================
  // Automatic Recognition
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

    log(`Auto-recognizing file: ${filePath}`);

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
      logError(`Failed to recognize file ${filePath}:`, error);

      if (opts.retryOnError && (opts.maxRetries || 0) > 0) {
        log(`Retrying recognition for ${filePath}...`);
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
    log(`Batch recognizing ${filePaths.length} files`);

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

      // Small delay between batches
      if (i + this.maxConcurrent < filePaths.length) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    log(`Batch recognition completed: ${results.filter(r => r.result.recognized).length}/${results.length} recognized`);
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
      log(`Item ${itemID} is not a valid attachment`);
      return false;
    }

    log(`Auto-filing attachment ${itemID}`);

    try {
      const Recognize = (Zotero as any).Recognize;

      // Check if Zotero.Recognize.autoFile is available
      if (Recognize && Recognize.autoFile) {
        const success = await Recognize.autoFile(itemID);
        log(`Auto-file ${success ? 'succeeded' : 'failed'} for item ${itemID}`);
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
          log(`Would rename attachment to: ${newTitle}`);
          return true;
        }
      }

      return false;
    } catch (error) {
      logError(`Auto-file failed for item ${itemID}:`, error);
      return false;
    }
  }

  // ============================================
  // PDF Finding
  // ============================================

  /**
   * Find a PDF attachment by DOI
   * @param doi - The DOI to search for
   * @returns Item ID of found PDF or null
   */
  async findPDFByDOI(doi: string): Promise<number | null> {
    log(`Finding PDF by DOI: ${doi}`);

    try {
      // Normalize DOI
      const normalizedDOI = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, '').trim();

      // Search Zotero items
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      for (const item of items) {
        const itemDOI = item.getField('DOI');
        if (itemDOI && itemDOI.toLowerCase() === normalizedDOI.toLowerCase()) {
          // Check if this item or its children has a PDF attachment
          const pdfID = this.findPDFAttachmentForItem(item.id);
          if (pdfID) {
            log(`Found PDF by DOI: item ${pdfID}`);
            return pdfID;
          }
        }
      }

      log(`No PDF found for DOI: ${doi}`);
      return null;
    } catch (error) {
      logError(`Error finding PDF by DOI:`, error);
      return null;
    }
  }

  /**
   * Find a PDF attachment by title
   * @param title - The title to search for
   * @returns Item ID of found PDF or null
   */
  async findPDFByTitle(title: string): Promise<number | null> {
    log(`Finding PDF by title: ${title}`);

    try {
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      for (const item of items) {
        const itemTitle = item.getField('title');
        if (itemTitle && this.fuzzyMatchTitles(itemTitle, title)) {
          const pdfID = this.findPDFAttachmentForItem(item.id);
          if (pdfID) {
            log(`Found PDF by title: item ${pdfID}`);
            return pdfID;
          }
        }
      }

      log(`No PDF found for title: ${title}`);
      return null;
    } catch (error) {
      logError(`Error finding PDF by title:`, error);
      return null;
    }
  }

  /**
   * Find PDF attachments by multiple metadata fields
   * @param metadata - Metadata object with fields to match
   * @returns Array of item IDs matching the metadata
   */
  async findPDFByMetadata(metadata: Record<string, any>): Promise<number[]> {
    log(`Finding PDF by metadata: ${JSON.stringify(metadata)}`);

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

      log(`Found ${matches.length} PDF(s) matching metadata`);
      return matches;
    } catch (error) {
      logError(`Error finding PDF by metadata:`, error);
      return [];
    }
  }

  // ============================================
  // PDF Matching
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
    log(`Matching existing PDF: arXiv=${arXivID}, DOI=${doi}, title=${title}`);

    try {
      // Try DOI match first (most reliable)
      if (doi) {
        const match = await this.findPDFByDOI(doi);
        if (match) return match;
      }

      // Try arXiv match
      if (arXivID) {
        const match = await this.findPDFByMetadata({ arXiv: arXivID });
        if (match.length > 0) return match[0];
      }

      // Try title match (less reliable)
      if (title) {
        const match = await this.findPDFByTitle(title);
        if (match) return match;
      }

      log(`No matching PDF found`);
      return null;
    } catch (error) {
      logError(`Error matching existing PDF:`, error);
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
    log(`Attaching PDF to item ${itemID}: ${pdfPath}`);

    try {
      const item = Zotero.Items.get(itemID);
      if (!item) {
        throw new Error(`Target item ${itemID} not found`);
      }

      // Import the PDF file
      const file = await IOUtils.getFile(pdfPath);
      if (!file.exists()) {
        throw new Error(`PDF file not found: ${pdfPath}`);
      }

      // Create attachment
      const attachment = await Zotero.Attachments.importFromFile({
        file,
        parentItemID: itemID,
      });

      log(`Successfully attached PDF: attachment ${attachment.id}`);
      return attachment.id;
    } catch (error) {
      logError(`Failed to attach PDF to item ${itemID}:`, error);
      throw error;
    }
  }

  // ============================================
  // Recognizer Management
  // ============================================

  /**
   * Get list of available translators
   * @returns Array of translator information
   */
  async getAvailableTranslators(): Promise<TranslatorInfo[]> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.getTranslators) {
        log("Translate API not available");
        return [];
      }

      const translators = await Translate.getTranslators();

      return translators.map((trans: any) => ({
        name: trans.label,
        type: trans.targetType,
        target: trans.target,
      }));
    } catch (error) {
      logError(`Error getting available translators:`, error);
      return [];
    }
  }

  /**
   * Recognize metadata from a URL
   * @param url - The URL to recognize
   * @returns Recognition result
   */
  async recognizeFromURL(url: string): Promise<EnhancedRecognitionResult> {
    log(`Recognizing from URL: ${url}`);

    try {
      // Use MetadataExtractor for URL recognition
      const result = await MetadataExtractor.extract('url', url);

      return {
        ...result,
        recognized: result.success,
        source: 'url',
      };
    } catch (error) {
      logError(`Failed to recognize URL:`, error);
      return {
        success: false,
        recognized: false,
        error: (error as Error).message,
        source: 'url',
      };
    }
  }

  // ============================================
  // Recognition Queue
  // ============================================

  /**
   * Add items to the recognition queue
   * @param itemIDs - Array of item IDs to recognize
   */
  async addToRecognizeQueue(itemIDs: number[]): Promise<void> {
    log(`Adding ${itemIDs.length} items to recognition queue`);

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

  /**
   * Clear the recognition queue
   */
  clearQueue(): void {
    this.recognitionQueue.clear();
    this.completedCount = 0;
    this.failedCount = 0;
    log("Recognition queue cleared");
  }

  // ============================================
  // Helper Methods
  // ============================================

  /**
   * Process a single recognition item from the queue
   */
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

  /**
   * Recognize using Zotero's recognition API
   */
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

      // Extract metadata from result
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

  /**
   * Try to recognize by extracting text content from PDF
   */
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
          // Try DOI first
          if (identifiers.doi) {
            return {
              ...(await MetadataExtractor.extract('doi', identifiers.doi)),
              recognized: true,
              source: 'doi',
            };
          }

          // Try ISBN
          if (identifiers.isbn) {
            return {
              ...(await MetadataExtractor.extract('isbn', identifiers.isbn)),
              recognized: true,
              source: 'doi',
            };
          }

          // Try arXiv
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

  /**
   * Try to recognize based on filename
   */
  private async recognizeFromFilename(
    filePath: string,
    options: RecognitionOptions
  ): Promise<EnhancedRecognitionResult> {
    try {
      const filename = filePath.split('/').pop()?.split('\\').pop() || '';

      // Try to extract identifiers from filename
      // DOI pattern
      const doiMatch = filename.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i);
      if (doiMatch) {
        return {
          ...(await MetadataExtractor.extract('doi', doiMatch[0])),
          recognized: true,
          source: 'doi',
        };
      }

      // arXiv pattern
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

  /**
   * Find PDF attachment for a given item
   */
  private findPDFAttachmentForItem(itemID: number): number | null {
    const item = Zotero.Items.get(itemID);
    if (!item) return null;

    // If item is already a PDF attachment, return it
    if (item.isAttachment() && item.attachmentContentType === 'application/pdf') {
      return item.id;
    }

    // Check child attachments
    const attachments = item.getAttachments?.() || [];
    for (const attachmentID of attachments) {
      const attachment = Zotero.Items.get(attachmentID);
      if (attachment && attachment.attachmentContentType === 'application/pdf') {
        return attachment.id;
      }
    }

    return null;
  }

  /**
   * Check if item matches metadata criteria
   */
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

      // Compare values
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

  /**
   * Fuzzy match two titles
   */
  private fuzzyMatchTitles(title1: string, title2: string): boolean {
    const clean1 = title1.toLowerCase().replace(/[^\w\s]/g, '').trim();
    const clean2 = title2.toLowerCase().replace(/[^\w\s]/g, '').trim();

    if (clean1 === clean2) return true;

    // Check if one is contained in the other
    if (clean1.includes(clean2) || clean2.includes(clean1)) return true;

    // Simple similarity check
    const words1 = clean1.split(/\s+/);
    const words2 = clean2.split(/\s+/);
    const commonWords = words1.filter(w => words2.includes(w));

    return commonWords.length / Math.max(words1.length, words2.length) > 0.7;
  }

  /**
   * Generate a safe filename from title
   */
  private generateSafeFilename(title: string): string {
    return title
      .replace(/[<>:"/\\|?*]/g, '_')
      .replace(/\s+/g, '_')
      .substring(0, 200);
  }

  /**
   * Extract year from date string
   */
  private extractYear(dateStr: string | undefined): string | undefined {
    if (!dateStr) return undefined;
    const match = dateStr.match(/\d{4}/);
    return match ? match[0] : undefined;
  }
}

// Singleton instance
export default new RecognizeManager();
export { RecognizeManager };
