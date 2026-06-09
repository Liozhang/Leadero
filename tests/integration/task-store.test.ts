/**
 * Integration tests for TaskStore — real SQLite.
 *
 * Covers: init (schema), create, update, delete, getById, list, getStats, clear.
 *
 * TaskStore uses (globalThis as any).Zotero with external DB path.
 * installSqliteMock replaces Zotero.DB — all queries go to in-memory SQLite.
 * Tables `tasks` and `task_tags` are pre-created by sqlite-db helper.
 */

import { expect } from "chai";
import sinon from "sinon";
import { installSqliteMock, resetTestDb } from "../helpers/sqlite-db";
import taskStore from "../../src/core/task/TaskStore";
import type { TaskCreateOptions, TaskFilter, TaskUpdateOptions } from "../../src/types/task";

describe("TaskStore (SQLite)", () => {
  let originalProfileDir: string;
  let originalPathUtils: any;
  let originalZotero: any;

  beforeEach(async () => {
    resetTestDb();
    installSqliteMock();

    // Save originals
    originalProfileDir = (Zotero as any).Profile?.dir;
    originalPathUtils = (globalThis as any).PathUtils;
    originalZotero = (globalThis as any).Zotero;

    // Ensure globalThis.Zotero is the same reference as Zotero
    (globalThis as any).Zotero = Zotero;
    (Zotero as any).Profile = { dir: "C:\\fake_profile" };
    (globalThis as any).PathUtils = {
      join: (...args: any[]) => args.join("/"),
    };

    // Reset singleton state
    (taskStore as any).initialized = false;

    // Ensure schema is initialized (tables already exist from resetTestDb,
    // but TaskStore.init checks sqlite_master which may return empty for tasks
    // because the in-memory DB has them)
    await taskStore.init();
  });

  afterEach(() => {
    // Restore globals
    if (originalProfileDir !== undefined) {
      (Zotero as any).Profile = { dir: originalProfileDir };
    }
    (globalThis as any).PathUtils = originalPathUtils;
    (globalThis as any).Zotero = originalZotero;
    sinon.restore();
  });

  // ── init / schema ─────────────────────────────────────────────────

  describe("init()", () => {
    it("should be idempotent", async () => {
      await taskStore.init();
      await taskStore.init();
    });
  });

  // ── create ────────────────────────────────────────────────────────

  describe("create()", () => {
    it("should create a task with all fields", async () => {
      const task = await taskStore.create({
        title: "Test Task",
        description: "A test task description",
        priority: "high",
        soulId: "soul-1",
        sessionId: "session-abc",
        tags: ["tag-a", "tag-b"],
        dueDate: Date.now() + 86400000,
        estimatedMinutes: 30,
        metadata: { key: "value" },
      });

      expect(task).to.have.property("id").that.is.a("string");
      expect(task.title).to.equal("Test Task");
      expect(task.description).to.equal("A test task description");
      expect(task.status).to.equal("pending");
      expect(task.priority).to.equal("high");
      expect(task.soulId).to.equal("soul-1");
      expect(task.sessionId).to.equal("session-abc");
      expect(task.tags).to.deep.equal(["tag-a", "tag-b"]);
      expect(task.dueDate).to.be.a("number");
      expect(task.estimatedMinutes).to.equal(30);
      expect(task.metadata).to.deep.equal({ key: "value" });
      expect(task.createdAt).to.be.a("number");
      expect(task.updatedAt).to.be.a("number");
    });

    it("should create a task with minimal fields", async () => {
      const task = await taskStore.create({
        title: "Minimal Task",
        soulId: "soul-2",
      });

      expect(task.title).to.equal("Minimal Task");
      expect(task.status).to.equal("pending");
      expect(task.priority).to.equal("medium");
      expect(task.tags).to.deep.equal([]);
      expect(task.description).to.be.undefined;
    });
  });

  // ── getById ───────────────────────────────────────────────────────

  describe("getById()", () => {
    it("should return a task with tags", async () => {
      const created = await taskStore.create({
        title: "Get Task",
        soulId: "soul-1",
        tags: ["x", "y"],
      });

      const task = await taskStore.getById(created.id);
      expect(task).to.not.be.null;
      expect(task!.title).to.equal("Get Task");
      expect(task!.tags).to.deep.equal(["x", "y"]);
    });

    it("should return null for unknown ID", async () => {
      const task = await taskStore.getById("nonexistent-id");
      expect(task).to.be.null;
    });
  });

  // ── update ────────────────────────────────────────────────────────

  describe("update()", () => {
    it("should update task fields", async () => {
      const created = await taskStore.create({
        title: "Original",
        soulId: "soul-1",
        priority: "medium",
      });

      const updated = await taskStore.update(created.id, {
        title: "Updated Title",
        priority: "urgent",
        description: "Now with description",
      });

      expect(updated).to.not.be.null;
      expect(updated!.title).to.equal("Updated Title");
      expect(updated!.priority).to.equal("urgent");
      expect(updated!.description).to.equal("Now with description");
    });

    it("should set completedAt when status is 'completed'", async () => {
      const created = await taskStore.create({
        title: "To Complete",
        soulId: "soul-1",
      });

      const updated = await taskStore.update(created.id, {
        status: "completed",
      });

      expect(updated!.status).to.equal("completed");
      expect(updated!.completedAt).to.be.a("number");
    });

    it("should replace tags on update", async () => {
      const created = await taskStore.create({
        title: "Tagged",
        soulId: "soul-1",
        tags: ["old-tag"],
      });

      const updated = await taskStore.update(created.id, {
        tags: ["new-tag-1", "new-tag-2"],
      });

      expect(updated!.tags).to.deep.equal(["new-tag-1", "new-tag-2"]);
    });

    it("should return null for unknown ID", async () => {
      const result = await taskStore.update("nonexistent-id", { title: "x" });
      expect(result).to.be.null;
    });
  });

  // ── delete ────────────────────────────────────────────────────────

  describe("delete()", () => {
    it("should remove task and its tags", async () => {
      const created = await taskStore.create({
        title: "To Delete",
        soulId: "soul-1",
        tags: ["tag"],
      });

      const result = await taskStore.delete(created.id);
      expect(result).to.be.true;

      const task = await taskStore.getById(created.id);
      expect(task).to.be.null;
    });

    it("should return false for unknown ID", async () => {
      const result = await taskStore.delete("nonexistent-id");
      expect(result).to.be.false;
    });
  });

  // ── list ──────────────────────────────────────────────────────────

  describe("list()", () => {
    beforeEach(async () => {
      await taskStore.create({ title: "Task 1", soulId: "soul-a", priority: "high", tags: ["research"] });
      await taskStore.create({ title: "Task 2", soulId: "soul-a", priority: "low", tags: ["review"] });
      await taskStore.create({ title: "Task 3", soulId: "soul-b", priority: "medium" });

      // Complete one task
      const tasks = await taskStore.list({ soulId: "soul-a" });
      if (tasks.length > 0) {
        await taskStore.update(tasks[0].id, { status: "completed" });
      }
    });

    it("should filter by soulId", async () => {
      const tasks = await taskStore.list({ soulId: "soul-a" });
      expect(tasks.every(t => t.soulId === "soul-a")).to.be.true;
    });

    it("should filter by status", async () => {
      const tasks = await taskStore.list({ status: ["completed"], includeCompleted: true });
      expect(tasks.every(t => t.status === "completed")).to.be.true;
      expect(tasks.length).to.be.at.least(1);
    });

    it("should filter by priority", async () => {
      const tasks = await taskStore.list({ priority: ["high"] });
      expect(tasks.every(t => t.priority === "high")).to.be.true;
    });

    it("should exclude completed tasks by default", async () => {
      const tasks = await taskStore.list({ soulId: "soul-a" });
      // soul-a has 2 tasks, one is completed; default excludes completed
      expect(tasks.every(t => t.status !== "completed")).to.be.true;
    });

    it("should include completed when flag is set", async () => {
      const tasks = await taskStore.list({
        soulId: "soul-a",
        includeCompleted: true,
      });
      const completedCount = tasks.filter(t => t.status === "completed").length;
      expect(completedCount).to.be.at.least(1);
    });

    it("should paginate with LIMIT/OFFSET", async () => {
      const page1 = await taskStore.list({ limit: 2, offset: 0, includeCompleted: true });
      const page2 = await taskStore.list({ limit: 2, offset: 2, includeCompleted: true });

      expect(page1).to.have.lengthOf(2);
      // Page 2 should have the remaining tasks (3 total, so 1)
      expect(page2.length).to.be.at.least(1);

      // No overlap
      const page1Ids = page1.map(t => t.id);
      const page2Ids = page2.map(t => t.id);
      expect(page1Ids).to.not.include.members(page2Ids);
    });

    it("should filter by tag", async () => {
      const tasks = await taskStore.list({ tags: ["research"], includeCompleted: true });
      expect(tasks.length).to.be.at.least(1);
      expect(tasks.every(t => t.tags.includes("research"))).to.be.true;
    });

    it("should search by title", async () => {
      const tasks = await taskStore.list({ searchQuery: "Task 2", includeCompleted: true });
      expect(tasks.length).to.be.at.least(1);
      expect(tasks.some(t => t.title.includes("Task 2"))).to.be.true;
    });
  });

  // ── getStats ──────────────────────────────────────────────────────

  describe("getStats()", () => {
    it("should count tasks by status and priority", async () => {
      await taskStore.create({ title: "Pending 1", soulId: "soul-stats", priority: "high" });
      await taskStore.create({ title: "Pending 2", soulId: "soul-stats", priority: "low" });
      const t3 = await taskStore.create({ title: "Complete Me", soulId: "soul-stats", priority: "medium" });
      await taskStore.update(t3.id, { status: "completed" });

      const stats = await taskStore.getStats("soul-stats");
      expect(stats.total).to.equal(3);
      expect(stats.byStatus.pending).to.equal(2);
      expect(stats.byStatus.completed).to.equal(1);
      expect(stats.byPriority.high).to.equal(1);
      expect(stats.byPriority.low).to.equal(1);
      expect(stats.byPriority.medium).to.equal(1);
    });

    it("should count overdue tasks", async () => {
      const past = Date.now() - 86400000; // yesterday
      await taskStore.create({
        title: "Overdue",
        soulId: "soul-overdue",
        dueDate: past,
      });

      const stats = await taskStore.getStats("soul-overdue");
      expect(stats.overdue).to.equal(1);
    });

    it("should return zeros for unknown soul", async () => {
      const stats = await taskStore.getStats("soul-ghost");
      expect(stats.total).to.equal(0);
      expect(stats.byStatus.pending).to.equal(0);
      expect(stats.byPriority.medium).to.equal(0);
    });
  });

  // ── clear ─────────────────────────────────────────────────────────

  describe("clear()", () => {
    it("should remove all tasks for a soul", async () => {
      await taskStore.create({ title: "Soul X Task 1", soulId: "soul-x" });
      await taskStore.create({ title: "Soul X Task 2", soulId: "soul-x" });
      await taskStore.create({ title: "Soul Y Task", soulId: "soul-y" });

      await taskStore.clear("soul-x");

      const xTasks = await taskStore.list({ soulId: "soul-x" });
      const yTasks = await taskStore.list({ soulId: "soul-y" });
      expect(xTasks).to.have.lengthOf(0);
      expect(yTasks).to.have.lengthOf(1);
    });
  });
});
