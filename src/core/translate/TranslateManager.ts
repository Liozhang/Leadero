/**
 * Zotero.Translate API Manager
 *
 * Manages Zotero translators for web scraping, metadata extraction, and recognition.
 * Provides unified interface for translator management, URL recognition, and translation queue.
 */

import MetadataExtractor, { MetadataExtractionResult } from "../metadata/MetadataExtractor";

export interface TranslatorInfo {
  translatorID: string;
  name: string;
  label: string;
  type: string;
  target: string;
  lastUpdated: string;
  code: string;
  runMode: string;
}

export interface AvailableTranslator {
  name: string;
  type: string;
  target: string;
}

export interface SearchResult {
  id: string;
  label: string;
}

export interface QueueItem {
  itemID: number;
  url: string;
  status: "pending" | "processing" | "completed" | "failed";
  result?: MetadataExtractionResult;
  error?: string;
  addedAt: number;
}

export interface QueueStatus {
  pending: number;
  processing: number;
  total: number;
}

class TranslateManager {
  private initialized = false;
  private activeTranslatorID: string | null = null;
  private translatorCache: Map<string, TranslatorInfo[]> = new Map();
  private translationQueue: Map<number, QueueItem> = new Map();
  private processingQueue = false;
  private maxConcurrent = 3;
  private cacheTimeout = 10 * 60 * 1000; // 10 minutes

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Check if Zotero.Translate API is available
    const Translate = (Zotero as any).Translate;
    if (!Translate) {
      return;
    }

