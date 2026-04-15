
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
    channelId?: string;
    sessionId?: string;
    selectedItems?: number[];
  };
  /** Override default maxIterations for this execution */
  maxIterations?: number;
  /** Images for vision requests (base64 data URLs) */
  images?: Array<{ type: "image_url"; dataUrl: string }>;
  /** Enable context compression (Tongyi WebResummer) — compress history at 90% context limit */
  enableContextCompression?: boolean;
  /** Enable force answer (Tongyi) — inject forced synthesis at 95% context limit */
  enableForceAnswer?: boolean;
  /** Manually trigger context compression regardless of threshold */
  forceCompress?: boolean;
  /** Optional callback for in-chat tool approval UI (replaces native dialog) */
  onToolApproval?: (skillId: string, argsSummary: string) => Promise<"block" | "allow_once" | "allow_session">;
  /** Callback invoked after each agent iteration */
  onIteration?: (iteration: number, info: {
    status: string;
    /** AI thinking/reasoning text from this iteration */
    thinking?: string;
    /** All tool calls executed in this iteration (when status is "executing") */
    tools?: Array<{
      name: string;
      arguments: Record<string, any>;
      success: boolean;
      result: string;
    }>;
    /** @deprecated Use tools instead */
    lastTool?: {
      name: string;
      arguments: Record<string, any>;
      success: boolean;
      result: string;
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
}

export interface AgentState {
  status: "idle" | "thinking" | "executing" | "error";
  currentIteration: number;
  lastError?: string;
}
