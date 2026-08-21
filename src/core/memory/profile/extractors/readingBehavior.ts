/**
 * Reading behavior extractor — pure-code quantification over
 * leadero_reading_progress and leadero_reading_time.
 *
 * Split into a Zotero-free `computeReadingBehavior` (unit-testable) and a
 * thin `collectReadingBehaviorInput` SQL adapter. All Zotero access is
 * aggregated SQL — no per-item API iteration, so large libraries stay fast.
 */

import type { ReadingBehaviorFeatures } from "../../../../types/memory";

export interface ReadingBehaviorInput {
  /** status → row count and average progress, from leadero_reading_progress. */
  progressRows: Array<{ status: string; n: number; avgProgress: number }>;
  /** Per-UTC-day reading totals from leadero_reading_time, ascending by day. */
  readingDays: Array<{ day: string; minutes: number; sessions: number }>;
}

const DAY_MS = 86400000;

function dayIndex(day: string): number {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? Math.round(t / DAY_MS) : NaN;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeReadingBehavior(
  input: ReadingBehaviorInput,
  nowMs: number = Date.now(),
): ReadingBehaviorFeatures {
  const statusCounts = { unread: 0, reading: 0, read: 0, skimmed: 0 };
  let sampleSize = 0;
  let progressSum = 0;

  for (const row of input.progressRows) {
    if (row.status === "unread" || row.status === "reading"
      || row.status === "read" || row.status === "skimmed") {
      statusCounts[row.status] += row.n;
    }
    sampleSize += row.n;
    progressSum += row.avgProgress * row.n;
  }

  const totalReadingMinutes = input.readingDays.reduce((sum, d) => sum + d.minutes, 0);
  const activeDays = input.readingDays.filter(d => d.sessions > 0 || d.minutes > 0).length;

  return {
    sampleSize,
    statusCounts,
    completionRate: sampleSize > 0 ? round2(statusCounts.read / sampleSize) : 0,
    avgProgress: sampleSize > 0 ? round2(progressSum / sampleSize) : 0,
    totalReadingMinutes: round2(totalReadingMinutes),
    activeDays,
    currentStreak: computeStreak(input.readingDays, nowMs),
    avgMinutesPerActiveDay: activeDays > 0 ? round2(totalReadingMinutes / activeDays) : 0,
  };
}

/**
 * Consecutive active UTC days ending today or yesterday. A gap before the
 * most recent active day, or an older anchor, yields 0.
 */
function computeStreak(days: Array<{ day: string }>, nowMs: number): number {
  const idxs = days
    .map(d => dayIndex(d.day))
    .filter(n => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (idxs.length === 0) return 0;

  const today = Math.floor(nowMs / DAY_MS);
  const last = idxs[idxs.length - 1];
  if (last !== today && last !== today - 1) return 0;

  const present = new Set(idxs);
  let streak = 0;
  let cursor = last;
  while (present.has(cursor)) {
    streak += 1;
    cursor -= 1;
  }
  return streak;
}

/** SQL adapter — safe on fresh profiles where tracking tables don't exist yet. */
export async function collectReadingBehaviorInput(): Promise<ReadingBehaviorInput> {
  const input: ReadingBehaviorInput = { progressRows: [], readingDays: [] };

  try {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT status, COUNT(*) AS n, AVG(progress) AS avgProgress
       FROM leadero_reading_progress GROUP BY status`,
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.progressRows.push({
        status: String(r.status),
        n: Number(r.n) || 0,
        avgProgress: Number(r.avgProgress) || 0,
      });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\readingBehavior: " + e);
    // Table absent — reading progress tracking never used.
  }

  try {
    // started_at is ms epoch; bucket to UTC days inside SQLite.
    const rows = (await Zotero.DB.queryAsync(
      `SELECT date(started_at / 1000, 'unixepoch') AS day,
              SUM(duration_minutes) AS minutes, COUNT(*) AS sessions
       FROM leadero_reading_time GROUP BY day ORDER BY day`,
    )) as unknown as Array<Record<string, unknown>>;
    for (const r of rows) {
      input.readingDays.push({
        day: String(r.day),
        minutes: Number(r.minutes) || 0,
        sessions: Number(r.sessions) || 0,
      });
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\profile\extractors\readingBehavior: " + e);
    // Table absent — reading time tracking never used.
  }

  return input;
}
