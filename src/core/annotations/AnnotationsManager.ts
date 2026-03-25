/**
 * Zotero Annotations API Integration
 *
 * Advanced annotation operations including page queries, bulk operations, and analytics
 */

import { log } from "../../utils/logger";

/**
 * Annotation type
 */
export type AnnotationType = "highlight" | "note" | "image" | "underline";

/**
 * Annotation statistics
 */
export interface AnnotationStats {
  total: number;
  byType: Record<AnnotationType, number>;
  byPage: Record<number, number>;
  averagePerPage: number;
  byColor: Record<string, number>;
}

/**
 * Annotation summary for analysis
 */
export interface AnnotationSummary {
  itemID: number;
  attachmentID?: number;
  annotations: Array<{
    id: string;
    type: AnnotationType;
    page: number;
    text?: string;
    comment?: string;
    color?: string;
    position?: { pageIndex: number; rects: any[] };
  }>;
  stats: AnnotationStats;
}

/**
 * Annotations manager
 */
class AnnotationsManager {
  /**
   * Get all annotations for an item (including attachments)
   */
  async getItemAnnotations(itemID: number): Promise<Zotero.Item[]> {
    try {
      const item = Zotero.Items.get(itemID);
      if (!item) return [];

      const annotations: Zotero.Item[] = [];

      // Get direct annotations (if item is an attachment)
      if (item.isAttachment()) {
        const childIDs = item.getNotes();
        const childAnnotations = await Zotero.Items.getAsync(childIDs);
        for (const child of childAnnotations) {
          if (child.isAnnotation()) {
            annotations.push(child);
          }
        }
      } else {
        // Item is a regular item, get annotations from its attachments
        const attachmentIDs = item.getAttachments();
        for (const attID of attachmentIDs) {
          const attachment = await Zotero.Items.getAsync(attID);
          if (attachment && attachment.isAttachment()) {
            const childIDs = attachment.getNotes();
            const childAnnotations = await Zotero.Items.getAsync(childIDs);
            for (const child of childAnnotations) {
              if (child.isAnnotation()) {
                annotations.push(child);
              }
            }
          }
        }
      }

      return annotations;
    } catch (e) {
      log(`Failed to get annotations for item ${itemID}:`, e);
      return [];
    }
  }

  /**
   * Get annotations on a specific page
   */
  async getAnnotationsOnPage(
    attachmentID: number,
    pageIndex: number
  ): Promise<Zotero.Item[]> {
    try {
      const attachment = await Zotero.Items.getAsync(attachmentID);
      if (!attachment || !attachment.isAttachment()) {
        return [];
      }

      const childIDs = attachment.getNotes();
      const allAnnotations = await Zotero.Items.getAsync(childIDs);

      const pageAnnotations: Zotero.Item[] = [];
      for (const ann of allAnnotations) {
        if (!ann.isAnnotation()) continue;

        // Check page index
        const page = (ann as any).page;
        if (page === pageIndex || page === String(pageIndex)) {
          pageAnnotations.push(ann);
        }
      }

      return pageAnnotations;
    } catch (e) {
      log(`Failed to get annotations on page ${pageIndex}:`, e);
      return [];
    }
  }

  /**
   * Get annotations by type
   */
  async getAnnotationsByType(
    itemID: number,
    type: AnnotationType
  ): Promise<Zotero.Item[]> {
    const allAnnotations = await this.getItemAnnotations(itemID);

    return allAnnotations.filter(ann => {
      const annType = (ann as any).annotationType;
      return annType === type;
    });
  }

  /**
   * Get highlight annotations
   */
  async getHighlights(itemID: number): Promise<Zotero.Item[]> {
    return await this.getAnnotationsByType(itemID, "highlight");
  }

  /**
   * Get note annotations
   */
  async getNoteAnnotations(itemID: number): Promise<Zotero.Item[]> {
    return await this.getAnnotationsByType(itemID, "note");
  }

  /**
   * Bulk update annotations
   */
  async bulkUpdate(
    annotationIDs: string[],
    updates: Partial<{
      color: string;
      text: string;
      comment: string;
    }>
  ): Promise<number> {
    let updated = 0;

    for (const id of annotationIDs) {
      try {
        const ann = await Zotero.Items.getAsync(parseInt(id));
        if (!ann || !ann.isAnnotation()) continue;

        if (updates.color) {
          (ann as any).color = updates.color;
        }
        if (updates.text !== undefined) {
          ann.setNote(updates.text);
        }
        if (updates.comment !== undefined) {
          (ann as any).comment = updates.comment;
        }

        await ann.saveTx();
        updated++;
      } catch (e) {
        log(`Failed to update annotation ${id}:`, e);
      }
    }

    log(`Updated ${updated}/${annotationIDs.length} annotations`);
    return updated;
  }

