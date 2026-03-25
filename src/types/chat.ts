/**
 * Chat type definitions for the independent chat window system.
 */

/**
 * Chat message metadata
 */
export interface ChatMessageMetadata {
  /** The AI model used for this message (assistant messages only) */
  model?: string;

  /** Token usage statistics */
  tokens?: {
    prompt: number;
    completion: number;
    total: number;
  };

  /** Tool calls made during message generation */
  toolCalls?: Array<{
    id: string;
    name: string;
    arguments: any;
    result?: any;
  }>;

  /** File or Zotero item attachments */
  attachments?: Array<{
    type: "file" | "image" | "zotero-item";
    content: string;
    name?: string;
  }>;
}

/**
 * A single chat message
 */
export interface ChatMessage {
  /** Unique message ID */
  id: string;

  /** Session ID this message belongs to */
  sessionId: string;

  /** Soul ID for this message */
  soulId: string;

  /** Message role */
  role: "user" | "assistant" | "system" | "error";

  /** Message content (Markdown format) */
  content: string;

  /** Unix timestamp in milliseconds */
  timestamp: number;

  /** Optional metadata */
  metadata?: ChatMessageMetadata;
}

/**
 * Chat session context (what triggered this session)
 */
export interface ChatSessionContext {
  /** Associated Zotero item ID */
  itemId?: number;

  /** Associated collection ID */
  collectionId?: number;

  /** Selected text from reader */
  selectedText?: string;

  /** Annotation type (if triggered from annotation) */
  annotationType?: string;

  /** Source channel (if from IM integration) */
  channelType?: string;

  /** Session ID for context continuity */
  sessionId?: string;

  /** Additional context data */
  extra?: Record<string, any>;
}

/**
 * A chat session (conversation)
 */
export interface ChatSession {
  /** Unique session ID */
  id: string;

  /** Soul ID for this session */
  soulId: string;

  /** Session title (auto-generated or user-defined) */
  title: string;

  /** Creation timestamp */
  createdAt: number;

  /** Last update timestamp */
  updatedAt: number;

  /** Number of messages in this session */
  messageCount: number;

  /** Whether this session is pinned to top */
  pinned: boolean;

  /** Optional context information */
  context?: ChatSessionContext;
}

/**
 * Chat window state (for persistence)
 */
export interface ChatWindowState {
  /** Unique window ID */
  windowId: string;

  /** Currently active session ID */
  sessionId: string;

  /** Current Soul ID */
  soulId: string;

  /** Window bounds and position */
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };

  /** Window state */
  state: "normal" | "minimized" | "maximized";
}

/**
 * Chat history statistics
 */
export interface ChatHistoryStats {
  /** Total number of sessions */
  totalSessions: number;

  /** Total number of messages */
  totalMessages: number;

  /** Statistics per Soul */
  bySoul: Record<string, {
    sessions: number;
    messages: number;
  }>;

  /** Oldest session timestamp */
  oldestSession: number;

  /** Newest session timestamp */
  newestSession: number;
}

/**
 * Message send options
 */
export interface SendOptions {
  /** Attachments to include */
  attachments?: Array<{
    type: "file" | "image" | "zotero-item";
    content: string;
    name?: string;
  }>;

  /** Stream response if available */
  stream?: boolean;

  /** Custom model override */
  model?: string;
}

/**
 * Export format options
 */
export type ExportFormat = "json" | "markdown" | "txt" | "html";

/**
 * Session group by option
 */
export type SessionGroupBy = "date" | "soul" | "none";

/**
 * Message action type
 */
export type MessageAction = "copy" | "regenerate" | "delete" | "edit";

/**
 * Window manager options
 */
export interface ChatWindowOptions {
  /** Session to load (creates new if not specified) */
  sessionId?: string;

  /** Soul to use (uses active if not specified) */
  soulId?: string;

  /** Session context */
  context?: ChatSessionContext;

  /** Whether to show sidebar */
  showSidebar?: boolean;

  /** Initial prompt to send when window opens */
  initialPrompt?: string;
}
