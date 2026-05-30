import { ZodType } from 'zod';

export type AIStatus = "none" | "pending" | "analyzing" | "analyzed" | "error";
import type { CompactBoundary } from './compact';

export interface AIRequest {
  messages: AIMessage[];
  tools?: AITool[];
  temperature?: number;
  maxTokens?: number;
  maxSteps?: number; // Maximum number of tool calling steps (for AI SDK)
  model?: string; // Override provider's default model
  /** Structured system blocks for prefix caching (stable first, dynamic last). */
  systemBlocks?: Array<{ text: string; cache_control?: { type: string } }>;
  /** Stream callback — when provided, use StreamingFetch for token-by-token delivery */
  onStream?: (event: {
    type: 'content_delta' | 'thinking_delta' | 'tool_call_delta' | 'stream_end';
    token?: string;
    toolCall?: { id: string; name: string; arguments: string };
  }) => void;
  /** Feature category for token usage tracking (e.g. 'chat', 'agent', 'brain') */
  feature?: string;
  /** Session and soul IDs for persistent token usage tracking */
  sessionId?: string;
  soulId?: string;
  /** Item/collection the AI was operating on (from session context) */
  itemId?: number;
  collectionId?: number;
}

export interface AIResponse {
  content: string;
  toolCalls?: AIToolCall[];
  usage?: AIUsage;
  finishReason?: string;
  /** Model reasoning/thinking content (e.g. OpenAI o1 reasoning, Claude extended thinking) */
  reasoning?: string;
}

export interface AIMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCalls?: AIToolCall[];
  toolCallId?: string;
  name?: string;
  /** Images for multimodal/vision requests (only supported by vision-capable providers) */
  images?: Array<{ type: "image_url"; dataUrl: string }>;
  /** Metadata about context compaction boundary (F2: Compact Boundary Markers) */
  _compactBoundary?: CompactBoundary;
}

export interface AITool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters?: Record<string, unknown> | string;  // JSON schema object or string
    inputSchema?: Record<string, unknown>;  // JSON schema object (for Claude/Gemini)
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
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
}

export interface ProviderCapabilities {
  /** Supports vision/image input */
  vision: boolean;
  /** Supports function calling */
  toolCalling: boolean;
}

export interface AIModel {
  id: string;
  name: string;
  maxContextTokens: number;
  supportsToolCalling: boolean;
  supportsVision?: boolean;
}

export interface IAIProvider {
  readonly id: string;
  readonly name: string;
  readonly supportedModels: AIModel[];
  configured?: boolean;

  configure(config: Record<string, string>): void | Promise<void>;
  execute(request: AIRequest): Promise<AIResponse>;

  /**
   * Get provider capabilities (optional)
   */
  getCapabilities?(): ProviderCapabilities;

  /**
   * Generate a structured object from AI response.
   * Optional capability - providers may throw if not supported.
   */
  generateObject?<T>(request: AIRequest, schema?: ZodType<T>): Promise<{ object: T; usage: AIUsage }>;
  abort?(): void;
  getContextWindow?(): number;
  getMaxOutputTokens?(): number;
  generateImage?(prompt: string, options?: {
    size?: string;
    model?: string;
    imageParams?: import("./provider").ImageGenParams;
  }): Promise<{ url?: string; base64?: string; revisedPrompt?: string }>;

  /**
   * Edit an image using a text prompt (e.g. StepFun image editing).
   * Optional capability - providers may throw if not supported.
   */
  editImage?(imageBase64: string, prompt: string, options?: {
    model?: string;
  }): Promise<{ url?: string; base64?: string }>;

  /**
   * Generate embedding vector for text.
   * Optional capability - providers may throw if not supported.
   */
  embedText?(text: string): Promise<number[]>;
}
