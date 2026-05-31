/**
 * SQLite smoke test — verifies schema creation and basic CRUD
 * on representative tables managed by sqlite-db helper.
 */

import { expect } from "chai";
import { createTestDb } from "../helpers/sqlite-db";

describe("SQLite smoke test", () => {
  let db: ReturnType<typeof createTestDb>;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it("should create all expected tables", () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((row: any) => row.name);

    const expected = [
      "leadero_academic_knowledge",
      "leadero_knowledge_relations",
      "leadero_knowledge_processing_log",
      "leadero_chat_sessions",
      "leadero_chat_messages",
      "leadero_memory",
      "leadero_souls",
      "leadero_experience_log",
      "leadero_skill_metrics",
      "leadero_reflections",
      "leadero_session_strategies",
      "leadero_embeddings",
      "leadero_token_usage",
      "leadero_agent_sessions",
      "leadero_agent_permissions",
      "leadero_note_versions",
      "tasks",
      "task_tags",
      "leadero_cron",
      "leadero_agents",
      "leadero_routes",
      "collections",
    ];
    for (const t of expected) {
      expect(tables).to.include(t, `Missing table: ${t}`);
    }
  });

  it("should create both views", () => {
    const views = db
      .prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name")
      .all()
      .map((row: any) => row.name);

    expect(views).to.include("v_active_follower_sessions");
    expect(views).to.include("v_completed_follower_stats");
  });

  it("should support INSERT/SELECT on representative tables", () => {
    db.prepare("INSERT INTO leadero_academic_knowledge (concept, description) VALUES (?, ?)")
      .run("test concept", "test desc");
    db.prepare("INSERT INTO leadero_experience_log (id, session_id, soul_id, tool_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .run("e1", "s1", "default", "test-tool", 1);
    db.prepare("INSERT INTO leadero_cron (id, data, enabled, updated_at) VALUES (?, ?, ?, ?)")
      .run("c1", "{}", 1, 1);
    db.prepare("INSERT INTO collections (collectionID, collectionName) VALUES (?, ?)")
      .run(1, "Test");

    let row = db.prepare("SELECT COUNT(*) as cnt FROM leadero_academic_knowledge").get() as any;
    expect(row.cnt).to.equal(1);

    row = db.prepare("SELECT COUNT(*) as cnt FROM leadero_experience_log").get() as any;
    expect(row.cnt).to.equal(1);

    row = db.prepare("SELECT COUNT(*) as cnt FROM leadero_cron").get() as any;
    expect(row.cnt).to.equal(1);

    row = db.prepare("SELECT COUNT(*) as cnt FROM collections").get() as any;
    expect(row.cnt).to.equal(1);

    // Verify SELECT returns structured data
    const knowledge = db.prepare("SELECT concept, description FROM leadero_academic_knowledge").get() as any;
    expect(knowledge.concept).to.equal("test concept");
    expect(knowledge.description).to.equal("test desc");
  });

  it("should support UPDATE queries", () => {
    db.prepare("INSERT INTO leadero_chat_sessions (id, soul_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run("s1", "default", "Original", 1, 1);

    db.prepare("UPDATE leadero_chat_sessions SET title = ? WHERE id = ?").run("Updated", "s1");

    const row = db.prepare("SELECT title FROM leadero_chat_sessions WHERE id = ?").get("s1") as any;
    expect(row.title).to.equal("Updated");
  });

  it("should support DELETE queries", () => {
    db.prepare("INSERT INTO leadero_experience_log (id, session_id, soul_id, tool_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .run("e1", "s1", "default", "test", 1);

    db.prepare("DELETE FROM leadero_experience_log WHERE id = ?").run("e1");

    const row = db.prepare("SELECT COUNT(*) as cnt FROM leadero_experience_log").get() as { cnt: number };
    expect(row.cnt).to.equal(0);
  });

  it("should support executeTransaction with rollback", () => {
    const tx = db.transaction(() => {
      db.prepare("INSERT INTO leadero_memory (id, soul_id, tier, content, timestamp, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run("mem1", "default", "L1", "test", 1, 1);
      throw new Error("rollback");
    });

    try {
      tx();
    } catch {
      // Expected
    }

    const row = db.prepare("SELECT COUNT(*) as cnt FROM leadero_memory").get() as { cnt: number };
    expect(row.cnt).to.equal(0);
  });

  it("should support BLOB storage (embeddings)", () => {
    const buffer = Buffer.from(new Float32Array([0.1, 0.2, 0.3]).buffer);
    db.prepare(
      "INSERT INTO leadero_embeddings (item_id, item_type, embedding, model, dimension, search_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(1, "item", buffer, "test", 3, "text", 1, 1);

    const row = db.prepare("SELECT embedding FROM leadero_embeddings WHERE item_id = ?").get(1) as any;
    expect(row.embedding).to.be.instanceOf(Buffer);
    expect(row.embedding.length).to.be.at.least(12);
  });
});
