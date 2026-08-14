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
import FeedAdapter from "../../../../zotero/feedAdapter";
import duplicateTools from "../../duplicateTools";
import retractionTools from "../../retractionTools";
import batchHandlers from "../batch";

const handlers = {
  /**
   * `manage-duplicates` handler — duplicate lifecycle in one action-dispatch
   * tool. Absorbs find-duplicates / merge-duplicates / merge-duplicate-sets /
   * batch-merge-duplicates. Merges are irreversible and always confirm
   * (PermissionManager.ALWAYS_CONFIRM_ACTIONS); find is read-only.
   */
  async manageDuplicates(args: {
    action: "find" | "merge" | "mergeSet" | "autoMerge";
    libraryID?: number;
    limit?: number;
    primaryItemID?: number;
    secondaryItemID?: number;
    secondaryItemIDs?: number[];
    mergeAttachments?: boolean;
    mergeNotes?: boolean;
    mergeTags?: boolean;
    dryRun?: boolean;
  }): Promise<any> {
    switch (args.action) {
      case "find":
        return handlers.duplicatesFind({ libraryID: args.libraryID, limit: args.limit });
      case "merge": {
        if (!args.primaryItemID) throw new Error("primaryItemID is required for action=merge");
        if (!args.secondaryItemID) throw new Error("secondaryItemID is required for action=merge");
        return handlers.duplicatesMerge({
          primaryItemID: args.primaryItemID,
          secondaryItemID: args.secondaryItemID,
          mergeAttachments: args.mergeAttachments,
          mergeNotes: args.mergeNotes,
          mergeTags: args.mergeTags,
        });
      }
      case "mergeSet": {
        if (!args.primaryItemID) throw new Error("primaryItemID is required for action=mergeSet");
        if (!args.secondaryItemIDs?.length)
          throw new Error("secondaryItemIDs (non-empty) is required for action=mergeSet");
        return handlers.duplicatesMergeSet({
          primaryItemID: args.primaryItemID,
          secondaryItemIDs: args.secondaryItemIDs,
        });
      }
      case "autoMerge":
        return (batchHandlers as any).mergeAllDuplicates({
          libraryID: args.libraryID,
          dryRun: args.dryRun,
        });
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: find, merge, mergeSet, autoMerge.`,
        );
    }
  },

  /**
   * `manage-feeds` handler — RSS feed lifecycle in one action-dispatch tool.
   * Absorbs rss-subscribe / rss-list-feeds / rss-update-feed / rss-list-items
   * and adds delete (FeedAdapter.deleteFeed existed with zero tool wiring).
   */
  async manageFeeds(args: {
    action: "subscribe" | "list" | "update" | "read" | "delete";
    url?: string;
    feedName?: string;
    refreshHours?: number;
    feedKey?: string;
    unreadOnly?: boolean;
    limit?: number;
  }): Promise<any> {
    switch (args.action) {
      case "subscribe": {
        if (!args.url) throw new Error("url is required for action=subscribe");
        return feedTools["rss-subscribe"](
          { url: args.url, name: args.feedName, refreshHours: args.refreshHours },
          null,
        );
      }
      case "list":
        return feedTools["rss-list-feeds"]({}, null);
      case "update": {
        if (!args.feedKey) throw new Error("feedKey is required for action=update");
        return feedTools["rss-update-feed"]({ feedKey: args.feedKey }, null);
      }
      case "read":
        return feedTools["rss-list-items"](
          {
            feedKey: args.feedKey,
            unreadOnly: args.unreadOnly,
            limit: args.limit,
          },
          null,
        );
      case "delete": {
        if (!args.feedKey) throw new Error("feedKey is required for action=delete");
        // Capture feed info first: deleteFeed removes it from Zotero, and the
        // undo revert (undoLibrary.ts) needs url/name to re-subscribe.
        const feeds = await FeedAdapter.getAllFeeds();
        const feed = feeds.find((f) => f.key === args.feedKey);
        const deleted = await FeedAdapter.deleteFeed(args.feedKey);
        if (!deleted) {
          return {
            success: false,
            error: `Failed to delete feed "${args.feedKey}" — check that the key exists (use action=list)`,
          };
        }
        return {
          success: true,
          deletedFeedKey: args.feedKey,
          name: feed?.name,
          url: feed?.url,
          note: "Feed subscription removed. Items already added to the library are kept.",
        };
      }
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: subscribe, list, update, read, delete.`,
        );
    }
  },

  // rssSubscribe / rssListFeeds / rssUpdateFeed / rssListItems merged into
  // the `manage-feeds` handler above (which forwards to feedTools directly).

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

  /**
   * `check-retractions` handler — retraction checking in one tool.
   * Absorbs check-item-retraction (action=item) / scan-library-retractions
   * (action=library) / retractions-lookup (action=identifier, for checking
   * a DOI/PMID before importing — no item needed).
   */
  async checkRetractions(args: {
    action?: "item" | "library" | "identifier";
    itemId?: number;
    libraryID?: number;
    collectionId?: number;
    identifier?: string;
  }): Promise<any> {
    switch (args.action ?? "item") {
      case "item":
        if (!args.itemId) throw new Error("itemId is required for action=item");
        return handlers.retractionsCheck({ itemId: args.itemId });
      case "library":
        return handlers.retractionsScanLibrary({ libraryID: args.libraryID, collectionId: args.collectionId });
      case "identifier":
        if (!args.identifier) throw new Error("identifier (DOI or PMID) is required for action=identifier");
        return handlers.retractionsLookup({ identifier: args.identifier });
      default:
        throw new Error(`Unknown action "${args.action}". Use one of: item, library, identifier.`);
    }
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
