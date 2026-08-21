/**
 * RSS Feed Management Tools
 *
 * Atomic tools for RSS/Atom feed subscription, listing, updating,
 * and item retrieval. All operations are stateless and use FeedAdapter.
 *
 * @module core/tool/builtin/feedTools
 */

import FeedAdapter from "../../zotero/feedAdapter";
import { fetchFullTextWithMetadata } from "../../search/scoring/web-content-fetcher";
import { LEADERO_HTTP_HEADERS } from "../../../utils/httpHeaders";
import type { FeedItemSummary } from "../../../types/feeds";
import { showProgressNotification } from "../../tracking/NotificationHelper";

// Access Zotero global via globalThis to ensure consistent reference in test environment
const Zotero = (globalThis as any).Zotero;

// Context not used in these simple wrappers
type ToolContext = any;
type ToolResult = { success: boolean; data?: any; error?: string };

export const feedTools = {
  /**
   * rss-subscribe
   *
   * Subscribe to a new RSS/Atom feed.
   *
   * @param args: { url: string, name?: string, refreshHours?: number }
   * @returns ToolResult with feed data or error
   */
  async "rss-subscribe"(
    args: { url: string; name?: string; refreshHours?: number },
    _context: ToolContext
  ): Promise<ToolResult> {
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
   * @returns ToolResult with array of feeds
   */
  async "rss-list-feeds"(
    _args: Record<string, never>,
    _context: ToolContext
  ): Promise<ToolResult> {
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
   * @returns ToolResult with new item count
   */
  async "rss-update-feed"(
    args: { feedKey: string },
    _context: ToolContext
  ): Promise<ToolResult> {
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
   * @returns ToolResult with array of items
   */
  async "rss-list-items"(
    args: { feedKey?: string; unreadOnly?: boolean; limit?: number },
    _context: ToolContext
  ): Promise<ToolResult> {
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
            abstract: item.abstract,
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
   * discover-rss-feeds
   *
   * Discover RSS/Atom feed links from a webpage.
   * Parses HTML to find <link rel="alternate" type="application/rss+xml">
   * or application/atom+xml tags.
   *
   * @param args: { url: string } - Webpage URL to scan for feeds
   * @returns ToolResult with array of discovered feeds
   */
  async "discover-rss-feeds"(
    args: { url: string },
    _context: ToolContext
  ): Promise<ToolResult> {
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
      // request() rejects on non-2xx — read status from the exception
      let response: any;
      try {
        response = await Zotero.HTTP.request("GET", url, {
          headers: {
            "User-Agent": `Mozilla/5.0 (compatible; leadero/${__buildVersion__})`,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            ...LEADERO_HTTP_HEADERS,
          },
          timeout: 30000,
          responseType: "text",
        } as any);
      } catch (e: any) {
        const status = (e as any)?.status ?? 0;
        return {
          success: false,
          error: `HTTP error ${status || e.message}: Failed to fetch ${url}`,
        };
      }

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
        } catch (_e) {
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

  /**
   * rss-score-relevance
   *
   * Score RSS feed items by relevance using embedding similarity.
   */
  async "rss-score-relevance"(
    args: { feedKey?: string; maxItems?: number; query?: string },
    _context: ToolContext,
  ): Promise<ToolResult> {
    const maxItems = Math.min(args.maxItems || 30, 50);

    try {
      // Collect unread feed items
      let allItems: FeedItemSummary[] = [];
      if (args.feedKey) {
        const feed = await FeedAdapter.getFeedByURL(args.feedKey);
        if (!feed) return { success: false, error: `Feed not found: ${args.feedKey}` };
        const result = await FeedAdapter.listItems(feed.url, { unreadOnly: true, limit: maxItems });
        if (result.success) allItems = result.items || [];
      } else {
        const feeds = await FeedAdapter.getAllFeeds();
        for (const feed of feeds) {
          const result = await FeedAdapter.listItems(feed.url, { unreadOnly: true, limit: 20 });
          if (result.success && result.items) allItems.push(...result.items);
          if (allItems.length >= maxItems) break;
        }
        allItems = allItems.slice(0, maxItems);
      }

      if (allItems.length === 0) {
        return { success: true, data: { total: 0, items: [] } };
      }

      // Build query embedding
      let queryText = args.query || "";
      if (!queryText) {
        // Build profile from library top tags + recent titles
        const tagCount = new Map<string, number>();
        const recentTitles: string[] = [];
        try {
          const search = new Zotero.Search();
          search.libraryID = (Zotero as any).Libraries.userLibraryID; // user library only
          search.addCondition("itemType", "is", "journalArticle");
          // "isAfter" needs a parseable date — "365 days ago" parses to no
          // year and silently yields zero rows. "isInTheLast" is the correct
          // operator for relative ranges (search.js:1878).
          search.addCondition("dateAdded", "isInTheLast", "365 days");
          const ids = await search.search();
          for (const id of ids.slice(0, 30)) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              recentTitles.push(item.getField("title") || "");
              for (const t of item.getTags()) {
                const tag = (t as any).tag || t;
                tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
              }
            }
          }
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\feedTools: " + e);
          // Search may fail
        }
        const topTags = Array.from(tagCount.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([tag]) => tag);
        queryText = topTags.join(", ") + " " + recentTitles.slice(0, 5).join(" ");
      }

      if (!queryText.trim()) {
        return { success: true, data: { total: allItems.length, items: allItems.map(i => ({ ...i, relevanceScore: 0 })) } };
      }

      // Embed query and items
      const embedModule: any = await import("../../ai/EmbeddingsManager");
      const EmbeddingsManager = embedModule.default || embedModule;
      let queryEmbedding: number[];
      try {
        queryEmbedding = await EmbeddingsManager.embedQuery(queryText);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\feedTools: " + e);
        // Fallback to keyword matching
        try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {           Zotero.debug("[Leadero] src\core\tool\builtin\feedTools: " + e);  /* ignore */ }
        return keywordRelevanceFallback(allItems, queryText);
      }

      // Embed items in batches of 10
      const scored: Array<{ item: FeedItemSummary; score: number }> = [];
      const BATCH = 10;
      for (let i = 0; i < allItems.length; i += BATCH) {
        const batch = allItems.slice(i, i + BATCH);
        const texts = batch.map(item => {
          const authors = Array.isArray(item.authors) ? item.authors.join(", ") : (item.authors || "");
          return `${item.title || ""} ${item.abstract || ""} ${authors}`;
        });

        let embeddings: number[][] = [];
        try {
          embeddings = await EmbeddingsManager.embedBatch(texts);
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\feedTools: " + e);
          try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\feedTools: " + e);  /* ignore */ }
          return keywordRelevanceFallback(allItems, queryText);
        }

        for (let j = 0; j < batch.length; j++) {
          if (embeddings[j]) {
            scored.push({ item: batch[j], score: cosineSim(queryEmbedding, embeddings[j]) });
          }
        }
      }

      scored.sort((a, b) => b.score - a.score);

      return {
        success: true,
        data: {
          query: args.query || "(library profile)",
          total: allItems.length,
          items: scored.map(({ item, score }) => ({
            title: item.title,
            url: item.url,
            abstract: item.abstract,
            authors: item.authors,
            dateAdded: item.dateAdded,
            relevanceScore: Math.round(score * 100) / 100,
          })),
        },
      };
    } catch (err: any) {
      return { success: false, error: err.message || "Failed to score items" };
    }
  },

  /**
   * rss-read-article
   *
   * Fetch and extract full text content from an article URL.
   * Uses static HTTP + DOMParser extraction (no JavaScript rendering).
   * Use for individual articles, not batch reading.
   */
  async "rss-read-article"(
    args: { url: string },
    _context: ToolContext,
  ): Promise<ToolResult> {
    const { url } = args;

    if (!url || typeof url !== "string") {
      return { success: false, error: "A valid URL is required" };
    }
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      return { success: false, error: "URL must start with http:// or https://" };
    }
    if (url.endsWith(".pdf")) {
      return {
        success: false,
        error: "This URL points to a PDF file. Use Zotero's PDF reader or import the article to read the full text.",
      };
    }

    try {
      const result = await fetchFullTextWithMetadata(url);

      if (!result) {
        return {
          success: false,
          error: "Content not accessible. The page may be behind a paywall, require JavaScript rendering, or be temporarily unavailable.",
        };
      }

      return {
        success: true,
        data: {
          title: result.metadata.ogTitle || "",
          text: result.text,
          metadata: {
            publishedDate: result.metadata.publishedDate || "",
            author: result.metadata.author || "",
            description: result.metadata.description || "",
          },
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || "Failed to fetch article content",
      };
    }
  },
};

function cosineSim(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
}

function keywordRelevanceFallback(
  items: FeedItemSummary[],
  query: string,
): ToolResult {
  const queryWords = new Set(query.toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2));
  const scored = items.map(item => {
    const text = `${item.title || ""} ${item.abstract || ""} ${Array.isArray(item.authors) ? item.authors.join(" ") : (item.authors || "")}`.toLowerCase();
    let hits = 0;
    for (const w of queryWords) {
      if (text.includes(w)) hits++;
    }
    return { item, score: queryWords.size > 0 ? hits / queryWords.size : 0 };
  });
  scored.sort((a, b) => b.score - a.score);

  return {
    success: true,
    data: {
      query,
      total: items.length,
      mode: "keyword-fallback",
      items: scored.map(({ item, score }) => ({
        title: item.title,
        url: item.url,
        abstract: item.abstract,
        authors: item.authors,
        dateAdded: item.dateAdded,
        relevanceScore: Math.round(score * 100) / 100,
      })),
    },
  };
}

export default feedTools;
