
import type { AIMessage } from "./ai";

export type AgentMode = "chat" | "agent";

export interface AgentInput {
  message: string;
  soulId?: string;
  mode?: AgentMode;
  thinking?: boolean;
  conversationHistory?: AIMessage[];
  customInstructions?: string;
  context?: {
    itemId?: number;
    selectedText?: string;
    collectionId?: number;
    /** Research collection ID — agent must pass this to import/write tools */
    researchCollectionId?: number;
    sessionId?: string;
    selectedItems?: number[];
  };
  /** Restrict available tools to this allowlist. undefined = all tools based on mode. MCP tools always included. */
  allowedTools?: string[];
  /** Tool IDs the resolved agent auto-approves (from AgentConfig.permissions.autoApprove) */
  agentAutoApprove?: string[];
  /** Tool IDs the resolved agent always requires confirmation (from AgentConfig.permissions.alwaysConfirm) */
  agentAlwaysConfirm?: string[];
  /** Temperature override from resolved agent config. Falls back to ai.temperature pref. */
  agentTemperature?: number;
  /** Override default idle timeout (ms). Research mode uses 600000 (10 min). */
  idleTimeoutMs?: number;
  /** Research mode: disable force synthesis at 95% context, let AI decide when to stop */
  disableForceSynthesis?: boolean;
  /** Skip post-hoc citation/claim verification annotations (research mode) */
  disableVerification?: boolean;
  /** Images for vision requests (base64 data URLs) */
  images?: Array<{ type: "image_url"; dataUrl: string }>;
  /** Manually trigger context compression regardless of threshold */
  forceCompress?: boolean;
  /** Preserve abort state across consecutive execute() calls (research multi-phase) */
  preserveCancel?: boolean;
  /** Feature tag forwarded to AIRequest for token usage tracking */
  feature?: string;
  /** Optional callback for in-chat tool approval UI (replaces native dialog).
   *  Called with approvalId — the caller creates a Promise internally and resolves
   *  it via AgentEngine.resolveApproval(). This allows multi-window resolution. */
  onToolApproval?: (skillId: string, argsSummary: string, approvalId: string) => void;
  /** Optional callback for iteration limit continuation prompt.
   *  Called with continuationId — resolved via AgentEngine.resolveContinuation(). */
  onContinuation?: (iterations: number, continuationId: string) => void;
  /** Optional callback to poll for steering messages during execution.
   *  Returns the steering text, or null if none pending. Must be non-blocking. */
  onSteering?: () => string | null;
  /** Callback invoked for each streaming event (content_delta, thinking_delta, tool_call_delta, stream_end) */
  onStream?: (event: {
    type: 'content_delta' | 'thinking_delta' | 'tool_call_delta' | 'stream_end';
    token?: string;
    toolCall?: { id: string; name: string; arguments: string };
  }) => void;
  /** Callback invoked after each agent iteration */
  onIteration?: (iteration: number, info: {
    status: string;
    /** AI thinking/reasoning text from this iteration */
    thinking?: string;
    /** All tool calls executed in this iteration (when status is "executing") */
    tools?: Array<{
      name: string;
      arguments: Record<string, any> | string;
      success?: boolean;
      result?: string;
    }>;
    /** Context compaction occurred */
    compaction?: {
      truncatedCount: number;
      savedChars: number;
    };
    /** Context usage warning (e.g. "context 78%") */
    contextWarning?: string;
  }) => void;
}

export interface AgentOutput {
  content: string;
  actions: AgentAction[];
  /** Intermediate AI thinking texts from each iteration (before tool calls) */
  thinkingSteps?: string[];
  iterations: number;
  soulId: string;
  modelId?: string;
  error?: string;  // Optional error message
  needsMore?: boolean;  // Agent reached iteration limit, awaiting user prompt to continue
  cancelled?: boolean;  // User cancelled the execution
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
  };
}

export interface AgentAction {
  toolCallId: string;
  toolName: string;
  arguments: string;
  result: string;
  success: boolean;
  /** Iteration number when this action was executed */
  iteration?: number;
  /** Pre-execution state for diff display (metadata channel, not sent to AI) */
  _preState?: any;
  /** Sub-agent tool call timeline (metadata channel, not sent to AI) */
  _subTimeline?: any;
}

export interface AgentState {
  status: "idle" | "thinking" | "executing" | "error";
  currentIteration: number;
  lastError?: string;
}
