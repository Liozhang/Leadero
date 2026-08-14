/**
 * cron RPC handlers — expose CronScheduler to the frontend background-tasks view.
 *
 * Cron has zero prior bridge exposure (only pref toggles existed). These handlers
 * list user tasks (filtering internal systemEvent anchors), support manual run
 * (fire-and-forget + notify), toggle, and delete.
 *
 * See docs/archive/d5-background-tasks-api.md §4.1.
 */

import cronScheduler from "../../core/cron/CronScheduler";
import * as CronStore from "../../core/cron/CronStore";
import type { CronJob, CronSchedule } from "../../core/cron/types";
import type { CronTaskSummary } from "../../types/backgroundTasks";
import type { BridgeContext } from "./BridgeContext";

/** Human-friendly schedule text. Mirrors the cron tool handler's parseSchedule. */
function scheduleText(s: CronSchedule): string {
  if (s.kind === "every") {
    const ms = s.everyMs;
    if (ms % 86400000 === 0) return `every ${ms / 86400000}d`;
    if (ms % 3600000 === 0) return `every ${ms / 3600000}h`;
    if (ms % 60000 === 0) return `every ${ms / 60000}m`;
    return `every ${ms}ms`;
  }
  if (s.kind === "cron") return s.expr;
  if (s.kind === "at") return `at ${s.at}`;
  return "unknown";
}

/** Map a CronJob to the frontend-facing summary DTO. */
function toSummary(job: CronJob): CronTaskSummary {
  return {
    id: job.id,
    name: job.name,
    enabled: job.enabled,
    description: job.description,
    scheduleText: scheduleText(job.schedule),
    nextRunAt: job.state.nextRunAt ?? null,
    lastRunAt: job.state.lastRunAt ?? null,
    lastStatus: job.state.lastStatus ?? null,
    lastError: job.state.lastError,
    consecutiveErrors: job.state.consecutiveErrors ?? 0,
  };
}

/** Whether a job is an internal anchor (legacy tracking / discovery), not a user task. */
function isInternalAnchor(job: CronJob): boolean {
  return job.payload.kind === "systemEvent";
}

/** cron.list — list user tasks, filtering internal systemEvent anchors by default.
 *  结果通过 ctx.notify('cron_listResult') 推回前端（sidebar 模式不支持 request 返回值）。 */
export async function handleCronList(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const includeInternal = payload?.includeInternal === true;
  const jobs = await cronScheduler.listJobs();
  const filtered = includeInternal
    ? jobs
    : jobs.filter((j) => !isInternalAnchor(j));
  ctx.notify("progress", {
    type: "cron_listResult",
    tasks: filtered.map(toSummary),
  });
}

/** cron.runNow — fire-and-forget: return immediately, notify on completion. */
export async function handleCronRunNow(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { id } = payload || {};
  if (!id) {
    ctx.notify("progress", {
      type: "cron_runComplete",
      id: null,
      success: false,
      error: "cron.runNow: missing id",
    });
    return;
  }
  // Do not await — runJob may take tens of seconds (agent turn).
  void cronScheduler
    .runJob(id)
    .then((result) => {
      ctx.notify("progress", {
        type: "cron_runComplete",
        id,
        success: result.success,
        error: result.error,
      });
    })
    .catch((err: unknown) => {
      ctx.notify("progress", {
        type: "cron_runComplete",
        id,
        success: false,
        error: String((err as any)?.message ?? err),
      });
    });
}

/** cron.toggle — enable/disable a job. */
export async function handleCronToggle(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { id, enabled } = payload || {};
  if (!id) {
    ctx.notify("progress", { type: "cron_toggleResult", id: null, updated: false });
    return;
  }
  // H-12: route through updateJob so re-enabling re-anchors nextRunAt from
  // now (direct CronStore.save left a stale past nextRunAt → immediate
  // catch-up run on the next tick), and so a missing id reports honestly.
  const updated = enabled === undefined
    ? null
    : await cronScheduler.updateJob(id, { enabled: !!enabled });
  ctx.notify("progress", {
    type: "cron_toggleResult",
    id,
    updated: updated !== null,
  });
}

/** cron.delete — remove a job. */
export async function handleCronDelete(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const { id } = payload || {};
  if (!id) {
    ctx.notify("progress", { type: "cron_deleteResult", id: null, deleted: false });
    return;
  }
  const deleted = await CronStore.remove(id);
  ctx.notify("progress", { type: "cron_deleteResult", id, deleted });
}
