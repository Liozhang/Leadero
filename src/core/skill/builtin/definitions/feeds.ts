import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "rss-subscribe",
        name: "Subscribe to RSS Feed",
        description:
          "Subscribe to a new RSS/Atom feed. New articles are automatically fetched and added to your Zotero library at the configured refresh interval. Use this to stay current with journals, preprint servers, or news sources. Provide a valid feed URL starting with http:// or https://. Optionally set a custom display name and refresh interval (1-168 hours, default 24). If you only know the website URL but not the feed URL, use discover-rss-feeds first to find available feeds.",
        category: "feeds",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "RSS/Atom feed URL (must start with http:// or https://)",
            required: true,
          },
          {
            name: "name",
            type: "string",
            description: "Display name for this feed (default: use URL)",
            required: false,
          },
          {
            name: "refreshHours",
            type: "number",
            description: "Update interval in hours (1-168, default: 24)",
            required: false,
            default: 24,
          },
        ],
        handler: "rssSubscribe",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-list-feeds",
        name: "List RSS Subscriptions",
        description: "List all RSS feed subscriptions with item counts and last update timestamps. Use this to get an overview of your active feeds, see which feeds are producing the most articles, and identify feeds that may need attention (e.g., zero items or stale timestamps). The feedKey returned for each feed is needed as a parameter by rss-update-feed and rss-list-items.",
        category: "feeds",
        parameters: [],
        handler: "rssListFeeds",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-update-feed",
        name: "Update RSS Feed",
        description:
          "Manually refresh a specific RSS feed to fetch new articles immediately, bypassing the scheduled refresh interval. Use this when you need the latest articles right away — for example, after subscribing to a new feed or before starting a literature review. Requires the feedKey obtained from rss-list-feeds. Only fetches new articles since the last update; does not re-fetch existing items.",
        category: "feeds",
        parameters: [
          {
            name: "feedKey",
            type: "string",
            description: "Feed key (obtained from rss-list-feeds)",
            required: true,
          },
        ],
        handler: "rssUpdateFeed",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "rss-list-items",
        name: "List RSS Feed Items",
        description:
          "List articles from RSS feeds. Filter by unread status to find new items you have not yet reviewed. Use this to browse incoming literature from your subscriptions. Omit feedKey to list articles from all feeds, or specify a single feed to narrow results. Set unreadOnly=true to see only new articles. The limit parameter caps the response size (default 50). For discovering new feeds to subscribe to, use discover-rss-feeds.",
        category: "feeds",
        parameters: [
          {
            name: "feedKey",
            type: "string",
            description: "Feed key (omit to list all feeds)",
            required: false,
          },
          {
            name: "unreadOnly",
            type: "boolean",
            description: "Only show unread items",
            required: false,
            default: false,
          },
          {
            name: "limit",
            type: "number",
            description: "Maximum number of items to return (default 50)",
            required: false,
            default: 50,
          },
        ],
        handler: "rssListItems",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "discover-rss-feeds",
        name: "Discover RSS Feed from URL",
        description:
          "Discover RSS/Atom feed links from a webpage URL by parsing <link rel='alternate'> tags. Use this when you know the website URL (e.g., a journal homepage) but not the exact feed URL. Returns all discovered feed URLs with their titles and types, so you can pick the right one to pass to rss-subscribe. Some websites may block automated fetching or use JavaScript-rendered feeds that this tool cannot detect.",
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
          "Score RSS feed items by relevance to a research query using embedding similarity. Returns ranked items with relevance scores. Requires an embedding API key to be configured. Use after rss-list-items to prioritize which articles to read. If no query is provided, uses your library's top tags and recent paper titles as a research profile.",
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
