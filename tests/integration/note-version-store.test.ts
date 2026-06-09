/**
 * Integration tests for NoteVersionStore — real SQLite.
 *
 * Covers: initialize, saveVersion, listVersions, getVersion,
 * cleanupOldVersions, deleteVersionsForNote, schema version pref.
 *
 * Skips: restoreVersion (requires Zotero.Items.getAsync + real notes).
 */

import { expect } from "chai";
import sinon from "sinon";
import { installSqliteMock, resetTestDb } from "../helpers/sqlite-db";
import noteVersionStore from "../../src/core/notes/NoteVersionStore";

describe("NoteVersionStore (SQLite)", () => {
  const PREF_KEY = "extensions.zotero.leadero.noteVersionsSchemaVersion";

  beforeEach(async () => {
    resetTestDb();
    installSqliteMock();
    (noteVersionStore as any).initialized = false;
    await noteVersionStore.initialize();
  });

  afterEach(() => {
    sinon.restore();
  });

  // ── initialize ────────────────────────────────────────────────────

  describe("initialize()", () => {
    it("should be idempotent", async () => {
      (noteVersionStore as any).initialized = false;
      await noteVersionStore.initialize();
      await noteVersionStore.initialize();
    });

    it("should store schema version in prefs", () => {
      const version = Zotero.Prefs.get(PREF_KEY, true);
      expect(version).to.equal(1);
    });
  });

  // ── saveVersion ───────────────────────────────────────────────────

  describe("saveVersion()", () => {
    it("should insert a version snapshot", async () => {
      await noteVersionStore.saveVersion(3001, "<p>Original content</p>", "ai");

      const versions = await noteVersionStore.listVersions(3001);
      expect(versions).to.have.lengthOf(1);
      expect(versions[0].noteId).to.equal(3001);
      expect(versions[0].content).to.equal("<p>Original content</p>");
      expect(versions[0].source).to.equal("ai");
      expect(versions[0].toolName).to.be.null;
      expect(versions[0].sessionId).to.be.null;
      expect(versions[0].createdAt).to.be.a("number");
    });

    it("should store toolName and sessionId when provided", async () => {
      await noteVersionStore.saveVersion(
        3002,
        "Content",
        "user",
        "rewrite-tool",
        "session-abc",
      );

      const versions = await noteVersionStore.listVersions(3002);
      expect(versions[0].toolName).to.equal("rewrite-tool");
      expect(versions[0].sessionId).to.equal("session-abc");
    });

    it("should auto-initialize if not already initialized", async () => {
      (noteVersionStore as any).initialized = false;
      await noteVersionStore.saveVersion(3003, "Auto-init content", "ai");

      const versions = await noteVersionStore.listVersions(3003);
      expect(versions).to.have.lengthOf(1);
    });
  });

  // ── listVersions ──────────────────────────────────────────────────

  describe("listVersions()", () => {
    it("should return versions most recent first", async () => {
      // saveVersion calls cleanupOldVersions as fire-and-forget,
      // so we need to wait briefly for async cleanup to complete
      await noteVersionStore.saveVersion(3100, "First", "ai");
      // Manually insert with different timestamps for deterministic ordering
      const db = (Zotero as any)._testDb;
      db.prepare(
        "INSERT INTO leadero_note_versions (note_id, content, source, created_at) VALUES (?, ?, ?, ?)"
      ).run(3100, "Second", "ai", Date.now() + 1000);
      db.prepare(
        "INSERT INTO leadero_note_versions (note_id, content, source, created_at) VALUES (?, ?, ?, ?)"
      ).run(3100, "Third", "ai", Date.now() + 2000);

      const versions = await noteVersionStore.listVersions(3100);
      expect(versions).to.have.lengthOf(3);
      expect(versions[0].content).to.equal("Third");
      expect(versions[1].content).to.equal("Second");
      expect(versions[2].content).to.equal("First");
    });

    it("should respect limit parameter", async () => {
      const db = (Zotero as any)._testDb;
      for (let i = 0; i < 10; i++) {
        db.prepare(
          "INSERT INTO leadero_note_versions (note_id, content, source, created_at) VALUES (?, ?, ?, ?)"
        ).run(3101, `Version ${i}`, "ai", Date.now() + i);
      }

      const versions = await noteVersionStore.listVersions(3101, 3);
      expect(versions).to.have.lengthOf(3);
    });

    it("should return empty for unknown note", async () => {
      const versions = await noteVersionStore.listVersions(99999);
      expect(versions).to.have.lengthOf(0);
    });
  });

  // ── getVersion ────────────────────────────────────────────────────

  describe("getVersion()", () => {
    it("should return a specific version by ID", async () => {
      await noteVersionStore.saveVersion(3200, "Specific content", "ai");

      const list = await noteVersionStore.listVersions(3200);
      const versionId = list[0].id;

      const version = await noteVersionStore.getVersion(versionId);
      expect(version).to.not.be.null;
      expect(version!.content).to.equal("Specific content");
      expect(version!.id).to.equal(versionId);
    });

    it("should return null for unknown version ID", async () => {
      const version = await noteVersionStore.getVersion(999999);
      expect(version).to.be.null;
    });
  });

  // ── cleanupOldVersions ────────────────────────────────────────────

  describe("cleanupOldVersions()", () => {
    it("should keep only the newest maxVersions entries", async () => {
      const db = (Zotero as any)._testDb;
      const baseTime = Date.now();
      for (let i = 0; i < 25; i++) {
        db.prepare(
          "INSERT INTO leadero_note_versions (note_id, content, source, created_at) VALUES (?, ?, ?, ?)"
        ).run(3300, `Version ${i}`, "ai", baseTime + i);
      }

      await noteVersionStore.cleanupOldVersions(3300, 5);

      const remaining = await noteVersionStore.listVersions(3300);
      expect(remaining).to.have.lengthOf(5);
      // Should keep newest: Version 20-24
      expect(remaining[0].content).to.equal("Version 24");
      expect(remaining[4].content).to.equal("Version 20");
    });

    it("should not delete anything if under limit", async () => {
      const db = (Zotero as any)._testDb;
      for (let i = 0; i < 3; i++) {
        db.prepare(
          "INSERT INTO leadero_note_versions (note_id, content, source, created_at) VALUES (?, ?, ?, ?)"
        ).run(3301, `Version ${i}`, "ai", Date.now() + i);
      }

      await noteVersionStore.cleanupOldVersions(3301, 20);

      const remaining = await noteVersionStore.listVersions(3301);
      expect(remaining).to.have.lengthOf(3);
    });
  });

  // ── deleteVersionsForNote ─────────────────────────────────────────

  describe("deleteVersionsForNote()", () => {
    it("should remove all versions for a note", async () => {
      await noteVersionStore.saveVersion(3400, "Content A", "ai");
      await noteVersionStore.saveVersion(3400, "Content B", "ai");
      await noteVersionStore.saveVersion(3401, "Content C", "ai");

      await noteVersionStore.deleteVersionsForNote(3400);

      const versions3400 = await noteVersionStore.listVersions(3400);
      const versions3401 = await noteVersionStore.listVersions(3401);
      expect(versions3400).to.have.lengthOf(0);
      expect(versions3401).to.have.lengthOf(1);
    });

    it("should not throw for non-existent note", async () => {
      await noteVersionStore.deleteVersionsForNote(99999);
    });
  });
});
