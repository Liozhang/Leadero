/** tasks skill handlers. */

import type { TaskData } from "../../../../types/task";

const handlers = {
  async taskCreate(args: {
    title: string;
    description?: string;
    priority?: "low" | "medium" | "high" | "urgent";
    tags?: string[];
    dueDate?: number;
    estimatedMinutes?: number;
  }): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const task = await TaskManager.create({
        title: args.title,
        description: args.description,
        priority: args.priority,
        tags: args.tags,
        dueDate: args.dueDate,
        estimatedMinutes: args.estimatedMinutes,
      });

      return {
        success: true,
        task: {
          id: task.id,
          title: task.title,
          status: task.status,
          priority: task.priority,
          createdAt: task.createdAt,
        },
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },

  async taskList(args: {
    status?: ("pending" | "in_progress" | "completed" | "failed" | "cancelled")[];
    priority?: ("low" | "medium" | "high" | "urgent")[];
    tags?: string[];
    searchQuery?: string;
    includeCompleted?: boolean;
    limit?: number;
  }): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const tasks = await TaskManager.list({
        status: args.status,
        priority: args.priority,
        tags: args.tags,
        searchQuery: args.searchQuery,
        includeCompleted: args.includeCompleted ?? false,
        limit: args.limit || 20,
        sortBy: "createdAt",
        sortOrder: "desc",
      });

      return {
        total: tasks.length,
        tasks: tasks.map((t: TaskData) => ({
          id: t.id,
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          tags: t.tags,
          dueDate: t.dueDate,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
        })),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },

  async taskGet(args: { taskId: string }): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const task = await TaskManager.get(args.taskId);

      if (!task) {
        return {
          success: false,
          error: "Task not found",
        };
      }

      return {
        success: true,
        task: {
          id: task.id,
          title: task.title,
          description: task.description,
          status: task.status,
          priority: task.priority,
          tags: task.tags,
          dueDate: task.dueDate,
          estimatedMinutes: task.estimatedMinutes,
          actualMinutes: task.actualMinutes,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
          completedAt: task.completedAt,
        },
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },

  async taskUpdate(args: {
    taskId: string;
    title?: string;
    description?: string;
    status?: "pending" | "in_progress" | "completed" | "failed" | "cancelled";
    priority?: "low" | "medium" | "high" | "urgent";
    tags?: string[];
    dueDate?: number;
    estimatedMinutes?: number;
    actualMinutes?: number;
  }): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const updateData: any = {};
      if (args.title !== undefined) updateData.title = args.title;
      if (args.description !== undefined) updateData.description = args.description;
      if (args.status !== undefined) updateData.status = args.status;
      if (args.priority !== undefined) updateData.priority = args.priority;
      if (args.tags !== undefined) updateData.tags = args.tags;
      if (args.dueDate !== undefined) updateData.dueDate = args.dueDate;
      if (args.estimatedMinutes !== undefined) updateData.estimatedMinutes = args.estimatedMinutes;
      if (args.actualMinutes !== undefined) updateData.actualMinutes = args.actualMinutes;

      const task = await TaskManager.update(args.taskId, updateData);

      if (!task) {
        return {
          success: false,
          error: "Task not found or update failed",
        };
      }

      return {
        success: true,
        task: {
          id: task.id,
          title: task.title,
          status: task.status,
          priority: task.priority,
          updatedAt: task.updatedAt,
        },
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },

  async taskDelete(args: { taskId: string }): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const success = await TaskManager.delete(args.taskId);

      return {
        success,
        message: success ? "Task deleted" : "Task not found",
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },

  async taskStats(args: {}): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const stats = await TaskManager.getStats();

      return {
        total: stats.total,
        byStatus: stats.byStatus,
        byPriority: stats.byPriority,
        overdue: stats.overdue,
        dueToday: stats.dueToday,
        completedRecently: stats.completedRecently,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },

  async taskSearch(args: { query: string }): Promise<any> {
    try {
      const { default: TaskManager } = await import("../../../task/TaskManager");

      const tasks = await TaskManager.search(args.query);

      return {
        total: tasks.length,
        tasks: tasks.map((t: TaskData) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          tags: t.tags,
        })),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Task operation failed' };
    }
  },
};

export default handlers;
