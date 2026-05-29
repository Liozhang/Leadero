/**
 * Unit tests for ContextBuilder
 *
 * Tests system prompt structure (Anthropic vs non-Anthropic),
 * message truncation, session summary injection, skill summary,
 * and wrapUserContext behavior.
 */

import { expect } from "chai";
import type { AIMessage } from "../../src/types/ai";

import AIProviderRegistryModule from "../../src/core/ai/AIProviderRegistry";
import SoulManager from "../../src/core/soul/SoulManager";
import contextBuilder from "../../src/core/agent/ContextBuilder";

// Store original method for cleanup
const _origGetActiveProviderType = AIProviderRegistryModule.getActiveProviderType.bind(AIProviderRegistryModule);

function setActiveProviderType(type: string) {
  AIProviderRegistryModule.getActiveProviderType = () => type;
}

function restoreActiveProviderType() {
  AIProviderRegistryModule.getActiveProviderType = _origGetActiveProviderType;
}

describe("ContextBuilder", () => {
  before(async () => {
    // Initialize SoulManager so buildSystemPrompt has souls available
    await SoulManager.initialize();
  });

  afterEach(() => {
    restoreActiveProviderType();
  });

  // ── buildSystemPromptStructured ──────────────────────────────

  describe("buildSystemPromptStructured()", () => {
    it("should return array without cache_control for non-Anthropic", async () => {
      setActiveProviderType("openai");

      const result = await contextBuilder.buildSystemPromptStructured();

      expect(Array.isArray(result)).to.be.true;
      if (Array.isArray(result)) {
        for (const block of result) {
          expect(block).to.have.property("type", "text");
          expect(block).to.have.property("text");
          expect(block).to.not.have.property("cache_control");
        }
      }
    });

    it("should return array with cache_control for Anthropic", async () => {
      setActiveProviderType("anthropic");

      const result = await contextBuilder.buildSystemPromptStructured();

      expect(Array.isArray(result)).to.be.true;
      if (Array.isArray(result)) {
        // First block (stable zone) should have cache_control
        expect(result[0]).to.have.property("cache_control");
        expect((result[0] as any).cache_control).to.deep.equal({ type: "ephemeral" });
        // Last block (dynamic zone) should not have cache_control
        if (result.length > 1) {
          const lastBlock = result[result.length - 1];
          expect(lastBlock).to.not.have.property("cache_control");
        }
      }
    });
  });

  // ── buildMessages truncation ─────────────────────────────────

  describe("buildMessages()", () => {
    beforeEach(() => {
      setActiveProviderType("openai");
    });

    it("should return only system message when history is empty", async () => {
      const { messages } = await contextBuilder.buildMessages();
      expect(messages).to.have.length(1);
      expect(messages[0].role).to.equal("system");
    });

    it("should truncate history to maxRounds * 2 dialog messages", async () => {
      const history: AIMessage[] = [
        { role: "user", content: "msg1" },
        { role: "assistant", content: "resp1" },
        { role: "user", content: "msg2" },
        { role: "assistant", content: "resp2" },
        { role: "user", content: "msg3" },
        { role: "assistant", content: "resp3" },
      ];

      // maxRounds=1 => keep last 2 dialog messages
      const { messages } = await contextBuilder.buildMessages(undefined, history, {
        maxRounds: 1,
      });

      const dialogMessages = messages.filter(
        (m) => m.role === "user" || m.role === "assistant",
      );
      expect(dialogMessages).to.have.length(2);
      expect(dialogMessages[0].content).to.equal("msg3");
      expect(dialogMessages[1].content).to.equal("resp3");
    });

    it("should include all history when maxRounds is 0", async () => {
      const history: AIMessage[] = [
        { role: "user", content: "a" },
        { role: "assistant", content: "b" },
        { role: "user", content: "c" },
        { role: "assistant", content: "d" },
      ];

      // maxRounds=0 => no truncation (if condition is falsy), all history included
      const { messages } = await contextBuilder.buildMessages(undefined, history, {
        maxRounds: 0,
      });

      const dialogMessages = messages.filter(
        (m) => m.role === "user" || m.role === "assistant",
      );
      expect(dialogMessages).to.have.length(4);
    });

    it("should include all history when maxRounds is undefined", async () => {
      const history: AIMessage[] = [
        { role: "user", content: "a" },
        { role: "assistant", content: "b" },
        { role: "user", content: "c" },
      ];

      const { messages } = await contextBuilder.buildMessages(undefined, history);

      const dialogMessages = messages.filter(
        (m) => m.role === "user" || m.role === "assistant",
      );
      expect(dialogMessages).to.have.length(3);
    });
  });

  // ── sessionSummary injection ─────────────────────────────────

  describe("sessionSummary injection", () => {
    beforeEach(() => {
      setActiveProviderType("openai");
    });

    it("should inject sessionSummary when history is truncated", async () => {
      const history: AIMessage[] = [
        { role: "user", content: "old1" },
        { role: "assistant", content: "old2" },
        { role: "user", content: "recent1" },
        { role: "assistant", content: "recent2" },
      ];

      const { messages } = await contextBuilder.buildMessages(undefined, history, {
        maxRounds: 1,
        sessionSummary: "Previous conversation discussed topic X.",
      });

      // system + summary + 2 dialog = 4
      expect(messages).to.have.length(4);

      // Find the session summary message
      const summaryMsg = messages.find(
        (m) => typeof m.content === "string" && m.content.includes("session-summary"),
      );
      expect(summaryMsg).to.not.be.undefined;
      expect(summaryMsg!.content).to.include("topic X");
    });

    it("should not inject sessionSummary when history is not truncated", async () => {
      const history: AIMessage[] = [
        { role: "user", content: "only1" },
        { role: "assistant", content: "only2" },
      ];

      const { messages } = await contextBuilder.buildMessages(undefined, history, {
        maxRounds: 2,
        sessionSummary: "This should not appear.",
      });

      const summaryMsg = messages.find(
        (m) => typeof m.content === "string" && m.content.includes("session-summary"),
      );
      expect(summaryMsg).to.be.undefined;
    });

    it("should not inject sessionSummary when it is empty", async () => {
      const history: AIMessage[] = [
        { role: "user", content: "a" },
        { role: "assistant", content: "b" },
        { role: "user", content: "c" },
        { role: "assistant", content: "d" },
      ];

      const { messages } = await contextBuilder.buildMessages(undefined, history, {
        maxRounds: 1,
        sessionSummary: "",
      });

      const summaryMsg = messages.find(
        (m) => typeof m.content === "string" && m.content.includes("session-summary"),
      );
      expect(summaryMsg).to.be.undefined;
    });
  });

  // ── systemBlocks ─────────────────────────────────────────────

  describe("systemBlocks", () => {
    it("should return systemBlocks for structured prompts", async () => {
      setActiveProviderType("openai");

      const { systemBlocks } = await contextBuilder.buildMessages();
      expect(systemBlocks).to.not.be.undefined;
      expect(Array.isArray(systemBlocks)).to.be.true;
      expect(systemBlocks!.length).to.be.greaterThan(0);
      expect(systemBlocks![0]).to.have.property("text");
    });
  });
});