  /**
   * Bulk delete annotations
   */
  async bulkDelete(annotationIDs: string[]): Promise<number> {
    let deleted = 0;

    for (const id of annotationIDs) {
      try {
        const ann = await Zotero.Items.getAsync(parseInt(id));
        if (ann && ann.isAnnotation()) {
          await ann.eraseTx();
          deleted++;
        }
      } catch (e) {
        log(`Failed to delete annotation ${id}:`, e);
      }
    }

    log(`Deleted ${deleted}/${annotationIDs.length} annotations`);
    return deleted;
  }

  /**
   * Get annotation statistics
   */
  async getAnnotationStats(itemID: number): Promise<AnnotationStats> {
    const annotations = await this.getItemAnnotations(itemID);

    const byPage: Record<number, number> = {};
    const pageCount = new Set<number>();

    for (const ann of annotations) {
      const page = (ann as any).page;
      if (page !== undefined) {
        const pageNum = typeof page === "number" ? page : parseInt(page);
        byPage[pageNum] = (byPage[pageNum] || 0) + 1;
        pageCount.add(pageNum);
      }
    }

    const stats: AnnotationStats = {
      total: annotations.length,
      byType: {
        highlight: 0,
        note: 0,
        image: 0,
        underline: 0,
      },
      byPage,
      byColor: {},
      averagePerPage: pageCount.size > 0 ? annotations.length / pageCount.size : 0,
    };

    for (const ann of annotations) {
      const type = (ann as any).annotationType as AnnotationType;
      if (type && stats.byType[type] !== undefined) {
        stats.byType[type]++;
      }

      const color = (ann as any).color;
      if (color) {
        stats.byColor[color] = (stats.byColor[color] || 0) + 1;
      }
    }

    // Calculate average per page
    const pageNumbers = Object.keys(stats.byPage).map(Number);
    const totalPages = Math.max(pageNumbers.length, 1);
    stats.averagePerPage = stats.total / totalPages;

    return stats;
  }

  /**
   * Get annotation summary for AI analysis
   */
  async getAnnotationSummary(itemID: number): Promise<AnnotationSummary> {
    const annotations = await this.getItemAnnotations(itemID);
    const stats = await this.getAnnotationStats(itemID);

    const summaryAnnotations = annotations.map(ann => ({
      id: String(ann.id),
      type: (ann as any).annotationType as AnnotationType,
      page: (ann as any).page || 0,
      text: ann.getNote() || "",
      comment: (ann as any).comment || "",
      color: (ann as any).color || "",
      position: (ann as any).position,
    }));

    return {
      itemID,
      annotations: summaryAnnotations,
      stats,
    };
  }

  /**
   * Extract all highlighted text from an item
   */
  async extractHighlights(itemID: number): Promise<string[]> {
    const highlights = await this.getHighlights(itemID);
    const texts: string[] = [];

    for (const highlight of highlights) {
      const text = highlight.getNote();
      if (text) {
        texts.push(text);
      }
    }

    return texts;
  }

  /**
   * Search annotations by text content
   */
  async searchAnnotations(
    itemID: number,
    query: string,
    caseSensitive: boolean = false
  ): Promise<Zotero.Item[]> {
    const annotations = await this.getItemAnnotations(itemID);
    const searchQuery = caseSensitive ? query : query.toLowerCase();

    return annotations.filter(ann => {
      const text = ann.getNote() || "";
      const comment = (ann as any).comment || "";
      const content = caseSensitive ? text + comment : (text + comment).toLowerCase();

      return content.includes(searchQuery);
    });
  }

  /**
   * Sync annotation positions (useful after PDF modifications)
   */
  async syncPositions(attachmentID: number): Promise<boolean> {
    try {
      // Zotero 8 has built-in position sync
      const attachment = await Zotero.Items.getAsync(attachmentID);
      if (!attachment || !attachment.isAttachment()) {
        return false;
      }

      // Force position recalculation
      const annotations = await this.getItemAnnotations(attachmentID);

      for (const ann of annotations) {
        // This will trigger Zotero to recalculate positions
        await ann.saveTx();
      }

      log(`Synced positions for ${annotations.length} annotations`);
      return true;
    } catch (e) {
      log(`Failed to sync positions for attachment ${attachmentID}:`, e);
      return false;
    }
  }

  /**
   * Export annotations as JSON
   */
  async exportAnnotationsJSON(itemID: number): Promise<object | null> {
    const summary = await this.getAnnotationSummary(itemID);

    return {
      itemID,
      itemCount: summary.annotations.length,
      stats: summary.stats,
      annotations: summary.annotations,
      exportedAt: new Date().toISOString(),
    };
  }

