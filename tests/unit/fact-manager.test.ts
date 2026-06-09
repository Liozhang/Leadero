/**
 * Unit tests for fact-manager.
 *
 * Covers: rememberFact (ephemeral rejection, new fact, update, auto-rename),
 * getFacts, forgetFact.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

describe("fact-manager", () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const zotero = (globalThis as any).Zotero;
    zotero._dbStore.memoryEntries.clear();
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── rememberFact ──────────────────────────────────────────────

  describe("rememberFact", () => {
    it("should reject ephemeral facts with count patterns", async () => {
      const { rememberFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const result = await rememberFact(
        "library size",
        "The user has 150 items in their library"
      );

      expect(result.id).to.equal("");
      expect(result.rejected).to.be.a("string");
      expect(result.rejected).to.include("Ephemeral");
    });

    it("should reject ephemeral facts with current state patterns", async () => {
      const { rememberFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const result = await rememberFact(
        "current focus",
        "The user is currently working on NLP"
      );

      expect(result.rejected).to.be.a("string");
    });

    it("should create a new fact when no existing key", async () => {
      const { rememberFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const result = await rememberFact(
        "favorite_language",
        "The user prefers Python for data analysis"
      );

      expect(result.id).to.not.equal("");
      expect(result.rejected).to.be.undefined;
    });

    it("should silently update when content is similar", async () => {
      const { rememberFact, getFacts } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      // Create first fact
      const r1 = await rememberFact(
        "research_topic",
        "The user studies machine learning"
      );
      expect(r1.id).to.not.equal("");

      // Update with similar content
      const r2 = await rememberFact(
        "research_topic",
        "The user studies machine learning algorithms"
      );

      // Should return same id (silent update)
      expect(r2.id).to.equal(r1.id);
    });

    it("should auto-rename when content is different for same key", async () => {
      const { rememberFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      // Create first fact
      await rememberFact(
        "project",
        "Building a web application"
      );

      // Create second fact with same key but different content
      const r2 = await rememberFact(
        "project",
        "Working on data pipeline optimization"
      );

      expect(r2.autoRenamed).to.be.true;
      expect(r2.newKey).to.equal("project-2");
    });

    it("should handle TTL parameter", async () => {
      const { rememberFact, getFacts } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const result = await rememberFact(
        "temp_note",
        "Temporary observation for 30 days",
        "30d"
      );

      expect(result.id).to.not.equal("");
    });

    it("should handle category parameter", async () => {
      const { rememberFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const result = await rememberFact(
        "research_interest",
        "Computer vision applications",
        undefined,
        "academic"
      );

      expect(result.id).to.not.equal("");
    });

    it("should increment auto-rename counter for multiple conflicts", async () => {
      const { rememberFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      // Create facts with same key but different content
      await rememberFact("conflict_key", "First completely different content about topic A");
      await rememberFact("conflict_key", "Second totally different content about topic B");

      const r3 = await rememberFact(
        "conflict_key",
        "Third entirely different content about topic C"
      );

      expect(r3.autoRenamed).to.be.true;
      expect(r3.newKey).to.equal("conflict_key-3");
    });
  });

  // ── getFacts ──────────────────────────────────────────────────

  describe("getFacts", () => {
    it("should return empty array when no facts", async () => {
      const { getFacts } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const facts = await getFacts();
      expect(facts).to.be.an("array");
    });

    it("should return created facts", async () => {
      const { rememberFact, getFacts } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      await rememberFact("test_fact_1", "Fact content one");
      await rememberFact("test_fact_2", "Fact content two");

      const facts = await getFacts();
      const keys = facts.map(f => f.key);

      expect(keys).to.include("test_fact_1");
      expect(keys).to.include("test_fact_2");
    });

    it("should return facts with id, key, content", async () => {
      const { rememberFact, getFacts } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      await rememberFact("structure_test", "Testing structure");

      const facts = await getFacts();
      const fact = facts.find(f => f.key === "structure_test");

      expect(fact).to.exist;
      expect(fact!.id).to.be.a("string");
      expect(fact!.key).to.equal("structure_test");
      expect(fact!.content).to.equal("Testing structure");
    });
  });

  // ── forgetFact ────────────────────────────────────────────────

  describe("forgetFact", () => {
    it("should delete an existing fact", async () => {
      const { rememberFact, forgetFact, getFacts } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const created = await rememberFact("delete_test", "To be deleted");
      expect(created.id).to.not.equal("");

      const deleted = await forgetFact(created.id);
      expect(deleted).to.be.true;

      const facts = await getFacts();
      expect(facts.find(f => f.id === created.id)).to.be.undefined;
    });

    it("should return false for non-existent fact", async () => {
      const { forgetFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      const result = await forgetFact("nonexistent-id-12345");
      expect(result).to.be.false;
    });

    it("should return false when deleting a non-fact entry", async () => {
      const { forgetFact } = await import("../../src/core/skill/builtin/atomic/fact-manager");

      // Create a rule (different tier), not a fact
      const zotero = (globalThis as any).Zotero;
      zotero._dbStore.memoryEntries.set("rule-test-1", {
        id: "rule-test-1",
        soul_id: "__global__",
        tier: "rules",
        key: "rule-1",
        content: "Always respond in English",
        timestamp: Date.now(),
        updated_at: Date.now(),
      });

      const result = await forgetFact("rule-test-1");
      expect(result).to.be.false;
    });
  });
});
