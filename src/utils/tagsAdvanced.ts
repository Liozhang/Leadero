/**
 * Zotero Tags Advanced Integration
 *
 * Advanced tag operations including batch, similarity, and auto-merge
 */

import { log } from "./logger";

/**
 * Tag similarity result
 */
export interface TagSimilarityResult {
  tag1: string;
  tag2: string;
  similarity: number;
  suggestedMerge: string;
}

/**
 * Tag group
 */
export interface TagGroup {
  name: string;
  tags: string[];
  count: number;
}

/**
 * Tags advanced manager
 */
class TagsAdvancedManager {
  /**
   * Batch tag items
   */
  async batchTagItems(
    itemIDs: number[],
    tags: string[],
    mode: "add" | "remove" | "replace" = "add"
  ): Promise<number> {
    let affected = 0;

    for (const itemID of itemIDs) {
      try {
        const item = Zotero.Items.get(itemID);
        if (!item) continue;

        if (mode === "replace") {
          // Clear existing tags and add new ones
          const currentTags = item.getTags();
          for (const tag of currentTags) {
            item.removeTag(tag.tag);
          }
          for (const tag of tags) {
            item.addTag(tag);
          }
        } else {
          for (const tag of tags) {
            if (mode === "add") {
              item.addTag(tag);
            } else if (mode === "remove") {
              item.removeTag(tag);
            }
          }
        }

        await item.saveTx();
        affected++;
      } catch (e) {
        log(`Failed to ${mode} tags on item ${itemID}:`, e);
      }
    }

    log(`${mode} tags on ${affected}/${itemIDs.length} items`);
    return affected;
  }

  /**
   * Get tag groups (frequently co-occurring tags)
   */
  async getTagGroups(
    libraryID?: number,
    minCooccurrence: number = 3
  ): Promise<TagGroup[]> {
    try {
      // Get all items
      const items = await Zotero.Items.getAll(
        libraryID || Zotero.Libraries.userLibraryID
      );

      // Count co-occurrences
      const cooccurrences: Map<string, Map<string, number>> = new Map();

      for (const item of items) {
        const tags = item.getTags().map(t => t.tag);
        for (let i = 0; i < tags.length; i++) {
          for (let j = i + 1; j < tags.length; j++) {
            const tag1 = tags[i];
            const tag2 = tags[j];

            if (!cooccurrences.has(tag1)) {
              cooccurrences.set(tag1, new Map());
            }
            if (!cooccurrences.has(tag2)) {
              cooccurrences.set(tag2, new Map());
            }

            cooccurrences.get(tag1)!.set(tag2, (cooccurrences.get(tag1)!.get(tag2) || 0) + 1);
            cooccurrences.get(tag2)!.set(tag1, (cooccurrences.get(tag2)!.get(tag1) || 0) + 1);
          }
        }
      }

      // Build groups from highly co-occurring tags
      const processedTags = new Set<string>();
      const groups: TagGroup[] = [];

      for (const [tag1, related] of cooccurrences) {
        if (processedTags.has(tag1)) continue;

        const groupTags: string[] = [tag1];
        processedTags.add(tag1);

        for (const [tag2, count] of related) {
          if (count >= minCooccurrence && !processedTags.has(tag2)) {
            groupTags.push(tag2);
            processedTags.add(tag2);
          }
        }

        if (groupTags.length > 1) {
          groups.push({
            name: groupTags[0], // Use first tag as group name
            tags: groupTags,
            count: groupTags.length,
          });
        }
      }

      return groups.sort((a, b) => b.count - a.count);
    } catch (e) {
      log("Failed to get tag groups:", e);
      return [];
    }
  }