    this.initialized = true;
  }

  // ============================================
  // ============================================

  /**
   * Get all available translators
   * @returns Array of available translator information
   */
  async getAvailableTranslators(): Promise<AvailableTranslator[]> {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.getTranslators) {
        return [];
      }

      const cacheKey = "all";
      const cached = this.translatorCache.get(cacheKey);
      if (cached && Date.now() - (cached[0] as any).timestamp < this.cacheTimeout) {
        return cached.map((t: any) => ({
          name: t.label || t.name,
          type: t.type || "web",
          target: t.target,
        }));
      }

      const translators = await Translate.getTranslators();

      const result: AvailableTranslator[] = translators.map((trans: any) => ({
        name: trans.label,
        type: trans.type || trans.targetType || "web",
        target: trans.target,
      }));

      (translators as any).timestamp = Date.now();
      this.translatorCache.set(cacheKey, translators);

      return result;
    } catch (error) {
      return [];
    }
  }

  /**
   * Get detailed information about a specific translator
   * @param translatorID - The translator ID
   * @returns Translator information or null if not found
   */
  async getTranslatorInfo(translatorID: string): Promise<{ name: string; target: string } | null> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.getTranslatorInfo) {
        return null;
      }

      const info = await Translate.getTranslatorInfo(translatorID);

      if (!info) {
        return null;
      }

      return {
        name: info.label,
        target: info.target,
      };
    } catch (error) {
      return null;
    }
  }

  /**
   * Search for translators by query
   * @param query - Search query string
   * @returns Array of matching translators
   */
  async searchTranslators(query: string): Promise<SearchResult[]> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.getTranslators) {
        return [];
      }

      const translators = await Translate.getTranslators();

      const results = translators
        .filter((trans: any) => {
          const label = trans.label?.toLowerCase() || "";
          const target = trans.target?.toLowerCase() || "";
          const queryLower = query.toLowerCase();

          return label.includes(queryLower) || target.includes(queryLower);
        })
        .map((trans: any) => ({
          id: trans.translatorID,
          label: trans.label,
        }));

      return results;
    } catch (error) {
      return [];
    }
  }

  // ============================================
  // ============================================

  /**
   * Recognize metadata from a URL
   * @param url - The URL to recognize
   * @returns Recognition result
   */
  async recognizeFromURL(url: string): Promise<MetadataExtractionResult> {
    if (!this.initialized) {
      await this.initialize();
    }


    try {
      // Use MetadataExtractor for URL recognition
      const result = await MetadataExtractor.extract("url", url);

      if (result.success) {
      } else {
      }

      return result;
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Batch recognize multiple URLs
   * @param urls - Array of URLs to recognize
   * @returns Array of recognition results with their URLs
   */
  async recognizeBatch(urls: string[]): Promise<Array<{ url: string; result: MetadataExtractionResult }>> {

    const results: Array<{ url: string; result: MetadataExtractionResult }> = [];

    // Process in batches to limit concurrent operations
    for (let i = 0; i < urls.length; i += this.maxConcurrent) {
      const batch = urls.slice(i, i + this.maxConcurrent);

      const batchResults = await Promise.all(
        batch.map(async (url) => {
          const result = await this.recognizeFromURL(url);
          return { url, result };
        })
      );

      results.push(...batchResults);

      if (i + this.maxConcurrent < urls.length) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    const successCount = results.filter((r) => r.result.success).length;

    return results;
  }

  /**
   * Detect item type from URL
   * @param url - The URL to analyze
   * @returns Detected item type
   */
  async detectType(url: string): Promise<string> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.search) {
        return "unknown";
      }

      // Search for matching translators
      const translators = await Translate.search(url);

      if (!translators || translators.length === 0) {
        return "unknown";
      }

      // Get the item type from the first translator
      const translator = translators[0];
      const itemType = translator.itemType || "webpage";

      return itemType;
    } catch (error) {
      return "unknown";
    }
  }

  // ============================================
  // ============================================

  /**
   * Set the active translator for future operations
   * @param translatorID - The translator ID to set as active
   */
  setTranslator(translatorID: string): void {
    this.activeTranslatorID = translatorID;
  }

  /**
   * Get the currently active translator ID
   * @returns The active translator ID or null
   */
  getActiveTranslator(): string {
    return this.activeTranslatorID || "";
  }

  clearActiveTranslator(): void {
    this.activeTranslatorID = null;
  }

  // ============================================
  // ============================================

  /**
   * Add items to the translation queue
   * @param items - Array of items with itemID and URL
   */
  async addToTranslateQueue(items: Array<{ itemID: number; url: string }>): Promise<void> {

    for (const item of items) {
      const queueItem: QueueItem = {
        itemID: item.itemID,
        url: item.url,
        status: "pending",
        addedAt: Date.now(),
      };

      this.translationQueue.set(item.itemID, queueItem);
    }

  }

  async processQueue(): Promise<void> {
    if (this.processingQueue) {
      return;
    }

    this.processingQueue = true;

    try {
      const pendingItems = Array.from(this.translationQueue.values()).filter(
        (item) => item.status === "pending"
      );


      for (let i = 0; i < pendingItems.length; i += this.maxConcurrent) {
        const batch = pendingItems.slice(i, i + this.maxConcurrent);

        await Promise.all(
          batch.map(async (queueItem) => {
            queueItem.status = "processing";
            const item = this.translationQueue.get(queueItem.itemID);
            if (item) {
              item.status = "processing";
            }

            try {
              const result = await this.recognizeFromURL(queueItem.url);

              queueItem.status = result.success ? "completed" : "failed";
              queueItem.result = result;

              if (item) {
                item.status = queueItem.status;
                item.result = result;
              }

              if (result.success) {
              } else {
              }
            } catch (error) {
              queueItem.status = "failed";
              queueItem.error = (error as Error).message;

              if (item) {
                item.status = "failed";
                item.error = (error as Error).message;
              }

            }
          })
        );

        if (i + this.maxConcurrent < pendingItems.length) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

    } catch (error) {
      Zotero.debug("[Leadero] Translation queue error: " + error);
    } finally {
      this.processingQueue = false;
    }
  }

  /**
   * Get current queue status
   * @returns Queue status information
   */
  getQueueStatus(): QueueStatus {
    const items = Array.from(this.translationQueue.values());

    return {
      pending: items.filter((item) => item.status === "pending").length,
      processing: items.filter((item) => item.status === "processing").length,
      total: items.length,
    };
  }

  /**
   * Get a specific queue item
   * @param itemID - The item ID
   * @returns Queue item or undefined
   */
  getQueueItem(itemID: number): QueueItem | undefined {
    return this.translationQueue.get(itemID);
  }

  /**
   * Remove an item from the queue
   * @param itemID - The item ID to remove
   */
  removeFromQueue(itemID: number): void {
    this.translationQueue.delete(itemID);
  }

  clearQueue(): void {
    this.translationQueue.clear();
  }

  // ============================================
  // Auto-detection Integration
  // ============================================

  /**
   * Auto-detect input type and recognize metadata
   * @param input - Input string (URL, DOI, ISBN, etc.)
   * @returns Recognition result
   */
  async autoDetectAndRecognize(input: string): Promise<MetadataExtractionResult> {

    try {
      // Use MetadataExtractor's auto-detect
      const result = await MetadataExtractor.autoDetect(input);

      if (result.success) {
      } else {
      }

      return result;
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Recognize metadata by ISBN
   * @param isbn - The ISBN string
   * @returns Recognition result
   */
  async recognizeByISBN(isbn: string): Promise<MetadataExtractionResult> {

    try {
      const cleanISBN = isbn.replace(/[^0-9X]/gi, "");

      if (!cleanISBN) {
        return {
          success: false,
          error: "Invalid ISBN format",
        };
      }

      const result = await MetadataExtractor.extract("isbn", cleanISBN);

      if (result.success) {
      } else {
      }

      return result;
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Recognize metadata by DOI
   * @param doi - The DOI string
   * @returns Recognition result
   */
  async recognizeByDOI(doi: string): Promise<MetadataExtractionResult> {

    try {
      let cleanDOI = doi.trim();

      if (cleanDOI.includes("doi.org/")) {
        cleanDOI = cleanDOI.split("doi.org/")[1];
      }

      if (!cleanDOI) {
        return {
          success: false,
          error: "Invalid DOI format",
        };
      }

      const result = await MetadataExtractor.extract("doi", cleanDOI);

      if (result.success) {
      } else {
      }

      return result;
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  // ============================================
  // ============================================

  /**
   * Import a translator by ID
   * @param translatorID - The translator ID to import
   * @returns True if successful
   */
  async importTranslator(translatorID: string): Promise<boolean> {

    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.import) {
        return false;
      }

      const success = await Translate.import(translatorID);

      if (success) {

        this.translatorCache.clear();
      } else {
      }

      return success;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get translators by item type
   * @param itemType - The item type to filter by
   * @returns Array of translator IDs
   */
  async getTranslatorsByType(itemType: string): Promise<string[]> {
    try {
      const translators = await this.getAvailableTranslators();

      const filtered = translators
        .filter((t) => t.type.toLowerCase() === itemType.toLowerCase())
        .map((t) => t.name); // Use name as ID since we don't have translatorID

      return filtered;
    } catch (error) {
      return [];
    }
  }

  /**
   * Get all translator types
   * @returns Array of unique translator types
   */
  async getTranslatorTypes(): Promise<string[]> {
    try {
      const translators = await this.getAvailableTranslators();

      const types = Array.from(new Set(translators.map((t) => t.type)));

      return types;
    } catch (error) {
      return [];
    }
  }

  /**
   * Test a translator with a URL
   * @param translatorID - The translator ID to test
   * @param url - The URL to test with
   * @returns Test result
   */
  async testTranslator(translatorID: string, url: string): Promise<{ success: boolean; message: string }> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.test) {
        return {
          success: false,
          message: "Translate.test not available",
        };
      }

      const result = await Translate.test(translatorID, url);

      if (result) {
        return {
          success: true,
          message: "Translator test successful",
        };
      } else {
        return {
          success: false,
          message: "Translator test failed",
        };
      }
    } catch (error) {
      return {
        success: false,
        message: `Error testing translator: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Update translators from remote repository
   * @returns Number of updated translators
   */
  async updateTranslators(): Promise<number> {
    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.updateTranslators) {
        return 0;
      }

      const count = await Translate.updateTranslators();

      this.translatorCache.clear();

      return count;
    } catch (error) {
      return 0;
    }
  }

  clearCache(): void {
    this.translatorCache.clear();
  }

  getCacheSize(): number {
    return this.translatorCache.size;
  }
}

const translateManager = new TranslateManager();

export default translateManager;
export { TranslateManager };
