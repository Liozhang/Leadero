/**
 * AI Response Mock — 拦截 UnifiedAIProvider.execute() 注入预设响应。
 *
 * 使用方式:
 *   enableAIMock("chat_simple");
 *   // ... run test ...
 *   disableAIMock();
 *
 * 拦截原理: 在 UnifiedAIProvider.execute() 开头检查
 * globalThis.__LEADERO_MOCK_AI__，如果存在则返回预设响应。
 */

import type { AIResponse, AIToolCall } from "../../src/types/ai";

// ── Mock 场景响应 ──

export interface MockScenario {
  content: string | null;
  toolCalls?: AIToolCall[];
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  finishReason?: string;
  delay?: number; // 模拟延迟(ms)
  error?: { message: string; code?: string };
}

const SCENARIOS: Record<string, MockScenario> = {
  chat_simple: {
    content: "这是预设的测试回复。基于您的问题，我的分析如下。",
    usage: { promptTokens: 50, completionTokens: 30, totalTokens: 80 },
    finishReason: "stop",
  },
  chat_with_citation: {
    content: "根据您库中的文献，关于注意力机制的研究有以下发现：",
    usage: { promptTokens: 100, completionTokens: 60, totalTokens: 160 },
    finishReason: "stop",
  },
  chat_empty: {
    content: "",
    usage: { promptTokens: 20, completionTokens: 0, totalTokens: 20 },
    finishReason: "stop",
  },
  chat_timeout: {
    content: "",
    delay: 65000,
    error: { message: "Request timeout", code: "TIMEOUT" },
  },
  agent_single_tool: {
    content: null,
    toolCalls: [
      {
        id: "mock-tc-1",
        type: "function" as const,
        function: {
          name: "searchLibrary",
          arguments: JSON.stringify({ query: "machine learning" }),
        },
      },
    ],
    usage: { promptTokens: 80, completionTokens: 20, totalTokens: 100 },
    finishReason: "tool_calls",
  },
  agent_multi_tool: {
    content: null,
    toolCalls: [
      {
        id: "mock-tc-2",
        type: "function" as const,
        function: {
          name: "searchLibrary",
          arguments: JSON.stringify({ query: "attention mechanism" }),
        },
      },
      {
        id: "mock-tc-3",
        type: "function" as const,
        function: {
          name: "getItem",
          arguments: JSON.stringify({ itemId: 1 }),
        },
      },
    ],
    usage: { promptTokens: 100, completionTokens: 30, totalTokens: 130 },
    finishReason: "tool_calls",
  },
  agent_with_error: {
    content: null,
    toolCalls: [
      {
        id: "mock-tc-4",
        type: "function" as const,
        function: {
          name: "searchLibrary",
          arguments: JSON.stringify({ query: "test" }),
        },
      },
    ],
    usage: { promptTokens: 60, completionTokens: 15, totalTokens: 75 },
    finishReason: "tool_calls",
  },
  agent_final_summary: {
    content: "基于搜索和分析结果，我为您总结了以下要点：...",
    usage: { promptTokens: 200, completionTokens: 80, totalTokens: 280 },
    finishReason: "stop",
  },
  embedding_mock: {
    content: JSON.stringify([0.1, 0.2, 0.3, 0.4, 0.5]),
    usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    finishReason: "stop",
  },
  tool_createNote: {
    content: null,
    toolCalls: [
      {
        id: "mock-tc-note-1",
        type: "function" as const,
        function: {
          name: "createNote",
          arguments: JSON.stringify({
            content: "<h1>AI Generated Note</h1><p>This is a note created by AI for the selected item.</p>",
            parentItemId: "{{parentItemId}}",
          }),
        },
      },
    ],
    usage: { promptTokens: 120, completionTokens: 40, totalTokens: 160 },
    finishReason: "tool_calls",
  },
  tool_search: {
    content: null,
    toolCalls: [
      {
        id: "mock-tc-search-1",
        type: "function" as const,
        function: {
          name: "searchLibrary",
          arguments: JSON.stringify({ query: "attention mechanism" }),
        },
      },
    ],
    usage: { promptTokens: 80, completionTokens: 20, totalTokens: 100 },
    finishReason: "tool_calls",
  },
  chat_with_timeline: {
    content: "基于分析结果，关键发现如下：注意力机制显著提升了模型性能。",
    usage: { promptTokens: 150, completionTokens: 60, totalTokens: 210 },
    finishReason: "stop",
  },
  chat_with_tool_and_note: {
    content: null,
    toolCalls: [
      {
        id: "mock-tc-combo-1",
        type: "function" as const,
        function: {
          name: "searchLibrary",
          arguments: JSON.stringify({ query: "deep learning" }),
        },
      },
    ],
    usage: { promptTokens: 100, completionTokens: 25, totalTokens: 125 },
    finishReason: "tool_calls",
  },
  chat_rate_limit: {
    content: null,
    error: { message: "Rate limit exceeded. Please try again later.", code: "RATE_LIMIT" },
    delay: 10,
  },
  chat_network_error: {
    content: null,
    error: { message: "Network request failed", code: "NETWORK_ERROR" },
  },
  chat_cancel: {
    content: null,
    error: { message: "Request cancelled", code: "CANCEL" },
  },
};

// ── 启用/禁用 ──

const MARK = "__LEADERO_MOCK_AI__";

export function enableAIMock(scenarioId: string, overrides?: Partial<MockScenario>): void {
  const scenario = { ...SCENARIOS[scenarioId], ...overrides };
  if (scenario.content === undefined && !scenario.toolCalls && !scenario.error) {
    throw new Error(`Unknown mock scenario: ${scenarioId}`);
  }
  (globalThis as any)[MARK] = scenario;
}

export function disableAIMock(): void {
  delete (globalThis as any)[MARK];
}

export function getActiveMock(): MockScenario | undefined {
  return (globalThis as any)[MARK];
}

export function isMockActive(): boolean {
  return !!(globalThis as any)[MARK];
}

// ── 场景 ID 导出（供测试引用） ──
export const MOCK_SCENARIOS = Object.keys(SCENARIOS) as (keyof typeof SCENARIOS)[];
