/**
 * Cron System Types
 */

export type CronSchedule =
  | { kind: "at"; at: string } // One-shot: ISO timestamp
  | { kind: "every"; everyMs: number; anchorMs?: number } // Interval: milliseconds
  | { kind: "cron"; expr: string; tz?: string } // Cron expression (5-field)
  | { kind: "delay"; delayMinutes: number; anchorMs?: number }; // One-shot: run once N min after anchor (default now)

export type CronPayload =
  | { kind: "agentTurn"; message: string; soulId?: string } // Execute via AgentEngine
  | { kind: "systemEvent"; text: string }; // System notification (no AI call)

export interface CronJob {
  id: string;
  name: string;
  enabled: boolean;
  /** Human-readable description (optional, for UI) */
  description?: string;
  /** Auto-delete after one execution */
  deleteAfterRun?: boolean;
  /** Creation timestamp */
  createdAt: number;
  /** Last update timestamp */
  updatedAt: number;

  /** Schedule definition */
  schedule: CronSchedule;
  /** What to execute */
  payload: CronPayload;

  /** Target soul (overrides payload.soulId) */
  soulId?: string;
  /** Zotero context for execution */
  context?: "library" | "reader" | "chat" | "command";

  /** Runtime state */
  state: CronJobState;
}

export interface CronJobState {
  /** Next scheduled run timestamp (ms) */
  nextRunAt?: number;
  /** Last run timestamp (ms) */
  lastRunAt?: number;
  /** Last run status */
  lastStatus?: "ok" | "error" | "skipped";
  /** Last error message */
  lastError?: string;
  /** Last execution duration (ms) */
  lastDurationMs?: number;
  /** Consecutive error count */
  consecutiveErrors?: number;
}

export type CronJobCreate = Omit<CronJob, "id" | "createdAt" | "updatedAt" | "state">;

export type CronJobPatch = Partial<Omit<CronJob, "id" | "createdAt">>;

export interface CronRunResult {
  success: boolean;
  content?: string;
  error?: string;
  durationMs: number;
}
