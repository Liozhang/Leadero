/**
 * Zotero.Translate API Manager
 *
 * Manages Zotero translators for web scraping, metadata extraction, and recognition.
 * Provides unified interface for translator management, URL recognition, and translation queue.
 */

import { log, logError } from "../../utils/logger";
import MetadataExtractor, { MetadataExtractionResult } from "../metadata/MetadataExtractor";

/**
 * Translator information interface
 */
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

/**
 * Available translator summary
 */
export interface AvailableTranslator {
  name: string;
  type: string;
  target: string;
}

/**
 * Search result for translators
 */
export interface SearchResult {
  id: string;
  label: string;
}

/**
 * Translation queue item
 */
export interface QueueItem {
  itemID: number;
  url: string;
  status: "pending" | "processing" | "completed" | "failed";
  result?: MetadataExtractionResult;
  error?: string;
  addedAt: number;
}

/**
 * Translation queue status
 */
export interface QueueStatus {
  pending: number;
  processing: number;
  total: number;
}

/**
 * TranslateManager - Comprehensive translator management
 */
class TranslateManager {
  private initialized = false;
  private activeTranslatorID: string | null = null;
  private translatorCache: Map<string, TranslatorInfo[]> = new Map();
  private translationQueue: Map<number, QueueItem> = new Map();
  private processingQueue = false;
  private maxConcurrent = 3;
  private cacheTimeout = 10 * 60 * 1000; // 10 minutes

  /**
   * Initialize the TranslateManager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Check if Zotero.Translate API is available
    const Translate = (Zotero as any).Translate;
    if (!Translate) {
      log("Zotero.Translate API not available");
      return;
    }

    log("Zotero.Translate API available");
    this.initialized = true;
    log("TranslateManager initialized");
  }

  // ============================================
  // Translator Management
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
        log("Translate.getTranslators not available");
        return [];
      }

      // Check cache
      const cacheKey = "all";
      const cached = this.translatorCache.get(cacheKey);
      if (cached && Date.now() - (cached[0] as any).timestamp < this.cacheTimeout) {
        log("Using cached translators list");
        return cached.map((t: any) => ({
          name: t.label || t.name,
          type: t.type || "web",
          target: t.target,
        }));
      }

      // Get all translators
      const translators = await Translate.getTranslators();

      const result: AvailableTranslator[] = translators.map((trans: any) => ({
        name: trans.label,
        type: trans.type || trans.targetType || "web",
        target: trans.target,
      }));

      // Cache with timestamp
      (translators as any).timestamp = Date.now();
      this.translatorCache.set(cacheKey, translators);

      log(`Found ${result.length} available translators`);
      return result;
    } catch (error) {
      logError("Error getting available translators:", error);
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
        log("Translate.getTranslatorInfo not available");
        return null;
      }

      const info = await Translate.getTranslatorInfo(translatorID);

      if (!info) {
        log(`Translator ${translatorID} not found`);
        return null;
      }

      return {
        name: info.label,
        target: info.target,
      };
    } catch (error) {
      logError(`Error getting translator info for ${translatorID}:`, error);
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
        log("Translate.getTranslators not available");
        return [];
      }

      const translators = await Translate.getTranslators();

      // Filter translators by query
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

      log(`Found ${results.length} translators matching "${query}"`);
      return results;
    } catch (error) {
      logError(`Error searching translators for "${query}":`, error);
      return [];
    }
  }

  // ============================================
  // Web Recognition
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

    log(`Recognizing from URL: ${url}`);

    try {
      // Use MetadataExtractor for URL recognition
      const result = await MetadataExtractor.extract("url", url);

      if (result.success) {
        log(`Successfully recognized URL: ${url}`);
      } else {
        log(`Failed to recognize URL: ${result.error || "Unknown error"}`);
      }

      return result;
    } catch (error) {
      logError(`Failed to recognize URL ${url}:`, error);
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
    log(`Batch recognizing ${urls.length} URLs`);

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

      // Small delay between batches
      if (i + this.maxConcurrent < urls.length) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    const successCount = results.filter((r) => r.result.success).length;
    log(`Batch recognition completed: ${successCount}/${results.length} successful`);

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
        log("Translate.search not available");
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

      log(`Detected type "${itemType}" for URL: ${url}`);
      return itemType;
    } catch (error) {
      logError(`Error detecting type for URL ${url}:`, error);
      return "unknown";
    }
  }

  // ============================================
  // Translator Settings
  // ============================================

  /**
   * Set the active translator for future operations
   * @param translatorID - The translator ID to set as active
   */
  setTranslator(translatorID: string): void {
    this.activeTranslatorID = translatorID;
    log(`Active translator set to: ${translatorID}`);
  }

  /**
   * Get the currently active translator ID
   * @returns The active translator ID or null
   */
  getActiveTranslator(): string {
    return this.activeTranslatorID || "";
  }

  /**
   * Clear the active translator
   */
  clearActiveTranslator(): void {
    this.activeTranslatorID = null;
    log("Active translator cleared");
  }

  // ============================================
  // Translation Queue
  // ============================================

  /**
   * Add items to the translation queue
   * @param items - Array of items with itemID and URL
   */
  async addToTranslateQueue(items: Array<{ itemID: number; url: string }>): Promise<void> {
    log(`Adding ${items.length} items to translation queue`);

    for (const item of items) {
      const queueItem: QueueItem = {
        itemID: item.itemID,
        url: item.url,
        status: "pending",
        addedAt: Date.now(),
      };

      this.translationQueue.set(item.itemID, queueItem);
    }

    log(`Translation queue now has ${this.translationQueue.size} items`);
  }

