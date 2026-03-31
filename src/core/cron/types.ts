/**
 * Cron System Types
 *
 * Compatible with OpenClaw's cron schema, simplified for Zotero environment.
 */

/**
 * Schedule type (OpenClaw-compatible)
 */
export type CronSchedule =
  | { kind: "at"; at: string } // One-shot: ISO timestamp
  | { kind: "every"; everyMs: number; anchorMs?: number } // Interval: milliseconds
  | { kind: "cron"; expr: string; tz?: string }; // Cron expression (5-field)

/**
 * Job payload
 */
export type CronPayload =
  | { kind: "agentTurn"; message: string; soulId?: string } // Execute via AgentEngine
  | { kind: "systemEvent"; text: string }; // System notification (no AI call)

/**
 * Cron job definition
 */
export interface CronJob {
  /** Unique job ID */
  id: string;
  /** Display name */
  name: string;
  /** Description */
  description?: string;
  /** Whether job is active */
  enabled: boolean;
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

/**
 * Runtime state for a cron job
 */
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

/**
 * Input for creating a new job (omits auto-generated fields)
 */
export type CronJobCreate = Omit<CronJob, "id" | "createdAt" | "updatedAt" | "state">;

/**
 * Patch for updating an existing job
 */
export type CronJobPatch = Partial<Omit<CronJob, "id" | "createdAt">>;

/**
 * Result of a manual job run
 */
export interface CronRunResult {
  success: boolean;
  content?: string;
  error?: string;
  durationMs: number;
}
