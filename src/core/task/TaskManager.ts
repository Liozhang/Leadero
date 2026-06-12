/**
 * TaskManager - Task Management Business Logic
 *
 * Handles task operations, status transitions, and integrates
 * with ProgressTracker for long-running operations.
 *
 * @module core/task/TaskManager
 */

import TaskStore from "./TaskStore";
import progressTracker from "../progress/ProgressTracker";
import SoulManager from "../soul/SoulManager";
import { getString } from "../../utils/locale";
import type {
  TaskData,
  TaskStatus,
  TaskFilter,
  TaskStats,
  TaskCreateOptions,
  TaskUpdateOptions,
  TaskBatchResult,
} from "../../types/task";

// ============================================================================
// ============================================================================

class TaskManager {
  private initialized = false;

  async init(): Promise<void> {
    if (this.initialized) return;

    try {
      await TaskStore.init();
      this.initialized = true;
    } catch (e: any) {
      throw e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
  }

  private getDefaultSoulId(): string {
    return SoulManager.getActiveSoulId();
  }

  // ========================================================================
  // ========================================================================

  async create(options: TaskCreateOptions): Promise<TaskData> {
    await this.ensureInitialized();

    const soulId = options.soulId || this.getDefaultSoulId();

    const task = await TaskStore.create({
      ...options,
      soulId,
    });

    return task;
  }

  async get(id: string): Promise<TaskData | null> {
    await this.ensureInitialized();
    return TaskStore.getById(id);
  }

  async update(id: string, options: TaskUpdateOptions): Promise<TaskData | null> {
    await this.ensureInitialized();

    if (options.status) {
      const existing = await TaskStore.getById(id);
      if (existing) {
        this.validateStatusTransition(existing.status, options.status);
      }
    }

    const task = await TaskStore.update(id, options);
    if (task) {
    }
    return task;
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureInitialized();

    const success = await TaskStore.delete(id);
    if (success) {
    }
    return success;
  }

  async list(filter?: TaskFilter): Promise<TaskData[]> {
    await this.ensureInitialized();

    const soulId = filter?.soulId || this.getDefaultSoulId();
    return TaskStore.list({ ...filter, soulId });
  }

  async count(filter?: TaskFilter): Promise<number> {
    await this.ensureInitialized();

    const soulId = filter?.soulId || this.getDefaultSoulId();
    return TaskStore.count({ ...filter, soulId });
  }

  async getStats(soulId?: string): Promise<TaskStats> {
    await this.ensureInitialized();

    return TaskStore.getStats(soulId || this.getDefaultSoulId());
  }

  // ========================================================================
  // ========================================================================

  async start(id: string): Promise<TaskData | null> {
    return this.update(id, { status: "in_progress" });
  }

  async complete(id: string, actualMinutes?: number): Promise<TaskData | null> {
    return this.update(id, {
      status: "completed",
      actualMinutes,
    });
  }

  async fail(id: string, error?: string): Promise<TaskData | null> {
    const task = await this.get(id);
    if (!task) return null;

    return this.update(id, {
      status: "failed",
      metadata: {
        ...task.metadata,
        error,
      },
    });
  }

  async cancel(id: string): Promise<TaskData | null> {
    return this.update(id, { status: "cancelled" });
  }

  // ========================================================================
  // ========================================================================

  async createBatch(options: TaskCreateOptions[]): Promise<TaskBatchResult> {
    const result: TaskBatchResult = {
      success: 0,
      failed: 0,
      errors: [],
    };

    for (const opt of options) {
      try {
        await this.create(opt);
        result.success++;
      } catch (e: any) {
        result.failed++;
        result.errors!.push({
          taskId: "unknown",
          error: e.message || String(e),
        });
      }
    }

    return result;
  }

  async updateBatch(ids: string[], options: TaskUpdateOptions): Promise<TaskBatchResult> {
    const result: TaskBatchResult = {
      success: 0,
      failed: 0,
      errors: [],
    };

    for (const id of ids) {
      try {
        await this.update(id, options);
        result.success++;
      } catch (e: any) {
        result.failed++;
        result.errors!.push({
          taskId: id,
          error: e.message || String(e),
        });
      }
    }

    return result;
  }

  async deleteBatch(ids: string[]): Promise<TaskBatchResult> {
    const result: TaskBatchResult = {
      success: 0,
      failed: 0,
      errors: [],
    };

    for (const id of ids) {
      try {
        await this.delete(id);
        result.success++;
      } catch (e: any) {
        result.failed++;
        result.errors!.push({
          taskId: id,
          error: e.message || String(e),
        });
      }
    }

    return result;
  }

  // ========================================================================
  // ========================================================================

  /**
   * Execute a task with progress tracking
   * Use this for long-running operations
   */
  async executeWithProgress<T>(
    taskId: string,
    operation: (progressId: string) => Promise<T>
  ): Promise<T> {
    await this.start(taskId);

    const task = await this.get(taskId);
    if (!task) {
      throw new Error("Task not found");
    }

    const progressId = progressTracker.start({
      type: "task",
      name: task.title,
      message: getString('task-executing', { args: { title: task.title } }),
    });

    try {
      const result = await operation(progressId);
      await this.complete(taskId);
      progressTracker.complete(progressId);
      return result;
    } catch (e: any) {
      const err = e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
      await this.fail(taskId, err.message);
      progressTracker.fail(progressId, err.message);
      throw err;
    }
  }

  // ========================================================================
  // Task Search & Filter
  // ========================================================================

  async search(query: string, soulId?: string): Promise<TaskData[]> {
    return this.list({
      searchQuery: query,
      soulId,
      includeCompleted: true,
    });
  }

  async getDueToday(soulId?: string): Promise<TaskData[]> {
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    return this.list({
      soulId,
      dueAfter: todayStart.getTime(),
      dueBefore: todayEnd.getTime(),
      includeCompleted: false,
    });
  }

  async getOverdue(soulId?: string): Promise<TaskData[]> {
    return this.list({
      soulId,
      dueBefore: Date.now(),
      includeCompleted: false,
    });
  }

  async getHighPriority(soulId?: string): Promise<TaskData[]> {
    return this.list({
      soulId,
      priority: ["high", "urgent"],
      includeCompleted: false,
      sortBy: "priority",
      sortOrder: "desc",
    });
  }

  // ========================================================================
  // ========================================================================

  async addTags(taskId: string, tags: string[]): Promise<TaskData | null> {
    const task = await this.get(taskId);
    if (!task) return null;

    const newTags = [...new Set([...task.tags, ...tags])];
    return this.update(taskId, { tags: newTags });
  }

  async removeTags(taskId: string, tags: string[]): Promise<TaskData | null> {
    const task = await this.get(taskId);
    if (!task) return null;

    const newTags = task.tags.filter(t => !tags.includes(t));
    return this.update(taskId, { tags: newTags });
  }

  async getAllTags(soulId?: string): Promise<string[]> {
    const tasks = await this.list({ soulId, includeCompleted: true });
    const tagSet = new Set<string>();
    for (const task of tasks) {
      for (const tag of task.tags) {
        tagSet.add(tag);
      }
    }
    return Array.from(tagSet).sort();
  }

  // ========================================================================
  // ========================================================================

  private validateStatusTransition(from: TaskStatus, to: TaskStatus): void {
    const validTransitions: Record<TaskStatus, TaskStatus[]> = {
      pending: ["in_progress", "cancelled"],
      in_progress: ["completed", "failed", "cancelled"],
      completed: [],
      failed: ["pending", "in_progress"],
      cancelled: ["pending", "in_progress"],
    };

    const allowed = validTransitions[from];
    if (!allowed.includes(to)) {
      throw new Error(`Invalid status transition: ${from} -> ${to}`);
    }
  }

  async clear(soulId?: string): Promise<void> {
    await this.ensureInitialized();
    await TaskStore.clear(soulId || this.getDefaultSoulId());
  }
}

// ============================================================================
// ============================================================================

export default new TaskManager();
