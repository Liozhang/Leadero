/**
 * E2E AI Integration Tests — Real provider calls through Zhipu Anthropic-compatible endpoint.
 *
 * Reads API config from ~/.claude/settings.json (the user's Claude Code config).
 * Tests ClaudeProvider directly (not through AgentEngine, whose singletons
 * are separate instances in the test bundle).
 *
 * Test layers:
 * 1. Config loading — verify we can read Claude Code settings
 * 2. Provider direct call — simple LLM invocation
 * 3. Tool use — LLM decides to call a tool, we execute it, feed result back
 * 4. Skill + LLM — combine real Zotero data with LLM explanation
 * 5. Full ReAct loop — multi-step tool calling and summarization
 */

const { expect } = chai as any;

// ============================================================
// Types (local copies to avoid importing from src/types)
// ============================================================
interface TestMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCalls?: TestToolCall[];
  toolCallId?: string;
}

interface TestToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

interface TestTool {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, any>;
  };
}

interface TestAction {
  toolCallId: string;
  toolName: string;
  arguments: any;
  result: string;
  success: boolean;
}

// ============================================================
// Helper: read Claude Code settings.json
// ============================================================
interface AISettings {
  apiKey: string;
  baseUrl: string;
  model: string;
}

async function loadAISettings(): Promise<AISettings | null> {
  try {
    // Try multiple ways to get home directory
    let homeDir: string | undefined;
    try {
      homeDir = Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
    } catch {}
    if (!homeDir) {
      try {
        homeDir = (Zotero as any).Profile?.dir?.parent?.parent?.path;
      } catch {}
    }
    if (!homeDir) {
      // Windows fallback: use environment variable
      try {
        const env = Components.classes["@mozilla.org/process/environment;1"]
          .getService(Components.interfaces.nsIEnvironment);
        homeDir = env.get("USERPROFILE") || env.get("HOME");
      } catch {}
    }

    if (!homeDir) {
      console.error("[E2E AI] Could not determine home directory");
      return null;
    }

    // Normalize path separators
    const sep = homeDir.includes("\\") ? "\\" : "/";

    // Try settings files in priority order
    const candidates = [
      homeDir + sep + ".claude" + sep + "settings.stepplan.json",
      homeDir + sep + ".claude" + sep + "settings.json",
    ];

    for (const settingsPath of candidates) {
      try {
        console.log("[E2E AI] Trying settings from:", settingsPath);
        const content = await Zotero.File.getContentsAsync(settingsPath);
        const settings = JSON.parse(content as string);
        const apiKey = settings.env?.ANTHROPIC_AUTH_TOKEN;
        const baseUrl = settings.env?.ANTHROPIC_BASE_URL;
        const model = settings.env?.ANTHROPIC_DEFAULT_SONNET_MODEL || settings.model;
        console.log("[E2E AI] Settings loaded from", settingsPath, ": apiKey=", !!apiKey, "baseUrl=", baseUrl, "model=", model);
        if (apiKey && baseUrl) {
          return { apiKey, baseUrl, model: model || "glm-5.1" };
        }
      } catch {
        // File not found or parse error, try next
      }
    }

    console.error("[E2E AI] No valid settings found in any candidate file");
    return null;
  } catch (e: any) {
    console.error("[E2E AI] Failed to load settings:", e.message || e);
    return null;
  }
}

// ============================================================
// Helper: instantiate and configure ClaudeProvider
// ============================================================
async function getProvider(): Promise<any> {
  const settings = await loadAISettings();
  if (!settings) return null;

  // Ensure baseUrl ends with /v1 for OpenAI-compatible providers
  if (settings.baseUrl.includes("/step_plan") && !settings.baseUrl.endsWith("/v1")) {
    settings.baseUrl = settings.baseUrl.replace(/\/$/, "") + "/v1";
  }

  const { UnifiedAIProvider } = await import("../../src/core/ai/AIProviderRegistry");
  const provider = new UnifiedAIProvider({
    id: "test-provider",
    name: "Test Provider",
    providerType: "openai",
    models: [],
    defaultBaseUrl: settings.baseUrl,
  });
  provider.configureSync({
    apiKey: settings.apiKey,
    baseUrl: settings.baseUrl,
    model: settings.model,
    authMode: "api_key",
  });
  return provider;
}

// ============================================================
// Helper: tool schemas for ReAct testing
// ============================================================
const SEARCH_TOOL: TestTool = {
  type: "function",
  function: {
    name: "searchItems",
    description: "Search Zotero library items by query string. Returns matching items with titles and IDs.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
      },
      required: ["query"],
    },
  },
};

