/**
 * ChangeTracker — Item Tracker engine.
 *
 * Responsibilities:
 *   • Map frequencies to cron expressions and register CronJobs.
 *   • Resolve the right ResourceBackend per Item (auto-routing).
 *   • On check: fetch + detectChange, persist event on change, notify.
 *   • Handle url changes by resetting the hash baseline.
 *   • Cascade-delete tracking state when Zotero Items are deleted.
 *
 * All public methods catch their own errors and never throw to callers.
 *
 * @module core/tracking/ChangeTracker
 */

import type {
  TrackedItem,
  ItemChangeEvent,
  MonitoringMode,
  TrackingFrequency,
  TrackItemInput,
} from './types';
import * as Store from './TrackingStore';
import {
  showDesktopNotification,
  showProgressNotification,
} from './NotificationHelper';
import { Semaphore } from '../../utils/Semaphore';
import type {
  ZoteroItemRef,
  BackendSnapshot,
} from './backends/ResourceBackend';
import { BackendError } from './backends/ResourceBackend';
import { selectBackend, getFallbackBackend } from './backends/selectBackend';

// ── Constants ─────────────────────────────────────────────────────────

const CRON_MARKER = '__item_track__:';

const FREQ_TO_CRON: Record<TrackingFrequency, string> = {
  hourly: '0 * * * *',
  daily: '0 9 * * *',
  weekly: '0 9 * * 1',
  monthly: '0 9 1 * *',
};

// Per spec §9.2: signal-slot limit to avoid HiddenBrowser / network saturation.
const MAX_CONCURRENT_CHECKS = 2;

// ── Scheduler accessor ────────────────────────────────────────────────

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

const checkSemaphore = new Semaphore(MAX_CONCURRENT_CHECKS);

// Per spec §9.1: surface chronic failures to user without spamming on transient errors.
const FAILURE_NOTIFY_THRESHOLD = 3;
const _failureCounts = new Map<number, number>();

// ── Helpers ───────────────────────────────────────────────────────────

async function getItemRef(itemId: number): Promise<ZoteroItemRef | null> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return null;
    const url = (item.getField?.('url') as string) || '';
    if (!url) return null;
    // Per spec §9.2: reject local files and non-http(s) URLs
    if (!/^https?:\/\//i.test(url)) return null;
    const itemType = (item as any).itemType || '';
    const title = (item.getField?.('title') as string) || undefined;
    return { itemId, itemType, url, title };
  } catch (e) {
    Zotero.debug("[Leadero] ChangeTracker: " + e);
    return null;
  }
}

function describeJob(itemId: number, title?: string): string {
  return `Item Tracker: ${title ?? `#${itemId}`}. ${CRON_MARKER}${itemId}`;
}

async function findJobForItem(
  itemId: number,
): Promise<{ id: string } | null> {
  try {
    const scheduler = await getScheduler();
    const jobs = (await scheduler.listJobs()) as Array<{
      id: string;
      description?: string;
    }>;
    const marker = `${CRON_MARKER}${itemId}`;
    return jobs.find((j) => j.description?.includes(marker)) ?? null;
  } catch (e) {
    Zotero.debug("[Leadero] ChangeTracker: " + e);
    return null;
  }
}

async function registerCron(track: TrackedItem): Promise<void> {
  try {
    const scheduler = await getScheduler();
    const existing = await findJobForItem(track.itemId);
    const description = describeJob(track.itemId, undefined);
    if (existing) {
      await scheduler.updateJob(existing.id, {
        schedule: { kind: 'cron', expr: track.schedule },
        enabled: track.monitoringMode === 'active',
        description,
      });
      return;
    }
    await scheduler.addJob({
      name: `Item Tracker: #${track.itemId}`,
      description,
      enabled: track.monitoringMode === 'active',
      schedule: { kind: 'cron', expr: track.schedule },
      payload: {
        kind: 'systemEvent',
        text: `[ItemTracker] Check ${track.itemId}`,
      },
      context: 'command',
      deleteAfterRun: false,
    });
  } catch (e) {
    Zotero.debug("[Leadero] ChangeTracker: " + e);
    // Scheduler unavailable — track still stored, just unscheduled.
  }
}

async function unregisterCron(itemId: number): Promise<void> {
  const existing = await findJobForItem(itemId);
  if (!existing) return;
  try {
    const scheduler = await getScheduler();
    await scheduler.removeJob(existing.id);
  } catch (e) {
    Zotero.debug("[Leadero] ChangeTracker: " + e);
    // best-effort
  }
}

// ── Core check logic ─────────────────────────────────────────────────

