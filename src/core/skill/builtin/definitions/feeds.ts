import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "rss-subscribe",
        name: "Subscribe to RSS Feed",
        description:
          "Subscribe to a new RSS/Atom feed. New articles will be automatically added to your Zotero library.",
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
        description: "List all RSS feed subscriptions with item counts and last update info.",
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
          "Manually update a specific RSS feed to fetch new articles immediately.",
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
          "List articles from RSS feeds. Can filter by unread status and limit results.",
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
        id: "rss-discover-from-url",
        name: "Discover RSS Feed from URL",
        description:
          "Discover RSS/Atom feed links from a webpage by parsing <link rel='alternate'> tags. " +
          "Use this when you know the website URL but not the exact feed URL.",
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
];

export default definitions;
