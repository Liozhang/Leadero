/**
 * RSS Feed Management Skills
 *
 * Atomic skills for RSS/Atom feed subscription, listing, updating,
 * and item retrieval. All operations are stateless and use FeedAdapter.
 *
 * @module core/skill/builtin/feedSkills
 */

import FeedAdapter from "../../zotero/feedAdapter";
import type { ZoteroFeed, FeedItemSummary } from "../../../types/feeds";

// Access Zotero global via globalThis to ensure consistent reference in test environment
const Zotero = (globalThis as any).Zotero;

// Context not used in these simple wrappers
type SkillContext = any;
type SkillResult = { success: boolean; data?: any; error?: string };

export const feedSkills = {
  /**
   * rss-subscribe
   *
   * Subscribe to a new RSS/Atom feed.
   *
   * @param args: { url: string, name?: string, refreshHours?: number }
   * @returns SkillResult with feed data or error
   */
  async "rss-subscribe"(
    args: { url: string; name?: string; refreshHours?: number },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { url, name, refreshHours } = args;

    try {
      const result = await FeedAdapter.subscribe(url, name, refreshHours);

      if (result.success && result.feed) {
        return {
          success: true,
          data: {
            message: `Subscribed to feed "${result.feed.name}"`,
            feed: {
              key: result.feed.key,
              name: result.feed.name,
              url: result.feed.url,
              refreshInterval: result.feed.refreshInterval,
            },
          },
        };
      }

      return {
        success: false,
        error: result.error || "Unknown error",
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to subscribe to feed",
      };
    }
  },

  /**
   * rss-list-feeds
   *
   * List all RSS feed subscriptions with summary info.
   *
   * @param args: {}
   * @returns SkillResult with array of feeds
   */
  async "rss-list-feeds"(
    _args: Record<string, never>,
    _context: SkillContext
  ): Promise<SkillResult> {
    try {
      const feeds = await FeedAdapter.getAllFeeds();

      return {
        success: true,
        data: {
          count: feeds.length,
          feeds: feeds.map(f => ({
            key: f.key,
            name: f.name,
            url: f.url,
            itemCount: f.itemCount,
            unreadCount: f.unreadCount,
            lastUpdate: f.lastUpdate,
            lastError: f.lastError,
          })),
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to list feeds",
      };
    }
  },

  /**
   * rss-update-feed
   *
   * Manually update a feed to fetch new articles.
   *
   * @param args: { feedKey: string }
   * @returns SkillResult with new item count
   */
  async "rss-update-feed"(
    args: { feedKey: string },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { feedKey } = args;

    if (!feedKey) {
      return {
        success: false,
        error: "feedKey is required",
      };
    }

    try {
      const result = await FeedAdapter.updateFeed(feedKey);

      if (result.success) {
        return {
          success: true,
          data: {
            feedKey: result.feedKey,
            newItems: result.newItems,
            message: result.newItems > 0
              ? `Added ${result.newItems} new article(s)`
              : "No new articles found",
          },
        };
      }

      return {
        success: false,
        error: result.error || "Failed to update feed",
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to update feed",
      };
    }
  },

  /**
   * rss-list-items
   *
   * List items from RSS feeds with optional filtering.
   *
   * @param args: { feedKey?: string, unreadOnly?: boolean, limit?: number }
   * @returns SkillResult with array of items
   */
  async "rss-list-items"(
    args: { feedKey?: string; unreadOnly?: boolean; limit?: number },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { feedKey, unreadOnly = false, limit = 50 } = args;

    try {
      const result = await FeedAdapter.listItems(feedKey || null, {
        unreadOnly,
        limit,
      });

      if (!result.success) {
        return {
          success: false,
          error: result.error || "Failed to list items",
        };
      }

      return {
        success: true,
        data: {
          total: result.total,
          items: result.items.map(item => ({
            key: item.key,
            title: item.title,
            url: item.url,
            isRead: item.isRead,
            isTranslated: item.isTranslated,
            dateAdded: item.dateAdded,
            authors: item.authors,
          })),
          feed: result.feed,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to list items",
      };
    }
  },

  /**
   * rss-discover-from-url
   *
   * Discover RSS/Atom feed links from a webpage.
   * Parses HTML to find <link rel="alternate" type="application/rss+xml">
   * or application/atom+xml tags.
   *
   * @param args: { url: string } - Webpage URL to scan for feeds
   * @returns SkillResult with array of discovered feeds
   */
  async "rss-discover-from-url"(
    args: { url: string },
    _context: SkillContext
  ): Promise<SkillResult> {
    const { url } = args;

    // Input validation
    if (!url || typeof url !== "string") {
      return {
        success: false,
        error: "A valid URL is required",
      };
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      return {
        success: false,
        error: "URL must start with http:// or https://",
      };
    }

    try {
      // Fetch the webpage with Leadero identity headers
      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; leadero/1.0)",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        timeout: 30000,
        responseType: "text",
      } as any);

      // Check HTTP status
      if (response.status >= 400) {
        return {
          success: false,
          error: `HTTP error ${response.status}: Failed to fetch ${url}`,
        };
      }

      const html = response.responseText || response.response || "";

      // Parse HTML
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, "text/html");

      // Find feed link elements
      const feedLinks = doc.querySelectorAll(
        'link[rel="alternate"][type="application/rss+xml"],' +
        'link[rel="alternate"][type="application/atom+xml"],' +
        'link[rel="alternate"][type*="rss"],' +
        'link[rel="alternate"][type*="atom"]'
      );

      const feeds: Array<{
        url: string;
        title?: string;
        type: string;
      }> = [];

      for (const link of feedLinks) {
        const href = link.getAttribute("href");
        const title = link.getAttribute("title") || "";
        const type = link.getAttribute("type") || "";

        if (!href) continue;

        try {
          // Convert relative URL to absolute
          const absoluteUrl = new URL(href, url).href;
          feeds.push({
            url: absoluteUrl,
            title: title || undefined,
            type,
          });
        } catch (e) {
          // Skip invalid URLs
          continue;
        }
      }

      // Deduplicate by URL
      const uniqueFeeds = Array.from(
        new Map(feeds.map(f => [f.url, f])).values()
      );

      return {
        success: true,
        data: {
          sourceUrl: url,
          count: uniqueFeeds.length,
          feeds: uniqueFeeds,
        },
      };
    } catch (err: any) {
      Zotero.debug(`Feed discovery error for ${url}: ${err.message}`);
      return {
        success: false,
        error: err.message || "Failed to discover feeds",
      };
    }
  },
};

export default feedSkills;
