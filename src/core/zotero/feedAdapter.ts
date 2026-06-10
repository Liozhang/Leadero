/**
 * FeedAdapter - Adapter for Zotero.Feeds module
 *
 * Handles RSS/Atom feed subscription management.
 * Zotero.Feeds initializes after schema update; this adapter handles initialization.
 */

import type { ZoteroFeed, FeedSummary, FeedItemSummary, SubscribeResult, UpdateResult, ListItemsResult } from "../../types/feeds";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyZotero = any;

// Capture global Zotero reference for consistent access across environments (real Zotero or test mock)
const Zotero = (globalThis as any).Zotero;

class FeedAdapterClass {
  private initPromise: Promise<void> | null = null;
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;
    await this.waitForFeedsReady();
    this.initialized = true;
  }

  private async waitForFeedsReady(): Promise<void> {
    // Check if already ready
    if ((Zotero as AnyZotero).Feeds?._cache) {
      return;
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        Zotero.Notifier.unregisterObserver(observer, null, "FeedAdapter");
        reject(new Error("Feeds initialization timeout"));
      }, 10000);

      const observer = (event: string, type: string, _ids: (string | number)[], _extraData: { [key: string]: any }) => {
        if (event === "schemaUpdate" && (Zotero as AnyZotero).Feeds?._cache) {
          clearTimeout(timeout);
          Zotero.Notifier.unregisterObserver(observer, null, "FeedAdapter");
          resolve();
        }
      };

      Zotero.Notifier.registerObserver(observer, ["schemaUpdate"], "FeedAdapter");

      // Poll as fallback
      const poll = setInterval(() => {
        if ((Zotero as AnyZotero).Feeds?._cache) {
          clearInterval(poll);
          clearTimeout(timeout);
          Zotero.Notifier.unregisterObserver(observer, null, "FeedAdapter");
          resolve();
        }
      }, 100);

      poll.unref?.();
    });
  }

  private async ensureReady(): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
  }

  private serializeFeed(feed: AnyZotero): ZoteroFeed {
    return {
      id: feed.id,
      key: feed.key,
      url: feed.url,
      name: feed.name,
      libraryID: feed.libraryID,
      refreshInterval: feed.refreshInterval,
      cleanupReadAfter: feed.cleanupReadAfter,
      cleanupUnreadAfter: feed.cleanupUnreadAfter,
      lastUpdate: feed.lastUpdate || 0,
      lastError: feed.lastError || "",
      dateAdded: feed.dateAdded,
      dateModified: feed.dateModified,
    };
  }

  private serializeFeedItem(item: AnyZotero): FeedItemSummary {
    return {
      key: item.key,
      title: item.title || "",
      url: item.url || "",
      isRead: !!item.isRead,
      isTranslated: !!item.isTranslated,
      dateAdded: item.dateAdded,
      abstract: item.getField?.("abstractNote") || "",
      authors: (item.creators || []).map((c: AnyZotero) => c.name || "").filter(Boolean),
    };
  }

  async getAllFeeds(): Promise<FeedSummary[]> {
    await this.ensureReady();
    const feeds: AnyZotero[] = await (Zotero as AnyZotero).Feeds.getAll();
    const summaries: FeedSummary[] = [];

    for (const feed of feeds) {
      const items = await feed.getItems();
      const unread = items.filter((item: AnyZotero) => !item.isRead).length;
      summaries.push({
        key: feed.key,
        name: feed.name,
        url: feed.url,
        itemCount: items.length,
        unreadCount: unread,
        lastUpdate: feed.lastUpdate || null,
        lastError: feed.lastError || null,
      });
    }

    return summaries;
  }

  async getFeedByKey(feedKey: string): Promise<ZoteroFeed | null> {
    await this.ensureReady();
    const feed = await (Zotero as AnyZotero).Feeds.getByKey(feedKey);
    return feed ? this.serializeFeed(feed) : null;
  }

  async getFeedByURL(url: string): Promise<ZoteroFeed | null> {
    await this.ensureReady();
    const feed = await (Zotero as AnyZotero).Feeds.getByURL(url);
    return feed ? this.serializeFeed(feed) : null;
  }

  async subscribe(url: string, name?: string, refreshHours = 24): Promise<SubscribeResult> {
    await this.ensureReady();

    if (!url || typeof url !== "string") {
      return { success: false, error: "Feed URL is required" };
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      return { success: false, error: "Feed URL must start with http:// or https://" };
    }
    if (typeof refreshHours !== "number" || refreshHours < 1 || refreshHours > 168) {
      return { success: false, error: "refreshHours must be between 1 and 168" };
    }

    const existing = await this.getFeedByURL(url);
    if (existing) {
      return { success: false, error: `Feed already exists: ${existing.name} (key: ${existing.key})` };
    }

    try {
      const result = await (Zotero as AnyZotero).Feeds.subscribe(url, name, refreshHours);
      const feed = result.feed;

      // Trigger async update (non-blocking)
      this.updateFeed(feed.key).catch((err: Error) => {
        Zotero.debug(`FeedAdapter: Initial update failed for ${feed.key}: ${err.message}`);
      });

      return { success: true, feed: this.serializeFeed(feed) };
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.subscribe error: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  async updateFeed(feedKey: string): Promise<UpdateResult> {
    await this.ensureReady();

    const feed = await (Zotero as AnyZotero).Feeds.getByKey(feedKey);
    if (!feed) {
      return { success: false, feedKey, newItems: 0, error: `Feed not found: ${feedKey}` };
    }

    try {
      let newItemsCount = 0;
      // updateFeed returns an async iterator of new FeedItem objects
      for await (const _newItem of feed.updateFeed()) {
        newItemsCount++;
      }
      return { success: true, feedKey, newItems: newItemsCount };
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.updateFeed error for ${feedKey}: ${err.message}`);
      return { success: false, feedKey, newItems: 0, error: err.message };
    }
  }

  async deleteFeed(feedKey: string): Promise<boolean> {
    await this.ensureReady();
    try {
      await (Zotero as AnyZotero).Feeds.deleteFeed(feedKey);
      return true;
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.deleteFeed error: ${err.message}`);
      return false;
    }
  }

  async listItems(feedKey: string | null, options: { unreadOnly?: boolean; limit?: number } = {}): Promise<ListItemsResult> {
    await this.ensureReady();

    const { unreadOnly = false, limit = 50 } = options;

    try {
      const result = await (Zotero as AnyZotero).Feeds.listItems(feedKey, { unreadOnly, limit });
      return {
        success: true,
        items: result.items.map((item: AnyZotero) => this.serializeFeedItem(item)),
        total: result.total,
        feed: result.feed ? { key: result.feed.key, name: result.feed.name } : undefined,
      };
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.listItems error: ${err.message}`);
      return { success: false, items: [], total: 0, error: err.message };
    }
  }

  async markItemRead(itemID: number, isRead = true): Promise<boolean> {
    await this.ensureReady();
    try {
      await (Zotero as AnyZotero).FeedItems.toggleReadByID([itemID], isRead);
      return true;
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.markItemRead error: ${err.message}`);
      return false;
    }
  }

  async markFeedRead(feedKey: string): Promise<number> {
    await this.ensureReady();
    const feed = await (Zotero as AnyZotero).Feeds.getByKey(feedKey);
    if (!feed) return 0;

    try {
      const items = await feed.getItems();
      const unreadIDs = items.filter((item: AnyZotero) => !item.isRead).map((item: AnyZotero) => item.id);
      if (unreadIDs.length > 0) {
        await (Zotero as AnyZotero).FeedItems.toggleReadByID(unreadIDs, true);
      }
      return unreadIDs.length;
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.markFeedRead error: ${err.message}`);
      return 0;
    }
  }

  async getFeedItemCount(feedKey: string): Promise<number> {
    await this.ensureReady();
    const feed = await (Zotero as AnyZotero).Feeds.getByKey(feedKey);
    if (!feed) return 0;
    const items = await feed.getItems();
    return items.length;
  }

  async cleanupOldItems(feedKey: string): Promise<number> {
    await this.ensureReady();
    const feed = await (Zotero as AnyZotero).Feeds.getByKey(feedKey);
    if (!feed) return 0;
    try {
      return await feed.cleanupOldItems();
    } catch (err: any) {
      Zotero.debug(`FeedAdapter.cleanupOldItems error: ${err.message}`);
      return 0;
    }
  }
}

const FeedAdapter = new FeedAdapterClass();
export default FeedAdapter;
