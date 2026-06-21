/**
 * ChangeTracker — core Page Monitor engine.
 *
 * Responsibilities:
 *   • Map human-readable frequencies to 5-field cron expressions and manage
 *     the backing CronJob via CronScheduler.
 *   • Fetch target content via `fetchFullTextWithMetadata`, falling back to
 *     HiddenBrowser rendering when static extraction yields nothing.
 *   • Hash observed content with `Zotero.Utilities.Internal.md5` and detect
 *     changes against the previously stored hash.
 *   • On change: ask the AI (via PromptToolExecutor with a synthetic
 *     read-only tool) for a plain-language diff summary.
 *   • Persist results to TrackingStore and surface user notifications.
 *
 * All public methods catch their own errors and never throw to callers;
 * failures are recorded on the target itself via `updateTarget`.
 *
 * @module core/tracking/ChangeTracker
 */

import type {
  TrackingTarget,
  ChangeEvent,
  TrackingFrequency,
  TrackingTargetCreate,
} from './types';
import * as Store from './TrackingStore';
import {
  showDesktopNotification,
  showProgressNotification,
} from './NotificationHelper';
import { fetchFullTextWithMetadata } from '../search/scoring/web-content-fetcher';
import { fetchWithBrowser } from '../search/FetchWithBrowser';
import { executePromptTool } from '../tool/PromptToolExecutor';
import type { ToolConfig } from '../../types/tool';

// ── Constants ─────────────────────────────────────────────────────────

/** Marker embedded in CronJob.description so we can re-discover tracking jobs. */
const CRON_MARKER = '__page_monitor_track__:';

/** Map human-readable frequencies to sensible default cron expressions. */
const FREQ_TO_CRON: Record<TrackingFrequency, string> = {
  hourly: '0 * * * *',     // top of every hour
  daily: '0 9 * * *',      // 09:00 daily
  weekly: '0 9 * * 1',     // 09:00 every Monday
  monthly: '0 9 1 * *',    // 09:00 on the 1st
};

/** Max concurrent checks (semaphore-equivalent). */
const MAX_CONCURRENT_CHECKS = 2;

/** Soft cap on content length fed to hashing + AI (chars). */
const MAX_CONTENT_FOR_HASH = 20_000;

/** Hard cap on content length fed to the AI diff prompt (chars). */
const MAX_CONTENT_FOR_AI = 8_000;

// ── Scheduler accessor (lazy singleton, mirrors DiscoveryCronManager) ──

import type CronSchedulerModule from '../cron/CronScheduler';
type CronSchedulerInstance = typeof CronSchedulerModule;

let _scheduler: CronSchedulerInstance | null = null;

async function getScheduler(): Promise<CronSchedulerInstance> {
  if (!_scheduler) {
    const { default: CronScheduler } = await import('../cron/CronScheduler');
    _scheduler = CronScheduler;
  }
  return _scheduler;
}

// ── Simple concurrency limiter ────────────────────────────────────────

class Semaphore {
  private queue: Array<() => void> = [];
  private running = 0;
  constructor(private readonly max: number) {}
  acquire(): Promise<() => void> {
    return new Promise((resolve) => {
      const tryRun = () => {
        if (this.running < this.max) {
          this.running++;
          let released = false;
          const release = () => {
            if (released) return;
            released = true;
            this.running--;
            const next = this.queue.shift();
            if (next) next();
          };
          resolve(release);
        } else {
          this.queue.push(tryRun);
        }
      };
      tryRun();
    });
  }
}

const checkSemaphore = new Semaphore(MAX_CONCURRENT_CHECKS);

// ── Helpers ───────────────────────────────────────────────────────────

function md5(text: string): string {
  try {
    return (Zotero as any).Utilities.Internal.md5(text);
  } catch {
    return '';
  }
}

/**
 * Extract a stable substring for hashing.
 * When a CSS selector is configured, the caller is expected to have applied
 * it already (via HiddenBrowser); for the static path the whole main-content
 * text is used.
 */
function hashContent(text: string): string {
  if (!text) return '';
  const slice = text.slice(0, MAX_CONTENT_FOR_HASH);
  return md5(slice);
}

/**
 * Build a synthetic read-only ToolConfig that drives PromptToolExecutor
 * to produce a short plain-language diff summary.
 */
