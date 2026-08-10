/**
 * Feed / Duplicate / Retraction handler forwards.
 *
 * Thin wrappers around three external tool modules:
 *   - ./../feedTools       (RSS)
 *   - ./../duplicateTools  (duplicate detection / merge)
 *   - ./../retractionTools (retraction watch lookups)
 *
 * The underlying modules already expose `execute(args, context)` handlers keyed
 * by tool-id. These wrappers exist because ToolManager dispatches via the flat
 * `executeTool` object using camelCase method names, while the external modules
 * are keyed by kebab-case tool-ids. Each wrapper performs the name translation
 * and passes `null` as context (the modules do not currently use it).
 *
 * `duplicatesMergeSet` is a multi-target variant: it fans a primary + N secondary
 * IDs across repeated `merge-duplicates` calls, aggregating per-item results.
 */

import feedTools from "../../feedTools";
import duplicateTools from "../../duplicateTools";
import retractionTools from "../../retractionTools";

const handlers = {
  async rssSubscribe(args: {
    url: string;
    name?: string;
    refreshHours?: number;
  }): Promise<any> {
    return feedTools["rss-subscribe"](args, null);
  },

  async rssListFeeds(_args: Record<string, never>): Promise<any> {
    return feedTools["rss-list-feeds"]({}, null);
  },

  async rssUpdateFeed(args: { feedKey: string }): Promise<any> {
    return feedTools["rss-update-feed"](args, null);
  },

  async rssListItems(args: {
    feedKey: string;
    maxItems?: number;
    unreadOnly?: boolean;
  }): Promise<any> {
    return feedTools["rss-list-items"](args, null);
  },

  async rssDiscoverFromUrl(args: { url: string }): Promise<any> {
    return feedTools["discover-rss-feeds"](args, null);
  },

  async rssScoreRelevance(args: {
    feedKey?: string;
    maxItems?: number;
    query?: string;
  }): Promise<any> {
    return feedTools["rss-score-relevance"](args, null);
  },

  async rssReadArticle(args: { url: string }): Promise<any> {
    return feedTools["rss-read-article"](args, null);
  },

  async duplicatesFind(args: { libraryID?: number; limit?: number }): Promise<any> {
    return duplicateTools["find-duplicates"](args, null);
  },

  async duplicatesMerge(args: {
    primaryItemID: number;
    secondaryItemID: number;
    mergeAttachments?: boolean;
    mergeNotes?: boolean;
    mergeTags?: boolean;
  }): Promise<any> {
    return duplicateTools["merge-duplicates"](args, null);
  },

  async duplicatesGetForItem(args: { itemID: number }): Promise<any> {
    return (duplicateTools as any)["duplicates-get-for-item"](args, null);
  },

  async duplicatesMergeSet(args: {
    primaryItemID: number;
    secondaryItemIDs: number[];
  }): Promise<any> {
    const { primaryItemID, secondaryItemIDs } = args;

    if (!primaryItemID || !secondaryItemIDs?.length) {
      return {
        success: false,
        error: "primaryItemID and at least one secondaryItemID are required",
      };
    }

    if (secondaryItemIDs.includes(primaryItemID)) {
      return {
        success: false,
        error: "secondaryItemIDs must not include primaryItemID",
      };
    }

    const results: Array<{ secondaryItemID: number; success: boolean; error?: string }> = [];
    for (const secondaryID of secondaryItemIDs) {
      try {
        const result = await duplicateTools["merge-duplicates"](
          { primaryItemID, secondaryItemID: secondaryID },
          null
        );
        results.push({
          secondaryItemID: secondaryID,
          success: result.success,
          error: result.error,
        });
      } catch (err: any) {
        results.push({
          secondaryItemID: secondaryID,
          success: false,
          error: err.message || "Unknown error",
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return {
      success: failed === 0,
      primaryItemID,
      totalMerged: succeeded,
      totalFailed: failed,
      results,
      message: failed === 0
        ? `Successfully merged ${succeeded} duplicate(s) into item ${primaryItemID}`
        : `Merged ${succeeded}/${secondaryItemIDs.length}, ${failed} failed`,
    };
  },

  async retractionsCheck(args: { itemId: number }): Promise<any> {
    return (retractionTools as any)["check-item-retraction"](args, null);
  },

  async retractionsScanLibrary(args: {
    libraryID?: number;
    collectionId?: number;
  }): Promise<any> {
    return (retractionTools as any)["scan-library-retractions"](args, null);
  },

  async retractionsLookup(args: { identifier: string }): Promise<any> {
    return retractionTools["retractions-lookup"](args, null);
  },
};

export default handlers;
