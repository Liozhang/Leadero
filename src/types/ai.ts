/**
 * AI Provider type definitions.
 */

/**
 * Stream chunk types
 */
export enum StreamChunkType {
  CONTENT = "content",
  TOOL_CALL = "tool_call",
  METADATA = "metadata",
  ERROR = "error",
  DONE = "done",
}

/**
 * AI stream chunk for streaming responses
 */
export interface AIStreamChunk {
  /** Type of chunk */
  type: StreamChunkType;

  /** Partial content delta */
  content?: string;

  /** Tool call delta */
  toolCall?: {
    id?: string;
    index?: number;
    name?: string;
    arguments?: string;
  };

  /** Metadata like token usage */
  metadata?: {
    usage?: AIUsage;
    finishReason?: string;
  };

  /** Error message if type is ERROR */
  error?: string;
}

export interface AIRequest {
  messages: AIMessage[];
  tools?: AITool[];
  temperature?: number;
  maxTokens?: number;
  maxSteps?: number; // Maximum number of tool calling steps (for AI SDK)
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
  /** Images for multimodal/vision requests (only supported by vision-capable providers) */
  images?: Array<{ type: "image_url"; dataUrl: string }>;
}

export interface AITool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters?: string;  // JSON string of parameters
    inputSchema?: Record<string, unknown>;  // Zod schema or JSON schema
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

  configure(config: Record<string, string>): void | Promise<void>;
  execute(request: AIRequest): Promise<AIResponse>;
  streamExecute?(request: AIRequest): AsyncIterable<AIStreamChunk>;
  /** Abort the current streaming request, if any */
  abort?(): void;
  getCapabilities(): {
    toolCalling: boolean;
    streaming: boolean;
    vision: boolean;
  };
}
