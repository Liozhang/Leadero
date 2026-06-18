
// ── Tool-layer types (single-step atomic operations) ──

export interface ToolConfig {
  id: string;
  name: string;
  description: string;
  category: string;
  parameters: ToolParameter[];
  handler?: string; // builtin handler function name
  language?: string; // for code-based custom tools
  code?: string; // source code to execute
  isPreset: boolean;
  createdAt: number;
  updatedAt: number;

  // --- Prompt tool fields ---
  /** "code" (default) | "prompt" (prompt-based tool) */
  format?: "code" | "prompt";
  /** Raw YAML frontmatter fields from the .md file */
  rawFrontmatter?: Record<string, any>;
  /** Shell type for !`cmd` blocks: "bash" | "powershell" */
  shell?: string;
  /** Argument hint text for display */
  argumentHint?: string;
  /** When to use this tool (from when_to_use frontmatter) */
  whenToUse?: string;
  /** Allowed tool names for shell execution */
  allowedTools?: string[];
  /** Model override for AI invocation */
  model?: string;
  /** The full prompt body (markdown content after frontmatter) */
  promptBody?: string;
  /** Named argument definitions from frontmatter */
  argNames?: string[];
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
