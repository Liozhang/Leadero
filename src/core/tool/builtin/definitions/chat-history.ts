import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
  {
    id: "chat-list-sessions",
    name: "List Chat Sessions",
    description: "List recent chat sessions, optionally filtered by soul. Returns session IDs, titles, message counts, timestamps, and pin status. Use this to browse conversation history or find a session ID for further queries. Results are ordered by pinned-first then most-recently-updated.",
    category: "chat-history",
    parameters: [
      {
        name: "soulId",
        type: "string",
        description: "Filter by soul ID. Omit to list all sessions.",
        required: false,
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum sessions to return (default: 20, max: 100)",
        required: false,
      },
    ],
    handler: "chatListSessions",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "chat-get-session",
    name: "Get Chat Session Details",
    description: "Get details of a specific chat session by ID. Returns title, soul ID, timestamps, message count, pin status, and context metadata. Use this to inspect a session before fetching its messages. Requires a session ID — use chat-list-sessions or chat-search-sessions to find one.",
    category: "chat-history",
    parameters: [
      {
        name: "sessionId",
        type: "string",
        description: "The session ID to look up",
        required: true,
      },
    ],
    handler: "chatGetSession",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "chat-get-messages",
    name: "Get Chat Messages",
    description: "Get messages from a specific chat session. Returns messages in chronological order with role, content, timestamp, and metadata. Use this to read the full conversation in a session. For a quick overview of recent sessions, use chat-list-sessions instead. Large sessions may return many messages — use the limit parameter to control output size.",
    category: "chat-history",
    parameters: [
      {
        name: "sessionId",
        type: "string",
        description: "The session ID to fetch messages from",
        required: true,
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum messages to return (default: 50, max: 200)",
        required: false,
      },
    ],
    handler: "chatGetMessages",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "chat-search-sessions",
    name: "Search Chat Sessions",
    description: "Search chat sessions by keyword. Matches against both session titles and message content. Returns deduplicated sessions with a match snippet showing where the keyword appeared. Use this to find past conversations about a topic. For searching within a specific session's messages only, use chat-search-messages instead.",
    category: "chat-history",
    parameters: [
      {
        name: "query",
        type: "string",
        description: "Search keyword to match in session titles and message content",
        required: true,
      },
      {
        name: "soulId",
        type: "string",
        description: "Filter by soul ID",
        required: false,
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum sessions to return (default: 10)",
        required: false,
      },
    ],
    handler: "chatSearchSessions",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "chat-search-messages",
    name: "Search Chat Messages",
    description: "Search across all chat messages by keyword. Returns matching messages with session ID, role, content, and timestamp. Supports advanced filtering by soul, session, role, and time range. Use this when you need to find specific message content across all conversations.",
    category: "chat-history",
    parameters: [
      {
        name: "query",
        type: "string",
        description: "Search keyword to match in message content",
        required: true,
      },
      {
        name: "soulId",
        type: "string",
        description: "Filter by soul ID",
        required: false,
      },
      {
        name: "sessionId",
        type: "string",
        description: "Restrict search to a specific session",
        required: false,
      },
      {
        name: "role",
        type: "string",
        description: "Filter by message role",
        required: false,
        enum: ["user", "assistant", "system", "error"],
      },
      {
        name: "startTime",
        type: "number",
        description: "Only messages at/after this Unix timestamp (ms)",
        required: false,
      },
      {
        name: "endTime",
        type: "number",
        description: "Only messages at/before this Unix timestamp (ms)",
        required: false,
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum messages to return (default: 20, max: 100)",
        required: false,
      },
    ],
    handler: "chatSearchMessages",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "chat-search-exchange",
    name: "Search Chat with Context",
    description:
      "Search messages by keyword and return each match with surrounding context (N messages before and after). " +
      "Unlike chat-search-messages which returns isolated hits, this tool retrieves the full conversational exchange " +
      "around each match, preserving the back-and-forth flow. Returns sessionId and centerTimestamp for each exchange " +
      "so you can reference it later with [[chat:sessionId:timestamp]] in your reply. " +
      "Use this when you need to understand the discussion context around a topic.",
    category: "chat-history",
    parameters: [
      {
        name: "query",
        type: "string",
        description: "Search keyword to match in message content",
        required: true,
      },
      {
        name: "sessionId",
        type: "string",
        description: "Restrict search to a specific session. Omit to search all sessions.",
        required: false,
      },
      {
        name: "contextMessages",
        type: "number",
        description: "Number of messages to include before and after each match (default: 3, max: 10)",
        required: false,
      },
      {
        name: "role",
        type: "string",
        description: "Filter matched messages by role",
        required: false,
        enum: ["user", "assistant"],
      },
      {
        name: "limit",
        type: "number",
        description: "Maximum exchanges to return (default: 5, max: 20)",
        required: false,
      },
    ],
    handler: "chatSearchExchange",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: "chat-get-stats",
    name: "Get Chat Statistics",
    description: "Get overall chat usage statistics: total sessions, total messages, and breakdowns by soul. Also returns the date range of the oldest and newest sessions. Use this for a high-level overview of chat activity.",
    category: "chat-history",
    parameters: [],
    handler: "chatGetStats",
    isPreset: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default definitions;