function buildDiffTool(
  oldContent: string,
  newContent: string,
  targetName: string,
): ToolConfig {
  const promptBody =
    'You are a change-detection assistant for a webpage monitoring tool.\n' +
    `The monitored page is: "${targetName}".\n` +
    'Below are the OLD and NEW snapshots of the page text (truncated).\n' +
    'Identify the substantive changes a human reader would care about — ' +
    'new content, removed content, or edits to existing content.\n' +
    'Ignore whitespace, formatting, and minor punctuation differences.\n' +
    'Respond in 1–3 concise sentences in the user\'s language.\n\n' +
    '--- OLD ---\n$oldContent\n\n--- NEW ---\n$newContent';

  return {
    id: 'page-monitor-diff',
    name: 'Page Monitor Diff',
    description:
      'Internal read-only tool: generates a plain-language diff summary ' +
      'for a tracked page. Does not invoke any other tools.',
    category: 'internal',
    parameters: [
      {
        name: 'oldContent',
        type: 'string',
        description: 'Previous page content snapshot',
        required: true,
      },
      {
        name: 'newContent',
        type: 'string',
        description: 'Current page content snapshot',
        required: true,
      },
    ],
    isPreset: true,
    createdAt: 0,
    updatedAt: 0,
    format: 'prompt',
    promptBody,
    argNames: ['oldContent', 'newContent'],
    allowedTools: [],
  };
}

async function summarizeChange(
  oldContent: string,
  newContent: string,
  targetName: string,
): Promise<string> {
  try {
    const oldSlice = oldContent.slice(0, MAX_CONTENT_FOR_AI);
    const newSlice = newContent.slice(0, MAX_CONTENT_FOR_AI);
    const tool = buildDiffTool(oldSlice, newSlice, targetName);
    const result = await executePromptTool(tool, {
      oldContent: oldSlice,
      newContent: newSlice,
      query: '',
    });
    if (result.success && result.data) {
      return result.data.trim().slice(0, 1000);
    }
  } catch {
    // fall through to fallback
  }
  return 'Content changed.';
}

/**
 * Fetch the canonical text for a target.
 * Tries static HTTP extraction first; if that yields nothing (common for
 * SPAs) and the page looks JS-rendered, retries via HiddenBrowser.
 */
async function fetchTargetContent(
  url: string,
): Promise<{ text: string; title: string } | null> {
  const staticResult = await fetchFullTextWithMetadata(url);
  if (staticResult && staticResult.text) {
    return {
      text: staticResult.text,
      title: staticResult.metadata.ogTitle || url,
    };
  }

  // SPA fallback.
  try {
    const browserResult = await fetchWithBrowser(url, MAX_CONTENT_FOR_HASH);
    if (browserResult && browserResult.text) {
      return { text: browserResult.text, title: browserResult.title || url };
    }
  } catch {
    // ignore — handled by caller
  }
  return null;
}

// ── Cron job bridge ───────────────────────────────────────────────────

function describeJob(target: TrackingTarget): string {
  return `Page Monitor: ${target.name}. ${CRON_MARKER}${target.id}`;
}

async function findJobForTarget(
  targetId: string,
): Promise<{ id: string } | null> {
  try {
    const scheduler = await getScheduler();
    const jobs = (await scheduler.listJobs()) as Array<{
      id: string;
      description?: string;
    }>;
    const marker = `${CRON_MARKER}${targetId}`;
    return jobs.find((j) => j.description?.includes(marker)) ?? null;
  } catch {
    return null;
  }
}

async function registerCron(target: TrackingTarget): Promise<void> {
  try {
    const scheduler = await getScheduler();
    const existing = await findJobForTarget(target.id);
    if (existing) {
      await scheduler.updateJob(existing.id, {
        schedule: { kind: 'cron', expr: target.schedule },
        enabled: target.enabled,
        description: describeJob(target),
      });
      return;
    }
    await scheduler.addJob({
      name: `Page Monitor: ${target.name}`,
      description: describeJob(target),
      enabled: target.enabled,
      schedule: { kind: 'cron', expr: target.schedule },
      payload: {
        kind: 'systemEvent',
        text: `[PageMonitor] Check target ${target.id}`,
      },
      context: 'command',
      deleteAfterRun: false,
    });
  } catch {
    // Scheduler unavailable — target still stored, just unscheduled.
  }
}

async function unregisterCron(targetId: string): Promise<void> {
  const existing = await findJobForTarget(targetId);
  if (!existing) return;
  try {
    const scheduler = await getScheduler();
    await scheduler.removeJob(existing.id);
  } catch {
    // best-effort
  }
}

// ── Public API ────────────────────────────────────────────────────────