async function runCheck(
  track: TrackedItem,
  options: { isInitial?: boolean; manual?: boolean } = {},
): Promise<ItemChangeEvent | null> {
  const itemRef = await getItemRef(track.itemId);
  if (!itemRef) {
    // Item missing or has no URL.
    await Store.upsertTrack(track.itemId, { lastChecked: Date.now() });
    return null;
  }

  // URL change detection — reset baseline.
  if (track.lastSeenUrl && itemRef.url !== track.lastSeenUrl) {
    await Store.upsertTrack(track.itemId, {
      lastHash: '',
      lastContent: '',
      lastSeenUrl: itemRef.url,
    });
    return runCheck({ ...track, lastHash: '', lastSeenUrl: itemRef.url }, {
      isInitial: true,
      manual: options.manual,
    });
  }

  const backend = selectBackend(itemRef);
  let snapshot: BackendSnapshot | null = null;
  try {
    snapshot = await backend.fetch(itemRef);
  } catch (err) {
    if (err instanceof BackendError && !err.retryable) {
      // Non-retryable — bail without fallback.
      await Store.upsertTrack(track.itemId, { lastChecked: Date.now() });
      return null;
    }
    // retryable error — try fallback
  }

  if (!snapshot) {
    const fallback = getFallbackBackend();
    try {
      snapshot = await fallback.fetch(itemRef);
    } catch (e) {
      Zotero.debug("[Leadero] ChangeTracker: " + e);
      // both failed
    }
  }

  if (!snapshot || !snapshot.hash) {
    const count = (_failureCounts.get(track.itemId) ?? 0) + 1;
    _failureCounts.set(track.itemId, count);
    if (count >= FAILURE_NOTIFY_THRESHOLD) {
      showDesktopNotification(
        `Item Tracker: ${itemRef.title ?? `#${track.itemId}`}`,
        `Failed ${count} consecutive checks`,
      );
      _failureCounts.set(track.itemId, 0);
    }
    await Store.upsertTrack(track.itemId, { lastChecked: Date.now() });
    return null;
  }
  _failureCounts.set(track.itemId, 0);

  const oldSnapshot: BackendSnapshot = {
    hash: track.lastHash,
    content: track.lastContent,
    metadata: undefined,
    releaseTags: undefined,
  };
  const result = backend.detectChange(oldSnapshot, snapshot);

  // Persist new baseline.
  const updated = await Store.upsertTrack(track.itemId, {
    lastHash: snapshot.hash,
    lastContent: snapshot.content ?? '',
    lastSeenUrl: itemRef.url,
    lastChecked: Date.now(),
  });

  if (!updated) return null;
  if (options.isInitial || !result.changed) return null;

  const event: ItemChangeEvent = {
    id: Store.generateEventId(),
    itemId: track.itemId,
    detectedAt: Date.now(),
    changeType: result.changeType,
    oldHash: track.lastHash,
    newHash: snapshot.hash,
    fieldChanges: result.fieldChanges,
    releaseTags: result.releaseTags,
    read: false,
  };

  await Store.addEvent(event);
  await Store.upsertTrack(track.itemId, {
    changeCount: (updated.changeCount ?? 0) + 1,
  });

  const title = `Item Tracker: ${itemRef.title ?? `#${track.itemId}`}`;
  const body = formatChangeBody(event);
  showDesktopNotification(title, body);
  showProgressNotification(title, body);

  return event;
}

function formatChangeBody(event: ItemChangeEvent): string {
  if (event.changeType === 'release' && event.releaseTags?.length) {
    return `New release(s): ${event.releaseTags.slice(0, 3).join(', ')}`;
  }
  if (event.fieldChanges?.length) {
    const top = event.fieldChanges.slice(0, 2);
    return top.map((c) => `${c.field}: ${c.from || '∅'} → ${c.to || '∅'}`).join('; ');
  }
  if (event.changeType === 'metadata') return 'Metadata changed';
  return 'Content changed';
}

// ── Public API ────────────────────────────────────────────────────────

export class ChangeTracker {
  static async trackItem(
    input: TrackItemInput,
  ): Promise<TrackedItem | null> {
    const itemRef = await getItemRef(input.itemId);
    if (!itemRef) return null;

    const frequency = input.frequency ?? 'daily';
    const mode: MonitoringMode = input.mode ?? 'active';
    const schedule = FREQ_TO_CRON[frequency];

    const track = await Store.upsertTrack(input.itemId, {
      schedule,
      frequency,
      monitoringMode: mode,
      lastSeenUrl: itemRef.url,
    });
    if (!track) return null;

    if (mode === 'active') {
      await registerCron(track);
    } else {
      await unregisterCron(input.itemId);
    }

    // Seed baseline.
    ChangeTracker.checkItem(input.itemId, { isInitial: true }).catch(
      () => {},
    );

    return track;
  }

  static async untrackItem(itemId: number): Promise<boolean> {
    await unregisterCron(itemId);
    try {
      return await Store.deleteTrack(itemId);
    } catch (e) {
      Zotero.debug("[Leadero] ChangeTracker: " + e);
      return false;
    }
  }

  static async toggleMode(
    itemId: number,
    mode: MonitoringMode,
  ): Promise<TrackedItem | null> {
    const updated = await Store.upsertTrack(itemId, { monitoringMode: mode });
    if (!updated) return null;
    if (mode === 'active') {
      await registerCron(updated);
    } else {
      await unregisterCron(itemId);
    }
    return updated;
  }

  static async checkItem(
    itemId: number,
    options: { isInitial?: boolean; manual?: boolean } = {},
  ): Promise<ItemChangeEvent | null> {
    const release = await checkSemaphore.acquire();
    try {
      const track = await Store.getTrack(itemId);
      if (!track) return null;
      return await runCheck(track, options);
    } catch (e) {
      Zotero.debug("[Leadero] ChangeTracker: " + e);
      return null;
    } finally {
      release();
    }
  }

  static async checkAllActive(): Promise<void> {
    let tracks: TrackedItem[];
    try {
      tracks = await Store.listActiveTracks();
    } catch (e) {
      Zotero.debug("[Leadero] ChangeTracker: " + e);
      return;
    }
    if (tracks.length === 0) return;
    await Promise.all(
      tracks.map((t) =>
        ChangeTracker.checkItem(t.itemId).catch(() => null),
      ),
    );
  }

  static async initialize(): Promise<void> {
    await Store.initialize();
  }
}

export default ChangeTracker;
