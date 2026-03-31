/**
 * Agent Routing Types
 *
 * Compatible with OpenClaw's agent/routing schema, adapted for Zotero contexts.
 */

/**
 * Agent configuration (OpenClaw AgentConfig compatible, simplified)
 */
export interface AgentConfig {
  /** Unique agent ID */
  id: string;
  /** Display name */
  name: string;
  /** Description */
  description?: string;
  /** Associated Soul ID */
  soulId: string;
  /** Whether this is the default agent */
  default?: boolean;
  /** Skill allowlist (undefined=all, empty=none) */
  skills?: string[];
  /** Override model */
  model?: string;
  /** Override temperature */
  temperature?: number;
  /** Extra parameters */
  params?: Record<string, unknown>;
}

/**
 * Route binding (adapts OpenClaw bindings to Zotero contexts)
 */
export interface RouteBinding {
  /** Unique binding ID */
  id: string;
  /** Target agent */
  agentId: string;
  /** Comment */
  comment?: string;
  /** Match rules */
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
  /** Matched agent ID */
  agentId: string;
  /** Full agent config */
  agent: AgentConfig;
  /** How the route was matched */
  matchedBy: "binding.command" | "binding.channel" | "binding.context" | "default";
}
