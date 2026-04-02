/**
 * Shared SSE (Server-Sent Events) streaming helper for Zotero providers.
 *
 * Uses XHR with proper line buffering to handle SSE data that may arrive
 * split across multiple onprogress events.
 *
 * Supports both OpenAI-compatible and Anthropic-compatible SSE formats.
 */

import type { AIStreamChunk } from "../../types/ai";
import { StreamChunkType } from "../../types/ai";

export interface SSEStreamOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeout?: number;
}

/**
 * Parse an SSE data line into an AIStreamChunk.
 * Handles OpenAI-compatible (choices[0].delta) and Anthropic-compatible formats.
 */
function parseSSEDataLine(data: string): AIStreamChunk | null {
  if (data === "[DONE]") {
    return { type: StreamChunkType.DONE };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }

  // OpenAI-compatible format
  if (parsed.choices?.[0]?.delta) {
    const delta = parsed.choices[0].delta;
    if (delta.content) {
      return { type: StreamChunkType.CONTENT, content: delta.content };
    }
    if (delta.tool_calls) {
      // Return first tool call chunk
      const tc = delta.tool_calls[0];
      return {
        type: StreamChunkType.TOOL_CALL,
        toolCall: {
          index: tc.index,
          id: tc.id,
          name: tc.function?.name,
          arguments: tc.function?.arguments,
        },
      };
    }
    // finish_reason without content
    if (parsed.choices[0].finish_reason === "stop") {
      return { type: StreamChunkType.DONE };
    }
    return null;
  }

  // Anthropic-compatible format
  if (parsed.type === "content_block_delta" && parsed.delta?.text) {
    return { type: StreamChunkType.CONTENT, content: parsed.delta.text };
  }
  if (parsed.type === "content_block_stop") {
    return { type: StreamChunkType.METADATA, metadata: { finishReason: "stop" } };
  }
  if (parsed.type === "message_delta") {
    return {
      type: StreamChunkType.METADATA,
      metadata: {
        usage: parsed.usage ? {
          promptTokens: parsed.usage.input_tokens || 0,
          completionTokens: parsed.usage.output_tokens || 0,
          totalTokens: (parsed.usage.input_tokens || 0) + (parsed.usage.output_tokens || 0),
        } : undefined,
        finishReason: parsed.delta?.stop_reason,
      },
    };
  }
  if (parsed.type === "message_stop") {
    return { type: StreamChunkType.DONE };
  }

  return null;
}

/**
 * Create an SSE streaming request via XHR.
 * Yields AIStreamChunk objects as they arrive.
 */
export function createSSEStream(
  url: string,
  options: SSEStreamOptions
): { stream: AsyncIterable<AIStreamChunk>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const timeout = options.timeout || 120000;

  const chunkQueue: AIStreamChunk[] = [];
  let resolveWait: (() => void) | null = null;
  let isDone = false;
  let error: Error | null = null;

  const waitForChunk = (): Promise<void> =>
    new Promise((resolve) => { resolveWait = resolve; });

  let lineBuffer = ""; // Accumulates incomplete lines across onprogress events

  xhr.open(options.method || "POST", url, true);

  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      xhr.setRequestHeader(key, value);
    }
  }
  xhr.timeout = timeout;

  xhr.onprogress = () => {
    const responseText = xhr.responseText;
    // Only process the new data since last call
    const newData = responseText.slice(lineBuffer.length);
    lineBuffer = responseText;

    // Prepend any leftover from previous incomplete processing
    const fullData = newData;

    // Process line by line, keeping the last (possibly incomplete) line
    const lines = fullData.split("\n");

    // If the data doesn't end with \n, the last element is an incomplete line
    // It will be included in lineBuffer and re-processed on next onprogress
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Skip empty lines (SSE event separators)
      if (line.trim() === "") {
        continue;
      }

      // Only process "data: " lines
      if (line.startsWith("data: ")) {
        const data = line.slice(6).trim();
        const chunk = parseSSEDataLine(data);
        if (chunk) {
          chunkQueue.push(chunk);
          if (resolveWait) resolveWait();
        }
      }
      // Ignore other SSE fields (event:, id:, retry:, comments)
    }
  };

  xhr.onloadend = () => {
    isDone = true;
    if (resolveWait) resolveWait();
  };

  xhr.onerror = () => {
    error = new Error("Network error");
    isDone = true;
    if (resolveWait) resolveWait();
  };

  xhr.ontimeout = () => {
    error = new Error(`Request timeout after ${timeout}ms`);
    isDone = true;
    if (resolveWait) resolveWait();
  };

  xhr.send(options.body || null);

  const abort = () => {
    xhr.abort();
    isDone = true;
    if (resolveWait) resolveWait();
  };

  async function* generate(): AsyncGenerator<AIStreamChunk> {
    try {
      while (!isDone || chunkQueue.length > 0) {
        if (chunkQueue.length === 0) {
          if (isDone) break;
          await waitForChunk();
          continue;
        }

        const chunk = chunkQueue.shift()!;
        yield chunk;

        if (chunk.type === StreamChunkType.DONE || chunk.type === StreamChunkType.ERROR) {
          break;
        }
      }

      if (error) {
        yield { type: StreamChunkType.ERROR, error: error.message };
      }
    } catch (e: any) {
      yield { type: StreamChunkType.ERROR, error: e.message || "Streaming error" };
    }
  }

  return { stream: generate(), abort };
}
