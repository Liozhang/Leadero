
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
  };
}

export interface AgentOutput {
  content: string;
  actions: AgentAction[];
  iterations: number;
  soulId: string;
  error?: string;  // Optional error message
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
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
