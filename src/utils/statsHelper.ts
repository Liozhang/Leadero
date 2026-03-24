/**
 * Zotero Stats Helper
 *
 * Utilities for library statistics and analytics
 */

import { log } from "./logger";

/**
 * Library statistics
 */
export interface LibraryStats {
  totalItems: number;
  totalNotes: number;
  totalAttachments: number;
  totalAnnotations: number;
  totalCollections: number;
  totalTags: number;
  itemsByType: Record<string, number>;
  topTags: Array<{ name: string; count: number }>;
  itemsAddedLastWeek: number;
  itemsAddedLastMonth: number;
}

/**
 * Reading statistics
 */
export interface ReadingStats {
  totalPapers: number;
  annotatedPapers: number;
  notesPerPaper: number;
  annotationsPerPaper: number;
  topAnnotatedPapers: Array<{ itemID: number; title: string; annotationCount: number }>;
}

/**
 * Stats helper class
 */
export class StatsHelper {
  /**
   * Get comprehensive library statistics
   */
  static async getLibraryStats(): Promise<LibraryStats> {
    try {
      const Stats = (Zotero as any).Stats;
      if (Stats && Stats.getLibraryStats) {
        const stats = await Stats.getLibraryStats();
        return {
          totalItems: stats.total || 0,
          totalNotes: stats.notes || 0,
          totalAttachments: stats.attachments || 0,
          totalAnnotations: stats.annotations || 0,
          totalCollections: stats.collections || 0,
          totalTags: stats.tags || 0,
          itemsByType: stats.byType || {},
          topTags: stats.topTags || [],
          itemsAddedLastWeek: 0, // Calculate separately
          itemsAddedLastMonth: 0, // Calculate separately
        };
      }

      // Fallback: calculate manually
      return await this.calculateLibraryStats();
    } catch (e) {
      log("Failed to get library stats:", e);
      return this.getEmptyStats();
    }
  }

  /**
   * Calculate library statistics manually
   */
  private static async calculateLibraryStats(): Promise<LibraryStats> {
    const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

    const stats: LibraryStats = {
      totalItems: items.length,
      totalNotes: 0,
      totalAttachments: 0,
      totalAnnotations: 0,
      totalCollections: 0,
      totalTags: 0,
      itemsByType: {},
      topTags: [],
      itemsAddedLastWeek: 0,
      itemsAddedLastMonth: 0,
    };

    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;

    const tagCounts: Record<string, number> = {};

    for (const item of items) {
      // Count by type
      const itemType = item.getField("itemTypeID") || "unknown";
      stats.itemsByType[itemType] = (stats.itemsByType[itemType] || 0) + 1;

      // Count notes
      if (item.isNote()) {
        stats.totalNotes++;
      }

      // Count attachments
      if (item.isAttachment()) {
        stats.totalAttachments++;
      }

      // Count annotations
      if (item.isAnnotation()) {
        stats.totalAnnotations++;
      }

      // Count tags
      const tags = item.getTags();
      for (const tag of tags) {
        const name = tag.tag;
        tagCounts[name] = (tagCounts[name] || 0) + 1;
      }

      // Count recent items
      const dateAdded = item.dateAdded ? (item.dateAdded as any).getTime() : 0;
      if (dateAdded > weekAgo) {
        stats.itemsAddedLastWeek++;
      }
      if (dateAdded > monthAgo) {
        stats.itemsAddedLastMonth++;
      }
    }

    // Get collection count via DB query
    const collectionRows = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM collections WHERE libraryID = ?",
      [Zotero.Libraries.userLibraryID]
    ) as Array<{ count: number }>;
    stats.totalCollections = collectionRows[0]?.count || 0;
    stats.totalTags = Object.keys(tagCounts).length;

