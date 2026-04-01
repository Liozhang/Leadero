/**
 * Agent Routing Types
 *
 * Compatible with OpenClaw's agent/routing schema, adapted for Zotero contexts.
 */

export interface AgentConfig {
  name: string;
  soulId: string;
  /** Whether this is the default agent */
  default?: boolean;
  /** Skill allowlist (undefined=all, empty=none) */
  skills?: string[];
  temperature?: number;
  /** Extra parameters */
  params?: Record<string, unknown>;
}

/**
 * Route binding (adapts OpenClaw bindings to Zotero contexts)
 */
export interface RouteBinding {
  agentId: string;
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
  context?: "library" | "reader" | "chat" | "command";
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
