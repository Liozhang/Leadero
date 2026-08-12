/** Cron skill handlers — manage scheduled tasks. */

import type { CronSchedule, CronPayload } from "../../../../cron/types";

/** Parse a human-friendly schedule string into CronSchedule */
function parseSchedule(input: string): CronSchedule {
  const trimmed = input.trim().toLowerCase();

  // "every Ns/m/h" pattern
  const everyMatch = trimmed.match(/^every\s+(\d+)\s*(s|sec|seconds?|m|min|minutes?|h|hr|hours?)$/);
  if (everyMatch) {
    const n = parseInt(everyMatch[1]);
    const unit = everyMatch[2][0]; // s, m, h
    const multipliers: Record<string, number> = { s: 1000, m: 60000, h: 3600000 };
    return { kind: "every", everyMs: n * (multipliers[unit] || 60000) };
  }

  // Otherwise treat as cron expression
  return { kind: "cron", expr: input.trim() };
}

const handlers = {
  async cronListJobs(): Promise<{ jobs: Array<{
    id: string; name: string; enabled: boolean; schedule: string;
    nextRunAt?: number; lastRunAt?: number; lastStatus?: string;
  }> }> {
    const { default: cronScheduler } = await import("../../../../cron/CronScheduler");
    const jobs = await cronScheduler.listJobs();
    return {
      jobs: jobs.map(j => ({
        id: j.id,
        name: j.name,
        enabled: j.enabled,
        schedule: j.schedule.kind === "cron" ? j.schedule.expr
          : j.schedule.kind === "every" ? `every ${j.schedule.everyMs}ms`
          : j.schedule.kind === "delay" ? `delay ${j.schedule.delayMinutes}min`
          : `at ${j.schedule.at}`,
        nextRunAt: j.state.nextRunAt,
        lastRunAt: j.state.lastRunAt,
        lastStatus: j.state.lastStatus,
      })),
    };
  },

  async cronCreateJob(args: {
    name: string; schedule: string; message: string; enabled?: boolean;
  }): Promise<{ success: boolean; job?: { id: string; name: string } }> {
    const { default: cronScheduler } = await import("../../../../cron/CronScheduler");
    const scheduleParsed = parseSchedule(args.schedule);
    const payload: CronPayload = { kind: "agentTurn", message: args.message };

    const job = await cronScheduler.addJob({
      name: args.name,
      enabled: args.enabled !== false,
      schedule: scheduleParsed,
      payload,
    });

    return { success: true, job: { id: job.id, name: job.name } };
  },

  async cronUpdateJob(args: {
    id: string; name?: string; schedule?: string; message?: string; enabled?: boolean;
  }): Promise<{ success: boolean }> {
    const { default: cronScheduler } = await import("../../../../cron/CronScheduler");
    const patch: Record<string, any> = {};
    if (args.name !== undefined) patch.name = args.name;
    if (args.schedule !== undefined) patch.schedule = parseSchedule(args.schedule);
    if (args.message !== undefined) {
      patch.payload = { kind: "agentTurn" as const, message: args.message };
    }
    if (args.enabled !== undefined) patch.enabled = args.enabled;

    const result = await cronScheduler.updateJob(args.id, patch);
    return { success: result !== null };
  },

  async cronDeleteJob(args: { id: string }): Promise<{ success: boolean }> {
    const { default: cronScheduler } = await import("../../../../cron/CronScheduler");
    await cronScheduler.removeJob(args.id);
    return { success: true };
  },

  async cronRunJob(args: { id: string }): Promise<{ success: boolean; content?: string; error?: string; durationMs: number }> {
    const { default: cronScheduler } = await import("../../../../cron/CronScheduler");
    return await cronScheduler.runJob(args.id);
  },
};

export default handlers;
