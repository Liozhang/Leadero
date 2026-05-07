/**
 * Duplicate Detection & Management Skills
 *
 * Atomic skills for finding and merging duplicate items.
 * Uses Zotero.Duplicates module for detection and safe transaction-based merging.
 *
 * @module core/skill/builtin/duplicateSkills
 */

import DuplicateAdapter from "../../zotero/duplicateAdapter";
import type { DuplicateSet } from "../../../types/duplicates";

// Context not used in these simple wrappers
type SkillContext = any;
type SkillResult = { success: boolean; data?: any; error?: string };

export const duplicateSkills = {
  /**
   * find-duplicates
   *
   * Find potential duplicate items in the library.
   *
   * Matching criteria (Zotero's algorithm):
   * - DOI exact match (highest priority)
   * - ISBN exact match (books)
   * - Title + year similarity (fuzzy)
   *
   * @param args: { libraryID?: number, limit?: number }
   * @returns SkillResult with array of duplicate sets
   */
  async "find-duplicates"(
    args: { libraryID?: number; limit?: number },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { libraryID = 0, limit = 50 } = args;

    try {
      const sets = await DuplicateAdapter.findDuplicates(libraryID, limit);

      return {
        success: true,
        data: {
          count: sets.length,
          sets: sets.map(set => ({
            setID: set.setID,
            similarity: set.similarity,
            items: set.items.map(item => ({
              id: item.id,
              key: item.key,
              title: item.title,
              year: item.year,
              doi: item.doi,
              isbn: item.isbn,
              itemType: item.itemType,
              url: item.url,
              creators: item.creators.map(c => c.name),
            })),
          })),
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to find duplicates",
      };
    }
  },

  /**
   * merge-duplicates
   *
   * Merge two items, keeping the primary and migrating data from secondary.
   *
   * **Side effects (destructive)**:
   * - Deletes secondaryItemID permanently
   * - Migrates attachments from secondary to primary
   * - Migrates notes from secondary to primary
   * - Merges tags (deduplicated)
   * - Adds secondary's collections to primary
   *
   * **IMPORTANT**: This operation cannot be undone. AI should confirm
   * with the user before calling, showing which items will be merged.
   *
   * @param args: {
   *   primaryItemID: number,
   *   secondaryItemID: number,
   *   mergeAttachments?: boolean,
   *   mergeNotes?: boolean,
   *   mergeTags?: boolean
   * }
   * @returns SkillResult with merged item ID
   */
  async "merge-duplicates"(
    args: {
      primaryItemID: number;
      secondaryItemID: number;
      mergeAttachments?: boolean;
      mergeNotes?: boolean;
      mergeTags?: boolean;
    },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { primaryItemID, secondaryItemID, mergeAttachments, mergeNotes, mergeTags } = args;

    // Validate
    if (!primaryItemID || !secondaryItemID) {
      return {
        success: false,
        error: "Both primaryItemID and secondaryItemID are required",
      };
    }

    if (primaryItemID === secondaryItemID) {
      return {
        success: false,
        error: "Cannot merge an item with itself",
      };
    }

    try {
      const result = await DuplicateAdapter.mergeItems(primaryItemID, secondaryItemID, {
        mergeAttachments,
        mergeNotes,
        mergeTags,
      });

      if (result.success && result.primaryItemID) {
        return {
          success: true,
          data: {
            primaryItemID: result.primaryItemID,
            message: `Successfully merged item ${secondaryItemID} into ${primaryItemID}`,
          },
        };
      }

      return {
        success: false,
        error: result.error || "Merge failed",
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to merge items",
      };
    }
  },

  /**
   * duplicates-get-for-item
   *
   * Get the duplicate set that contains a specific item.
   * Useful for showing user which items are duplicates of the one they're viewing.
   *
   * @param args: { itemID: number }
   * @returns SkillResult with duplicate set or null if not a duplicate
   */
  async "duplicates-get-for-item"(
    args: { itemID: number },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { itemID } = args;

    if (!itemID) {
      return {
        success: false,
        error: "itemID is required",
      };
    }

    try {
      const set = await DuplicateAdapter.getDuplicatesForItem(itemID);

      if (!set) {
        return {
          success: true,
          data: { isDuplicate: false, set: null },
        };
      }

      return {
        success: true,
        data: {
          isDuplicate: true,
          set: {
            setID: set.setID,
            similarity: set.similarity,
            items: set.items.map(item => ({
              id: item.id,
              key: item.key,
              title: item.title,
              year: item.year,
              doi: item.doi,
              creators: item.creators.map(c => c.name),
              itemType: item.itemType,
            })),
          },
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to get duplicates for item",
      };
    }
  },
};

export default duplicateSkills;
