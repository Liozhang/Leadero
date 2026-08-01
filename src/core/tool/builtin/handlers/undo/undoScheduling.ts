export function buildUndoScheduling(): Record<string, (ctx: import("./undoShared").UndoCtx) => import("./undoShared").UndoEntry | null> {
  return {
    "task-create": (ctx) => {
      const taskId = ctx.result?.task?.id;
      if (!taskId) return null;
      return {
        description: `Create task "${ctx.result?.task?.title || taskId}"`,
        revert: async () => {
          const { default: TM } = await import("../../../../task/TaskManager");
          await TM.delete(taskId);
        },
      };
    },

    "task-update": (ctx) => {
      const oldTask = ctx.preState;
      const taskId = ctx.args.taskId;
      if (!oldTask) return null;
      return {
        description: `Update task "${oldTask.title || taskId}"`,
        revert: async () => {
          // Use TaskStore.update directly to bypass validateStatusTransition
          const taskStore = (await import("../../../../task/TaskStore")).default;
          await taskStore.update(taskId, {
            title: oldTask.title, description: oldTask.description,
            status: oldTask.status, priority: oldTask.priority,
            tags: oldTask.tags, dueDate: oldTask.dueDate,
            estimatedMinutes: oldTask.estimatedMinutes, actualMinutes: oldTask.actualMinutes,
            metadata: oldTask.metadata,
          });
        },
      };
    },

    "task-delete": (ctx) => {
      const oldTask = ctx.preState;
      if (!oldTask) return null;
      return {
        description: `Delete task "${oldTask.title || ctx.args.taskId}"`,
        revert: async () => {
          // Bypass TaskManager.create to preserve original id and status
          const Zotero = (globalThis as any).Zotero;
          const dbPath = PathUtils.join(Zotero.Profile.dir, "leadero_tasks.sqlite");
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO tasks (id, title, description, status, priority, soul_id, session_id, parent_task_id, created_at, updated_at, completed_at, due_date, estimated_minutes, actual_minutes, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              oldTask.id, oldTask.title, oldTask.description ?? null,
              oldTask.status, oldTask.priority, oldTask.soulId,
              oldTask.sessionId ?? null, oldTask.parentTaskId ?? null,
              oldTask.createdAt, oldTask.updatedAt,
              oldTask.completedAt ?? null,
              oldTask.dueDate ?? null, oldTask.estimatedMinutes ?? null,
              oldTask.actualMinutes ?? null,
              oldTask.metadata ? JSON.stringify(oldTask.metadata) : null,
            ],
            { db: dbPath },
          );
          // Restore tags
          if (oldTask.tags?.length) {
            await Zotero.DB.queryAsync(
              `INSERT OR IGNORE INTO task_tags (task_id, tag) VALUES ${oldTask.tags.map(() => "(?,?)").join(",")}`,
              oldTask.tags.flatMap((t: string) => [oldTask.id, t]),
              { db: dbPath },
            );
          }
        },
      };
    },

    "cron-create": (ctx) => {
      const jobId = ctx.result?.job?.id;
      if (!jobId) return null;
      return {
        description: `Create cron job "${ctx.result?.job?.name || jobId}"`,
        revert: async () => {
          const cs = (await import("../../../../cron/CronScheduler")).default;
          await cs.removeJob(jobId);
        },
      };
    },

    "cron-update": (ctx) => {
      const oldJob = ctx.preState;
      if (!oldJob) return null;
      return {
        description: `Update cron job "${oldJob.name || ctx.args.id}"`,
        revert: async () => {
          const cs = (await import("../../../../cron/CronScheduler")).default;
          const patch: Record<string, any> = {};
          if (oldJob.name !== undefined) patch.name = oldJob.name;
          if (oldJob.schedule !== undefined) patch.schedule = oldJob.schedule;
          if (oldJob.payload !== undefined) patch.payload = oldJob.payload;
          if (oldJob.enabled !== undefined) patch.enabled = oldJob.enabled;
          await cs.updateJob(ctx.args.id, patch);
        },
      };
    },

    "cron-delete": (ctx) => {
      const oldJob = ctx.preState;
      if (!oldJob) return null;
      return {
        description: `Delete cron job "${oldJob.name || ctx.args.id}"`,
        revert: async () => {
          const { save: CronSave } = await import("../../../../cron/CronStore");
          await CronSave(oldJob);
        },
      };
    },
  };
}