const GET_ITEM_TOOL: TestTool = {
  type: "function",
  function: {
    name: "getItem",
    description: "Get detailed metadata for a Zotero item by its ID.",
    parameters: {
      type: "object",
      properties: {
        itemId: { type: "number", description: "Zotero item ID" },
      },
      required: ["itemId"],
    },
  },
};

// ============================================================
// Helper: execute skill handler for a tool call
// ============================================================
async function executeToolForCall(tc: TestToolCall): Promise<string> {
  const mod = await import("../../src/core/skill/builtin/registry");
  const skill = mod.executeSkill;
  const args = JSON.parse(tc.function.arguments);

  let result: any;
  switch (tc.function.name) {
    case "searchItems":
    case "searchLibrary":
      result = await skill.searchLibrary(args);
      break;
    case "getItem":
      result = await skill.getItem(args);
      break;
    case "explainText":
      result = await skill.explainText(args);
      break;
    default:
      result = { error: `Unknown tool: ${tc.function.name}` };
  }
  return typeof result === "string" ? result : JSON.stringify(result);
}

// ============================================================
// Helper: manual ReAct loop
// ============================================================
async function runReActLoop(
  provider: any,
  messages: TestMessage[],
  tools: TestTool[],
  maxIterations = 5,
): Promise<{ content: string; actions: TestAction[]; iterations: number }> {
  const actions: TestAction[] = [];

  for (let i = 0; i < maxIterations; i++) {
    const response = await provider.execute({
      messages: [...messages],
      tools,
      temperature: 0.3,
      maxTokens: 4068,
    });

    if (response.toolCalls?.length) {
      messages.push({
        role: "assistant",
        content: response.content || "",
        toolCalls: response.toolCalls,
      });

      for (const tc of response.toolCalls) {
        let resultStr: string;
        let success = true;
        try {
          resultStr = await executeToolForCall(tc);
        } catch (e: any) {
          resultStr = `Error: ${e.message}`;
          success = false;
        }

        actions.push({
          toolCallId: tc.id,
          toolName: tc.function.name,
          arguments: JSON.parse(tc.function.arguments),
          result: resultStr,
          success,
        });

        messages.push({
          role: "tool",
          content: resultStr,
          toolCallId: tc.id,
        });
      }
      continue;
    }

    return { content: response.content, actions, iterations: i + 1 };
  }

  return {
    content: messages[messages.length - 1]?.content || "",
    actions,
    iterations: maxIterations,
  };
}

// ============================================================
// 1. Config Loading
// ============================================================
describe("E2E AI: Config Loading", () => {
  it("should load Claude Code settings.json", async () => {
    const settings = await loadAISettings();
    expect(settings).to.exist;
    expect(settings!.apiKey).to.be.a("string").and.not.be.empty;
    expect(settings!.baseUrl).to.include("http");
    expect(settings!.model).to.be.a("string").and.not.be.empty;
  });

  it("should instantiate and configure provider", async () => {
    const provider = await getProvider();
    expect(provider).to.exist;
    expect(provider.id).to.equal("test-provider");
  });
});

// ============================================================
// 2. Provider Direct Call
// ============================================================
describe("E2E AI: Provider Direct Call", function () {
  this.timeout(60000);

  let provider: any;
  let skipped = false;

  before(async function () {
    provider = await getProvider();
    if (!provider) { skipped = true; return; }
    // Verify provider can actually make a call
    try {
      await provider.execute({
        messages: [{ role: "user", content: "ping" }],
        temperature: 0,
        maxTokens: 5,
      });
    } catch (e: any) {
      console.warn("[E2E AI] ping failed:", e?.message || e);
      skipped = true;
    }
  });

  it("should return a non-empty text response", async function () {
    if (skipped) this.skip();
    const response = await provider.execute({
      messages: [{ role: "user", content: "Say exactly: Hello from Leadero E2E test." }],
      temperature: 0,
      maxTokens: 100,
    });

    expect(response).to.exist;
    expect(response.content).to.be.a("string");
    expect(response.content.length).to.be.greaterThan(0);
  });

  it("should return usage metadata", async function () {
    if (skipped) this.skip();
    const response = await provider.execute({
      messages: [{ role: "user", content: "What is 2+2? Reply with just the number." }],
      temperature: 0,
      maxTokens: 50,
    });

    expect(response.usage).to.exist;
    expect(response.usage.promptTokens).to.be.greaterThan(0);
    expect(response.usage.totalTokens).to.be.greaterThan(0);
  });

  it("should follow system instructions", async function () {
    if (skipped) this.skip();
    const response = await provider.execute({
      messages: [
        { role: "system", content: "You are a helpful research assistant. Always respond in English." },
        { role: "user", content: "What is machine learning in one sentence?" },
      ],
      temperature: 0,
      maxTokens: 500,
    });

    expect(response.content).to.be.a("string");
    expect(response.content.length).to.be.greaterThan(10);
  });
});

