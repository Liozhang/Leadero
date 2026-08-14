/**
 * Cron Scheduler - Core scheduling engine
 *
 * Polls for due jobs every minute and executes them via AgentEngine.
 * Uses setInterval for scheduling (no system cron needed).
 */

import type { CronJob, CronJobCreate, CronJobPatch, CronRunResult } from "./types";
import * as CronStore from "./CronStore";
import { getNextRun } from "./CronParser";
import { getPref } from "../../utils/prefs";
import { logError } from "../../utils/logger";
import { toErrorMessage } from "../../utils/error";

class CronScheduler {
  private timer: number | null = null;
  private running = false;
  private initialized = false;
  // H-11: per-job lock. `running` only guards tick-vs-tick overlap; without
  // this set, a manual runNow racing the tick could execute the SAME job twice
  // concurrently (double agent turn, double billing, finalizeJob state races).
  private runningJobIds = new Set<string>();

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await CronStore.initialize();

    // Recalculate nextRunAt for all enabled jobs
    const jobs = await CronStore.listEnabled();
    for (const job of jobs) {
      const nextRunAt = getNextRun(job.schedule);
      if (nextRunAt > 0) {
        await CronStore.updateState(job.id, { nextRunAt });
      }
    }

    this.initialized = true;
  }

  start(): void {
    if (this.timer !== null) return;
    if (!getPref("cron.enabled")) {
      return;
    }

    const interval = (getPref("cron.pollInterval") as number) ?? 60_000;
    this.timer = setInterval(() => {
      this.tick().catch((e) => logError("Cron tick error:", e));
    }, interval) as unknown as number;

  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer as unknown as number);
      this.timer = null;
    }
  }

  destroy(): void {
    this.stop();
    this.initialized = false;
  }

  async addJob(input: CronJobCreate): Promise<CronJob> {
    if (!this.initialized) await this.initialize();
    const now = Date.now();
    const job: CronJob = {
      ...input,
      id: CronStore.generateId(),
      createdAt: now,
      updatedAt: now,
      state: {
        nextRunAt: getNextRun(input.schedule),
        consecutiveErrors: 0,
      },
    };

    await CronStore.save(job);
    return job;
  }

  async updateJob(id: string, patch: CronJobPatch): Promise<CronJob | null> {
    if (!this.initialized) await this.initialize();
    const existing = await CronStore.get(id);
    if (!existing) {
      return null;
    }

    const updated: CronJob = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: Date.now(),
    };

    // Recalculate next run if schedule changed
    if (patch.schedule) {
      updated.state.nextRunAt = getNextRun(patch.schedule);
    }
    // H-12: re-enabling must re-anchor nextRunAt from NOW. The job was
    // disabled with a stale (past) nextRunAt; leaving it means the next tick
    // sees nextRunAt <= now and fires an immediate catch-up run the user
    // never asked for.
    if (patch.enabled === true) {
      updated.state.nextRunAt = getNextRun(updated.schedule);
    }

    await CronStore.save(updated);
    return updated;
  }

  async removeJob(id: string): Promise<void> {
    if (!this.initialized) await this.initialize();
    await CronStore.remove(id);
  }

  async listJobs(): Promise<CronJob[]> {
    if (!this.initialized) await this.initialize();
    return CronStore.list();
  }

  async getJob(id: string): Promise<CronJob | null> {
    if (!this.initialized) await this.initialize();
    return CronStore.get(id);
  }

  async runJob(id: string): Promise<CronRunResult> {
    // H-11: every other public method lazy-initializes; runJob didn't, so a
    // "run now" click while cron.enabled was still false (scheduler never
    // initialized → leadero_cron table missing) threw "no such table".
    if (!this.initialized) await this.initialize();
    const job = await CronStore.get(id);
    if (!job) {
      return { success: false, error: `Job not found: ${id}`, durationMs: 0 };
    }
    return this.executeJob(job);
  }

  private async tick(): Promise<void> {
    if (this.running) return; // Prevent overlapping ticks
    this.running = true;

    try {
      const now = Date.now();
      const jobs = await CronStore.listEnabled();

      for (const job of jobs) {
        if (job.state.nextRunAt && job.state.nextRunAt <= now) {
          try {
            await this.executeJob(job);
          } catch (e) {
            Zotero.debug("[Leadero] Cron job execution error: " + e);
          }
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async executeJob(job: CronJob): Promise<CronRunResult> {
    // H-11/M-16: skip if this job is already executing (manual run vs tick).
    if (this.runningJobIds.has(job.id)) {
      return { success: false, error: "Job is already running", durationMs: 0 };
    }
    this.runningJobIds.add(job.id);
    try {
      const startTime = Date.now();

      // Skip if payload is a system event (just log it)
      if (job.payload.kind === "systemEvent") {
        await this.finalizeJob(job, startTime, {
          lastStatus: "ok",
          lastError: undefined,
          consecutiveErrors: 0,
        });
        return { success: true, content: job.payload.text, durationMs: Date.now() - startTime };
      }

      try {
        const AgentEngine = (await import("../agent/AgentEngine")).default;
        const soulId = job.soulId || job.payload.soulId;

        const result = await AgentEngine.execute({
          message: job.payload.message,
          soulId,
          context: undefined,
        });

        const durationMs = Date.now() - startTime;
        await this.finalizeJob(job, startTime, {
          lastStatus: "ok",
          lastError: undefined,
          consecutiveErrors: 0,
        });

        return {
          success: true,
          content: result.content,
          durationMs,
        };
      } catch (e: any) {
        const durationMs = Date.now() - startTime;
        const errorMsg = toErrorMessage(e);
        const consecutiveErrors = (job.state.consecutiveErrors ?? 0) + 1;

        await this.finalizeJob(job, startTime, {
          lastStatus: "error",
          lastError: errorMsg,
          consecutiveErrors,
        });

        return { success: false, error: errorMsg, durationMs };
      }
    } finally {
      this.runningJobIds.delete(job.id);
    }
  }

  private async finalizeJob(
    job: CronJob,
    startTime: number,
    result: { lastStatus: "ok" | "error"; lastError?: string; consecutiveErrors: number },
  ): Promise<void> {
    const now = Date.now();
    const stateUpdate = {
      lastRunAt: now,
      lastDurationMs: now - startTime,
      lastStatus: result.lastStatus,
      lastError: result.lastError,
      consecutiveErrors: result.consecutiveErrors,
    };

    // Handle one-shot jobs
    if (job.deleteAfterRun) {
      await CronStore.remove(job.id);
      return;
    }

    const nextRunAt = getNextRun(job.schedule, now);
    await CronStore.updateState(job.id, { ...stateUpdate, nextRunAt });
  }
}

export default new CronScheduler();
