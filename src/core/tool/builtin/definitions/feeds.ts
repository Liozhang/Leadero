import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "manage-feeds",
        name: "Manage RSS Feeds",
        description:
          "RSS feed lifecycle in one tool. Actions: 'subscribe' (url required; optional feedName and refreshHours 1-168, default 24; if you only know the website URL, use discover-rss-feeds first); 'list' — all subscriptions with item/unread counts and last-update timestamps, returns the feedKey values needed by other actions; 'update' (feedKey) — refresh now, bypassing the refresh interval; 'read' (optional feedKey for one feed, omit for all feeds; unreadOnly, limit default 50) — browse incoming articles; 'delete' (feedKey) — unsubscribe; items already added to the library are kept. IMPORTANT: Confirm with the user before delete.",
        category: "feeds",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Feed operation: subscribe | list | update | read | delete",
            required: true,
            enum: ["subscribe", "list", "update", "read", "delete"],
          },
          {
            name: "url",
            type: "string",
            description: "subscribe: RSS/Atom feed URL (must start with http:// or https://)",
            required: false,
          },
          {
            name: "feedName",
            type: "string",
            description: "subscribe: display name for the feed",
            required: false,
          },
          {
            name: "refreshHours",
            type: "number",
            description: "subscribe: update interval in hours (1-168, default 24)",
            required: false,
            default: 24,
          },
          {
            name: "feedKey",
            type: "string",
            description: "update/read/delete: feed key (obtained from action=list)",
            required: false,
          },
          {
            name: "unreadOnly",
            type: "boolean",
            description: "read: only show unread items",
            required: false,
            default: false,
          },
          {
            name: "limit",
            type: "number",
            description: "read: maximum number of items to return (default 50)",
            required: false,
            default: 50,
          },
        ],
        handler: "manageFeeds",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "discover-rss-feeds",
        name: "Discover RSS Feed from URL",
        description:
          "Discover RSS/Atom feed links from a webpage URL by parsing <link rel='alternate'> tags. Use this when you know the website URL (e.g., a journal homepage) but not the exact feed URL. Returns all discovered feed URLs with their titles and types, so you can pick the right one to pass to manage-feeds (action=subscribe). Some websites may block automated fetching or use JavaScript-rendered feeds that this tool cannot detect.",
        category: "feeds",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "Webpage URL to scan for RSS/Atom feed links",
            required: true,
          },
        ],
        handler: "rssDiscoverFromUrl",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-score-relevance",
        name: "Score RSS Items by Relevance",
        description:
          "Score RSS feed items by relevance to a research query using embedding similarity. Returns ranked items with relevance scores. Requires an embedding API key to be configured. Use after manage-feeds (action=read) to prioritize which articles to read. If no query is provided, uses your library's top tags and recent paper titles as a research profile.",
        category: "feeds",
        parameters: [
          {
            name: "feedKey",
            type: "string",
            description: "Feed key (omit to score all unread items across feeds)",
            required: false,
          },
          {
            name: "maxItems",
            type: "number",
            description: "Maximum items to score (default: 30)",
            required: false,
            default: 30,
            minimum: 1,
            maximum: 50,
          },
          {
            name: "query",
            type: "string",
            description: "Research topic to score against (optional; uses library profile if omitted)",
            required: false,
          },
        ],
        handler: "rssScoreRelevance",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-read-article",
        name: "Read RSS Article",
        description:
          "Fetch and extract the full text content from an article URL found in an RSS feed. Uses static HTTP fetching with DOMParser-based content extraction. Use for individual articles, not batch reading. For paywalled or JavaScript-rendered pages, this tool may only return partial content. PDF URLs are not supported — use Zotero's PDF reader instead. The returned text can be summarized or analyzed by AI after extraction.",
        category: "feeds",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "Article URL to fetch and extract content from",
            required: true,
          },
        ],
        handler: "rssReadArticle",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
