/**
 * AI Provider type definitions.
 */

export interface AIRequest {
  messages: AIMessage[];
  tools?: AITool[];
  temperature?: number;
  maxTokens?: number;
  stream?: boolean;
}

export interface AIResponse {
  content: string;
  toolCalls?: AIToolCall[];
  usage?: AIUsage;
  finishReason?: string;
}

export interface AIMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCalls?: AIToolCall[];
  toolCallId?: string;
  name?: string;
}

export interface AITool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: {
      type: "object";
      properties: Record<string, AIParameter>;
      required?: string[];
    };
  };
}

export interface AIParameter {
  type: string;
  description: string;
  enum?: string[];
}

export interface AIToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

export interface AIUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface AIModel {
  id: string;
  name: string;
  maxContextTokens: number;
  supportsToolCalling: boolean;
  supportsStreaming: boolean;
  supportsVision?: boolean;
}

export interface IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[];

  configure(config: Record<string, string>): void;
  execute(request: AIRequest): Promise<AIResponse>;
  getCapabilities(): {
    toolCalling: boolean;
    streaming: boolean;
    vision: boolean;
  };
}
