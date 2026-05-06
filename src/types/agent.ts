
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
    channelId?: string;
    sessionId?: string;
    selectedItems?: number[];
  };
  /** Override default idle timeout (ms). Research mode uses 600000 (10 min). */
  idleTimeoutMs?: number;
  /** Research mode: disable force synthesis at 95% context, let AI decide when to stop */
  disableForceSynthesis?: boolean;
  /** Images for vision requests (base64 data URLs) */
  images?: Array<{ type: "image_url"; dataUrl: string }>;
  /** Manually trigger context compression regardless of threshold */
  forceCompress?: boolean;
  /** Optional callback for in-chat tool approval UI (replaces native dialog) */
  onToolApproval?: (skillId: string, argsSummary: string) => Promise<"block" | "allow_once" | "allow_session">;
  /** Optional callback for iteration limit continuation prompt. Returns true to continue. */
  onContinuation?: (iterations: number) => Promise<boolean>;
  /** Callback invoked for each streaming token (content_delta, thinking_delta) */
  onStream?: (event: {
    type: 'content_delta' | 'thinking_delta';
    token: string;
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
    /** @deprecated Use tools instead */
    lastTool?: {
      name: string;
      arguments: Record<string, any> | string;
      success?: boolean;
      result?: string;
    };
    /** Context compaction occurred */
    compaction?: {
      truncatedCount: number;
      savedChars: number;
    };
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
  };
}

export interface AgentAction {
  toolCallId: string;
  toolName: string;
  arguments: Record<string, any>;
  result: string;
  success: boolean;
  /** Iteration number when this action was executed */
  iteration?: number;
  /** Pre-execution state for diff display (metadata channel, not sent to AI) */
  _preState?: any;
}

export interface AgentState {
  status: "idle" | "thinking" | "executing" | "error";
  currentIteration: number;
  lastError?: string;
}