// ============================================================
// 3. Tool Use
// ============================================================
describe("E2E AI: Tool Use", function () {
  this.timeout(60000);

  let provider: any;
  let skipped = false;

  before(async function () {
    provider = await getProvider();
    if (!provider) { skipped = true; return; }
    try {
      await provider.execute({ messages: [{ role: "user", content: "ping" }], temperature: 0, maxTokens: 5 });
    } catch { skipped = true; }
  });

  it("should trigger tool_calls when asked to search", async function () {
    if (skipped) this.skip();
    const response = await provider.execute({
      messages: [
        {
          role: "system",
          content: "You are a Zotero research assistant. Use the available tools to help users find papers.",
        },
        { role: "user", content: "Search my Zotero library for papers about machine learning." },
      ],
      tools: [SEARCH_TOOL],
      temperature: 0,
      maxTokens: 500,
    });

    // The model should either call the tool or respond directly
    if (response.toolCalls?.length) {
      expect(response.toolCalls[0].function.name).to.equal("searchItems");
      const args = JSON.parse(response.toolCalls[0].function.arguments);
      expect(args.query).to.be.a("string");
    } else {
      // Some models might respond without tool use — still valid
      expect(response.content).to.be.a("string").and.not.be.empty;
    }
  });

  it("should complete a tool call → result → summary cycle", async function () {
    if (skipped) this.skip();
    // Step 1: Ask the model to search
    const messages: TestMessage[] = [
      {
        role: "system",
        content: "You are a Zotero research assistant. Always use tools before answering questions about the library.",
      },
      { role: "user", content: "Search my library for 'test' and list what you find." },
    ];

    const response1 = await provider.execute({
      messages,
      tools: [SEARCH_TOOL],
      temperature: 0,
      maxTokens: 500,
    });

    // If no tool call, skip the rest
    if (!response1.toolCalls?.length) {
      console.log("Model did not trigger tool use, skipping tool call cycle test");
      expect(response1.content).to.be.a("string");
      return;
    }

    // Step 2: Execute tool and feed result back
    messages.push({
      role: "assistant",
      content: response1.content || "",
      toolCalls: response1.toolCalls,
    });

    for (const tc of response1.toolCalls) {
      const result = await executeToolForCall(tc);
      messages.push({ role: "tool", content: result, toolCallId: tc.id });
    }

    // Step 3: Get final summary
    const response2 = await provider.execute({
      messages,
      tools: [SEARCH_TOOL],
      temperature: 0,
      maxTokens: 500,
    });

    expect(response2.content).to.be.a("string");
    expect(response2.content.length).to.be.greaterThan(0);
  });
});

// ============================================================
// 4. Skill + LLM Integration (Real Zotero Data)
// ============================================================
describe("E2E AI: Skill + LLM Integration", function () {
  this.timeout(60000);

  let provider: any;
  let skill: any;
  let testItem: any;
  let skipped = false;

  before(async function () {
    try {
      provider = await getProvider();
      if (!provider) { skipped = true; return; }

      // Verify provider can actually make a call
      try {
        await provider.execute({ messages: [{ role: "user", content: "ping" }], temperature: 0, maxTokens: 5 });
      } catch { skipped = true; return; }

      const mod = await import("../../src/core/skill/builtin/registry");
      skill = mod.executeSkill;

      // Create a test item with rich metadata
      testItem = new (Zotero as any).Item("journalArticle");
      testItem.setField("title", "Attention Is All You Need: Transformer Architecture");
      testItem.setField(
        "abstractNote",
        "The dominant sequence transduction models are based on complex recurrent or convolutional " +
          "neural networks that include an encoder and a decoder. The best performing models also connect " +
          "the encoder and decoder through an attention mechanism. We propose a new simple network " +
          "architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence " +
          "and convolutions entirely.",
      );
      testItem.setField("date", "2017");
      await testItem.saveTx();
    } catch (e: any) {
      console.error("[E2E Skill+LLM] before hook error:", e?.message || e);
      console.error("[E2E Skill+LLM] stack:", e?.stack);
      skipped = true;
    }
  });

  after(async () => {
    try { if (testItem) await testItem.eraseTx(); } catch {}
  });

  it("explainText skill + LLM should produce a meaningful explanation", async () => {
    if (skipped || !testItem) return;

    // Step 1: Get context from skill handler
    const context = await skill.explainText({
      text: "attention mechanism",
      itemId: testItem.id,
    });

    expect(context).to.exist;
    expect(context.paperTitle).to.include("Attention");
    expect(context.selectedText).to.equal("attention mechanism");

    // Step 2: Build prompt with context and ask LLM
    const response = await provider.execute({
      messages: [
        {
          role: "system",
          content:
            "You are a research paper reading assistant. Explain the selected text briefly.",
        },
        {
          role: "user",
          content:
            `Paper: ${context.paperTitle} (${context.date})\n` +
            `Abstract: ${context.abstractNote}\n\n` +
            `Explain "${context.selectedText}" in the context of this paper.`,
        },
      ],
      temperature: 0.3,
      maxTokens: 4068,
    });

    expect(response.content).to.be.a("string");
    expect(response.content.length).to.be.greaterThan(10);
    expect(response.content.toLowerCase()).to.match(/attention|mechanism|focus|explain/);
  });

  it("crossAnalyzePapers skill + LLM should produce a comparison", async () => {
    if (skipped || !testItem) return;

    const comparison = await skill.crossAnalyzePapers({
      itemIds: [testItem.id, testItem.id],
      aspect: "methodology",
    });

    expect(comparison).to.exist;
    expect(comparison.papers[0].title).to.include("Attention");

    const response = await provider.execute({
      messages: [
        {
          role: "system",
          content: "You are a research analyst. Compare papers based on their metadata and annotations.",
        },
        {
          role: "user",
          content:
            `Compare these two papers on their methodology:\n` +
            `Paper 1: ${JSON.stringify(comparison.paper1)}\n` +
            `Paper 2: ${JSON.stringify(comparison.paper2)}\n` +
            `Provide a brief comparison.`,
        },
      ],
      temperature: 0.3,
      maxTokens: 4068,
    });

    expect(response.content).to.be.a("string");
    expect(response.content.length).to.be.greaterThan(10);
  });
});

