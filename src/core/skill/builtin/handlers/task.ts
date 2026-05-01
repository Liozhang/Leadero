/** task skill handlers — create, update, list tasks via TaskManager. */

const handlers = {

  async createTask(args: {
    title: string;
    description?: string;
    priority?: string;
    tags?: string;
  }): Promise<{ success: boolean; id?: string; error?: string }> {
    if (!args.title?.trim()) return { success: false, error: "Title is required" };

    try {
      const TaskManager = (await import("../../../task/TaskManager")).default;
      await TaskManager.init();
      const tags = args.tags
        ? args.tags.split(",").map((t: string) => t.trim()).filter(Boolean)
        : [];
      const task = await TaskManager.create({
        title: args.title.trim(),
        description: args.description?.trim(),
        priority: (args.priority as any) || "medium",
        tags,
      });
      return { success: true, id: task.id };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  },

  async updateTask(args: {
    taskId: string;
    status?: string;
    title?: string;
    description?: string;
  }): Promise<{ success: boolean; error?: string }> {
    if (!args.taskId) return { success: false, error: "taskId is required" };

    try {
      const TaskManager = (await import("../../../task/TaskManager")).default;
      await TaskManager.init();

      if (args.status) {
        const status = args.status as "completed" | "failed" | "cancelled" | "in_progress" | "pending";
        if (status === "completed") {
          await TaskManager.complete(args.taskId);
        } else if (status === "failed") {
          await TaskManager.fail(args.taskId);
        } else if (status === "cancelled") {
          await TaskManager.cancel(args.taskId);
        } else {
          await TaskManager.start(args.taskId);
        }
      }

      const updates: Record<string, any> = {};
      if (args.title) updates.title = args.title.trim();
      if (args.description) updates.description = args.description.trim();
      if (Object.keys(updates).length > 0) {
        await TaskManager.update(args.taskId, updates);
      }

      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  },

  async listTasks(args?: {
    status?: string;
    searchQuery?: string;
    limit?: number;
  }): Promise<{ success: boolean; tasks?: Array<{ id: string; title: string; status: string; priority: string; tags: string[]; description?: string }>; error?: string }> {
    try {
      const TaskManager = (await import("../../../task/TaskManager")).default;
      await TaskManager.init();

      const tasks = await TaskManager.search(
        args?.searchQuery || "",
      );

      // Apply status filter client-side
      let filtered = tasks;
      if (args?.status) {
        const statuses = new Set(args.status.split(",").map((s: string) => s.trim()));
        filtered = filtered.filter((t) => statuses.has(t.status));
      }

      return {
        success: true,
        tasks: filtered.slice(0, args?.limit || 20).map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          tags: t.tags || [],
          description: t.description,
        })),
      };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  },

};

export default handlers;
