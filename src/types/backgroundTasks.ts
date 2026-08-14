/**
 * Background task overview types — shared between backend RPC handlers and
 * the frontend "background tasks" view (D5).
 *
 * These are read-model DTOs aggregated from three independent subsystems
 * (cron / feeds / tracking). See docs/archive/d5-background-tasks-api.md for design.
 */

/** Cron task summary for the background-tasks overview. */
export interface CronTaskSummary {
  id: string;
  name: string;
  enabled: boolean;
  description?: string;
  /** Human-friendly schedule text (e.g. "every 2h", cron expr). */
  scheduleText: string;
  /** Next scheduled run timestamp (ms), or null if none. */
  nextRunAt: number | null;
  /** Last run timestamp (ms), or null if never run. */
  lastRunAt: number | null;
  /** Last run status, or null if never run. */
  lastStatus: "ok" | "error" | "skipped" | null;
  /** Last error message (if lastStatus === 'error'). */
  lastError?: string;
  /** Consecutive failure count. */
  consecutiveErrors: number;
}

/** Aggregated background-task overview across cron / feeds / tracking. */
export interface BackgroundTaskOverview {
  cron: {
    total: number;
    enabled: number;
    failing: number;
    nextRunAt: number | null;
  };
  feeds: {
    total: number;
    unread: number;
    errors: number;
    nextUpdate: number | null;
  };
  tracking: {
    totalEntities: number;
    unread: number;
    /** Currently always 0 — see docs T-1 (error status never written). */
    failing: number;
    legacyItems: number;
  };
  services: {
    cron: "healthy" | "failed" | "disabled";
    tracking: "healthy" | "failed";
    feeds: "healthy" | "failed";
  };
}
