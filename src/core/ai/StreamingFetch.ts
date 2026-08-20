declare const Zotero: any;
import { buildHttpError } from "../agent/agentErrors";

export type StreamCallback = (token: string) => void;

export interface ToolCallResult {
	id: string;
	name: string;
	arguments: string;
}

export interface StreamingFetchResult {
	content: string;
	toolCalls: ToolCallResult[];
	usage?: {
		promptTokens: number;
		completionTokens: number;
		totalTokens: number;
		cacheReadTokens?: number;
		cacheWriteTokens?: number;
		reasoningTokens?: number;
	};
}

export async function streamChatCompletion(params: {
	url: string;
	headers: Record<string, string>;
	body: string;
	providerType: "openai" | "anthropic";
	onChunk: StreamCallback;
	onToolCallDelta?: (toolCall: {
		id: string;
		name: string;
		arguments: string;
	}) => void;
	signal?: { aborted: boolean };
}): Promise<StreamingFetchResult> {
	const { url, headers, body, providerType, onChunk, onToolCallDelta, signal } =
		params;

	let accumulated = "";
	const toolCalls: ToolCallResult[] = [];
	let usage:
		| { promptTokens: number; completionTokens: number; totalTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number }
		| undefined;

	// --- Anthropic-specific tracking ---
	let anthropicInputTokens = 0;
	let anthropicOutputTokens = 0;
	let anthropicCacheReadTokens = 0;
	let anthropicCacheWriteTokens = 0;
	// Map from content block index to {id, name, partialArguments}
	const anthropicToolBlocks = new Map<
		number,
		{ id: string; name: string; partialArguments: string }
	>();

	// --- OpenAI tool call tracking ---
	// Map from tool_call index to accumulated ToolCallResult
	const openaiToolCalls = new Map<
		number,
		{ id: string; name: string; arguments: string }
	>();

	return new Promise<StreamingFetchResult>((resolve, reject) => {
		let completed = false;
		let resolved = false;

		const finish = () => {
			if (resolved) return;
			resolved = true;

			// Finalise OpenAI tool calls
			if (providerType === "openai") {
				for (const [, tc] of openaiToolCalls) {
					toolCalls.push({
						id: tc.id,
						name: tc.name,
						arguments: tc.arguments,
					});
				}
			}

			// Finalise Anthropic tool calls
			if (providerType === "anthropic") {
				for (const [, block] of anthropicToolBlocks) {
					toolCalls.push({
						id: block.id,
						name: block.name,
						arguments: block.partialArguments,
					});
				}
				if (anthropicInputTokens > 0 || anthropicOutputTokens > 0) {
					usage = {
						promptTokens: anthropicInputTokens,
						completionTokens: anthropicOutputTokens,
						totalTokens: anthropicInputTokens + anthropicOutputTokens,
						cacheReadTokens: anthropicCacheReadTokens || undefined,
						cacheWriteTokens: anthropicCacheWriteTokens || undefined,
					};
				}
			}

			resolve({ content: accumulated, toolCalls, usage });
		};

		let lastPosition = 0;
		let lineBuffer = "";

		// --- SSE parsing helpers ---

		function processOpenAILine(line: string): void {
			const trimmed = line.trim();
			if (!trimmed.startsWith("data: ")) return;

			const sseData = trimmed.slice(6); // strip "data: "
			if (sseData === "[DONE]") {
				completed = true;
				return;
			}

				let parsed: any;
				try {
					parsed = JSON.parse(sseData);
				} catch (e) {
					Zotero.debug("[Leadero] StreamingFetch: partial JSON chunk (normal during streaming): " + e);
					// Non-fatal: incomplete JSON from a partial read
					return;
				}

			// Usage from the final chunk
			if (parsed.usage) {
				usage = {
					promptTokens: parsed.usage.prompt_tokens ?? 0,
					completionTokens: parsed.usage.completion_tokens ?? 0,
					totalTokens: parsed.usage.total_tokens ?? 0,
					cacheReadTokens: parsed.usage.prompt_tokens_details?.cached_tokens ?? 0,
					reasoningTokens: parsed.usage.completion_tokens_details?.reasoning_tokens ?? 0,
				};
			}

			const choices = parsed.choices;
			if (!choices || choices.length === 0) return;

			const delta = choices[0].delta;
			if (!delta) return;

			// Text content
			if (delta.content) {
				accumulated += delta.content;
				onChunk(delta.content);
			}

			// Tool calls (incremental)
			if (delta.tool_calls) {
				for (const tc of delta.tool_calls) {
					const idx: number = tc.index ?? 0;
					let existing = openaiToolCalls.get(idx);
					if (!existing) {
						existing = { id: "", name: "", arguments: "" };
						openaiToolCalls.set(idx, existing);
					}
					if (tc.id) existing.id = tc.id;
					if (tc.function?.name) existing.name = tc.function.name;
					if (tc.function?.arguments)
						existing.arguments += tc.function.arguments;

					if (onToolCallDelta) {
						onToolCallDelta({
							id: existing.id,
							name: existing.name,
							arguments: existing.arguments,
						});
					}
				}
			}
		}

		function processAnthropicEvent(
			eventType: string,
			dataStr: string
		): void {
			let parsed: any;
			try {
				parsed = JSON.parse(dataStr);
			} catch (e) {
				Zotero.debug("[Leadero] StreamingFetch: Anthropic event JSON parse failed: " + e);
				return;
			}

			switch (eventType) {
				case "message_start": {
					if (parsed.message?.usage?.input_tokens) {
						anthropicInputTokens = parsed.message.usage.input_tokens;
					}
					if (parsed.message?.usage?.cache_read_input_tokens) {
						anthropicCacheReadTokens = parsed.message.usage.cache_read_input_tokens;
					}
					if (parsed.message?.usage?.cache_creation_input_tokens) {
						anthropicCacheWriteTokens = parsed.message.usage.cache_creation_input_tokens;
					}
					break;
				}
				case "content_block_start": {
					const block = parsed.content_block;
					if (block?.type === "tool_use") {
						anthropicToolBlocks.set(parsed.index, {
							id: block.id ?? "",
							name: block.name ?? "",
							partialArguments: "",
						});
					}
					break;
				}
				case "content_block_delta": {
					const delta = parsed.delta;
					if (!delta) break;
					if (delta.type === "text_delta" && delta.text) {
						accumulated += delta.text;
						onChunk(delta.text);
					} else if (delta.type === "input_json_delta" && delta.partial_json) {
						const idx: number = parsed.index;
						const block = anthropicToolBlocks.get(idx);
						if (block) {
							block.partialArguments += delta.partial_json;
							if (onToolCallDelta) {
								onToolCallDelta({
									id: block.id,
									name: block.name,
									arguments: block.partialArguments,
								});
							}
						}
					}
					break;
				}
				case "message_delta": {
					if (parsed.usage?.output_tokens) {
						anthropicOutputTokens = parsed.usage.output_tokens;
					}
					break;
				}
				case "message_stop": {
					completed = true;
					break;
				}
			}
		}

		// --- Anthropic SSE multi-line buffer ---
		// Anthropic sends paired lines: "event: <type>\ndata: <json>\n\n"
		let pendingEventType = "message";

		function processLine(line: string): void {
			if (providerType === "openai") {
				processOpenAILine(line);
			} else {
				// Anthropic: look for event: and data: lines
				const trimmed = line.trim();
				if (trimmed.startsWith("event:")) {
					pendingEventType = trimmed.slice(6).trim();
				} else if (trimmed.startsWith("data:")) {
					const dataStr = trimmed.slice(5).trim();
					processAnthropicEvent(pendingEventType, dataStr);
					// Reset event type after consuming the data line
					pendingEventType = "message";
				} else if (trimmed === "") {
					// Empty line separates events; no-op
					pendingEventType = "message";
				}
			}
		}

		// --- XHR observer ---

		// Abort handling: onprogress is the only place that checked signal.aborted.
		// If the server stops sending data but keeps the connection open, onprogress
		// stops firing and the Promise hangs forever. Keep a reference to the XHR
		// and poll signal.aborted so abort is detected regardless of XHR activity.
		let xhrRef: XMLHttpRequest | null = null;
		let abortTimer: ReturnType<typeof setInterval> | null = null;
		const clearAbortWatch = () => {
			if (abortTimer) {
				clearInterval(abortTimer);
				abortTimer = null;
			}
		};
		const startAbortWatch = (xhr: XMLHttpRequest) => {
			xhrRef = xhr;
			abortTimer = setInterval(() => {
				if (signal?.aborted) {
					xhrRef?.abort();
					finish();
					clearAbortWatch();
				}
			}, 100);
		};

		const requestObserver = (xhr: XMLHttpRequest) => {
			startAbortWatch(xhr);
			xhr.onprogress = () => {
				if (signal?.aborted) {
					xhr.abort();
					finish();
					return;
				}

				const responseText = xhr.responseText ?? "";
				const newText = responseText.substring(lastPosition);
				lastPosition = responseText.length;
				lineBuffer += newText;

				const lines = lineBuffer.split("\n");
				// Keep the last (potentially incomplete) line in the buffer
				lineBuffer = lines.pop() || "";

				for (const line of lines) {
					if (completed) break;
					processLine(line);
				}
			};

			xhr.onreadystatechange = () => {
				if (xhr.readyState === 4) {
					// Process any remaining buffered data regardless of completed flag;
					// an abort mid-stream can leave unprocessed data in the buffer.
					if (lineBuffer.length > 0) {
						processLine(lineBuffer);
						lineBuffer = "";
					}
					if (!resolved) {
						const status = xhr.status;
						if (status >= 200 && status < 300) {
							finish();
						} else {
							// Try to extract a meaningful error message
							let errorMsg = `HTTP ${status}`;
							const errText = xhr.responseText ?? "";
							try {
								const errBody = JSON.parse(errText);
								if (errBody.error?.message) {
									errorMsg = errBody.error.message;
								} else if (typeof errBody.message === "string") {
									errorMsg = errBody.message;
								} else {
									errorMsg += ": " + errText.slice(0, 200);
								}
								} catch (e) {
									Zotero.debug("[Leadero] StreamingFetch: error body JSON parse failed: " + e);
									if (errText) {
									errorMsg += ": " + errText.slice(0, 200);
								}
							}
							reject(buildHttpError(status, errorMsg, errText));
						}
					}
				}
			};
		};

		// Fire the request
		try {
			Zotero.HTTP.request("POST", url, {
				body,
				headers,
				requestObserver,
				timeout: 300000, // 5 minutes — long enough for large model responses
			});
		} catch (err) {
			// Network-level error (DNS failure, CORS, etc.)
			reject(
				new Error(
					`Network error: ${err instanceof Error ? err.message : String(err)}`
				)
			);
		}
	});
}