  /**
   * Calculate tag similarity
   */
  async getSimilarTags(
    tag1: string,
    threshold: number = 0.5
  ): Promise<TagSimilarityResult[]> {
    const results: TagSimilarityResult[] = [];
    const tag1Lower = tag1.toLowerCase();

    // Get all tags - Zotero.Tags.getAll returns an array of TagJson objects
    const tags = await Zotero.Tags.getAll(
      Zotero.Libraries.userLibraryID
    ) as any[];

    for (const tagData of tags) {
      const tag2 = tagData.tag;
      if (tag1 === tag2) continue;

      const tag2Lower = tag2.toLowerCase();
      const similarity = this.calculateSimilarity(tag1Lower, tag2Lower);

      if (similarity >= threshold) {
        results.push({
          tag1,
          tag2,
          similarity,
          suggestedMerge: this.suggestMergeName(tag1, tag2),
        });
      }
    }

    return results.sort((a, b) => b.similarity - a.similarity);
  }

  /**
   * Calculate string similarity (Levenshtein distance)
   */
  private calculateSimilarity(str1: string, str2: string): number {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;

    if (longer.length === 0) return 1;

    const distance = this.levenshteinDistance(longer, shorter);
    return (longer.length - distance) / longer.length;
  }

  /**
   * Levenshtein distance calculation
   */
  private levenshteinDistance(str1: string, str2: string): number {
    const matrix = [];

    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[str2.length][str1.length];
  }

  /**
   * Suggest merged tag name
   */
  private suggestMergeName(tag1: string, tag2: string): string {
    // If one is a substring of the other, use the longer
    if (tag1.toLowerCase().includes(tag2.toLowerCase())) {
      return tag1;
    }
    if (tag2.toLowerCase().includes(tag1.toLowerCase())) {
      return tag2;
    }

    // If they're similar, use the first alphabetically
    return tag1 < tag2 ? tag1 : tag2;
  }

  /**
   * Merge duplicate/similar tags
   */
  async mergeTags(
    tags: string[],
    targetTag: string,
    libraryID?: number
  ): Promise<number> {
    let merged = 0;

    try {
      const items = await Zotero.Items.getAll(
        libraryID || Zotero.Libraries.userLibraryID
      );

      for (const item of items) {
        const currentTags = item.getTags().map(t => t.tag);
        let hasChanges = false;

        // Check if item has any of the tags to merge
        for (const tag of tags) {
          if (currentTags.includes(tag) && tag !== targetTag) {
            item.removeTag(tag);
            item.addTag(targetTag);
            hasChanges = true;
            merged++;
          }
        }

        if (hasChanges) {
          await item.saveTx();
        }
      }

      log(`Merged ${merged} tag instances into "${targetTag}"`);
      return merged;
    } catch (e) {
      log("Failed to merge tags:", e);
      return 0;
    }
  }

  /**
   * Auto-merge similar tags
   */
  async autoMergeSimilarTags(
    similarityThreshold: number = 0.8,
    dryRun: boolean = false
  ): Promise<Array<{ tags: string[]; suggestedName: string }>> {
    const mergeSuggestions: Array<{ tags: string[]; suggestedName: string }> = [];
    const processedTags = new Set<string>();

    const allTags = await Zotero.Tags.getAll(
      Zotero.Libraries.userLibraryID
    ) as any[];

    const tagList = allTags.map(t => t.tag);

    for (const tag1 of tagList) {
      if (processedTags.has(tag1)) continue;

      const similarTags = await this.getSimilarTags(tag1, similarityThreshold);

      if (similarTags.length > 0) {
        const tagsToMerge = [tag1, ...similarTags.map(s => s.tag2)];
        const suggestedName = similarTags[0].suggestedMerge;

        if (!dryRun) {
          await this.mergeTags(tagsToMerge, suggestedName);
        }

        mergeSuggestions.push({
          tags: tagsToMerge,
          suggestedName,
        });

        processedTags.add(tag1);
        for (const t of similarTags) {
          processedTags.add(t.tag2);
        }
      }
    }

    return mergeSuggestions;
  }

  /**
   * Rename tag globally
   */
  async renameTag(oldName: string, newName: string): Promise<number> {
    let renamed = 0;

    try {
      const allTags = await Zotero.Tags.getAll(
        Zotero.Libraries.userLibraryID
      ) as any[];

      // Find the tag ID
      let tagID: number | null = null;
      for (const tagData of allTags) {
        if (tagData.tag === oldName) {
          tagID = tagData.id;
          break;
        }
      }

      if (tagID === null) {
        log(`Tag "${oldName}" not found`);
        return 0;
      }

      // Rename the tag - Zotero.Tags.rename expects (tagID, newName, libraryID?)
      await (Zotero.Tags as any).rename(tagID, newName, Zotero.Libraries.userLibraryID);
      renamed++;

      log(`Renamed tag "${oldName}" to "${newName}"`);
      return renamed;
    } catch (e) {
      log(`Failed to rename tag "${oldName}":`, e);
      return 0;
    }
  }

