/**
 * Retraction Detection Skills
 *
 * Atomic skills for checking if papers have been retracted.
 * Uses Zotero.Retractions module which queries the Retraction Watch Database.
 *
 * @module core/skill/builtin/retractionSkills
 */

import RetractionAdapter from "../../zotero/retractionAdapter";

// Context not used in these simple wrappers
type SkillContext = any;
type SkillResult = { success: boolean; data?: any; error?: string };

export const retractionSkills = {
  /**
   * retractions-check
   *
   * Check a single item for retraction status.
   *
   * Matching is attempted via (in order):
   * 1. DOI exact match
   * 2. PMID exact match
   * 3. URL exact match
   * 4. Title fuzzy match (less reliable)
   *
   * @param args: { itemId: number }
   * @returns SkillResult with retraction status
   */
  async "retractions-check"(
    args: { itemId: number },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { itemId } = args;

    if (!itemId) {
      return {
        success: false,
        error: "itemId is required",
      };
    }

    try {
      const status = await RetractionAdapter.checkItem(itemId);

      if (status.isRetracted) {
        return {
          success: true,
          data: {
            isRetracted: true,
            reason: status.reason,
            source: status.source,
            itemId,
          },
        };
      }

      return {
        success: true,
        data: {
          isRetracted: false,
          itemId,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to check retraction status",
      };
    }
  },

  /**
   * retractions-scan-library
   *
   * Scan an entire library (or collection) for retracted items.
   *
   * This is a long-running operation that may take minutes for large libraries.
   * The function reports progress internally but returns only final results.
   * For real-time progress, consider using as an Agent task with maxIterations.
   *
   * @param args: { libraryID?: number, collectionId?: number }
   * @returns SkillResult with scan results
   */
  async "retractions-scan-library"(
    args: { libraryID?: number; collectionId?: number },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { libraryID = 0, collectionId } = args;

    try {
      // If collectionId provided, scan only that collection's items
      if (collectionId) {
        const collection = await Zotero.Collections.get(collectionId);
        if (!collection) {
          return {
            success: false,
            error: `Collection ${collectionId} not found`,
          };
        }

        const items = await collection.getItems();
        const itemIDs = items.map(item => item.id);

        const results = await RetractionAdapter.checkItemsBatch(itemIDs);
        const retracted: any[] = [];

        for (const item of items) {
          const status = results.get(item.id);
          if (status?.isRetracted) {
            retracted.push({
              id: item.id,
              key: item.key,
              title: item.title || "",
              doi: item.DOI || null,
              pmid: item.PMID || null,
              reason: status.reason,
              source: status.source,
            });
          }
        }

        return {
          success: true,
          data: {
            total: items.length,
            retracted: retracted.length,
            items: retracted,
            scope: { type: "collection", collectionId },
          },
        };
      }

      // Scan entire library
      const result = await RetractionAdapter.scanLibrary(libraryID);

      return {
        success: true,
        data: {
          total: result.total,
          retracted: result.retracted,
          items: result.items,
          scope: { type: "library", libraryID },
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to scan library for retractions",
      };
    }
  },

  /**
   * retractions-lookup
   *
   * Look up retraction status by identifier (DOI or PMID).
   * Useful when checking before importing a new item.
   *
   * @param args: { identifier: string }  // DOI or PMID
   * @returns SkillResult with retraction status
   */
  async "retractions-lookup"(
    args: { identifier: string },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { identifier } = args;

    if (!identifier) {
      return {
        success: false,
        error: "identifier (DOI or PMID) is required",
      };
    }

    try {
      const status = await RetractionAdapter.lookupByIdentifier(identifier);

      if (!status) {
        return {
          success: true,
          data: {
            isRetracted: false,
            message: `No retraction record found for ${identifier}`,
          },
        };
      }

      return {
        success: true,
        data: {
          isRetracted: status.isRetracted,
          reason: status.reason,
          source: status.source,
          identifier,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to lookup retraction",
      };
    }
  },
};

export default retractionSkills;