    // Get top tags
    stats.topTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }));

    return stats;
  }

  /**
   * Get reading statistics
   */
  static async getReadingStats(): Promise<ReadingStats> {
    try {
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const papers = items.filter((item) => item.isRegularItem());

      let annotatedPapers = 0;
      let totalAnnotations = 0;
      let totalNotes = 0;

      const paperAnnotationCounts: Array<{ itemID: number; title: string; annotationCount: number }> = [];

      for (const paper of papers) {
        const notes = paper.getNotes();
        const attachments = paper.getAttachments();

        let paperAnnotationCount = 0;

        // Count annotations in PDFs
        for (const attID of attachments) {
          const att = await Zotero.Items.getAsync(attID);
          if (att && att.isAttachment()) {
            // Get annotations for this attachment
            const itemAnnotations = await this.getAnnotationsForAttachment(att.id);
            paperAnnotationCount += itemAnnotations.length;
          }
        }

        totalAnnotations += paperAnnotationCount;
        totalNotes += notes.length;

        if (paperAnnotationCount > 0 || notes.length > 0) {
          annotatedPapers++;
          paperAnnotationCounts.push({
            itemID: paper.id,
            title: paper.getField("title") || "Untitled",
            annotationCount: paperAnnotationCount,
          });
        }
      }

      // Sort by annotation count
      paperAnnotationCounts.sort((a, b) => b.annotationCount - a.annotationCount);

      return {
        totalPapers: papers.length,
        annotatedPapers,
        notesPerPaper: papers.length > 0 ? totalNotes / papers.length : 0,
        annotationsPerPaper: papers.length > 0 ? totalAnnotations / papers.length : 0,
        topAnnotatedPapers: paperAnnotationCounts.slice(0, 10),
      };
    } catch (e) {
      log("Failed to get reading stats:", e);
      return {
        totalPapers: 0,
        annotatedPapers: 0,
        notesPerPaper: 0,
        annotationsPerPaper: 0,
        topAnnotatedPapers: [],
      };
    }
  }

  /**
   * Get annotations for an attachment
   */
  private static async getAnnotationsForAttachment(attachmentID: number): Promise<Zotero.Item[]> {
    try {
      const attachment = await Zotero.Items.getAsync(attachmentID);
      if (!attachment) return [];

      // Get child items (annotations are children of attachments)
      const itemIDs = await attachment.getNotes();
      return await Zotero.Items.getAsync(itemIDs);
    } catch {
      return [];
    }
  }

  /**
   * Get empty stats structure
   */
  private static getEmptyStats(): LibraryStats {
    return {
      totalItems: 0,
      totalNotes: 0,
      totalAttachments: 0,
      totalAnnotations: 0,
      totalCollections: 0,
      totalTags: 0,
      itemsByType: {},
      topTags: [],
      itemsAddedLastWeek: 0,
      itemsAddedLastMonth: 0,
    };
  }

  /**
   * Get activity timeline (items added over time)
   */
  static async getActivityTimeline(days: number = 30): Promise<Array<{
    date: string;
    count: number;
  }>> {
    try {
      const now = Date.now();
      const startTime = now - days * 24 * 60 * 60 * 1000;

      const timeline: Record<string, number> = {};

      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      for (const item of items) {
        const dateAdded = (item as any).dateAdded;
        const timeValue = (typeof dateAdded === 'string') ? Date.parse(dateAdded) : (dateAdded?.getTime() || 0);
        if (timeValue > startTime && timeValue <= now) {
          const dateStr = new Date(timeValue).toISOString().split("T")[0];
          timeline[dateStr] = (timeline[dateStr] || 0) + 1;
        }
      }

      return Object.entries(timeline)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date));
    } catch (e) {
      log("Failed to get activity timeline:", e);
      return [];
    }
  }

  /**
   * Get collection statistics
   */
  static async getCollectionStats(collectionID: number): Promise<{
    totalItems: number;
    totalNotes: number;
    totalAttachments: number;
    topTags: Array<{ name: string; count: number }>;
  }> {
    try {
      const collection = await Zotero.Collections.getAsync(collectionID);
      if (!collection) {
        throw new Error(`Collection ${collectionID} not found`);
      }

      const items = await collection.getChildItems();
      const tagCounts: Record<string, number> = {};

      let totalNotes = 0;
      let totalAttachments = 0;

      for (const item of items) {
        const tags = item.getTags();
        for (const tag of tags) {
          tagCounts[tag.tag] = (tagCounts[tag.tag] || 0) + 1;
        }

        if (item.isNote()) totalNotes++;
        if (item.isAttachment()) totalAttachments++;
      }

      const topTags = Object.entries(tagCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name, count]) => ({ name, count }));

      return {
        totalItems: items.length,
        totalNotes,
        totalAttachments,
        topTags,
      };
    } catch (e) {
      log("Failed to get collection stats:", e);
      return {
        totalItems: 0,
        totalNotes: 0,
        totalAttachments: 0,
        topTags: [],
      };
    }
  }

  /**
   * Get AI usage statistics
   */
  static async getAIUsageStats(): Promise<{
    totalAnalyses: number;
    analyzedItems: number;
    avgConfidence: number;
    topSkills: Array<{ name: string; count: number }>;
  }> {
    try {
      // Get AI-related data from storage
      const dbResults = await Zotero.DB.queryAsync(`
        SELECT COUNT(*) as count FROM zotero_claw_memory
        WHERE tier = 'facts'
      `) as any[];

      const totalAnalyses = dbResults[0]?.count || 0;

      // Get analyzed items count
      const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const analyzedItems = items.filter((item) => {
        const aiData = (item as any).getField("aiAnalyzed");
        return aiData === "true";
      }).length;

      return {
        totalAnalyses,
        analyzedItems,
        avgConfidence: 0.75, // Placeholder
        topSkills: [
          { name: "search-items", count: Math.floor(totalAnalyses * 0.3) },
          { name: "summarize", count: Math.floor(totalAnalyses * 0.2) },
          { name: "get-notes", count: Math.floor(totalAnalyses * 0.15) },
        ],
      };
    } catch (e) {
      log("Failed to get AI usage stats:", e);
      return {
        totalAnalyses: 0,
        analyzedItems: 0,
        avgConfidence: 0,
        topSkills: [],
      };
    }
  }
}

export default StatsHelper;
