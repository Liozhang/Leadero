/**
 * DriftDetector Tests
 *
 * Tests for the drift detector that identifies stale memory facts
 * by comparing them against recent conversation evidence.
 * Uses textSimilarity (Jaccard on bigrams) to measure relevance.
 */

import { expect } from "chai";
import sinon from "sinon";

import driftDetectorModule from "../../src/core/memory/DriftDetector";
import MemoryManager from "../../src/core/memory/MemoryManager";
import chatHistoryStore from "../../src/core/memory/ChatHistoryStore";

// Create a fresh instance for each test
const DriftDetector = driftDetectorModule.constructor as any;

describe("DriftDetector", () => {
  let detector: any;
  let getFactsStub: sinon.SinonStub;
  let listSessionsStub: sinon.SinonStub;
  let getMessagesStub: sinon.SinonStub;

  beforeEach(() => {
    detector = new DriftDetector();
    getFactsStub = sinon.stub(MemoryManager, "getFacts");
    listSessionsStub = sinon.stub(chatHistoryStore, "listSessions");
    getMessagesStub = sinon.stub(chatHistoryStore, "getMessages");
  });

  afterEach(() => {
    sinon.restore();
  });

  // ─── No facts ───────────────────────────────────────────────────

  describe("no facts", () => {
    it("should return zeros when no facts exist", async () => {
      getFactsStub.resolves([]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(0);
      expect(result.markedStale).to.equal(0);
      expect(result.alreadyStale).to.equal(0);
    });
  });

  // ─── No recent sessions ─────────────────────────────────────────

  describe("no recent sessions", () => {
    it("should return checked count with zero stale when no sessions", async () => {
      getFactsStub.resolves([
        { id: "f1", key: "topic", content: "some fact", updatedAt: Date.now() - 30 * 86400000 },
      ]);
      listSessionsStub.resolves([]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.markedStale).to.equal(0);
      expect(result.alreadyStale).to.equal(0);
    });

    it("should return checked count when sessions have no user messages", async () => {
      getFactsStub.resolves([
        { id: "f1", key: "topic", content: "some fact", updatedAt: Date.now() - 30 * 86400000 },
      ]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "assistant", content: "AI response" },
      ]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.markedStale).to.equal(0);
    });

    it("should skip user messages shorter than 11 chars", async () => {
      getFactsStub.resolves([
        { id: "f1", key: "topic", content: "some fact", updatedAt: Date.now() - 30 * 86400000 },
      ]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: "hi" }, // too short
        { role: "user", content: "ok" }, // too short
      ]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.markedStale).to.equal(0);
    });
  });

  // ─── Fact drift detection + TTL assignment ──────────────────────

  describe("fact drift detection", () => {
    function setupFactAndEvidence(fact: any, evidence: string[]) {
      getFactsStub.resolves([fact]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: evidence[0] || "" },
      ]);
    }

    it("should mark unrelated fact as stale", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "favorite_color",
        content: "blue",
        updatedAt: now - 30 * 86400000, // 30 days ago
        expiresAt: undefined,
      };
      setupFactAndEvidence(fact, [
        "I have been working on quantum computing algorithms recently",
      ]);

      const dbStub = sinon.stub(Zotero.DB, "queryAsync").resolves([]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.markedStale).to.equal(1);
      expect(dbStub.calledOnce).to.be.true;

      // Verify the UPDATE query sets a future expires_at
      const updateCall = dbStub.firstCall;
      expect(updateCall.args[0]).to.include("UPDATE leadero_memory SET expires_at");
      const expiresAt = updateCall.args[1][0] as number;
      expect(expiresAt).to.be.greaterThan(now);
    });

    it("should NOT mark related fact as stale", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "research_topic",
        content: "neural network optimization techniques",
        updatedAt: now - 30 * 86400000,
        expiresAt: undefined,
      };
      // Evidence with high overlap (shares "neural network" bigrams)
      setupFactAndEvidence(fact, [
        "I want to discuss neural network optimization for my research",
      ]);

      const dbStub = sinon.stub(Zotero.DB, "queryAsync").resolves([]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.markedStale).to.equal(0);
    });
  });

  // ─── Recently updated fact ──────────────────────────────────────

  describe("recently updated fact", () => {
    it("should skip facts updated within last 7 days", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "topic",
        content: "completely unrelated to evidence",
        updatedAt: now - 3 * 86400000, // 3 days ago (within 7 days)
        expiresAt: undefined,
      };

      getFactsStub.resolves([fact]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: "Something completely unrelated about cooking" },
      ]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.markedStale).to.equal(0);
    });
  });

  // ─── Already stale fact ─────────────────────────────────────────

  describe("already stale fact", () => {
    it("should count facts that are already expiring soon", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "topic",
        content: "some content",
        updatedAt: now - 30 * 86400000,
        // expiresAt within 30-day TTL window → already stale
        expiresAt: now + 10 * 86400000, // expires in 10 days
      };

      getFactsStub.resolves([fact]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: "Some evidence text that is long enough for analysis" },
      ]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
      expect(result.alreadyStale).to.equal(1);
      expect(result.markedStale).to.equal(0);
    });

    it("should count facts that have already expired", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "topic",
        content: "old content",
        updatedAt: now - 60 * 86400000,
        expiresAt: now - 1000, // already expired
      };

      getFactsStub.resolves([fact]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: "Evidence about something else entirely different" },
      ]);

      const result = await detector.detectDrift();

      expect(result.alreadyStale).to.equal(1);
      expect(result.markedStale).to.equal(0);
    });
  });

  // ─── Multiple facts ─────────────────────────────────────────────

  describe("multiple facts", () => {
    it("should process multiple facts with mixed results", async () => {
      const now = Date.now();
      const facts = [
        {
          id: "f1",
          key: "research_topic",
          content: "neural network optimization",
          updatedAt: now - 30 * 86400000,
          expiresAt: undefined,
        },
        {
          id: "f2",
          key: "unrelated_topic",
          content: "cooking recipe italian pasta",
          updatedAt: now - 30 * 86400000,
          expiresAt: undefined,
        },
        {
          id: "f3",
          key: "recent_topic",
          content: "recent discussion topic",
          updatedAt: now - 1 * 86400000, // updated yesterday
          expiresAt: undefined,
        },
      ];

      getFactsStub.resolves(facts);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: "Tell me about neural network optimization techniques" },
      ]);

      const dbStub = sinon.stub(Zotero.DB, "queryAsync").resolves([]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(3);
      expect(result.markedStale).to.equal(1); // f2 is unrelated and old
      // f1 is related, f3 is recently updated
    });
  });

  // ─── DB failure tolerance ───────────────────────────────────────

  describe("DB failure tolerance", () => {
    it("should skip silently if DB update fails", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "topic",
        content: "unrelated to evidence topic",
        updatedAt: now - 30 * 86400000,
        expiresAt: undefined,
      };

      getFactsStub.resolves([fact]);
      listSessionsStub.resolves([{ id: "s1" }]);
      getMessagesStub.resolves([
        { role: "user", content: "Something about quantum computing research methodology" },
      ]);

      sinon.stub(Zotero.DB, "queryAsync").rejects(new Error("DB locked"));

      // Should not throw
      const result = await detector.detectDrift();
      expect(result.checked).to.equal(1);
      // markedStale should be 0 because the DB update failed
      expect(result.markedStale).to.equal(0);
    });
  });

  // ─── Session loading error tolerance ────────────────────────────

  describe("session loading error tolerance", () => {
    it("should skip sessions that fail to load messages", async () => {
      const now = Date.now();
      const fact = {
        id: "f1",
        key: "topic",
        content: "machine learning classification",
        updatedAt: now - 30 * 86400000,
        expiresAt: undefined,
      };

      getFactsStub.resolves([fact]);
      listSessionsStub.resolves([{ id: "s1" }, { id: "s2" }]);

      // First session throws, second succeeds
      getMessagesStub
        .onFirstCall()
        .rejects(new Error("Session corrupted"))
        .onSecondCall()
        .resolves([
          { role: "user", content: "Machine learning classification algorithms are interesting" },
        ]);

      const result = await detector.detectDrift();

      expect(result.checked).to.equal(1);
    });
  });
});
