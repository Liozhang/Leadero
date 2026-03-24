/**
 * Zotero Tags Helper
 *
 * Utilities for tag management and color assignment
 */

import { log } from "./logger";

/**
 * Tag color information
 */
export interface TagColor {
  name: string;
  color: string;
  position?: number;
}

/**
 * Tags helper class
 */
export class TagsHelper {
  /**
   * Get color for a tag
   */
  static async getTagColor(tagName: string, itemID?: number): Promise<TagColor | null> {
    try {
      const Tags = (Zotero as any).Tags;
      if (!Tags || !Tags.getColor) {
        return null;
      }

      if (itemID) {
        const color = await Tags.getColor(itemID, tagName);
        if (color) {
          return {
            name: tagName,
            color: `rgb(${color.join(", ")})`,
          };
        }
      }

      // Try getting global color
      const allColors = await Tags.getAllColors();
      for (const itemColor of allColors) {
        const tag = itemColor.tags?.find((t: any) => t.tag === tagName);
        if (tag && itemColor.color) {
          return {
            name: tagName,
            color: `rgb(${itemColor.color.join(", ")})`,
          };
        }
      }

      return null;
    } catch (e) {
      log("Failed to get tag color:", e);
      return null;
    }
  }

  /**
   * Set color for a tag
   */
  static async setTagColor(
    tagName: string,
    color: number[], // [r, g, b]
    position?: number
  ): Promise<boolean> {
    try {
      const Tags = (Zotero as any).Tags;
      if (!Tags || !Tags.setColor) {
        log("Tags.setColor not available");
        return false;
      }

      await Tags.setColor(tagName, color, position);
      log(`Set color for tag "${tagName}": rgb(${color.join(", ")})`);
      return true;
    } catch (e) {
      log("Failed to set tag color:", e);
      return false;
    }
  }

  /**
   * Remove color from a tag
   */
  static async removeTagColor(tagName: string): Promise<boolean> {
    try {
      const Tags = (Zotero as any).Tags;
      if (!Tags || !Tags.setColor) {
        return false;
      }

      // Setting to null removes the color
      await Tags.setColor(tagName, null);
      return true;
    } catch (e) {
      log("Failed to remove tag color:", e);
      return false;
    }
  }

  /**
   * Get all colored tags
   */
  static async getColoredTags(): Promise<TagColor[]> {
    try {
      const Tags = (Zotero as any).Tags;
      if (!Tags || !Tags.getAllColors) {
        return [];
      }

      const allColors = await Tags.getAllColors();
      const result: TagColor[] = [];

      for (const itemColor of allColors) {
        if (itemColor.color && itemColor.tags) {
          const colorStr = `rgb(${itemColor.color.join(", ")})`;
          for (const tag of itemColor.tags) {
            result.push({
              name: tag.tag,
              color: colorStr,
              position: tag.position,
            });
          }
        }
      }

      return result;
    } catch (e) {
      log("Failed to get colored tags:", e);
      return [];
    }
  }

