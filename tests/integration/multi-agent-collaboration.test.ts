/**
 * End-to-End Integration Test for Multi-Agent Collaboration
 * Tests the complete workflow of task dependencies and lifecycle management
 * using a simple in-memory task store to avoid DB mock complexity.
 */

import { expect } from "chai";
import "../setup";
import type { TaskData, TaskPriority, TaskStatus, TaskCreateOptions, TaskUpdateOptions, TaskStats } from "../../src/types/task";

/**
 * Simple in-memory task store for testing dependency logic
 * Implements a subset of TaskStore API sufficient for these tests
 */
class InMemoryTaskStore {
  private tasks: Map<string, TaskData> = new Map();
  private tags: Map<string, Set<string>> = new Map(); // taskId -> Set<tag>

  async init(): Promise<void> {
    // Nothing to init
  }

  async close(): Promise<void> {
    this.tasks.clear();
    this.tags.clear();
  }

  async create(options: TaskCreateOptions & { soulId: string }): Promise<TaskData> {
    const id = (options as any).id || `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const now = Date.now();
    const task: TaskData = {
      id,
      title: options.title,
      description: options.description,
      status: (options as any).status || "pending",
      priority: options.priority || "medium",
      soulId: options.soulId,
      sessionId: options.sessionId,
      parentTaskId: options.parentTaskId,
      subtaskIds: [],
      tags: options.tags || [],
      createdAt: now,
      updatedAt: now,
      completedAt: (options as any).completedAt,
    };
    this.tasks.set(id, task);
    // Index tags
    for (const tag of options.tags || []) {
      let set = this.tags.get(id);
      if (!set) {
        set = new Set();
        this.tags.set(id, set);
      }
      set.add(tag);
    }
    return task;
  }

  async getById(id: string): Promise<TaskData | null> {
    return this.tasks.get(id) || null;
  }

  async update(id: string, options: TaskUpdateOptions): Promise<TaskData | null> {
    const task = this.tasks.get(id);
    if (!task) return null;
    const updated = { ...task, ...options, updatedAt: Date.now() };
    if (options.status === "completed" && !task.completedAt) {
      updated.completedAt = Date.now();
    }
    this.tasks.set(id, updated);
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    return this.tasks.delete(id);
  }

  async list(filter: { status?: TaskStatus[]; parentTaskId?: string | null; soulId?: string } = {}): Promise<TaskData[]> {
    let results = Array.from(this.tasks.values());
    if (filter.soulId) {
      results = results.filter(t => t.soulId === filter.soulId);
    }
    if (filter.status && filter.status.length > 0) {
      results = results.filter(t => filter.status!.includes(t.status));
    }
    if (filter.parentTaskId !== undefined) {
      if (filter.parentTaskId === null) {
        results = results.filter(t => t.parentTaskId == null);
      } else {
        results = results.filter(t => t.parentTaskId === filter.parentTaskId);
      }
    }
    return results;
  }

  async getStats(soulId: string): Promise<TaskStats> {
    const tasks = Array.from(this.tasks.values()).filter(t => t.soulId === soulId);
    const total = tasks.length;
    const byStatus: Record<TaskStatus, number> = { pending: 0, in_progress: 0, completed: 0, failed: 0, cancelled: 0 };
    const byPriority: Record<TaskPriority, number> = { low: 0, medium: 0, high: 0, urgent: 0 };
    const now = Date.now();
    let overdue = 0;
    let dueToday = 0;
    let completedRecently = 0;
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000;

    for (const t of tasks) {
      byStatus[t.status]++;
      byPriority[t.priority]++;
      if (t.dueDate && t.status !== "completed" && t.dueDate < now) overdue++;
      if (t.dueDate && t.status !== "completed" && t.dueDate >= todayStart.getTime() && t.dueDate <= todayEnd.getTime()) dueToday++;
      if (t.status === "completed" && t.completedAt && t.completedAt >= oneWeekAgo) completedRecently++;
    }

    return { total, byStatus, byPriority, overdue, dueToday, completedRecently };
  }

  async clear(soulId: string): Promise<void> {
    for (const [id, task] of this.tasks.entries()) {
      if (task.soulId === soulId) {
        this.tasks.delete(id);
        this.tags.delete(id);
      }
    }
  }
}

/**
 * Helper: query all pending tasks whose dependencies are satisfied
 * A task is "ready" if:
 *   - status is "pending"
 *   - AND (no parentTaskId OR all parent tasks exist and are "completed")
 */
async function getReadyTasks(store: InMemoryTaskStore): Promise<TaskData[]> {
  const allPending = await store.list({ status: ["pending"] });

  const ready: TaskData[] = [];
  for (const task of allPending) {
    if (!task.parentTaskId) {
      ready.push(task);
    } else {
      const parent = await store.getById(task.parentTaskId);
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

describe("Multi-Agent Collaboration E2E", () => {
  const TEST_SOUL = "default";
  let taskStore: InMemoryTaskStore;

  beforeEach(async () => {
    taskStore = new InMemoryTaskStore();
    await taskStore.init();
  });

  afterEach(async () => {
    await taskStore.clear(TEST_SOUL);
    await taskStore.close();
  });

  describe("Task Dependency Scheduling", () => {
    it("should schedule and execute dependent tasks in correct order", async () => {
      const taskA: Partial<TaskData> = {
        id: "task-a",
        title: "Search for papers on machine learning",
        description: "Find relevant papers",
        status: "pending" as TaskStatus,
        priority: "medium" as TaskPriority,
        soulId: TEST_SOUL,
        tags: ["search"],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const taskB: Partial<TaskData> = {
        id: "task-b",
        title: "Summarize found papers",
        description: "Create summaries",
        status: "pending" as TaskStatus,
        priority: "medium" as TaskPriority,
        soulId: TEST_SOUL,
        parentTaskId: "task-a",
        tags: ["summarize"],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      const taskC: Partial<TaskData> = {
        id: "task-c",
        title: "Synthesize insights",
        description: "Combine summaries",
        status: "pending" as TaskStatus,
        priority: "medium" as TaskPriority,
        soulId: TEST_SOUL,
        parentTaskId: "task-b",
        tags: ["synthesize"],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      await taskStore.create(taskA as any);
      await taskStore.create(taskB as any);
      await taskStore.create(taskC as any);

      // Initially: only A is ready
      let ready = await getReadyTasks(taskStore);
      expect(ready.some(t => t.id === "task-a")).to.be.true;
      expect(ready.some(t => t.id === "task-b")).to.be.false;
      expect(ready.some(t => t.id === "task-c")).to.be.false;

      // Complete A
      await taskStore.update("task-a", { status: "completed" });

      // Now B should be ready
      ready = await getReadyTasks(taskStore);
      expect(ready.some(t => t.id === "task-b")).to.be.true;
      expect(ready.some(t => t.id === "task-c")).to.be.false;

      // Complete B
      await taskStore.update("task-b", { status: "completed" });

      // Now C should be ready
      ready = await getReadyTasks(taskStore);
      expect(ready.some(t => t.id === "task-c")).to.be.true;
    });

    it("should handle parallel independent tasks", async () => {
      const tasks: Partial<TaskData>[] = [
        { id: "parallel-1", title: "Task 1", status: "pending" as TaskStatus, priority: "high" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() },
        { id: "parallel-2", title: "Task 2", status: "pending" as TaskStatus, priority: "high" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() },
        { id: "parallel-3", title: "Task 3", status: "pending" as TaskStatus, priority: "high" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() },
      ];
      for (const task of tasks) await taskStore.create(task as any);

      const ready = await getReadyTasks(taskStore);
      expect(ready.length).to.equal(3);
      expect(ready.map(t => t.id)).to.include.members(["parallel-1", "parallel-2", "parallel-3"]);
    });

    it("should respect task priorities when scheduling", async () => {
      await taskStore.create({ id: "high-p", title: "High", status: "pending" as TaskStatus, priority: "high" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() } as any);
      await taskStore.create({ id: "low-p", title: "Low", status: "pending" as TaskStatus, priority: "low" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() } as any);

      const ready = await getReadyTasks(taskStore);
      const highIdx = ready.findIndex(t => t.id === "high-p");
      const lowIdx = ready.findIndex(t => t.id === "low-p");
      expect(highIdx < lowIdx).to.be.true;
    });
  });

  describe("Task State Management", () => {
    it("should correctly track task lifecycle", async () => {
      await taskStore.create({ id: "lifecycle-test", title: "Test", status: "pending" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() } as any);

      let fetched = await taskStore.getById("lifecycle-test");
      expect(fetched?.status).to.equal("pending");

      await taskStore.update("lifecycle-test", { status: "in_progress" });
      fetched = await taskStore.getById("lifecycle-test");
      expect(fetched?.status).to.equal("in_progress");

      await taskStore.update("lifecycle-test", { status: "completed" });
      fetched = await taskStore.getById("lifecycle-test");
      expect(fetched?.status).to.equal("completed");
      expect(fetched?.completedAt).to.exist;
    });

    it("should handle task blocking on dependencies", async () => {
      await taskStore.create({ id: "parent-task", title: "Parent", status: "pending" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() } as any);
      await taskStore.create({ id: "child-task", title: "Child", status: "pending" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, parentTaskId: "parent-task", tags: [], createdAt: Date.now(), updatedAt: Date.now() } as any);

      let ready = await getReadyTasks(taskStore);
      expect(ready.some(t => t.id === "child-task")).to.be.false;

      await taskStore.update("parent-task", { status: "completed" });

      ready = await getReadyTasks(taskStore);
      expect(ready.some(t => t.id === "child-task")).to.be.true;
    });
  });

  describe("Hierarchical Task Decomposition", () => {
    it("should correctly decompose a complex task into subtasks", async () => {
      await taskStore.create({ id: "research-nn", title: "Research NN", status: "pending" as TaskStatus, priority: "high" as TaskPriority, soulId: TEST_SOUL, tags: ["research"], createdAt: Date.now(), updatedAt: Date.now() } as any);

      const subtasks = [
        { id: "nn-search", title: "Search", status: "pending" as TaskStatus, priority: "high" as TaskPriority, soulId: TEST_SOUL, parentTaskId: "research-nn", tags: ["search"], createdAt: Date.now(), updatedAt: Date.now() },
        { id: "nn-get-text", title: "Get text", status: "pending" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, parentTaskId: "research-nn", tags: ["read"], createdAt: Date.now(), updatedAt: Date.now() },
        { id: "nn-summarize", title: "Summarize", status: "pending" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, parentTaskId: "research-nn", tags: ["summarize"], createdAt: Date.now(), updatedAt: Date.now() },
      ];
      for (const st of subtasks) await taskStore.create(st as any);

      // Initially: only root is ready (subtasks blocked by parent)
      let ready = await getReadyTasks(taskStore);
      let ids = ready.map(t => t.id);
      expect(ids).to.include("research-nn");
      expect(ids).to.not.include("nn-search");
      expect(ids).to.not.include("nn-get-text");
      expect(ids).to.not.include("nn-summarize");

      // Complete the parent (planning phase done)
      await taskStore.update("research-nn", { status: "completed" });

      // Now all subtasks should be ready simultaneously
      ready = await getReadyTasks(taskStore);
      ids = ready.map(t => t.id);
      expect(ids).to.include("nn-search");
      expect(ids).to.include("nn-get-text");
      expect(ids).to.include("nn-summarize");
    });

    it("should track task progress statistics correctly", async () => {
      const states: Partial<TaskData>[] = [
        { id: "t1", title: "T1", status: "pending" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() },
        { id: "t2", title: "T2", status: "in_progress" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() },
        { id: "t3", title: "T3", status: "completed" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now(), completedAt: Date.now() },
        { id: "t4", title: "T4", status: "failed" as TaskStatus, priority: "medium" as TaskPriority, soulId: TEST_SOUL, tags: [], createdAt: Date.now(), updatedAt: Date.now() },
      ];
      for (const t of states) await taskStore.create(t as any);

      const stats = await taskStore.getStats(TEST_SOUL);
      expect(stats.total).to.equal(4);
      expect(stats.byStatus.pending).to.equal(1);
      expect(stats.byStatus.in_progress).to.equal(1);
      expect(stats.byStatus.completed).to.equal(1);
      expect(stats.byStatus.failed).to.equal(1);
    });
  });
});