  /**
   * Process the translation queue
   */
  async processQueue(): Promise<void> {
    if (this.processingQueue) {
      log("Translation queue already processing");
      return;
    }

    this.processingQueue = true;
    log("Processing translation queue...");

    try {
      const pendingItems = Array.from(this.translationQueue.values()).filter(
        (item) => item.status === "pending"
      );

      log(`Processing ${pendingItems.length} pending items`);

      // Process in batches
      for (let i = 0; i < pendingItems.length; i += this.maxConcurrent) {
        const batch = pendingItems.slice(i, i + this.maxConcurrent);

        await Promise.all(
          batch.map(async (queueItem) => {
            // Update status to processing
            queueItem.status = "processing";
            const item = this.translationQueue.get(queueItem.itemID);
            if (item) {
              item.status = "processing";
            }

            try {
              // Perform translation
              const result = await this.recognizeFromURL(queueItem.url);

              // Update queue item with result
              queueItem.status = result.success ? "completed" : "failed";
              queueItem.result = result;

              if (item) {
                item.status = queueItem.status;
                item.result = result;
              }

              // Log result
              if (result.success) {
                log(`Successfully processed item ${queueItem.itemID}`);
              } else {
                log(`Failed to process item ${queueItem.itemID}: ${result.error || "Unknown error"}`);
              }
            } catch (error) {
              // Update queue item with error
              queueItem.status = "failed";
              queueItem.error = (error as Error).message;

              if (item) {
                item.status = "failed";
                item.error = (error as Error).message;
              }

              logError(`Error processing item ${queueItem.itemID}:`, error);
            }
          })
        );

        // Small delay between batches
        if (i + this.maxConcurrent < pendingItems.length) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      log("Translation queue processing completed");
    } catch (error) {
      logError("Error processing translation queue:", error);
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
    log(`Removed item ${itemID} from translation queue`);
  }

  /**
   * Clear the entire translation queue
   */
  clearQueue(): void {
    this.translationQueue.clear();
    log("Translation queue cleared");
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
    log(`Auto-detecting and recognizing: ${input}`);

    try {
      // Use MetadataExtractor's auto-detect
      const result = await MetadataExtractor.autoDetect(input);

      if (result.success) {
        log(`Auto-detected and recognized: ${input}`);
      } else {
        log(`Failed to auto-detect: ${result.error || "Unknown error"}`);
      }

      return result;
    } catch (error) {
      logError(`Error in auto-detect for ${input}:`, error);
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
    log(`Recognizing by ISBN: ${isbn}`);

    try {
      // Clean ISBN
      const cleanISBN = isbn.replace(/[^0-9X]/gi, "");

      if (!cleanISBN) {
        return {
          success: false,
          error: "Invalid ISBN format",
        };
      }

      // Use MetadataExtractor
      const result = await MetadataExtractor.extract("isbn", cleanISBN);

      if (result.success) {
        log(`Successfully recognized ISBN: ${cleanISBN}`);
      } else {
        log(`Failed to recognize ISBN: ${result.error || "Unknown error"}`);
      }

      return result;
    } catch (error) {
      logError(`Error recognizing ISBN ${isbn}:`, error);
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
    log(`Recognizing by DOI: ${doi}`);

    try {
      // Clean DOI
      let cleanDOI = doi.trim();

      // Remove URL prefix if present
      if (cleanDOI.includes("doi.org/")) {
        cleanDOI = cleanDOI.split("doi.org/")[1];
      }

      if (!cleanDOI) {
        return {
          success: false,
          error: "Invalid DOI format",
        };
      }

      // Use MetadataExtractor
      const result = await MetadataExtractor.extract("doi", cleanDOI);

      if (result.success) {
        log(`Successfully recognized DOI: ${cleanDOI}`);
      } else {
        log(`Failed to recognize DOI: ${result.error || "Unknown error"}`);
      }

      return result;
    } catch (error) {
      logError(`Error recognizing DOI ${doi}:`, error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  // ============================================
  // Helper Functions
  // ============================================

  /**
   * Import a translator by ID
   * @param translatorID - The translator ID to import
   * @returns True if successful
   */
  async importTranslator(translatorID: string): Promise<boolean> {
    log(`Importing translator: ${translatorID}`);

    try {
      const Translate = (Zotero as any).Translate;

      if (!Translate || !Translate.import) {
        log("Translate.import not available");
        return false;
      }

      // Import the translator
      const success = await Translate.import(translatorID);

      if (success) {
        log(`Successfully imported translator: ${translatorID}`);

        // Clear cache to force reload
        this.translatorCache.clear();
      } else {
        log(`Failed to import translator: ${translatorID}`);
      }

      return success;
    } catch (error) {
      logError(`Error importing translator ${translatorID}:`, error);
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

      // Filter by type
      const filtered = translators
        .filter((t) => t.type.toLowerCase() === itemType.toLowerCase())
        .map((t) => t.name); // Use name as ID since we don't have translatorID

      log(`Found ${filtered.length} translators for type "${itemType}"`);
      return filtered;
    } catch (error) {
      logError(`Error getting translators by type ${itemType}:`, error);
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

      log(`Found ${types.length} translator types`);
      return types;
    } catch (error) {
      logError("Error getting translator types:", error);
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
        log("Translate.updateTranslators not available");
        return 0;
      }

      const count = await Translate.updateTranslators();

      // Clear cache after update
      this.translatorCache.clear();

      log(`Updated ${count} translators`);
      return count;
    } catch (error) {
      logError("Error updating translators:", error);
      return 0;
    }
  }

  /**
   * Clear translator cache
   */
  clearCache(): void {
    this.translatorCache.clear();
    log("Translator cache cleared");
  }

  /**
   * Get cache size
   */
  getCacheSize(): number {
    return this.translatorCache.size;
  }
}

// Singleton instance
const translateManager = new TranslateManager();

// Export
export default translateManager;
export { TranslateManager };
