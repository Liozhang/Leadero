/**
 * Agent Routing Types
 *
 * Compatible with OpenClaw's agent/routing schema, adapted for Zotero contexts.
 */

export type AgentLevel = "system" | "preset" | "custom";

export interface EmbeddedSoul {
  personality: string;
  values?: string;
  constraints?: string;
  examples?: string;
  systemPrompt?: string;
}

export interface AgentConfig {
  id: string;  // Unique agent identifier
  name: string;
  description?: string;  // Optional description
  soulId: string;
  /** Whether this is the default agent */
  default?: boolean;
  /** Skill allowlist (undefined=all, empty=none) */
  skills?: string[];
  temperature?: number;
  /** Permission profile — tool-level auto-approve and always-confirm overrides */
  permissions?: {
    /** Tool IDs this agent auto-approves (bypass user confirmation) */
    autoApprove?: string[];
    /** Tool IDs this agent always requires user confirmation for */
    alwaysConfirm?: string[];
  };
  /** Extra parameters */
  params?: Record<string, unknown>;
  /** Agent visibility and editability level */
  level?: AgentLevel;
  /** Embedded soul data (replaces external soulId lookup) */
  soul?: EmbeddedSoul;
  /** Hash of original preset soul content, for upgrade detection */
  presetSoulHash?: string;
  /** Creation timestamp */
  createdAt?: number;
  /** Last update timestamp */
  updatedAt?: number;
}

/**
 * Route binding (adapts OpenClaw bindings to Zotero contexts)
 */
export interface RouteBinding {
  id: string;  // Unique binding identifier
  agentId: string;
  comment?: string;  // Optional user comment/note
  match: {
    /** Zotero UI context */
    context?: "library" | "reader" | "chat" | "command" | "collection";
    /** IM channel name (telegram/discord/slack/etc) */
    channel?: string;
    /** Command keyword prefix match */
    command?: string;
  };
}

/**
 * Route resolution input
 */
export interface RouteInput {
  /** Zotero UI context */
  context?: "library" | "reader" | "chat" | "command" | "collection";
  /** IM channel name */
  channel?: string;
  /** Command mode input text */
  command?: string;
}

/**
 * Resolved route result
 */
export interface ResolvedRoute {
  agent: AgentConfig;
  agentId?: string;  // Also include agentId for convenience
  /** Which binding(s) matched this route - single label or array of binding IDs */
  matchedBy?: string | string[];  // Match type label or binding IDs that matched
}
