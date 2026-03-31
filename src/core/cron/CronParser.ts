/**
 * Cron Expression Parser
 *
 * Simplified 5-field cron expression parser (min hour dom month dow).
 * Supports: star, ranges (1-5), steps (star/5, 1-5/2), lists (1,3,5)
 */

import type { CronSchedule } from "./types";

/**
 * Parse a cron expression and return the next run timestamp.
 * Fields: minute (0-59) hour (0-23) day-of-month (1-31) month (1-12) day-of-week (0-6, 0=Sunday)
 */
export function getNextRun(schedule: CronSchedule, now: number = Date.now()): number {
  switch (schedule.kind) {
    case "at": {
      const target = new Date(schedule.at).getTime();
      return target > now ? target : -1; // -1 means expired
    }

    case "every": {
      const anchor = schedule.anchorMs ?? now;
      if (schedule.everyMs <= 0) return -1;
      const elapsed = now - anchor;
      const nextOffset = Math.ceil(elapsed / schedule.everyMs) * schedule.everyMs;
      return anchor + nextOffset;
    }

    case "cron": {
      return getNextCronRun(schedule.expr, now);
    }

    default:
      return -1;
  }
}

/**
 * Check if a schedule should run at the given time
 */
export function shouldRun(schedule: CronSchedule, now: number = Date.now()): boolean {
  const next = getNextRun(schedule, now);
  // Run if next execution is within the current minute
  return next > 0 && next <= now + 60_000;
}

/**
 * Calculate next cron execution time
 */
function getNextCronRun(expr: string, now: number): number {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return -1;

  const [minuteField, hourField, domField, monthField, dowField] = fields;

  const current = new Date(now);
  // Start from next minute
  current.setSeconds(0, 0);
  current.setMinutes(current.getMinutes() + 1);

  // Search forward for up to 366 days
  const maxIterations = 525600; // minutes in a year
  for (let i = 0; i < maxIterations; i++) {
    const minute = current.getMinutes();
    const hour = current.getHours();
    const dom = current.getDate();
    const month = current.getMonth() + 1;
    const dow = current.getDay();

    if (
      matchesField(minuteField, minute, 0, 59) &&
      matchesField(hourField, hour, 0, 23) &&
      matchesField(monthField, month, 1, 12) &&
      (matchesField(domField, dom, 1, 31) || matchesField(dowField, dow, 0, 6))
    ) {
      return current.getTime();
    }

    // Advance by one minute
    current.setMinutes(current.getMinutes() + 1);
  }

  return -1; // No match found within a year
}

/**
 * Check if a value matches a cron field expression
 */
function matchesField(field: string, value: number, min: number, max: number): boolean {
  // Handle multiple expressions separated by comma
  if (field.includes(",")) {
    return field.split(",").some((part) => matchesField(part.trim(), value, min, max));
  }

  // Handle step (*/5, 1-10/2)
  if (field.includes("/")) {
    const [rangeStr, stepStr] = field.split("/");
    const step = parseInt(stepStr, 10);
    if (isNaN(step) || step <= 0) return false;

    const range = parseRange(rangeStr, min, max);
    if (range === null) return false;

    return value >= range[0] && value <= range[1] && (value - range[0]) % step === 0;
  }

  // Handle range (1-5)
  if (field.includes("-")) {
    const range = parseRange(field, min, max);
    if (range === null) return false;
    return value >= range[0] && value <= range[1];
  }

  // Handle wildcard
  if (field === "*") {
    return value >= min && value <= max;
  }

  // Handle exact value
  const exact = parseInt(field, 10);
  if (isNaN(exact)) return false;
  return value === exact;
}

/**
 * Parse a range expression into [start, end]
 */
function parseRange(field: string, min: number, max: number): [number, number] | null {
  if (field === "*") return [min, max];

  if (field.includes("-")) {
    const parts = field.split("-");
    const start = parseInt(parts[0], 10);
    const end = parseInt(parts[1], 10);
    if (isNaN(start) || isNaN(end)) return null;
    return [start, end];
  }

  const val = parseInt(field, 10);
  if (isNaN(val)) return null;
  return [val, val];
}

/**
 * Format a schedule for display
 */
export function formatSchedule(schedule: CronSchedule): string {
  switch (schedule.kind) {
    case "at":
      return `At ${new Date(schedule.at).toLocaleString()}`;
    case "every": {
      const ms = schedule.everyMs;
      if (ms < 60_000) return `Every ${ms / 1000}s`;
      if (ms < 3_600_000) return `Every ${ms / 60_000}min`;
      if (ms < 86_400_000) return `Every ${ms / 3_600_000}h`;
      return `Every ${ms / 86_400_000}d`;
    }
    case "cron":
      return `Cron: ${schedule.expr}`;
    default:
      return "Unknown schedule";
  }
}