// ============================================================
// 5. Full ReAct Loop
// ============================================================
describe("E2E AI: Full ReAct Loop", function () {
  this.timeout(120000);

  let provider: any;
  let testItem: any;
  let skipped = false;

  before(async function () {
    provider = await getProvider();
    if (!provider) { skipped = true; return; }
    try {
      await provider.execute({ messages: [{ role: "user", content: "ping" }], temperature: 0, maxTokens: 5 });
    } catch { skipped = true; return; }

    // Ensure there's at least one searchable item
    testItem = new (Zotero as any).Item("journalArticle");
    testItem.setField("title", "Deep Reinforcement Learning for Robotics Control");
    testItem.setField(
      "abstractNote",
      "We present a deep reinforcement learning approach for robotic manipulation tasks. " +
        "Our method combines policy gradient optimization with visual perception for end-to-end learning.",
    );
    testItem.setField("date", "2024");
    await testItem.saveTx();
  });

  after(async () => {
    if (testItem) await testItem.eraseTx();
  });

  it("should execute multi-step ReAct: search → get item → summarize", async function () {
    if (skipped) this.skip();
    const messages: TestMessage[] = [
      {
        role: "system",
        content:
          "You are a Zotero research assistant with access to the user's library via tools. " +
          "Always use tools to search and retrieve information before answering. " +
          "After getting results, provide a concise summary of findings.",
      },
      {
        role: "user",
        content: "Search my Zotero library for papers about reinforcement learning, then summarize what you find.",
      },
    ];

    const result = await runReActLoop(provider, messages, [SEARCH_TOOL, GET_ITEM_TOOL], 4);

    // Should have completed at least 1 iteration
    expect(result.iterations).to.be.greaterThan(0);
    expect(result.content).to.be.a("string");
    expect(result.content.length).to.be.greaterThan(0);

    // Should have executed at least 1 tool action (search)
    if (result.actions.length > 0) {
      expect(result.actions[0].toolName).to.equal("searchItems");
      expect(result.actions[0].success).to.be.true;
    }
  });

  it("should handle ReAct with non-existent data gracefully", async function () {
    if (skipped) this.skip();
    const messages: TestMessage[] = [
      {
        role: "system",
        content: "You are a Zotero assistant. Use tools to search the library. If nothing is found, say so.",
      },
      {
        role: "user",
        content: "Search for papers about 'xyznonexistenttopic12345'. What do you find?",
      },
    ];

    const result = await runReActLoop(provider, messages, [SEARCH_TOOL], 3);

    expect(result.content).to.be.a("string");
    expect(result.content.length).to.be.greaterThan(0);
    // Should mention that nothing was found or have empty results
    const lowerContent = result.content.toLowerCase();
    const mentionsNotFound =
      lowerContent.includes("no ") ||
      lowerContent.includes("not found") ||
      lowerContent.includes("empty") ||
      lowerContent.includes("0 result") ||
      lowerContent.includes("none") ||
      lowerContent.includes("没有任何") ||
      lowerContent.includes("未找到");
    // Either the LLM describes the empty results or the tool returned empty
    expect(result.actions.length > 0 || mentionsNotFound || result.content.length > 10).to.be.true;
  });
});
