/** Progress step during agent execution (shared between runtime and persistence) */
export interface ProgressStep {
  type: "thinking" | "tool" | "system";
  content: string;
  name?: string;
  success?: boolean;
  args?: string;
  result?: string;
  status?: "running" | "done" | "error";
  /** Sub-agent internal tool timeline (only present on agent-tool steps) */
  subTimeline?: any[];
  /**
   * Completion timestamp in milliseconds.
   * For thinking steps: when the model returned thinking content.
   * For tool steps: when the tool actually completed (success or failure).
   * Omitted for pending tools (success === undefined).
   * Used to sort steps in chronological order at render time.
   */
  completedAt?: number;
  /**
   * Wall-clock duration in milliseconds (tool steps only).
   * Derived from the TOOL_START/TOOL_END event pair so the UI can show
   * "took X.Xs" without recomputing from timestamps.
   */
  duration?: number;
}

export interface ChatMessageMetadata {
  /** Message type classification */
  type?: string;

  /** The AI model used for this message (assistant messages only) */
  model?: string;

  /** Token usage statistics */
  tokens?: {
    prompt: number;
    completion: number;
    total: number;
    cacheRead?: number;
    cacheWrite?: number;
    reasoning?: number;
  };

  /** Intermediate AI thinking texts from each iteration */
  thinkingSteps?: string[];

  /** Tool calls made during message generation */
  toolCalls?: Array<{
    id: string;
    name: string;
    arguments: any;
    result?: any;
    success?: boolean;
  }>;

  /** Interleaved timeline of thinking + tool calls in chronological order */
  timeline?: Array<
    | { type: "thinking"; content: string }
    | {
        type: "tool";
        id: string;
        name: string;
        args: any;
        result?: any;
        success?: boolean;
        status?: "running" | "done" | "error";
        _preState?: any;
        _subTimeline?: any;
      }
  >;

  /** File, Zotero item, or quote attachments */
  attachments?: Array<{
    type: "file" | "image" | "zotero-item" | "pdf" | "text-file" | "quote";
    content: string;
    name?: string;
  }>;

  /** Progress steps snapshot for instant restoration on page load */
  progressSteps?: ProgressStep[];

  /**
   * Verification execution report (AgentVerifier) — which layers actually ran
   * and their counts, so the UI can distinguish "verified" from "not checked".
   * Shape mirrors AgentOutput.verificationReport in types/agent.ts (kept
   * structurally identical so the bridge can pass it through verbatim).
   */
  verificationReport?: {
    ran: boolean;
    citation?: { ran: boolean; total: number; valid: number; flagged: number };
    claim?: {
      ran: boolean;
      total: number;
      verified: number;
      flagged: number;
      embeddingUsed: boolean;
    };
    metadata?: { ran: boolean; mismatches: number };
    degraded?: string[];
  };

  /** Metadata fabrication warnings (MetadataVerifier) — AI-claimed vs Zotero records */
  metadataMismatches?: Array<{
    itemId: number;
    field: "title" | "year";
    aiSaid: string;
    zoteroSays: string;
    similarity?: number;
  }>;
}

export interface ChatMessage {
  /** Unique message ID */
  id: string;

  /** Session ID this message belongs to */
  sessionId: string;

  /** Soul ID that generated/processed this message */
  soulId: string;

  role: "user" | "assistant" | "system" | "error";

  /** Message content (Markdown format) */
  content: string;

  /** Unix timestamp in milliseconds */
  timestamp: number;

  /** Whether content is raw HTML (skip markdown rendering) */
  isHtml?: boolean;

  /** Optional metadata */
  metadata?: ChatMessageMetadata;
}

/**
 * Chat session context (what triggered this session)
 */
export interface ChatSessionContext {
  /** Associated Zotero item ID */
  itemId?: number;

  /** Associated paper item ID (for paper-grouped sessions) */
  paperItemId?: number;

  /** Associated collection ID */
  collectionId?: number;

  /** Selected text from reader */
  selectedText?: string;

  /** Annotation type (if triggered from annotation) */
  annotationType?: string;

  /** Session ID for context continuity */
  sessionId?: string;

  /** Additional context data */
  extra?: Record<string, any>;

  /** Session-level custom instructions */
  customInstructions?: string;

  /** Whether user profile has been extracted from this session */
  profileExtracted?: boolean;

  /** Whether session summary has been extracted */
  summaryExtracted?: boolean;
}

/**
 * A chat session (conversation)
 */
export interface ChatSession {
  /** Unique session ID */
  id: string;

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

  /** Last message content snippet (for session list display) */
  lastMessageSnippet?: string;

  /** Session summary (generated from conversation compaction) */
  summary?: string;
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
  bySoul: Record<
    string,
    {
      sessions: number;
      messages: number;
    }
  >;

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
    type:
      | "file"
      | "image"
      | "zotero-item"
      | "pdf"
      | "text"
      | "text-file"
      | "other"
      | "quote"
      | "file-path"
      | "zotero-collection";
    content: string;
    name?: string;
    /** File size in bytes (used by file-path attachments) */
    size?: number;
    /** Item count (zotero-collection attachments) */
    itemCount?: number;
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

export type SessionGroupBy = "date" | "soul" | "paper" | "none";

export type MessageAction = "copy" | "regenerate" | "delete" | "edit";

/**
 * A search result spanning session + matching message snippet.
 */
export interface SessionSearchResult {
  session: ChatSession;
  matchSnippet: string;
  matchRole: string;
  matchTimestamp: number;
}

export interface ChatWindowOptions {
  /** Session to load (creates new if not specified) */
  sessionId?: string;

  /** Soul to use (uses active if not specified) */
  soulId?: string;

  /** Session context */
  context?: ChatSessionContext;

  /** Initial prompt to populate input (optional) */
  initialPrompt?: string;
}