  /**
   * Export annotations as Markdown
   */
  async exportAnnotationsMarkdown(itemID: number): Promise<string> {
    const summary = await this.getAnnotationSummary(itemID);
    const lines: string[] = [];

    lines.push(`# Annotations for Item ${itemID}\n`);
    lines.push(`**Total Annotations:** ${summary.stats.total}\n`);
    lines.push(`**Highlights:** ${summary.stats.byType.highlight}\n`);
    lines.push(`**Notes:** ${summary.stats.byType.note}\n`);
    lines.push(`**Average per page:** ${summary.stats.averagePerPage.toFixed(1)}\n`);
    lines.push(`---\n`);

    // Group by page
    const byPage = new Map<number, typeof summary.annotations[0][]>();
    for (const ann of summary.annotations) {
      if (!byPage.has(ann.page)) {
        byPage.set(ann.page, []);
      }
      byPage.get(ann.page)!.push(ann);
    }

    // Output by page
    const sortedPages = Array.from(byPage.keys()).sort((a, b) => a - b);
    for (const page of sortedPages) {
      lines.push(`## Page ${page}\n`);

      for (const ann of byPage.get(page)!) {
        if (ann.type === "highlight" && ann.text) {
          lines.push(`> ${ann.text}\n`);
        } else if (ann.type === "note" && (ann.text || ann.comment)) {
          lines.push(`**Note:** ${ann.text || ann.comment}\n`);
        } else if (ann.comment) {
          lines.push(`**Comment:** ${ann.comment}\n`);
        }
      }
      lines.push("");
    }

    return lines.join("\n");
  }

  /**
   * Get reading progress based on annotations
   */
  async getReadingProgress(itemID: number): Promise<{
    totalPages: number;
    annotatedPages: number;
    progressPercent: number;
  }> {
    const stats = await this.getAnnotationStats(itemID);
    const totalPages = Object.keys(stats.byPage).length;
    const annotatedPages = Object.values(stats.byPage).filter(count => count > 0).length;

    return {
      totalPages,
      annotatedPages,
      progressPercent: totalPages > 0 ? (annotatedPages / totalPages) * 100 : 0,
    };
  }

  /**
   * Find most annotated pages
   */
  async getMostAnnotatedPages(
    itemID: number,
    limit: number = 5
  ): Promise<Array<{ page: number; count: number }>> {
    const stats = await this.getAnnotationStats(itemID);

    return Object.entries(stats.byPage)
      .map(([page, count]) => ({ page: parseInt(page), count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * Merge overlapping highlights
   */
  async mergeOverlappingHighlights(itemID: number): Promise<number> {
    const highlights = await this.getHighlights(itemID);
    let merged = 0;

    // Group by page
    const byPage = new Map<number, Zotero.Item[]>();
    for (const highlight of highlights) {
      const page = (highlight as any).page || 0;
      if (!byPage.has(page)) {
        byPage.set(page, []);
      }
      byPage.get(page)!.push(highlight);
    }

    // For each page, find and merge overlapping highlights
    for (const [page, pageHighlights] of byPage) {
      // Sort by position
      pageHighlights.sort((a, b) => {
        const posA = (a as any).position?.rects?.[0]?.[0] || 0;
        const posB = (b as any).position?.rects?.[0]?.[0] || 0;
        return posA - posB;
      });

      // Check for overlaps and merge
      for (let i = 0; i < pageHighlights.length - 1; i++) {
        const current = pageHighlights[i];
        const next = pageHighlights[i + 1];

        const currentEnd = (current as any).position?.rects?.[0]?.[2] || 0;
        const nextStart = (next as any).position?.rects?.[0]?.[0] || 0;

        // If overlapping (with some tolerance)
        if (currentEnd > nextStart - 10) {
          // Merge by combining text and deleting next
          const currentText = current.getNote() || "";
          const nextText = next.getNote() || "";
          current.setNote(currentText + " " + nextText);

          await next.eraseTx();
          merged++;
        }
      }
    }

    log(`Merged ${merged} overlapping highlights for item ${itemID}`);
    return merged;
  }

  /**
   * Color-code annotations by type
   */
  async colorCodeByType(
    itemID: number,
    colorMap: Record<AnnotationType, string>
  ): Promise<number> {
    const annotations = await this.getItemAnnotations(itemID);
    let updated = 0;

    for (const ann of annotations) {
      const type = (ann as any).annotationType as AnnotationType;
      const color = colorMap[type];

      if (color) {
        (ann as any).color = color;
        await ann.saveTx();
        updated++;
      }
    }

    log(`Color-coded ${updated} annotations for item ${itemID}`);
    return updated;
  }
}

// Singleton instance
const annotationsManager = new AnnotationsManager();

// Export
export default annotationsManager;
export { AnnotationsManager };