  /**
   * Assign automatic colors to tags based on frequency
   */
  static async autoColorTags(itemIDs?: number[]): Promise<void> {
    try {
      // Get tag frequency
      const tagFrequency = await this.getTagFrequency(itemIDs);

      // Color the top 10 most frequent tags
      const topTags = Object.entries(tagFrequency)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name]) => name);

      // Predefined nice colors
      const colors = [
        [255, 128, 0],    // Orange
        [0, 150, 200],    // Light Blue
        [150, 50, 200],   // Purple
        [200, 50, 50],    // Red
        [50, 200, 100],   // Green
        [255, 200, 0],    // Gold
        [100, 100, 255],  // Light Purple
        [255, 100, 150],  // Pink
        [50, 150, 150],   // Teal
        [200, 150, 50],   // Brown
      ];

      for (let i = 0; i < topTags.length; i++) {
        const existingColor = await this.getTagColor(topTags[i]);
        if (!existingColor) {
          await this.setTagColor(topTags[i], colors[i], i);
        }
      }

      log(`Auto-colored ${topTags.length} tags`);
    } catch (e) {
      log("Failed to auto-color tags:", e);
    }
  }

  /**
   * Get tag frequency (how many items use each tag)
   */
  static async getTagFrequency(itemIDs?: number[]): Promise<Record<string, number>> {
    try {
      const frequency: Record<string, number> = {};

      const items = itemIDs
        ? await Promise.all(itemIDs.map((id) => Zotero.Items.getAsync(id)))
        : await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);

      for (const item of items) {
        if (!item) continue;

        const tags = item.getTags();
        for (const tag of tags) {
          const name = tag.tag;
          frequency[name] = (frequency[name] || 0) + 1;
        }
      }

      return frequency;
    } catch (e) {
      log("Failed to get tag frequency:", e);
      return {};
    }
  }

  /**
   * Get AI-suggested tags for an item
   */
  static async getSuggestedTags(itemID: number): Promise<string[]> {
    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item) return [];

      // Check if item has AI-suggested tags stored
      const aiData = (item as any).getField("aiKeywords");
      if (aiData && typeof aiData === "string") {
        try {
          return JSON.parse(aiData);
        } catch {
          return aiData.split(",").map((t: string) => t.trim());
        }
      }

      return [];
    } catch (e) {
      log("Failed to get suggested tags:", e);
      return [];
    }
  }

  /**
   * Add AI-suggested tags to an item
   */
  static async addSuggestedTags(
    itemID: number,
    tags: string[]
  ): Promise<boolean> {
    try {
      const item = await Zotero.Items.getAsync(itemID);
      if (!item) return false;

      // Add tags to item
      for (const tag of tags) {
        item.addTag(tag);
      }

      await item.saveTx();

      // Store AI keywords for reference
      try {
        (item as any).setField("aiKeywords", JSON.stringify(tags));
      } catch {
        // Field might not exist, ignore
      }

      log(`Added ${tags.length} suggested tags to item ${itemID}`);
      return true;
    } catch (e) {
      log("Failed to add suggested tags:", e);
      return false;
    }
  }

  /**
   * Merge duplicate tags (case-insensitive)
   */
  static async mergeDuplicateTags(): Promise<number> {
    try {
      const Tags = (Zotero as any).Tags;
      if (!Tags || !Tags.getAllTagsWithinLibrary) {
        return 0;
      }

      const libraryID = Zotero.Libraries.userLibraryID;
      const allTags = await Tags.getAllTagsWithinLibrary(libraryID);

      // Group by lowercased name
      const groups: Record<string, string[]> = {};
      for (const tag of allTags) {
        const lower = tag.tag.toLowerCase();
        if (!groups[lower]) {
          groups[lower] = [];
        }
        groups[lower].push(tag.tag);
      }

      let merged = 0;

      // Merge groups with duplicates
      for (const [lower, variants] of Object.entries(groups)) {
        if (variants.length > 1) {
          // Use the most common variant as target
          const target = variants[0]; // First (probably most common)

          for (let i = 1; i < variants.length; i++) {
            const duplicate = variants[i];

            // Get all items with duplicate tag
            const items = await this.getTagItems(duplicate);

            // Replace with target tag
            for (const item of items) {
              item.removeTag(duplicate);
              item.addTag(target);
              await item.saveTx();
              merged++;
            }
          }

          log(`Merged ${variants.length - 1} variants of "${target}"`);
        }
      }

      return merged;
    } catch (e) {
      log("Failed to merge duplicate tags:", e);
      return 0;
    }
  }

  /**
   * Get items with a specific tag
   */
  static async getTagItems(tagName: string): Promise<Zotero.Item[]> {
    try {
      const search = new Zotero.Search();
      search.addCondition("tag", "is", tagName);
      const itemIDs = await search.search();
      return await Zotero.Items.getAsync(itemIDs);
    } catch (e) {
      log("Failed to get tag items:", e);
      return [];
    }
  }
}

export default TagsHelper;
