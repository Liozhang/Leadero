/**
 * Zotero Feeds API Integration
 *
 * RSS feed subscription and management
 */

import { log } from "../../utils/logger";

/**
 * Feed item
 */
export interface FeedItem {
  id: number;
  title: string;
  url: string;
  added: Date;
}

/**
 * Feeds manager
 */
class FeedsManager {
  /**
   * Subscribe to a feed
   */
  async subscribeToFeed(feedURL: string, collectionID?: number): Promise<number | null> {
    try {
      const Feeds = (Zotero as any).Feeds;
      if (!Feeds) {
        log("Feeds API not available");
        return null;
      }

      const feedID = await Feeds.updateFromURL(feedURL, Zotero.Libraries.userLibraryID);
      if (!feedID) {
        log(`Failed to subscribe to feed: ${feedURL}`);
        return null;
      }

      log(`Subscribed to feed ${feedID} from ${feedURL}`);
      return feedID;
    } catch (e) {
      log(`Failed to subscribe to feed ${feedURL}:`, e);
      return null;
    }
  }

  /**
   * Update feed and get new items
   */
  async updateFeed(feedID: number): Promise<FeedItem[]> {
    try {
      const Feeds = (Zotero as any).Feeds;
      if (!Feeds) return [];

      const feed = await Zotero.Feeds.getAsync(feedID);
      if (!feed) return [];

      // Update feed
      const newItems = await feed.update();

      // Convert to FeedItem format
      const items: FeedItem[] = [];
      for (const item of newItems) {
        items.push({
          id: item.id,
          title: item.getField("title") || "",
          url: item.getField("url") || "",
          added: new Date(item.dateAdded),
        });
      }

      log(`Feed ${feedID} updated with ${items.length} new items`);

      // Trigger AI analysis for new items
      for (const item of items) {
        try {
          const AutoAnalyzer = (await import("../AutoAnalyzer")).default;
          await AutoAnalyzer.onItemAdded([item.id]);
        } catch (e) {
          log(`Failed to analyze new feed item ${item.id}:`, e);
        }
      }

      return items;
    } catch (e) {
      log(`Failed to update feed ${feedID}:`, e);
      return [];
    }
  }

  /**
   * Get all subscribed feeds
   */
  async getAllFeeds(): Promise<Array<{ id: number; url: string; name: string }>> {
    try {
      const feeds = await Zotero.Feeds.getAll(Zotero.Libraries.userLibraryID);

      return feeds.map((f: any) => ({
        id: f.id,
        url: f.url,
        name: f.name || f.url,
      }));
    } catch (e) {
      log("Failed to get feeds:", e);
      return [];
    }
  }

  /**
   * Unsubscribe from feed
   */
  async unsubscribe(feedID: number): Promise<boolean> {
    try {
      const feed = await Zotero.Feeds.getAsync(feedID);
      if (!feed) return false;

      await feed.eraseTx();
      log(`Unsubscribed from feed ${feedID}`);
      return true;
    } catch (e) {
      log(`Failed to unsubscribe from feed ${feedID}:`, e);
      return false;
    }
  }
}

// Singleton instance
const feedsManager = new FeedsManager();

// Export
export default feedsManager;
export { FeedsManager };
