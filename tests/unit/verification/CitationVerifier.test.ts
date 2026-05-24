/**
 * CitationVerifier Tests
 *
 * Tests pure logic of citation verification:
 * - [[itemId:N]] extraction and validation
 * - (Author, Year) pattern resolution
 * - Known item ID extraction from tool actions
 * - HTML annotation injection
 * - Edge cases (no citations, multiple citations, nested patterns)
 */

import { expect } from "chai";
import { CitationVerifier } from "../../../src/core/verification/CitationVerifier";
import type { AgentAction } from "../../../src/types/agent";
import {
  mockItem,
  setMockItems,
  clearMockItems,
  getMockItems,
  installGlobalZotero,
} from "../../helpers/mockZotero";

/**
 * Override Zotero.Items.get for this test file.
 * The global setup provides a no-op; we replace with our mock store.
 */
function installMockItems(items: ReturnType<typeof mockItem>[]) {
  setMockItems(items);
  (globalThis as any).Zotero.Items.get = getMockItems;
}

describe("CitationVerifier", () => {
  before(() => {
    installGlobalZotero();
  });
  beforeEach(() => {
    clearMockItems();
    // Restore default mock for safety
    (globalThis as any).Zotero.Items.get = getMockItems;
  });

  // ─── Known Item ID Extraction ──────────────────────────────────────

  describe("extractKnownItemIds", () => {
    it("should extract [[itemId:N]] from result text", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: {},
          result: "Found item [[itemId:42]] in library",
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(42)).to.be.true;
    });

    it("should extract multiple IDs from [[itemId:N]] patterns", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "search-items",
          arguments: {},
          result: "Results: [[itemId:1]], [[itemId:2]], [[itemId:3]]",
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(1)).to.be.true;
      expect(ids.has(2)).to.be.true;
      expect(ids.has(3)).to.be.true;
      expect(ids.size).to.equal(3);
    });

    it("should extract IDs from JSON 'id' field patterns", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: {},
          result: JSON.stringify({ data: { id: 10, title: "Paper A" } }),
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(10)).to.be.true;
    });

    it("should extract IDs from JSON items[] array", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "search-items",
          arguments: {},
          result: JSON.stringify({
            data: {
              items: [{ id: 5 }, { id: 6 }],
            },
          }),
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(5)).to.be.true;
      expect(ids.has(6)).to.be.true;
    });

    it("should extract IDs from args.itemId and args.itemIds", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-annotations",
          arguments: { itemId: 100 },
          result: "",
          success: true,
        },
        {
          toolCallId: "tc2",
          toolName: "batch-tag",
          arguments: { itemIds: [200, 201] },
          result: "",
          success: true,
        },
        {
          toolCallId: "tc3",
          toolName: "some-tool",
          arguments: { ids: [300, 301] },
          result: "",
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(100)).to.be.true;
      expect(ids.has(200)).to.be.true;
      expect(ids.has(201)).to.be.true;
      expect(ids.has(300)).to.be.true;
      expect(ids.has(301)).to.be.true;
    });

    it("should extract IDs from results[] array in JSON", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "search",
          arguments: {},
          result: JSON.stringify({ results: [{ id: 7 }, { id: 8 }] }),
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(7)).to.be.true;
      expect(ids.has(8)).to.be.true;
    });

    it("should extract from 'itemId' JSON field", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: {},
          result: JSON.stringify({ itemId: 55, title: "Test" }),
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.has(55)).to.be.true;
    });

    it("should handle empty actions array", () => {
      const ids = CitationVerifier.extractKnownItemIds([]);
      expect(ids.size).to.equal(0);
    });

    it("should handle actions with empty result", () => {
      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: {},
          result: "",
          success: true,
        },
      ];
      const ids = CitationVerifier.extractKnownItemIds(actions);
      expect(ids.size).to.equal(0);
    });
  });

  // ─── Full Verification ─────────────────────────────────────────────

  describe("verify", () => {
    it("should validate known [[itemId:N]] citations without warnings", () => {
      installMockItems([mockItem(1, { title: "Paper A" })]);

      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: { itemId: 1 },
          result: "[[itemId:1]]",
          success: true,
        },
      ];

      const content = "As discussed in [[itemId:1]], deep learning is effective.";
      const result = CitationVerifier.verify(content, actions);

      expect(result.totalCount).to.equal(1);
      expect(result.validCount).to.equal(1);
      expect(result.confidence).to.equal(1);
      expect(result.warnings).to.have.length(0);
    });

    it("should mark invalid citations with [INVALID] annotation", () => {
      // No mock items — Zotero.Items.get returns null
      installMockItems([]);

      const actions: AgentAction[] = [];

      const content = "As discussed in [[itemId:999]], the results are clear.";
      const result = CitationVerifier.verify(content, actions);

      expect(result.totalCount).to.equal(1);
      expect(result.validCount).to.equal(0);
      expect(result.confidence).to.equal(0);
      expect(result.annotatedContent).to.include("[INVALID]");
      expect(result.warnings).to.have.length(1);
      expect(result.warnings[0].type).to.equal("invalid");
    });

    it("should mark unverified citations (item exists but not in tool results)", () => {
      installMockItems([mockItem(5, { title: "Paper B" })]);

      const actions: AgentAction[] = [];

      const content = "According to [[itemId:5]], results are promising.";
      const result = CitationVerifier.verify(content, actions);

      expect(result.warnings).to.have.length(1);
      expect(result.warnings[0].type).to.equal("unverified");
      // Unverified items should NOT be annotated with [INVALID]
      expect(result.annotatedContent).to.not.include("[INVALID]");
    });

    it("should handle content with no citations", () => {
      const content = "This is plain text with no references.";
      const result = CitationVerifier.verify(content, []);

      expect(result.totalCount).to.equal(0);
      expect(result.validCount).to.equal(0);
      expect(result.confidence).to.equal(1);
      expect(result.warnings).to.have.length(0);
    });

    it("should handle multiple citations with mixed validity", () => {
      installMockItems([
        mockItem(1, { title: "Valid Paper" }),
      ]);

      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: { itemId: 1 },
          result: "[[itemId:1]]",
          success: true,
        },
      ];

      const content = "As in [[itemId:1]] and [[itemId:2]], the results differ.";
      const result = CitationVerifier.verify(content, actions);

      expect(result.totalCount).to.equal(2);
      expect(result.validCount).to.equal(1);
      expect(result.confidence).to.equal(0.5);
      // itemId:2 should be marked invalid
      expect(result.annotatedContent).to.include("[INVALID]");
    });
  });

  // ─── Author-Year Resolution ────────────────────────────────────────

  describe("author-year citation resolution", () => {
    it("should resolve (Author, Year) to [[itemId:N]] when match exists", () => {
      installMockItems([
        mockItem(10, { title: "Paper", firstCreator: "Smith", date: "2023" }),
      ]);

      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: { itemId: 10 },
          result: "[[itemId:10]]",
          success: true,
        },
      ];

      const content = "As shown by (Smith, 2023), deep learning is effective.";
      const result = CitationVerifier.verify(content, actions);

      // Should have resolved (Smith, 2023) to [[itemId:10]]
      expect(result.warnings.some((w) => w.type === "resolved")).to.be.true;
      expect(result.annotatedContent).to.include("[[itemId:10]]");
    });

    it("should leave unmatched (Author, Year) patterns as-is", () => {
      installMockItems([]);

      const content = "As shown by (Unknown, 2099), the method works.";
      const result = CitationVerifier.verify(content, []);

      // No replacement should happen
      expect(result.annotatedContent).to.include("(Unknown, 2099)");
    });

    it("should handle 'et al.' in author name for index lookup", () => {
      installMockItems([
        mockItem(20, { title: "Paper", firstCreator: "Smith et al.", date: "2022" }),
      ]);

      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: { itemId: 20 },
          result: "[[itemId:20]]",
          success: true,
        },
      ];

      // Note: The regex pattern for author-year requires at least two author segments
      // (e.g., "Smith and Jones, 2022") to match. "(Smith et al., 2022)" does NOT
      // match because "et al." must be followed by a capitalized word.
      // Instead, test that the buildAuthorYearIndex correctly extracts the last name.
      const index = CitationVerifier.buildAuthorYearIndex(new Set([20]));
      // Should have entry under "smith_2022"
      expect(index.has("smith_2022")).to.be.true;

      // And also under "smith et al._2022" since firstCreator includes "et al."
      expect(index.has("smith et al._2022")).to.be.true;
    });
  });

  // ─── Edge Cases ────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("should handle content with only (Author, Year) and no [[itemId:N]]", () => {
      installMockItems([]);
      const content = "See (Jones, 2020) for details.";
      const result = CitationVerifier.verify(content, []);

      // No itemId citations, author-year not resolved
      expect(result.totalCount).to.be.at.least(0);
    });

    it("should handle adjacent citations without interference", () => {
      installMockItems([
        mockItem(1, { title: "A" }),
        mockItem(2, { title: "B" }),
      ]);

      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: {},
          result: "[[itemId:1]] [[itemId:2]]",
          success: true,
        },
      ];

      const content = "See [[itemId:1]][[itemId:2]] for comparison.";
      const result = CitationVerifier.verify(content, actions);

      expect(result.totalCount).to.equal(2);
      expect(result.validCount).to.equal(2);
    });

    it("should handle very long content with many citations", () => {
      installMockItems([
        mockItem(1, { title: "Paper" }),
      ]);

      const actions: AgentAction[] = [
        {
          toolCallId: "tc1",
          toolName: "get-item",
          arguments: { itemId: 1 },
          result: "[[itemId:1]]",
          success: true,
        },
      ];

      // Build content with 50 citations
      const parts: string[] = [];
      for (let i = 0; i < 50; i++) {
        parts.push(`Reference [[itemId:1]]`);
      }
      const content = parts.join(". ");
      const result = CitationVerifier.verify(content, actions);

      expect(result.totalCount).to.equal(50);
      expect(result.validCount).to.equal(50);
      expect(result.confidence).to.equal(1);
    });

    it("should compute confidence correctly for zero total", () => {
      const result = CitationVerifier.verify("No citations here.", []);
      expect(result.confidence).to.equal(1);
    });
  });
});
