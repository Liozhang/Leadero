/**
 * Integration tests for ReadingProgressManager — real SQLite.
 *
 * Covers: initialize, updateProgress, markRead, markUnread, updateStatus,
 * setPriority, recordReadingSession, getEntry, getStatus, getReadingList,
 * getStats, deleteEntry.
 */

import { expect } from "chai";
import sinon from "sinon";
import { installSqliteMock, resetTestDb } from "../helpers/sqlite-db";
import readingProgressManager from "../../src/core/reading/ReadingProgress";

describe("ReadingProgressManager (SQLite)", () => {
  beforeEach(async () => {
    resetTestDb();
    installSqliteMock();
    (readingProgressManager as any).initialized = false;
    await readingProgressManager.initialize();
  });

  afterEach(() => {
    sinon.restore();
  });

  // ── initialize ────────────────────────────────────────────────────

  describe("initialize()", () => {
    it("should be idempotent — calling twice does not throw", async () => {
      await readingProgressManager.initialize();
      await readingProgressManager.initialize();
      // No error means success — singleton guard prevents double-CREATE
    });
  });

  // ── updateProgress ────────────────────────────────────────────────

  describe("updateProgress()", () => {
    it("should calculate progress and set status to 'reading'", async () => {
      await readingProgressManager.updateProgress(101, 5, 20);

      const entry = await readingProgressManager.getEntry(101);
      expect(entry).to.not.be.null;
      expect(entry!.status).to.equal("reading");
      expect(entry!.progress).to.be.closeTo(0.25, 0.001);
      expect(entry!.lastPage).to.equal(5);
      expect(entry!.totalPages).to.equal(20);
      expect(entry!.startedAt).to.be.a("number");
      expect(entry!.finishedAt).to.not.exist;
    });

    it("should set status to 'read' when progress reaches 100%", async () => {
      await readingProgressManager.updateProgress(102, 300, 300);

      const entry = await readingProgressManager.getEntry(102);
      expect(entry!.status).to.equal("read");
      expect(entry!.progress).to.equal(1.0);
      expect(entry!.finishedAt).to.be.a("number");
    });

    it("should preserve priority across subsequent updates", async () => {
      await readingProgressManager.setPriority(103, 7);
      await readingProgressManager.updateProgress(103, 10, 50);

      const entry = await readingProgressManager.getEntry(103);
      expect(entry!.priority).to.equal(7);
    });
  });

  // ── markRead ──────────────────────────────────────────────────────

  describe("markRead()", () => {
    it("should set status=read and progress=1.0", async () => {
      await readingProgressManager.markRead(200);

      const entry = await readingProgressManager.getEntry(200);
      expect(entry!.status).to.equal("read");
      expect(entry!.progress).to.equal(1.0);
      expect(entry!.finishedAt).to.be.a("number");
    });

    it("should preserve existing startedAt", async () => {
      await readingProgressManager.updateProgress(201, 5, 20);
      const original = await readingProgressManager.getEntry(201);
      const originalStartedAt = original!.startedAt;

      await readingProgressManager.markRead(201);
      const updated = await readingProgressManager.getEntry(201);
      expect(updated!.startedAt).to.equal(originalStartedAt);
    });
  });

  // ── markUnread ────────────────────────────────────────────────────

  describe("markUnread()", () => {
    it("should reset all fields to defaults", async () => {
      await readingProgressManager.updateProgress(300, 50, 100);
      await readingProgressManager.markUnread(300);

      const entry = await readingProgressManager.getEntry(300);
      expect(entry!.status).to.equal("unread");
      expect(entry!.progress).to.equal(0);
      expect(entry!.lastPage).to.equal(0);
      expect(entry!.totalPages).to.equal(0);
      expect(entry!.priority).to.equal(0);
      expect(entry!.startedAt).to.not.exist;
      expect(entry!.finishedAt).to.not.exist;
    });
  });

  // ── updateStatus ──────────────────────────────────────────────────

  describe("updateStatus()", () => {
    it("should transition to 'reading' and set startedAt", async () => {
      await readingProgressManager.updateStatus(400, "reading");

      const entry = await readingProgressManager.getEntry(400);
      expect(entry!.status).to.equal("reading");
      expect(entry!.startedAt).to.be.a("number");
    });

    it("should transition to 'read' and set finishedAt + progress=1.0", async () => {
      await readingProgressManager.updateProgress(401, 10, 20);
      await readingProgressManager.updateStatus(401, "read");

      const entry = await readingProgressManager.getEntry(401);
      expect(entry!.status).to.equal("read");
      expect(entry!.progress).to.equal(1.0);
      expect(entry!.finishedAt).to.be.a("number");
    });

    it("should transition to 'skimmed'", async () => {
      await readingProgressManager.updateStatus(402, "skimmed");

      const entry = await readingProgressManager.getEntry(402);
      expect(entry!.status).to.equal("skimmed");
      expect(entry!.startedAt).to.be.a("number");
      expect(entry!.finishedAt).to.be.a("number");
    });

    it("should reset everything on 'unread'", async () => {
      await readingProgressManager.updateProgress(403, 10, 20);
      await readingProgressManager.updateStatus(403, "unread");

      const entry = await readingProgressManager.getEntry(403);
      expect(entry!.status).to.equal("unread");
      expect(entry!.progress).to.equal(0);
      expect(entry!.readingSessions).to.equal(0);
    });
  });

  // ── setPriority ───────────────────────────────────────────────────

  describe("setPriority()", () => {
    it("should create new entry with unread status for unknown item", async () => {
      await readingProgressManager.setPriority(500, 9);

      const entry = await readingProgressManager.getEntry(500);
      expect(entry).to.not.be.null;
      expect(entry!.status).to.equal("unread");
      expect(entry!.priority).to.equal(9);
    });

    it("should update priority for existing entry", async () => {
      await readingProgressManager.updateProgress(501, 5, 10);
      await readingProgressManager.setPriority(501, 3);

      const entry = await readingProgressManager.getEntry(501);
      expect(entry!.priority).to.equal(3);
      expect(entry!.status).to.equal("reading"); // preserved
    });
  });

  // ── recordReadingSession ──────────────────────────────────────────

  describe("recordReadingSession()", () => {
    it("should increment sessions and total time for existing item", async () => {
      await readingProgressManager.updateProgress(600, 5, 20);
      await readingProgressManager.recordReadingSession(600, 5000);

      let entry = await readingProgressManager.getEntry(600);
      expect(entry!.readingSessions).to.equal(1);
      expect(entry!.totalReadingTimeMs).to.equal(5000);
      expect(entry!.lastReadAt).to.be.a("number");

      await readingProgressManager.recordReadingSession(600, 3000);
      entry = await readingProgressManager.getEntry(600);
      expect(entry!.readingSessions).to.equal(2);
      expect(entry!.totalReadingTimeMs).to.equal(8000);
    });

    it("should create new entry with 'reading' status for unknown item", async () => {
      await readingProgressManager.recordReadingSession(601, 10000);

      const entry = await readingProgressManager.getEntry(601);
      expect(entry).to.not.be.null;
      expect(entry!.status).to.equal("reading");
      expect(entry!.readingSessions).to.equal(1);
      expect(entry!.totalReadingTimeMs).to.equal(10000);
    });
  });

  // ── getEntry / getStatus ──────────────────────────────────────────

  describe("getEntry() / getStatus()", () => {
    it("getEntry should return null for unknown item", async () => {
      const entry = await readingProgressManager.getEntry(99999);
      expect(entry).to.be.null;
    });

    it("getStatus should default to 'unread'", async () => {
      const status = await readingProgressManager.getStatus(99999);
      expect(status).to.equal("unread");
    });
  });

  // ── getReadingList ────────────────────────────────────────────────

  describe("getReadingList()", () => {
    beforeEach(async () => {
      await readingProgressManager.updateStatus(700, "reading");
      await readingProgressManager.setPriority(700, 5);

      await readingProgressManager.updateStatus(701, "reading");
      await readingProgressManager.setPriority(701, 1);

      await readingProgressManager.markRead(702);
      await readingProgressManager.setPriority(702, 8);
    });

    it("should filter by status", async () => {
      const list = await readingProgressManager.getReadingList({ status: "reading" });
      expect(list).to.have.lengthOf(2);
      expect(list.every(e => e.status === "reading")).to.be.true;
    });

    it("should filter by minPriority", async () => {
      const list = await readingProgressManager.getReadingList({ minPriority: 5 });
      expect(list.every(e => e.priority >= 5)).to.be.true;
    });

    it("should combine status and minPriority filters", async () => {
      const list = await readingProgressManager.getReadingList({
        status: "reading",
        minPriority: 5,
      });
      expect(list).to.have.lengthOf(1);
      expect(list[0].itemId).to.equal(700);
    });

    it("should return all entries when no filter provided", async () => {
      const list = await readingProgressManager.getReadingList();
      expect(list).to.have.lengthOf(3);
    });

    it("should order by priority DESC then updatedAt DESC", async () => {
      const list = await readingProgressManager.getReadingList();
      // 702 (priority 8) should come before 700 (priority 5) before 701 (priority 1)
      expect(list[0].itemId).to.equal(702);
      expect(list[1].itemId).to.equal(700);
      expect(list[2].itemId).to.equal(701);
    });
  });

  // ── getStats ──────────────────────────────────────────────────────

  describe("getStats()", () => {
    it("should count by status and compute avgProgress", async () => {
      await readingProgressManager.updateProgress(800, 10, 20); // reading, 0.5
      await readingProgressManager.markRead(801); // read, 1.0
      await readingProgressManager.updateStatus(802, "skimmed"); // skimmed, 0

      const stats = await readingProgressManager.getStats();
      expect(stats.total).to.equal(3);
      expect(stats.reading).to.equal(1);
      expect(stats.read).to.equal(1);
      expect(stats.skimmed).to.equal(1);
      expect(stats.unread).to.equal(0);
      expect(stats.avgProgress).to.be.closeTo(0.5, 0.01); // (0.5 + 1.0 + 0) / 3
    });

    it("should count weekly/monthly completions", async () => {
      // Mark item as read right now — should count for both week and month
      await readingProgressManager.markRead(810);

      const stats = await readingProgressManager.getStats();
      expect(stats.completedThisWeek).to.be.at.least(1);
      expect(stats.completedThisMonth).to.be.at.least(1);
    });

    it("should return zeros when empty", async () => {
      const stats = await readingProgressManager.getStats();
      expect(stats.total).to.equal(0);
      expect(stats.avgProgress).to.equal(0);
    });
  });

  // ── deleteEntry ───────────────────────────────────────────────────

  describe("deleteEntry()", () => {
    it("should remove entry from database", async () => {
      await readingProgressManager.updateProgress(900, 5, 10);
      await readingProgressManager.deleteEntry(900);

      const entry = await readingProgressManager.getEntry(900);
      expect(entry).to.be.null;
    });

    it("should not throw for non-existent entry", async () => {
      await readingProgressManager.deleteEntry(99999);
      // No error = success
    });
  });
});