  /**
   * Get tag colors in use
   */
  async getTagColors(): Promise<Map<string, number>> {
    try {
      const Tags = Zotero.Tags;
      if (!Tags) return new Map();

      const allTags = await Tags.getAll(
        Zotero.Libraries.userLibraryID
      ) as any[];

      const colors = new Map<string, number>();

      for (const tagData of allTags) {
        // getColor expects (tagID, libraryID)
        const color = await (Tags as any).getColor(tagData.id, Zotero.Libraries.userLibraryID);
        if (color) {
          colors.set(tagData.tag, color);
        }
      }

      return colors;
    } catch (e) {
      log("Failed to get tag colors:", e);
      return new Map();
    }
  }

  /**
   * Import tags from file (JSON/CSV)
   */
  async importTags(
    filePath: string,
    format: "json" | "csv" = "json"
  ): Promise<number> {
    try {
      // Note: filePicker is in the same directory (utils/)
      const { importFromFile } = await import("./filePicker");
      const content = await importFromFile([
        { name: "JSON", extensions: ["json"] },
        { name: "CSV", extensions: ["csv"] },
      ]);

      if (!content) return 0;

      let tagItemMap: Map<string, number[]> = new Map();

      if (format === "json") {
        const data = JSON.parse(content);
        if (data.tags) {
          // Format: { tags: [{ tag: "tag1", items: [1, 2, 3] }] }
          for (const entry of data.tags) {
            tagItemMap.set(entry.tag, entry.items || []);
          }
        }
      } else if (format === "csv") {
        // CSV format: tag,itemID1,itemID2,...
        const lines = content.split("\n");
        for (const line of lines) {
          const parts = line.split(",");
          const tag = parts[0];
          const itemIDs = parts.slice(1).map((id: string) => parseInt(id.trim())).filter((id: number) => !isNaN(id));
          tagItemMap.set(tag, itemIDs);
        }
      }

      // Apply tags
      let applied = 0;
      for (const [tag, itemIDs] of tagItemMap) {
        applied += await this.batchTagItems(itemIDs, [tag]);
      }

      log(`Imported tags for ${applied} items`);
      return applied;
    } catch (e) {
      log("Failed to import tags:", e);
      return 0;
    }
  }

  /**
   * Export tags to file
   */
  async exportTags(
    itemIDs?: number[],
    format: "json" | "csv" = "json"
  ): Promise<string | null> {
    try {
      const items = itemIDs
        ? await Zotero.Items.getAsync(itemIDs)
        : await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      // Collect all tags with their items
      const tagItems: Map<string, Set<number>> = new Map();

      for (const item of items) {
        const tags = item.getTags();
        for (const tag of tags) {
          if (!tagItems.has(tag.tag)) {
            tagItems.set(tag.tag, new Set());
          }
          tagItems.get(tag.tag)!.add(item.id);
        }
      }

      let content: string;

      if (format === "json") {
        const data = {
          exportDate: new Date().toISOString(),
          tags: Array.from(tagItems.entries()).map(([tag, items]) => ({
            tag,
            items: Array.from(items),
          })),
        };
        content = JSON.stringify(data, null, 2);
      } else {
        // CSV format
        const lines = ["tag,itemIDs"];
        for (const [tag, items] of tagItems) {
          lines.push(`${tag},${Array.from(items).join(",")}`);
        }
        content = lines.join("\n");
      }

      return content;
    } catch (e) {
      log("Failed to export tags:", e);
      return null;
    }
  }
}

// Singleton instance
const tagsAdvancedManager = new TagsAdvancedManager();

// Export
export default tagsAdvancedManager;
export { TagsAdvancedManager };
