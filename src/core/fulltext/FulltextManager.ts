/**
 * Zotero.Fulltext API Integration
 *
 * Comprehensive full-text indexing and search management for Zotero items
 * including PDFs, notes, and other content types.
 */

import { log, logError } from "../../utils/logger";

/**
 * Fulltext indexing statistics
 */
export interface FulltextIndexStats {
  indexedItems: number;
  totalPages: number;
  totalWords: number;
}

/**
 * PDF search result
 */
export interface PDFSearchResult {
  page: number;
  content: string;
}

/**
 * Note search result
 */
export interface NoteSearchResult {
  noteID: number;
  excerpt: string;
}

/**
 * Indexing task status
 */
interface IndexingTask {
  itemID: number;
  status: "pending" | "indexing" | "completed" | "cancelled";
  startedAt?: number;
}

/**
 * Fulltext Manager
 *
 * Manages full-text indexing and search operations for Zotero items.
 * Provides batch indexing, content search, and index management capabilities.
 */
class FulltextManager {
  private initialized = false;
  private indexingQueue: Map<number, IndexingTask> = new Map();
  private indexingInProgress = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Check if Fulltext API is available
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Zotero.Fulltext API not available");
      return;
    }

    this.initialized = true;
    log("FulltextManager initialized");
  }

  // ========================================================================
  // Index Management
  // ========================================================================

  /**
   * Index a single item
   * @param itemID - The item ID to index
   * @returns True if indexing was successful
   */
  async indexItem(itemID: number): Promise<boolean> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return false;
    }

    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item) {
        logError(`Item ${itemID} not found`);
        return false;
      }

      // Check if item is indexable
      if (!this.isItemIndexable(item)) {
        log(`Item ${itemID} is not indexable`);
        return false;
      }

      // Index based on item type
      if (item.isNote()) {
        await this.indexNote(itemID);
      } else if (item.isAttachment()) {
        await this.indexPDF(itemID);
      } else {
        // For regular items, index their attachments
        const attachments = await item.getAttachments();
        for (const attachmentID of attachments) {
          await this.indexPDF(attachmentID);
        }
      }

      log(`Successfully indexed item ${itemID}`);
      return true;
    } catch (e) {
      logError(`Failed to index item ${itemID}:`, e);
      return false;
    }
  }

  /**
   * Index multiple items in batch
   * @param itemIDs - Array of item IDs to index
   * @returns Number of successfully indexed items
   */
  async indexItems(itemIDs: number[]): Promise<number> {
    let successCount = 0;

    for (const itemID of itemIDs) {
      const result = await this.indexItem(itemID);
      if (result) {
        successCount++;
      }
    }

    log(`Batch indexing completed: ${successCount}/${itemIDs.length} items indexed`);
    return successCount;
  }

  /**
   * Index all items in the library
   * @returns Number of successfully indexed items
   */
  async indexAll(): Promise<number> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return 0;
    }

    try {
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const itemIDs = (allItems as Zotero.Item[]).map((item) => item.id);

      log(`Starting full library indexing for ${itemIDs.length} items`);
      return await this.indexItems(itemIDs);
    } catch (e) {
      logError("Failed to index all items:", e);
      return 0;
    }
  }

  /**
   * Index a PDF attachment
   * @param attachmentID - The attachment item ID
   * @returns True if indexing was successful
   */
  async indexPDF(attachmentID: number): Promise<boolean> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return false;
    }

    try {
      const item = await Zotero.Items.getAsync(attachmentID);
      if (!item || !item.isAttachment()) {
        logError(`Item ${attachmentID} is not an attachment`);
        return false;
      }

      // Check if it's a PDF
      if (item.attachmentContentType !== "application/pdf") {
        log(`Attachment ${attachmentID} is not a PDF`);
        return false;
      }

      // Get the file path
      const filePath = await item.getFilePath();
      if (!filePath) {
        logError(`Could not get file path for attachment ${attachmentID}`);
        return false;
      }

      // Index the PDF content
      await Fulltext.indexItem(attachmentID, filePath);

      log(`Successfully indexed PDF ${attachmentID}`);
      return true;
    } catch (e) {
      logError(`Failed to index PDF ${attachmentID}:`, e);
      return false;
    }
  }

  // ========================================================================
  // Content Indexing
  // ========================================================================

  /**
   * Index words for an item
   * @param itemID - The item ID
   * @param content - Optional content to index
   */
  async indexWords(itemID: number, content?: string): Promise<void> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return;
    }

    try {
      if (!content) {
        // Try to get content from the item
        const item = await Zotero.Items.getAsync(itemID);
        if (!item) {
          logError(`Item ${itemID} not found`);
          return;
        }

        // Extract content based on item type
        if (item.isNote()) {
          content = item.getNote();
        } else if (item.isRegularItem()) {
          // Index fields
          const fields = ["title", "abstractNote", "description"];
          const contents: string[] = [];
          for (const field of fields) {
            const value = item.getField(field);
            if (value) {
              contents.push(value);
            }
          }
          content = contents.join(" ");
        }
      }

      if (!content) {
        log(`No content to index for item ${itemID}`);
        return;
      }

      // Index the words
      await Fulltext.indexWords(itemID, content);
      log(`Successfully indexed words for item ${itemID}`);
    } catch (e) {
      logError(`Failed to index words for item ${itemID}:`, e);
    }
  }

  /**
   * Index HTML content
   * @param html - The HTML content to index
   * @param itemID - The item ID
   */
  async indexHTML(html: string, itemID: number): Promise<void> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return;
    }

    try {
      // Strip HTML tags and get plain text
      const text = this.htmlToText(html);
      await this.indexWords(itemID, text);
      log(`Successfully indexed HTML content for item ${itemID}`);
    } catch (e) {
      logError(`Failed to index HTML for item ${itemID}:`, e);
    }
  }

  /**
   * Index a note
   * @param noteID - The note item ID
   */
  async indexNote(noteID: number): Promise<void> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return;
    }

    try {
      const note = await Zotero.Items.getAsync(noteID);
      if (!note || !note.isNote()) {
        logError(`Item ${noteID} is not a note`);
        return;
      }

      const noteContent = note.getNote();
      await this.indexHTML(noteContent, noteID);
      log(`Successfully indexed note ${noteID}`);
    } catch (e) {
      logError(`Failed to index note ${noteID}:`, e);
    }
  }

  // ========================================================================
  // Index Clearing
  // ========================================================================

  /**
   * Clear index for a specific item
   * @param itemID - The item ID
   */
  async clearItemIndex(itemID: number): Promise<void> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return;
    }

    try {
      await Fulltext.clearItemWords(itemID);
      log(`Cleared index for item ${itemID}`);
    } catch (e) {
      logError(`Failed to clear index for item ${itemID}:`, e);
    }
  }

  /**
   * Clear all fulltext indexes
   */
  async clearAllIndexes(): Promise<void> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return;
    }

    try {
      await Fulltext.clearAllWords();
      log("Cleared all fulltext indexes");
    } catch (e) {
      logError("Failed to clear all indexes:", e);
    }
  }

  /**
   * Clear index for a PDF attachment
   * @param attachmentID - The attachment item ID
   */
  async clearPDFIndex(attachmentID: number): Promise<void> {
    await this.clearItemIndex(attachmentID);
  }

  // ========================================================================
  // Search Functions
  // ========================================================================

  /**
   * Search within a PDF attachment
   * @param attachmentID - The attachment item ID
   * @param query - The search query
   * @returns Array of search results with page numbers
   */
  async searchInPDF(
    attachmentID: number,
    query: string
  ): Promise<PDFSearchResult[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return [];
    }

    try {
      const item = await Zotero.Items.getAsync(attachmentID);
      if (!item || !item.isAttachment()) {
        logError(`Item ${attachmentID} is not an attachment`);
        return [];
      }

      // Get fulltext content
      const content = await Fulltext.getItemContent(attachmentID);
      if (!content) {
        log(`No fulltext content available for attachment ${attachmentID}`);
        return [];
      }

      // Get page metadata if available
      const pages = await Fulltext.getItemPages(attachmentID);
      const results: PDFSearchResult[] = [];

      if (pages && pages.length > 0) {
        // Search page by page
        for (let i = 0; i < pages.length; i++) {
          const pageContent = pages[i];
          if (pageContent.toLowerCase().includes(query.toLowerCase())) {
            results.push({
              page: i + 1,
              content: pageContent,
            });
          }
        }
      } else {
        // No page information, return entire content
        results.push({
          page: 1,
          content: content,
        });
      }

      log(`Found ${results.length} pages matching "${query}" in PDF ${attachmentID}`);
      return results;
    } catch (e) {
      logError(`Failed to search in PDF ${attachmentID}:`, e);
      return [];
    }
  }

  /**
   * Search within notes
   * @param query - The search query
   * @param libraryID - Optional library ID to limit search
   * @returns Array of note search results
   */
  async searchInNotes(
    query: string,
    libraryID?: number
  ): Promise<NoteSearchResult[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return [];
    }

    try {
      const libID = libraryID || Zotero.Libraries.userLibraryID;
      const allItems = await Zotero.Items.getAll(libID);
      const notes = (allItems as Zotero.Item[]).filter((item) => item.isNote());

      const results: NoteSearchResult[] = [];
      const queryLower = query.toLowerCase();

      for (const note of notes) {
        const noteID = note.id;
        const content = await Fulltext.getItemContent(noteID);

        if (content && content.toLowerCase().includes(queryLower)) {
          // Extract excerpt around the match
          const excerpt = this.extractExcerpt(content, query);
          results.push({
            noteID,
            excerpt,
          });
        }
      }

      log(`Found ${results.length} notes matching "${query}"`);
      return results;
    } catch (e) {
      logError("Failed to search in notes:", e);
      return [];
    }
  }

  /**
   * Search within specific item fields
   * @param field - The field to search in
   * @param query - The search query
   * @returns Array of item IDs matching the query
   */
  async searchInFields(field: string, query: string): Promise<number[]> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      logError("Fulltext API not available");
      return [];
    }

    try {
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const items = allItems as Zotero.Item[];
      const queryLower = query.toLowerCase();

      const matchingIDs: number[] = [];

      for (const item of items) {
        const value = item.getField(field);
        if (value && value.toLowerCase().includes(queryLower)) {
          matchingIDs.push(item.id);
        }
      }

      log(`Found ${matchingIDs.length} items with "${query}" in field "${field}"`);
      return matchingIDs;
    } catch (e) {
      logError(`Failed to search in field "${field}":`, e);
      return [];
    }
  }

  // ========================================================================
  // Index Status
  // ========================================================================

  /**
   * Check if an item is indexed
   * @param itemID - The item ID
   * @returns True if the item has indexed content
   */
  isIndexed(itemID: number): boolean {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return false;
    }

    try {
      return Fulltext.getItemContent(itemID) !== null;
    } catch (e) {
      return false;
    }
  }

  /**
   * Get indexing statistics
   * @returns Index statistics including counts
   */
  getIndexStats(): FulltextIndexStats {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return {
        indexedItems: 0,
        totalPages: 0,
        totalWords: 0,
      };
    }

    try {
      // Note: These are approximate values as Zotero doesn't expose exact stats
      const indexedItems = Fulltext.getIndexedItems()?.length || 0;

      return {
        indexedItems,
        totalPages: 0, // Would need additional API calls
        totalWords: 0, // Would need additional API calls
      };
    } catch (e) {
      logError("Failed to get index stats:", e);
      return {
        indexedItems: 0,
        totalPages: 0,
        totalWords: 0,
      };
    }
  }

  /**
   * Get the count of indexed items
   * @returns Number of indexed items
   */
  async getIndexedItemCount(): Promise<number> {
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) {
      return 0;
    }

    try {
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const items = allItems as Zotero.Item[];
      let indexedCount = 0;

      for (const item of items) {
        if (this.isIndexed(item.id)) {
          indexedCount++;
        }
      }

      return indexedCount;
    } catch (e) {
      logError("Failed to get indexed item count:", e);
      return 0;
    }
  }

  // ========================================================================
  // Index Scheduling
  // ========================================================================

  /**
   * Schedule items for indexing
   * @param itemIDs - Array of item IDs to schedule
   */
  async scheduleIndexing(itemIDs: number[]): Promise<void> {
    for (const itemID of itemIDs) {
      if (!this.indexingQueue.has(itemID)) {
        this.indexingQueue.set(itemID, {
          itemID,
          status: "pending",
        });
      }
    }

    log(`Scheduled ${itemIDs.length} items for indexing`);

    // Start processing if not already running
    if (!this.indexingInProgress) {
      this.processIndexingQueue();
    }
  }

  /**
   * Cancel indexing for a specific item
   * @param itemID - The item ID
   * @returns True if cancellation was successful
   */
  async cancelIndexing(itemID: number): Promise<boolean> {
    const task = this.indexingQueue.get(itemID);

    if (!task) {
      return false;
    }

    if (task.status === "pending") {
      this.indexingQueue.delete(itemID);
      log(`Cancelled indexing for item ${itemID}`);
      return true;
    }

    if (task.status === "indexing") {
      task.status = "cancelled";
      log(`Marked indexing for item ${itemID} as cancelled`);
      return true;
    }

    return false;
  }

  /**
   * Process the indexing queue
   */
  private async processIndexingQueue(): Promise<void> {
    if (this.indexingInProgress) {
      return;
    }

    this.indexingInProgress = true;

    try {
      for (const [itemID, task] of this.indexingQueue) {
        if (task.status === "cancelled") {
          this.indexingQueue.delete(itemID);
          continue;
        }

        task.status = "indexing";
        task.startedAt = Date.now();

        await this.indexItem(itemID);

        // Mark as completed unless it was cancelled during indexing
        if (task.status === "indexing") {
          task.status = "completed";
          this.indexingQueue.delete(itemID);
        }
      }
    } finally {
      this.indexingInProgress = false;
    }
  }

  // ========================================================================
  // Helper Methods
  // ========================================================================

  /**
   * Check if an item is indexable
   * @param item - The Zotero item
   * @returns True if the item can be indexed
   */
  private isItemIndexable(item: Zotero.Item): boolean {
    return (
      item.isNote() ||
      item.isAttachment() ||
      item.isRegularItem()
    );
  }

  /**
   * Convert HTML to plain text
   * @param html - The HTML content
   * @returns Plain text
   */
  private htmlToText(html: string): string {
    // Remove HTML tags
    let text = html.replace(/<[^>]+>/g, " ");
    // Decode HTML entities
    text = text.replace(/&nbsp;/g, " ");
    text = text.replace(/&amp;/g, "&");
    text = text.replace(/&lt;/g, "<");
    text = text.replace(/&gt;/g, ">");
    text = text.replace(/&quot;/g, '"');
    text = text.replace(/&#39;/g, "'");
    // Normalize whitespace
    text = text.replace(/\s+/g, " ").trim();
    return text;
  }

  /**
   * Extract an excerpt around a search term
   * @param content - The full content
   * @param query - The search query
   * @param contextLength - Length of context around the match
   * @returns An excerpt with context
   */
  private extractExcerpt(
    content: string,
    query: string,
    contextLength: number = 150
  ): string {
    const queryLower = query.toLowerCase();
    const contentLower = content.toLowerCase();
    const index = contentLower.indexOf(queryLower);

    if (index === -1) {
      return content.substring(0, Math.min(content.length, contextLength * 2));
    }

    const start = Math.max(0, index - contextLength);
    const end = Math.min(content.length, index + query.length + contextLength);

    let excerpt = content.substring(start, end);

    // Add ellipsis if truncated
    if (start > 0) {
      excerpt = "..." + excerpt;
    }
    if (end < content.length) {
      excerpt = excerpt + "...";
    }

    return excerpt;
  }
}

// Singleton instance
export default new FulltextManager();
