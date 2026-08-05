
// ── Tool-layer types (single-step atomic operations) ──

export interface ToolConfig {
  id: string;
  name: string;
  description: string;
  category: string;
  parameters: ToolParameter[];
  handler?: string; // builtin handler function name
  isPreset: boolean;
  createdAt: number;
  updatedAt: number;
  model?: string;
  /** If true, this tool is exempt from the global tool-execution timeout.
   *  Use for long-running orchestrators (e.g. "agent") whose internal
   *  sub-tools have their own per-call timeout. */
  noTimeout?: boolean;
}

export interface ToolParameter {
  name: string;
  type: string;
  description: string;
  required: boolean;
  enum?: string[];
  default?: any;
  items?: Record<string, any>;
  minimum?: number;
  maximum?: number;
}

export interface ToolFrontmatter {
  id: string;
  name: string;
  description: string;
  category: string;
  handler?: string;
  language?: string;
  parameters?: Array<{
    name: string;
    type: string;
    description: string;
    required?: boolean;
    enum?: string[];
    default?: any;
  }>;
}

export interface ParsedTool {
  frontmatter: ToolFrontmatter;
  body: string;
  code?: string;
}

export interface ToolExecutionResult {
  success: boolean;
  data: any;
  error?: string;
  /**
   * Internal error classification for LLM decision-making.
   * Prefixed into error message as `[type]` so the agent can decide
   * whether to retry, adjust arguments, or abandon.
   * NOT exposed in user-facing UI.
   */
  _errorType?: ToolErrorType;
  /** Pre-execution state snapshot for diff display (not sent to AI context) */
  _preState?: any;
  /** Sub-agent tool call timeline for nested display (not sent to AI context) */
  _subTimeline?: any;
}

/**
 * Internal error taxonomy for tool execution.
 * Used to help the LLM decide retry / adjust / abandon strategy.
 */
export type ToolErrorType =
  | "invalid_arguments"   // Parameter validation failed → LLM should fix args and retry
  | "not_found"           // Resource doesn't exist → LLM should search differently
  | "permission_denied"   // Blocked by user/settings → LLM should try alternative approach
  | "execution_failed"    // Runtime error → LLM may retry or report to user
  | "unknown_tool";      // Tool not registered → LLM should use a different tool

// ── Workflow types (multi-step LLM workflows) ──

export interface Workflow {
  id: string;
  name: string;
  description: string;
  allowedTools: string[];
  whenToUse?: string;
  arguments?: WorkflowArgument[];
  context?: "inline" | "fork";
  model?: string;
  body: string;
  source: "builtin" | "custom";
  isPreset: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowArgument {
  name: string;
  description: string;
  required?: boolean;
  type?: string;
}
