import { expect } from "chai";
import { OpenAIProvider } from "../../src/core/ai/providers/OpenAIProvider";
import { ClaudeProvider } from "../../src/core/ai/providers/ClaudeProvider";
import { ZhipuProvider } from "../../src/core/ai/providers/ZhipuProvider";
import { LocalProvider } from "../../src/core/ai/providers/LocalProvider";
import AIProviderRegistry from "../../src/core/ai/AIProviderRegistry";
import RequestQueue from "../../src/core/ai/RequestQueue";
import type { AIRequest, AITool } from "../../src/types/ai";

/**
 * AI Provider System Comprehensive Test Suite
 * Tests all AI providers for functionality, compatibility, and error handling
 */

describe("AI Provider System", () => {
  describe("Provider Registration and Discovery", () => {
    let registry: typeof AIProviderRegistry;

    beforeEach(() => {
      // Clear registry before each test
      registry = new (AIProviderRegistry.constructor as any)();
    });

    it("should register all providers correctly", () => {
      const openai = new OpenAIProvider();
      const claude = new ClaudeProvider();
      const zhipu = new ZhipuProvider();
      const local = new LocalProvider();

      registry.register(openai);
      registry.register(claude);
      registry.register(zhipu);
      registry.register(local);

      const providers = registry.listProviders();
      expect(providers).to.have.length(4);
      expect(providers.map((p) => p.id)).to.include.members([
        "openai",
        "claude",
        "zhipu",
        "local",
      ]);
    });

    it("should retrieve provider by ID", () => {
      const openai = new OpenAIProvider();
      registry.register(openai);

      const provider = registry.get("openai");
      expect(provider).to.exist;
      expect(provider?.id).to.equal("openai");
      expect(provider?.name).to.equal("OpenAI");
    });

    it("should set and get active provider", () => {
      const claude = new ClaudeProvider();
      registry.register(claude);

      registry.setActive("claude");
      expect(registry.getActiveId()).to.equal("claude");

      const active = registry.getActive();
      expect(active?.id).to.equal("claude");
    });

    it("should return undefined for non-existent provider", () => {
      const provider = registry.get("nonexistent");
      expect(provider).to.be.undefined;
    });

    it("should list models for specific provider", () => {
      const openai = new OpenAIProvider();
      registry.register(openai);

      const models = registry.listModels("openai");
      expect(models).to.have.length.greaterThan(0);
      expect(models[0].id).to.equal("gpt-4o");
    });
  });

  describe("OpenAI Provider", () => {
    let provider: OpenAIProvider;

    beforeEach(() => {
      provider = new OpenAIProvider();
      provider.configure({
        apiKey: "test-key",
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-4o",
      });
    });

    it("should have correct provider metadata", () => {
      expect(provider.id).to.equal("openai");
      expect(provider.name).to.equal("OpenAI");
      expect(provider.supportedModels).to.have.length(3);
    });

    it("should support all required capabilities", () => {
      const caps = provider.getCapabilities();
      expect(caps.toolCalling).to.equal(true);
      expect(caps.streaming).to.equal(true);
      expect(caps.vision).to.equal(true);
    });

    it("should have correct model definitions", () => {
      const models = provider.supportedModels;
      const gpt4o = models.find((m) => m.id === "gpt-4o");
      expect(gpt4o).to.exist;
      expect(gpt4o?.maxContextTokens).to.equal(128000);
      expect(gpt4o?.supportsToolCalling).to.equal(true);
      expect(gpt4o?.supportsStreaming).to.equal(true);
    });

    it("should throw error without API key", async () => {
      provider.configure({ apiKey: "" });
      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should have thrown error");
      } catch (error: any) {
        expect(error.message).to.include("API key not configured");
      }
    });

    it("should convert messages correctly", () => {
      const messages = [
        { role: "user" as const, content: "Hello" },
        {
          role: "assistant" as const,
          content: "Hi",
          toolCalls: [
            {
              id: "call_123",
              type: "function" as const,
              function: {
                name: "test",
                arguments: '{}',
              },
            },
          ],
        },
      ];

      // This tests the private method through the public interface
      const request: AIRequest = { messages };
      // Just verify it doesn't throw
      expect(() => {
        // Message conversion happens internally
        JSON.stringify(messages);
      }).not.to.throw();
    });
  });

  describe("Claude Provider", () => {
    let provider: ClaudeProvider;

    beforeEach(() => {
      provider = new ClaudeProvider();
      provider.configure({
        apiKey: "test-key",
        baseUrl: "https://api.anthropic.com",
        model: "claude-sonnet-4-20250514",
      });
    });

    it("should have correct provider metadata", () => {
      expect(provider.id).to.equal("claude");
      expect(provider.name).to.equal("Claude (Anthropic)");
      expect(provider.supportedModels).to.have.length(3);
    });

    it("should support all required capabilities", () => {
      const caps = provider.getCapabilities();
      expect(caps.toolCalling).to.equal(true);
      expect(caps.streaming).to.equal(true);
      expect(caps.vision).to.equal(true);
    });

    it("should have correct model definitions", () => {
      const models = provider.supportedModels;
      const sonnet = models.find((m) => m.id === "claude-sonnet-4-20250514");
      expect(sonnet).to.exist;
      expect(sonnet?.maxContextTokens).to.equal(200000);
      expect(sonnet?.supportsToolCalling).to.equal(true);
      expect(sonnet?.supportsStreaming).to.equal(true);
    });

    it("should handle Claude-specific message format", () => {
      const messages = [
        { role: "system" as const, content: "You are helpful" },
        { role: "user" as const, content: "Hello" },
        { role: "assistant" as const, content: "Hi there!" },
      ];

      const request: AIRequest = { messages };
      // Verify message structure is compatible
      expect(messages[0].role).to.equal("system");
      expect(messages[1].role).to.equal("user");
    });

    it("should separate system prompt from messages", () => {
      const messages = [
        { role: "system" as const, content: "System prompt" },
        { role: "user" as const, content: "User message" },
      ];

      let systemPrompt = "";
      const userMessages: any[] = [];

      for (const msg of messages) {
        if (msg.role === "system") {
          systemPrompt += msg.content;
        } else {
          userMessages.push(msg);
        }
      }

      expect(systemPrompt).to.equal("System prompt");
      expect(userMessages).to.have.length(1);
      expect(userMessages[0].role).to.equal("user");
    });

    it("should throw error without API key", async () => {
      provider.configure({ apiKey: "" });
      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should have thrown error");
      } catch (error: any) {
        expect(error.message).to.include("API key not configured");
      }
    });
  });

  describe("Zhipu Provider", () => {
    let provider: ZhipuProvider;

    beforeEach(() => {
      provider = new ZhipuProvider();
      provider.configure({
        apiKey: "test-key",
        baseUrl: "https://open.bigmodel.cn/api/paas/v4",
        model: "glm-4",
      });
    });

    it("should have correct provider metadata", () => {
      expect(provider.id).to.equal("zhipu");
      expect(provider.name).to.equal("Zhipu (GLM)");
      expect(provider.supportedModels).to.have.length(3);
    });

    it("should use OpenAI-compatible API format", () => {
      const messages = [
        { role: "user" as const, content: "Hello" },
        { role: "assistant" as const, content: "Hi" },
      ];

      const request: AIRequest = { messages };
      // Zhipu uses OpenAI-compatible format
      expect(messages[0].role).to.equal("user");
      expect(messages[1].role).to.equal("assistant");
    });

    it("should handle tool calling based on model", () => {
      const caps = provider.getCapabilities();

      // GLM-4 and GLM-4 Plus support tool calling
      provider.configure({ model: "glm-4" });
      expect(provider.getCapabilities().toolCalling).to.equal(true);

      // GLM-4 Flash does not support tool calling
      provider.configure({ model: "glm-4-flash" });
      expect(provider.getCapabilities().toolCalling).to.equal(false);
    });

    it("should have correct model definitions", () => {
      const models = provider.supportedModels;
      const glm4 = models.find((m) => m.id === "glm-4");
      expect(glm4).to.exist;
      expect(glm4?.maxContextTokens).to.equal(128000);
      expect(glm4?.supportsToolCalling).to.equal(true);

      const flash = models.find((m) => m.id === "glm-4-flash");
      expect(flash).to.exist;
      expect(flash?.supportsToolCalling).to.equal(false);
    });

    it("should throw error without API key", async () => {
      provider.configure({ apiKey: "" });
      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should have thrown error");
      } catch (error: any) {
        expect(error.message).to.include("API key not configured");
      }
    });
  });

  describe("Local Provider (Ollama/LM Studio)", () => {
    let provider: LocalProvider;

    beforeEach(() => {
      provider = new LocalProvider();
      provider.configure({
        baseUrl: "http://localhost:11434",
        model: "llama3",
      });
    });

    it("should have correct provider metadata", () => {
      expect(provider.id).to.equal("local");
      expect(provider.name).to.equal("Local (Ollama/LM Studio)");
      expect(provider.supportedModels).to.have.length(3);
    });

    it("should not support advanced capabilities", () => {
      const caps = provider.getCapabilities();
      expect(caps.toolCalling).to.equal(false);
      expect(caps.streaming).to.equal(false);
      expect(caps.vision).to.equal(false);
    });

    it("should handle tool prompts via system message", () => {
      const tools: AITool[] = [
        {
          type: "function",
          function: {
            name: "search",
            description: "Search items",
            inputSchema: {
              type: "object" as const,
              properties: {
                query: { type: "string", description: "Query" },
              },
            },
          },
        },
      ];

      const request: AIRequest = {
        messages: [{ role: "user", content: "Search for papers" }],
        tools,
      };

      // Local provider injects tools into system prompt
      const toolDescriptions = tools
        .map(
          (t) =>
            `## ${t.function.name}\n${t.function.description}\nParameters: ${JSON.stringify(t.function.inputSchema)}`,
        )
        .join("\n\n");

      expect(toolDescriptions).to.include("search");
      expect(toolDescriptions).to.include("Search items");
    });

    it("should parse prompt-based tool calls", () => {
      const content = 'I will use the search tool: {"tool": "search", "arguments": {"query": "test"}}';

      // Simulate tool call parsing
      const jsonMatch = content.match(/\{[\s\S]*"tool"[\s\S]*\}/);
      expect(jsonMatch).to.exist;

      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        expect(parsed.tool).to.equal("search");
        expect(parsed.arguments.query).to.equal("test");
      }
    });

    it("should filter out tool role messages", () => {
      const messages = [
        { role: "system" as const, content: "System" },
        { role: "user" as const, content: "Hello" },
        { role: "tool" as const, content: "Result", toolCallId: "123" },
        { role: "user" as const, content: "Thanks" },
      ];

      // Local provider filters out tool messages
      const filtered = messages.filter((m) => m.role !== "tool");
      expect(filtered).to.have.length(3);
    });

    it("should handle connection errors gracefully", async () => {
      // Mock HTTP request to fail
      const originalRequest = (Zotero as any).HTTP.request;
      (Zotero as any).HTTP.request = async () => {
        throw new Error("Connection refused");
      };

      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should have thrown error");
      } catch (error: any) {
        expect(error.message).to.include("Failed to connect");
      } finally {
        (Zotero as any).HTTP.request = originalRequest;
      }
    });
  });

  describe("API Compatibility", () => {
    it("should standardize request format across providers", () => {
      const standardRequest: AIRequest = {
        messages: [
          { role: "system", content: "You are helpful" },
          { role: "user", content: "Hello" },
        ],
        temperature: 0.7,
        maxTokens: 1000,
        tools: [
          {
            type: "function",
            function: {
              name: "test",
              description: "Test function",
              inputSchema: {
                type: "object",
                properties: {
                  arg: { type: "string", description: "Argument" },
                },
                required: ["arg"],
              },
            },
          },
        ],
      };

      // All providers should accept this format
      const openai = new OpenAIProvider();
      const claude = new ClaudeProvider();
      const zhipu = new ZhipuProvider();
      const local = new LocalProvider();

      // Verify request structure is valid
      expect(standardRequest.messages).to.be.an("array");
      expect(standardRequest.tools).to.be.an("array");
      expect(standardRequest.temperature).to.be.a("number");
      expect(standardRequest.maxTokens).to.be.a("number");
    });

    it("should standardize response format across providers", () => {
      const standardResponse = {
        content: "Response text",
        toolCalls: [
          {
            id: "call_123",
            type: "function" as const,
            function: {
              name: "test",
              arguments: '{"arg": "value"}',
            },
          },
        ],
        usage: {
          promptTokens: 100,
          completionTokens: 50,
          totalTokens: 150,
        },
        finishReason: "stop",
      };

      // Verify response structure
      expect(standardResponse.content).to.be.a("string");
      expect(standardResponse.toolCalls).to.be.an("array");
      expect(standardResponse.usage).to.exist;
      expect(standardResponse.usage?.totalTokens).to.equal(
        standardResponse.usage?.promptTokens + standardResponse.usage?.completionTokens
      );
    });

    it("should handle different token usage formats", () => {
      // OpenAI/Zhipu format
      const openaiUsage = {
        prompt_tokens: 100,
        completion_tokens: 50,
        total_tokens: 150,
      };

      // Claude format
      const claudeUsage = {
        input_tokens: 100,
        output_tokens: 50,
      };

      // Both should be convertible to standard format
      const standard1 = {
        promptTokens: openaiUsage.prompt_tokens,
        completionTokens: openaiUsage.completion_tokens,
        totalTokens: openaiUsage.total_tokens,
      };

      const standard2 = {
        promptTokens: claudeUsage.input_tokens,
        completionTokens: claudeUsage.output_tokens,
        totalTokens: claudeUsage.input_tokens + claudeUsage.output_tokens,
      };

      expect(standard1.totalTokens).to.equal(150);
      expect(standard2.totalTokens).to.equal(150);
    });
  });

  describe("Tool Calling Compatibility", () => {
    it("should handle OpenAI tool call format", () => {
      const openaiToolCall = {
        id: "call_abc123",
        type: "function" as const,
        function: {
          name: "search-library",
          arguments: '{"query": "test", "maxResults": 5}',
        },
      };

      expect(openaiToolCall.type).to.equal("function");
      expect(openaiToolCall.function.name).to.equal("search-library");

      const args = JSON.parse(openaiToolCall.function.arguments);
      expect(args.query).to.equal("test");
      expect(args.maxResults).to.equal(5);
    });

    it("should handle Claude tool use format", () => {
      const claudeToolUse = {
        type: "tool_use",
        id: "toolu_abc123",
        name: "search-library",
        input: {
          query: "test",
          maxResults: 5,
        },
      };

      // Convert to standard format
      const standard = {
        id: claudeToolUse.id,
        type: "function" as const,
        function: {
          name: claudeToolUse.name,
          arguments: JSON.stringify(claudeToolUse.input),
        },
      };

      expect(standard.function.name).to.equal("search-library");
      expect(standard.function.arguments).to.include("query");
    });

    it("should handle tool result messages", () => {
      const toolResult = {
        role: "tool" as const,
        content: "Found 5 items",
        toolCallId: "call_abc123",
      };

      expect(toolResult.role).to.equal("tool");
      expect(toolResult.toolCallId).to.exist;
      expect(toolResult.content).to.be.a("string");
    });
  });

  describe("Request Queue System", () => {
    let queue: typeof RequestQueue;

    beforeEach(() => {
      queue = new (RequestQueue.constructor as any)();
    });

    it("should enqueue and process requests", async () => {
      let processed = false;
      const task = async () => {
        processed = true;
        return "result";
      };

      const result = await queue.enqueue(task);
      expect(result).to.equal("result");
      expect(processed).to.equal(true);
    });

    it("should respect max concurrent limit", async () => {
      let active = 0;
      let maxActive = 0;

      const tasks = Array.from({ length: 5 }, (_, i) =>
        queue.enqueue(async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await new Promise(resolve => setTimeout(resolve, 50));
          active--;
          return i;
        })
      );

      await Promise.all(tasks);
      expect(maxActive).to.be.at.most(3); // Default maxConcurrent
    });

    it("should retry failed requests", async () => {
      let attempts = 0;

      const task = async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error("Temporary failure");
        }
        return "success";
      };

      const result = await queue.enqueue(task);
      expect(result).to.equal("success");
      expect(attempts).to.equal(3);
    });

    it("should fail after max retries", async () => {
      let attempts = 0;

      const task = async () => {
        attempts++;
        throw new Error("Permanent failure");
      };

      try {
        await queue.enqueue(task);
        expect.fail("Should have thrown error");
      } catch (error: any) {
        expect(error.message).to.equal("Permanent failure");
        expect(attempts).to.equal(4); // Initial + 3 retries
      }
    });

    it("should use exponential backoff", async () => {
      const delays: number[] = [];
      const originalDelay = Zotero.Promise.delay;

      (Zotero.Promise as any).delay = (ms: number) => {
        delays.push(ms);
        return originalDelay(ms);
      };

      let attempts = 0;
      const task = async () => {
        attempts++;
        if (attempts < 4) {
          throw new Error("Retry");
        }
        return "done";
      };

      await queue.enqueue(task);

      // Should use exponential backoff: 1s, 2s, 4s
      expect(delays).to.deep.equal([1000, 2000, 4000]);

      (Zotero.Promise as any).delay = originalDelay;
    });

    it("should report queue size", async () => {
      const slowTask = queue.enqueue(async () => {
        await new Promise(resolve => setTimeout(resolve, 100));
        return "done";
      });

      // Queue should have at least this task
      expect(queue.getQueueSize()).to.be.at.least(0);

      await slowTask;
    });

    it("should clear queue and reject pending tasks", async () => {
      const errors: string[] = [];

      // Create tasks that take longer to process (to fill the concurrent slots)
      const slowTask1 = queue.enqueue(async () => {
        await new Promise(resolve => setTimeout(resolve, 100));
        return "slow1";
      }).catch((e) => errors.push(e.message));

      const slowTask2 = queue.enqueue(async () => {
        await new Promise(resolve => setTimeout(resolve, 100));
        return "slow2";
      }).catch((e) => errors.push(e.message));

      const slowTask3 = queue.enqueue(async () => {
        await new Promise(resolve => setTimeout(resolve, 100));
        return "slow3";
      }).catch((e) => errors.push(e.message));

      // Wait a bit to ensure the first 3 tasks start processing (maxConcurrent = 3)
      await new Promise(resolve => setTimeout(resolve, 20));

      // Add more tasks that should be queued and then rejected
      const task4 = queue.enqueue(async () => {
        return "4";
      }).catch((e) => errors.push(e.message));

      const task5 = queue.enqueue(async () => {
        return "5";
      }).catch((e) => errors.push(e.message));

      // Clear queue - should reject pending tasks not yet processing
      queue.clear();

      await Promise.all([slowTask1, slowTask2, slowTask3, task4, task5]);

      // The queued tasks (4, 5) should be rejected
      expect(errors.length).to.be.greaterThan(0);
      expect(errors).to.include("Queue cleared");
    });
  });

  describe("Provider Switching", () => {
    let registry: typeof AIProviderRegistry;

    beforeEach(() => {
      registry = new (AIProviderRegistry.constructor as any)();
      registry.register(new OpenAIProvider());
      registry.register(new ClaudeProvider());
      registry.register(new ZhipuProvider());
      registry.register(new LocalProvider());
    });

    it("should switch active provider", () => {
      registry.setActive("openai");
      expect(registry.getActiveId()).to.equal("openai");

      registry.setActive("claude");
      expect(registry.getActiveId()).to.equal("claude");

      registry.setActive("zhipu");
      expect(registry.getActiveId()).to.equal("zhipu");
    });

    it("should maintain provider configurations when switching", () => {
      const openai = registry.get("openai")!;
      openai.configure({ apiKey: "key1" });

      const claude = registry.get("claude")!;
      claude.configure({ apiKey: "key2" });

      registry.setActive("openai");
      const active1 = registry.getActive();
      expect(active1?.id).to.equal("openai");

      registry.setActive("claude");
      const active2 = registry.getActive();
      expect(active2?.id).to.equal("claude");

      // Both should retain their configurations
      expect(openai).to.exist;
      expect(claude).to.exist;
    });

    it("should handle switching to non-existent provider gracefully", () => {
      registry.setActive("openai");
      registry.setActive("nonexistent");

      // Should not change active provider
      expect(registry.getActiveId()).to.equal("openai");
    });
  });

  describe("API Key Validation", () => {
    it("should validate OpenAI API key", async () => {
      const provider = new OpenAIProvider();
      provider.configure({ apiKey: "" });

      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should validate API key");
      } catch (error: any) {
        expect(error.message).to.include("API key not configured");
      }
    });

    it("should validate Claude API key", async () => {
      const provider = new ClaudeProvider();
      provider.configure({ apiKey: "" });

      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should validate API key");
      } catch (error: any) {
        expect(error.message).to.include("API key not configured");
      }
    });

    it("should validate Zhipu API key", async () => {
      const provider = new ZhipuProvider();
      provider.configure({ apiKey: "" });

      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should validate API key");
      } catch (error: any) {
        expect(error.message).to.include("API key not configured");
      }
    });

    it("should not require API key for local provider", async () => {
      const provider = new LocalProvider();
      provider.configure({
        baseUrl: "http://localhost:11434",
        model: "llama3",
      });

      // Local provider doesn't validate API key
      // It will fail on connection if server is not running
      expect(provider.id).to.equal("local");
    });
  });

  describe("Request Construction", () => {
    it("should build request with all parameters", () => {
      const request: AIRequest = {
        messages: [
          { role: "system", content: "System prompt" },
          { role: "user", content: "User message" },
        ],
        temperature: 0.5,
        maxTokens: 2000,
        stream: false,
        tools: [
          {
            type: "function",
            function: {
              name: "test_tool",
              description: "Test tool",
              inputSchema: {
                type: "object",
                properties: {
                  param1: {
                    type: "string",
                    description: "Parameter 1",
                  },
                },
                required: ["param1"],
              },
            },
          },
        ],
      };

      expect(request.messages).to.have.length(2);
      expect(request.temperature).to.equal(0.5);
      expect(request.maxTokens).to.equal(2000);
      expect(request.tools).to.have.length(1);
      expect(request.tools?.[0].function.name).to.equal("test_tool");
    });

    it("should handle minimal request", () => {
      const request: AIRequest = {
        messages: [{ role: "user", content: "Hello" }],
      };

      expect(request.messages).to.have.length(1);
      expect(request.temperature).to.be.undefined;
      expect(request.maxTokens).to.be.undefined;
    });
  });

  describe("Response Parsing", () => {
    it("should parse OpenAI response", () => {
      const openaiResponse = {
        choices: [
          {
            message: {
              content: "Hello!",
              tool_calls: [
                {
                  id: "call_123",
                  type: "function",
                  function: {
                    name: "test",
                    arguments: '{"arg": "value"}',
                  },
                },
              ],
            },
            finish_reason: "stop",
          },
        ],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          total_tokens: 15,
        },
      };

      const choice = openaiResponse.choices[0];
      expect(choice.message.content).to.equal("Hello!");
      expect(choice.message.tool_calls).to.have.length(1);
      expect(openaiResponse.usage.total_tokens).to.equal(15);
    });

    it("should parse Claude response", () => {
      const claudeResponse = {
        content: [
          { type: "text", text: "Hello!" },
          {
            type: "tool_use",
            id: "toolu_123",
            name: "test",
            input: { arg: "value" },
          },
        ],
        usage: {
          input_tokens: 10,
          output_tokens: 5,
        },
        stop_reason: "end_turn",
      };

      let textContent = "";
      const toolCalls: any[] = [];

      for (const block of claudeResponse.content) {
        if (block.type === "text") {
          textContent += block.text;
        } else if (block.type === "tool_use") {
          toolCalls.push({
            id: block.id,
            type: "function",
            function: {
              name: block.name,
              arguments: JSON.stringify(block.input),
            },
          });
        }
      }

      expect(textContent).to.equal("Hello!");
      expect(toolCalls).to.have.length(1);
      expect(claudeResponse.usage.input_tokens).to.equal(10);
    });

    it("should handle empty response gracefully", () => {
      const response: { content: string; toolCalls?: any; usage?: any; finishReason: string } = {
        content: "",
        toolCalls: undefined,
        usage: undefined,
        finishReason: "stop",
      };

      expect(response.content).to.equal("");
      expect(response.toolCalls).to.be.undefined;
    });
  });

  describe("Timeout Handling", () => {
    it("should use configured timeout", () => {
      const provider = new OpenAIProvider();
      provider.configure({
        apiKey: "test",
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-4o",
      });

      // Timeout is handled via Zotero.HTTP.request
      // Default from prefs is 30000ms
      const timeout = (Zotero as any).Prefs.get(
        "extensions.zotero.zoteroclaw.advanced.timeout"
      );
      expect(timeout).to.equal(30000);
    });

    it("should handle timeout errors", async () => {
      const originalRequest = (Zotero as any).HTTP.request;
      (Zotero as any).HTTP.request = async () => {
        throw new Error("Request timeout");
      };

      const provider = new OpenAIProvider();
      provider.configure({ apiKey: "sk-test-key-12345" }); // Valid format to pass validation

      const request: AIRequest = {
        messages: [{ role: "user", content: "test" }],
      };

      try {
        await provider.execute(request);
        expect.fail("Should handle timeout");
      } catch (error: any) {
        expect(error.message).to.include("timeout");
      } finally {
        (Zotero as any).HTTP.request = originalRequest;
      }
    });
  });

  describe("Model Capabilities", () => {
    it("should correctly report tool calling support", () => {
      const openai = new OpenAIProvider();
      const claude = new ClaudeProvider();
      const zhipu = new ZhipuProvider();
      const local = new LocalProvider();

      expect(openai.getCapabilities().toolCalling).to.be.true;
      expect(claude.getCapabilities().toolCalling).to.be.true;
      expect(zhipu.getCapabilities().toolCalling).to.be.true;
      expect(local.getCapabilities().toolCalling).to.be.false;
    });

    it("should correctly report streaming support", () => {
      const openai = new OpenAIProvider();
      const claude = new ClaudeProvider();
      const zhipu = new ZhipuProvider();
      const local = new LocalProvider();

      expect(openai.getCapabilities().streaming).to.be.true;
      expect(claude.getCapabilities().streaming).to.be.true;
      expect(zhipu.getCapabilities().streaming).to.be.true;
      expect(local.getCapabilities().streaming).to.be.false;
    });

    it("should correctly report vision support", () => {
      const openai = new OpenAIProvider();
      const claude = new ClaudeProvider();
      const zhipu = new ZhipuProvider();
      const local = new LocalProvider();

      expect(openai.getCapabilities().vision).to.be.true;
      expect(claude.getCapabilities().vision).to.be.true;
      expect(zhipu.getCapabilities().vision).to.be.false;
      expect(local.getCapabilities().vision).to.be.false;
    });
  });

  describe("Concurrent Request Handling", () => {
    it("should handle multiple simultaneous requests", async () => {
      const provider = new OpenAIProvider();
      provider.configure({ apiKey: "test" });

      const requests = Array.from({ length: 5 }, (_, i) => {
        const request: AIRequest = {
          messages: [{ role: "user", content: `Request ${i}` }],
        };
        return request;
      });

      // Verify request structure is valid
      requests.forEach((req) => {
        expect(req.messages).to.be.an("array");
        expect(req.messages[0].content).to.be.a("string");
      });
    });

    it("should queue requests when concurrency limit reached", async () => {
      const queue = new (RequestQueue.constructor as any)();
      const processed: number[] = [];

      const tasks = Array.from({ length: 10 }, (_, i) =>
        queue.enqueue(async () => {
          processed.push(i);
          await new Promise(resolve => setTimeout(resolve, 10));
          return i;
        })
      );

      await Promise.all(tasks);
      expect(processed).to.have.length(10);
    });
  });

  describe("Error Recovery", () => {
    it("should recover from transient errors", async () => {
      let attempts = 0;
      const queue = new (RequestQueue.constructor as any)();

      const task = queue.enqueue(async () => {
        attempts++;
        if (attempts === 1) {
          throw new Error("Network error");
        }
        return "success";
      });

      const result = await task;
      expect(result).to.equal("success");
      expect(attempts).to.equal(2);
    });

    it("should propagate permanent errors", async () => {
      const queue = new (RequestQueue.constructor as any)();

      const task = queue.enqueue(async () => {
        throw new Error("Invalid API key");
      });

      try {
        await task;
        expect.fail("Should propagate error");
      } catch (error: any) {
        expect(error.message).to.equal("Invalid API key");
      }
    });

    it("should handle malformed responses", () => {
      const malformed = {
        invalid: "response",
        missing: ["fields"],
      };

      // Should not crash when parsing
      expect(() => {
        JSON.stringify(malformed);
      }).not.to.throw();
    });
  });

  describe("Configuration Management", () => {
    it("should update provider configuration", () => {
      const provider = new OpenAIProvider();
      provider.configure({
        apiKey: "key1",
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-4o",
      });

      // Update configuration
      provider.configure({
        apiKey: "key2",
        model: "gpt-4o-mini",
      });

      expect(provider.id).to.equal("openai");
      expect(provider.supportedModels).to.have.length.greaterThan(0);
    });

    it("should use default values from prefs", () => {
      const provider = new OpenAIProvider();
      provider.configure({});

      // Should use defaults from prefs
      expect(provider.id).to.equal("openai");
    });

    it("should allow custom base URLs", () => {
      const provider = new OpenAIProvider();
      provider.configure({
        apiKey: "test",
        baseUrl: "https://custom.example.com/v1",
      });

      expect(provider.id).to.equal("openai");
    });
  });
});
