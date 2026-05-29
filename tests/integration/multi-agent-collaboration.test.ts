/**
 * Integration Test for TaskStore
 *
 * Tests the real TaskStore (src/core/task/TaskStore.ts) backed by the
 * mock Zotero.DB provided by setup.ts. No reimplementation of source code.
 */

import { expect } from "chai";
import "../setup";
import TaskStore from "../../src/core/task/TaskStore";
import type {
  TaskData,
  TaskPriority,
  TaskStatus,
} from "../../src/types/task";

/**
 * Helper: query all pending tasks whose dependencies are satisfied.
 * A task is "ready" if status is "pending" AND
 * (no parentTaskId OR parent exists and is "completed").
 *
 * This helper uses the real TaskStore API to query and filter.
 */
async function getReadyTasks(soulId: string): Promise<TaskData[]> {
  const allPending = await TaskStore.list({ status: ["pending"], soulId });

  const ready: TaskData[] = [];
  for (const task of allPending) {
    if (!task.parentTaskId) {
      ready.push(task);
    } else {
      const parent = await TaskStore.getById(task.parentTaskId);
      if (parent?.status === "completed") {
        ready.push(task);
      }
    }
  }

  // Sort by priority: urgent > high > medium > low
  const priorityOrder: Record<TaskPriority, number> = {
    urgent: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  ready.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  return ready;
}

describe("TaskStore (real module)", () => {
  const TEST_SOUL = "test-soul";

  beforeEach(async () => {
    (globalThis as any).testUtils.resetStores();
    // Reset the TaskStore singleton so init() re-runs with fresh mock DB
    (TaskStore as any).initialized = false;
    await TaskStore.init();
  });

  afterEach(async () => {
    await TaskStore.clear(TEST_SOUL);
  });

  describe("CRUD Operations", () => {
    it("should create and retrieve a task", async () => {
      const created = await TaskStore.create({
        title: "Test task",
        description: "A test description",
        priority: "high",
        soulId: TEST_SOUL,
        tags: ["test", "unit"],
      });

      expect(created.id).to.be.a("string");
      expect(created.title).to.equal("Test task");
      expect(created.description).to.equal("A test description");
      expect(created.status).to.equal("pending");
      expect(created.priority).to.equal("high");
      expect(created.soulId).to.equal(TEST_SOUL);
      expect(created.tags).to.deep.equal(["test", "unit"]);

      const fetched = await TaskStore.getById(created.id);
      expect(fetched).to.not.be.null;
      expect(fetched!.title).to.equal("Test task");
      expect(fetched!.tags).to.deep.equal(["test", "unit"]);
    });

    it("should update a task", async () => {
      const created = await TaskStore.create({
        title: "Original",
        priority: "medium",
        soulId: TEST_SOUL,
        tags: [],
      });

      const updated = await TaskStore.update(created.id, {
        title: "Updated",
        status: "in_progress",
        priority: "high",
      });

      expect(updated).to.not.be.null;
      expect(updated!.title).to.equal("Updated");
      expect(updated!.status).to.equal("in_progress");
      expect(updated!.priority).to.equal("high");

      // Verify via getById
      const fetched = await TaskStore.getById(created.id);
      expect(fetched!.title).to.equal("Updated");
      expect(fetched!.status).to.equal("in_progress");
    });

    it("should set completedAt when task is completed", async () => {
      const created = await TaskStore.create({
        title: "Lifecycle task",
        priority: "medium",
        soulId: TEST_SOUL,
        tags: [],
      });
      expect(created.completedAt).to.be.undefined;

      await TaskStore.update(created.id, { status: "in_progress" });
      const inProgress = await TaskStore.getById(created.id);
      expect(inProgress!.completedAt).to.be.undefined;

      await TaskStore.update(created.id, { status: "completed" });
      const completed = await TaskStore.getById(created.id);
      expect(completed!.completedAt).to.be.a("number");
    });

    it("should delete a task", async () => {
      const created = await TaskStore.create({
        title: "To delete",
        priority: "medium",
        soulId: TEST_SOUL,
        tags: [],
      });

      await TaskStore.delete(created.id);
      const fetched = await TaskStore.getById(created.id);
      expect(fetched).to.be.null;
    });

    it("should return null for non-existent task", async () => {
      const fetched = await TaskStore.getById("nonexistent-id");
      expect(fetched).to.be.null;
    });

    it("should update null when updating non-existent task", async () => {
      const result = await TaskStore.update("nonexistent-id", { title: "X" });
      expect(result).to.be.null;
    });
  });

  describe("List and Filter", () => {
    it("should list tasks filtered by soulId", async () => {
      await TaskStore.create({ title: "Soul A", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "Soul B", priority: "medium", soulId: "other-soul", tags: [] });

      const results = await TaskStore.list({ soulId: TEST_SOUL });
      expect(results.length).to.equal(1);
      expect(results[0].title).to.equal("Soul A");
    });

    it("should list tasks filtered by status", async () => {
      await TaskStore.create({ title: "Pending", priority: "medium", soulId: TEST_SOUL, tags: [] });
      const t2 = await TaskStore.create({ title: "InProgress", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.update(t2.id, { status: "in_progress" });

      const pending = await TaskStore.list({ status: ["pending"], soulId: TEST_SOUL });
      expect(pending.length).to.equal(1);
      expect(pending[0].title).to.equal("Pending");

      const inProgress = await TaskStore.list({ status: ["in_progress"], soulId: TEST_SOUL });
      expect(inProgress.length).to.equal(1);
      expect(inProgress[0].title).to.equal("InProgress");
    });

    it("should list tasks filtered by parentTaskId", async () => {
      const parent = await TaskStore.create({ title: "Parent", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "Child", priority: "medium", soulId: TEST_SOUL, parentTaskId: parent.id, tags: [] });

      const rootTasks = await TaskStore.list({ parentTaskId: null, soulId: TEST_SOUL });
      expect(rootTasks.length).to.equal(1);
      expect(rootTasks[0].title).to.equal("Parent");

      const childTasks = await TaskStore.list({ parentTaskId: parent.id, soulId: TEST_SOUL });
      expect(childTasks.length).to.equal(1);
      expect(childTasks[0].title).to.equal("Child");
    });

    it("should count tasks with filter", async () => {
      await TaskStore.create({ title: "T1", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "T2", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "T3", priority: "medium", soulId: "other-soul", tags: [] });

      const count = await TaskStore.count({ soulId: TEST_SOUL });
      expect(count).to.equal(2);
    });
  });

  describe("Task Dependency Scheduling", () => {
    it("should schedule dependent tasks in correct order", async () => {
      const taskA = await TaskStore.create({ title: "Search papers", priority: "medium", soulId: TEST_SOUL, tags: ["search"] });
      const taskB = await TaskStore.create({ title: "Summarize papers", priority: "medium", soulId: TEST_SOUL, parentTaskId: taskA.id, tags: ["summarize"] });
      const taskC = await TaskStore.create({ title: "Synthesize insights", priority: "medium", soulId: TEST_SOUL, parentTaskId: taskB.id, tags: ["synthesize"] });

      // Initially: only A is ready (B blocked by A, C blocked by B)
      let ready = await getReadyTasks(TEST_SOUL);
      expect(ready.some(t => t.id === taskA.id)).to.be.true;
      expect(ready.some(t => t.id === taskB.id)).to.be.false;
      expect(ready.some(t => t.id === taskC.id)).to.be.false;

      // Complete A → B becomes ready
      await TaskStore.update(taskA.id, { status: "in_progress" });
      await TaskStore.update(taskA.id, { status: "completed" });
      ready = await getReadyTasks(TEST_SOUL);
      expect(ready.some(t => t.id === taskB.id)).to.be.true;
      expect(ready.some(t => t.id === taskC.id)).to.be.false;

      // Complete B → C becomes ready
      await TaskStore.update(taskB.id, { status: "in_progress" });
      await TaskStore.update(taskB.id, { status: "completed" });
      ready = await getReadyTasks(TEST_SOUL);
      expect(ready.some(t => t.id === taskC.id)).to.be.true;
    });

    it("should handle parallel independent tasks", async () => {
      await TaskStore.create({ title: "Parallel 1", priority: "high", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "Parallel 2", priority: "high", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "Parallel 3", priority: "high", soulId: TEST_SOUL, tags: [] });

      const ready = await getReadyTasks(TEST_SOUL);
      expect(ready.length).to.equal(3);
    });

    it("should respect task priorities when scheduling", async () => {
      await TaskStore.create({ title: "Low", priority: "low", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "High", priority: "high", soulId: TEST_SOUL, tags: [] });
      await TaskStore.create({ title: "Urgent", priority: "urgent", soulId: TEST_SOUL, tags: [] });

      const ready = await getReadyTasks(TEST_SOUL);
      expect(ready[0].priority).to.equal("urgent");
      expect(ready[1].priority).to.equal("high");
      expect(ready[2].priority).to.equal("low");
    });
  });

  describe("Hierarchical Task Decomposition", () => {
    it("should decompose a task into subtasks with correct readiness", async () => {
      const root = await TaskStore.create({ title: "Research NN", priority: "high", soulId: TEST_SOUL, tags: ["research"] });
      await TaskStore.create({ title: "Search", priority: "high", soulId: TEST_SOUL, parentTaskId: root.id, tags: ["search"] });
      await TaskStore.create({ title: "Read", priority: "medium", soulId: TEST_SOUL, parentTaskId: root.id, tags: ["read"] });
      await TaskStore.create({ title: "Summarize", priority: "medium", soulId: TEST_SOUL, parentTaskId: root.id, tags: ["summarize"] });

      // Initially: only root is ready (subtasks blocked by parent)
      let ready = await getReadyTasks(TEST_SOUL);
      let ids = ready.map(t => t.id);
      expect(ids).to.include(root.id);
      expect(ready.length).to.equal(1);

      // Complete root → all subtasks become ready
      await TaskStore.update(root.id, { status: "in_progress" });
      await TaskStore.update(root.id, { status: "completed" });
      ready = await getReadyTasks(TEST_SOUL);
      ids = ready.map(t => t.id);
      expect(ready.length).to.equal(3);
    });

    it("should track task progress statistics", async () => {
      await TaskStore.create({ title: "T1", priority: "medium", soulId: TEST_SOUL, tags: [] });

      const t2 = await TaskStore.create({ title: "T2", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.update(t2.id, { status: "in_progress" });

      const t3 = await TaskStore.create({ title: "T3", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.update(t3.id, { status: "in_progress" });
      await TaskStore.update(t3.id, { status: "completed" });

      const t4 = await TaskStore.create({ title: "T4", priority: "medium", soulId: TEST_SOUL, tags: [] });
      await TaskStore.update(t4.id, { status: "in_progress" });
      await TaskStore.update(t4.id, { status: "failed" });

      const stats = await TaskStore.getStats(TEST_SOUL);
      expect(stats.total).to.equal(4);
      expect(stats.byStatus.pending).to.equal(1);
      expect(stats.byStatus.in_progress).to.equal(1);
      expect(stats.byStatus.completed).to.equal(1);
      expect(stats.byStatus.failed).to.equal(1);
    });
  });

  describe("Tags", () => {
    it("should store and retrieve tags", async () => {
      await TaskStore.create({
        title: "Tagged task",
        priority: "medium",
        soulId: TEST_SOUL,
        tags: ["alpha", "beta"],
      });

      const fetched = await TaskStore.list({ tags: ["alpha"], soulId: TEST_SOUL });
      expect(fetched.length).to.equal(1);
      expect(fetched[0].tags).to.deep.equal(["alpha", "beta"]);
    });

    it("should update tags on existing task", async () => {
      const task = await TaskStore.create({
        title: "Tag update",
        priority: "medium",
        soulId: TEST_SOUL,
        tags: ["old"],
      });

      await TaskStore.update(task.id, { tags: ["new1", "new2"] });
      const fetched = await TaskStore.getById(task.id);
      expect(fetched!.tags).to.deep.equal(["new1", "new2"]);
    });
  });
});