export class ChangeTracker {
  /**
   * Create a new tracking target, persist it, and register a backing cron job.
   * Returns the created target or null on validation/storage failure.
   */
  static async addTarget(
    input: TrackingTargetCreate,
  ): Promise<TrackingTarget | null> {
    if (!input.url || !/^https?:\/\//i.test(input.url)) return null;

    const schedule = FREQ_TO_CRON[input.frequency ?? 'daily'];
    let target: TrackingTarget | null = null;
    try {
      target = await Store.createTarget({
        url: input.url,
        name: input.name || input.url,
        selector: input.selector,
        frequency: input.frequency ?? 'daily',
        schedule,
      });
    } catch {
      return null;
    }

    await registerCron(target);

    // Seed baseline state by running an immediate check (fire-and-forget;
    // the first run establishes lastHash without emitting a change event).
    ChangeTracker.checkTarget(target.id, { isInitial: true }).catch(() => {});

    return target;
  }

  /**
   * Remove a target and its associated cron job + change history.
   */
  static async removeTarget(id: string): Promise<boolean> {
    await unregisterCron(id);
    try {
      return await Store.deleteTarget(id);
    } catch {
      return false;
    }
  }

  /**
   * Enable or disable a target. Updates storage and the cron job's enabled
   * flag so the scheduler picks it up (or skips it) on its next tick.
   */
  static async toggleTarget(
    id: string,
    enabled: boolean,
  ): Promise<TrackingTarget | null> {
    const updated = await Store.updateTarget(id, { enabled });
    if (!updated) return null;

    const existing = await findJobForTarget(id);
    if (existing) {
      try {
        const scheduler = await getScheduler();
        await scheduler.updateJob(existing.id, { enabled });
      } catch {
        // best-effort
      }
    } else if (enabled) {
      await registerCron(updated);
    }
    return updated;
  }

  /**
   * Check a single target for changes.
   *
   * Flow:
   *   1. acquire semaphore slot (rate-limited)
   *   2. fetch content (static → SPA fallback)
   *   3. hash + compare to stored baseline
   *   4. on change: generate AI diff summary, persist ChangeEvent,
   *      bump changeCount, surface notifications
   *   5. on initial seed: just persist baseline, no event / no notification
   *
   * @param targetId   Target to check.
   * @param options    `isInitial` suppresses the change-event + notifications
   *                   (used right after `addTarget` to seed the baseline).
   */
  static async checkTarget(
    targetId: string,
    options: { isInitial?: boolean } = {},
  ): Promise<ChangeEvent | null> {
    const release = await checkSemaphore.acquire();
    try {
      const target = await Store.getTarget(targetId);
      if (!target) return null;

      const fetched = await fetchTargetContent(target.url);
      if (!fetched || !fetched.text) {
        await Store.updateTarget(targetId, {
          lastChecked: Date.now(),
        });
        return null;
      }

      const newHash = hashContent(fetched.text);
      if (!newHash) {
        await Store.updateTarget(targetId, {
          lastChecked: Date.now(),
        });
        return null;
      }

      const changed =
        target.lastHash.length > 0 && newHash !== target.lastHash;

      // Always refresh stored snapshot (keeps lastContent meaningful).
      const updated = await Store.updateTarget(targetId, {
        lastHash: newHash,
        lastContent: fetched.text,
        lastChecked: Date.now(),
      });

      if (!changed || options.isInitial || !updated) return null;

      // Generate + persist the change event.
      const summary = await summarizeChange(
        target.lastContent,
        fetched.text,
        target.name,
      );
      const event: ChangeEvent = {
        id: Store.generateEventId(),
        trackId: targetId,
        detectedAt: Date.now(),
        diffSummary: summary,
        oldHash: target.lastHash,
        newHash: newHash,
        read: false,
      };

      await Store.addEvent(event);
      await Store.updateTarget(targetId, {
        changeCount: (updated.changeCount ?? 0) + 1,
      });

      // Surface the change to the user (best-effort, non-blocking).
      const title = `Page Monitor: ${target.name}`;
      showDesktopNotification(title, summary);
      showProgressNotification(title, summary);

      return event;
    } catch {
      return null;
    } finally {
      release();
    }
  }

  /**
   * Iterate all enabled targets and check each. Rate-limited by the shared
   * semaphore. Safe to call from the scheduler tick; failures on one target
   * do not affect the others.
   */
  static async checkAll(): Promise<void> {
    let targets: TrackingTarget[] = [];
    try {
      targets = await Store.listEnabledTargets();
    } catch {
      return;
    }
    if (targets.length === 0) return;

    await Promise.all(
      targets.map((t) =>
        ChangeTracker.checkTarget(t.id).catch(() => null),
      ),
    );
  }

  /**
   * Initialize the store. Safe to call multiple times.
   */
  static async initialize(): Promise<void> {
    await Store.initialize();
  }
}

export default ChangeTracker;
