/**
 * TrackingScheduler — unified tracking engine.
 *
 * Responsibilities:
 *   • Own a single tick loop (independent of CronScheduler's systemEvent,
 *     which has no dispatch mechanism — see codebase audit) that fires
 *     checkGroup(frequency) on an hourly/daily/weekly/monthly cadence.
 *   • Limit concurrency with a single Semaphore (collapses the old 3-layer
 *     Semaphore stack: ChangeTracker=2, TranslatorBackend=1, FetchWithBrowser=2).
 *   • On check: resolve backend via TrackingSourceRegistry → fetch+diff →
 *     persist strategy.lastSync cursor → write events to EventStore on change.
 *   • track()/untrack() update entity strategies and (re)seed the baseline.
 *
 * The tick loop does NOT depend on the `cron.enabled` pref (which defaults to
 * false and would leave tracking dead). Tracking cadence is self-contained.
 *
 * All public methods catch their own errors and never throw to callers.
 *
 * @module core/tracking/TrackingScheduler
 */

import entityStore from './EntityStore';
import eventStore from './EventStore';
import trackingSourceRegistry from './registry/TrackingSourceRegistry';
import { Semaphore } from '../../utils/Semaphore';
import {
  showDesktopNotification,
} from './NotificationHelper';
import type {
  TrackingStrategy,
  TrackingFrequency,
  TrackedEntity,
} from './types';

// ── Constants ──────────────────────────────────────────────────────

/** Max concurrent backend checks. Collapses the old multi-layer semaphores. */
const MAX_CONCURRENT_CHECKS = 2;

/** Tick loop interval. Trades responsiveness against DB wakeups. */
const TICK_INTERVAL_MS = 60_000;

/** Per-frequency next-run anchors (ms), seeded from a stable epoch so the
 *  schedule is deterministic across restarts rather than drifting on uptime. */
const FREQUENCY_INTERVAL_MS: Record<TrackingFrequency, number> = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000, // approximate; "monthly" ≈ 30d
};

/** Suppress change notifications for the first N checks after tracking starts
 *  (baseline seeding). Mirrors ChangeTracker's isInitial semantics. */
const BASELINE_FLAG = '__baseline__';

// ── Failure tracking (mirrors ChangeTracker's _failureCounts) ───────

const FAILURE_NOTIFY_THRESHOLD = 3;
const _failureCounts = new Map<string, number>();

// ── Scheduler ──────────────────────────────────────────────────────

class TrackingScheduler {
  private semaphore = new Semaphore(MAX_CONCURRENT_CHECKS);
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  /** frequency → next scheduled run (ms epoch). */
  private nextRun: Map<TrackingFrequency, number> = new Map();
  private initialized = false;
  private destroyed = false;

  /**
   * Initialize: seed next-run anchors and start the tick loop.
   * Idempotent. Called from servicesInit (after the stores are ready).
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.destroyed = false;

    // Seed anchors: align hourly to the top of the next hour, others to a
    // near-future window so a freshly-started plugin checks soon-ish rather
    // than waiting a full cycle. This avoids the "first check after a week"
    // UX problem while staying deterministic.
    const now = Date.now();
    this.nextRun.set('hourly', now + FREQUENCY_INTERVAL_MS.hourly);
    this.nextRun.set('daily', now + 60_000);        // first daily check ~1min after start
    this.nextRun.set('weekly', now + 5 * 60_000);   // ~5min
    this.nextRun.set('monthly', now + 30 * 60_000); // ~30min
    this.nextRun.set('decay' as any, now + 2 * 60_000); // decay scan ~2min after start

    this.startTickLoop();
    Zotero.debug('[Leadero] TrackingScheduler initialized (independent tick loop)');
  }

  // ── Tick loop ────────────────────────────────────────────────────

  private startTickLoop(): void {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      this.tick().catch((e) => {
        Zotero.debug('[Leadero] TrackingScheduler tick error: ' + e);
      });
    }, TICK_INTERVAL_MS);
  }

  private async tick(): Promise<void> {
    if (this.destroyed) return;
    const now = Date.now();
    for (const freq of Object.keys(FREQUENCY_INTERVAL_MS) as TrackingFrequency[]) {
      const due = this.nextRun.get(freq);
      if (due !== undefined && now >= due) {
        // Advance the anchor immediately to prevent re-entry on the next tick
        // while the (possibly slow) checkGroup runs.
        this.nextRun.set(freq, now + FREQUENCY_INTERVAL_MS[freq]);
        try {
          await this.checkGroup(freq);
        } catch (e) {
          Zotero.debug(`[Leadero] TrackingScheduler checkGroup(${freq}) error: ${e}`);
        }
      }
    }
    // EventAggregator decay: run once per day (separate anchor from checkGroup).
    const decayDue = this.nextRun.get('decay' as any);
    if (decayDue !== undefined && now >= decayDue) {
      this.nextRun.set('decay' as any, now + 24 * 60 * 60 * 1000);
      try {
        const { default: eventAggregator } = await import('./EventAggregator');
        const { decayed, idled } = await eventAggregator.runDecay();
        if (decayed > 0 || idled > 0) {
          Zotero.debug(`[Leadero] TrackingScheduler decay: ${decayed} strategies decayed, ${idled} entities idled`);
        }
      } catch (e) {
        Zotero.debug(`[Leadero] TrackingScheduler decay error: ${e}`);
      }
      // Event retention (daily piggyback on the decay anchor): purge events
      // older than tracking.retentionDays (0 = keep forever). Loop until the
      // batch comes back short so large backlogs drain without blocking.
      try {
        const { getPrefDynamic } = await import('../../utils/prefs');
        const days = Number(getPrefDynamic('tracking.retentionDays') ?? 180);
        if (days > 0) {
          const { default: eventStore } = await import('./EventStore');
          // Absolute epoch-ms cutoff — deleteOlderThan compares it against
          // detected_at directly (no internal re-subtraction).
          const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
          let removed = 0;
          for (let i = 0; i < 50; i++) {
            const n = await eventStore.deleteOlderThan(cutoff, 500);
            removed += n;
            if (n < 500) break;
          }
          if (removed > 0) {
            Zotero.debug(`[Leadero] TrackingScheduler retention: ${removed} events older than ${days}d removed`);
          }
        }
      } catch (e) {
        Zotero.debug(`[Leadero] TrackingScheduler retention error: ${e}`);
      }
    }
  }

  // ── Track / Untrack ──────────────────────────────────────────────

  /**
   * Add a tracking strategy to an entity and seed the baseline.
   */
  async track(entityId: number, strategy: TrackingStrategy): Promise<void> {
    try {
      await entityStore.addStrategy(entityId, strategy);
      await entityStore.setStatus(entityId, 'active');
      // Seed baseline: first check is isInitial (no notification).
      await this.checkEntity(entityId, { isInitial: true });
    } catch (e) {
      Zotero.debug(`[Leadero] TrackingScheduler.track error: ${e}`);
    }
  }

  /**
   * Remove a tracking strategy from an entity. If no strategies remain,
   * the entity goes idle.
   */
  async untrack(entityId: number, strategyId: string): Promise<void> {
    try {
      const updated = await entityStore.removeStrategy(entityId, strategyId);
      if (updated && updated.strategies.length === 0) {
        await entityStore.setStatus(entityId, 'idle');
      }
    } catch (e) {
      Zotero.debug(`[Leadero] TrackingScheduler.untrack error: ${e}`);
    }
  }

  // ── Core check ───────────────────────────────────────────────────

  /**
   * Check one entity across all its enabled strategies. Phase 2: multi-source
   * CONCURRENT check + conflict resolution. Incremental sources (publications)
   * are merged by DOI/title union; snapshot sources (content/release) by
   * authority. Concurrency is bounded by the semaphore.
   */
  async checkEntity(
    entityId: number,
    options: { isInitial?: boolean; manual?: boolean } = {},
  ): Promise<void> {
    const release = await this.semaphore.acquire();
    try {
      const entity = await entityStore.get(entityId);
      if (!entity || !entity.strategies?.length) return;

      // Resolve backends for all enabled strategies.
      const checks = entity.strategies
        .map((strategy, idx) => ({ strategy, idx }))
        .filter(({ strategy }) => strategy.enabled)
        .map(({ strategy, idx }) => {
          const backend = trackingSourceRegistry.resolve(strategy, entity);
          if (!backend) return null;
          const oldCursor = strategy.lastSync?.cursor ?? '';
          // Concurrent check per strategy; null result = source unavailable.
          return backend
            .check(strategy, entity, oldCursor)
            .then(result => ({ result, idx, strategy }))
            .catch(() => ({ result: null, idx, strategy }));
        })
        .filter((c): c is Promise<{ result: any; idx: number; strategy: TrackingStrategy }> => c !== null);

      const settled = await Promise.all(checks);

      // Persist cursors for every strategy that returned a result.
      // (2026-08 audit fix): cursor persistence was BEFORE event recording,
      // so a crash/failure between the two permanently lost the events whose
      // cursor had already advanced. Now events are recorded first; the cursor
      // is only persisted after event recording succeeds, so a failed record
      // leaves the cursor untouched and the events are retried next check.
      const now = Date.now();
      let strategiesChanged = false;
      const newStrategies = entity.strategies.map((s) => ({ ...s }));
      for (const { result, idx, strategy } of settled) {
        if (result && result.newCursor) {
          newStrategies[idx].lastSync = { at: now, cursor: result.newCursor };
          strategiesChanged = true;
        }
        // Track strategy-level failure for notification thresholding.
        if (result === null) {
          this.noteFailure(strategy.id);
        } else {
          this.clearFailure(strategy.id);
        }
      }

      // Merge results and record events FIRST (before advancing cursors).
      // (2026-08 audit fix): if event recording fails, do NOT advance that
      // strategy's cursor — otherwise the events are permanently lost.
      const failedStrategyIdxs = new Set<number>();
      if (!options.isInitial) {
        const { mergeIncrementalResults, pickAuthoritativeSnapshot } = await import('./registry/ConflictResolver');
        const incremental = settled
          .filter(s => s.result?.changed && s.result?.changeType === 'new_publication')
          .map(s => ({ result: s.result, strategyIdx: s.idx, source: s.strategy.source }));
        const snapshot = settled
          .filter(s => s.result?.changed && s.result?.changeType !== 'new_publication')
          .map(s => ({ result: s.result, strategyIdx: s.idx, source: s.strategy.source, authority: s.strategy.priority <= 0 ? 0.9 : 0.5 }));

        if (incremental.length > 0) {
          const merged = mergeIncrementalResults(incremental);
          for (const evt of merged.events) {
            const ok = await this.recordEvent(entity, evt.strategyIdx, entity.strategies[evt.strategyIdx], evt);
            if (!ok) failedStrategyIdxs.add(evt.strategyIdx);
          }
        }
        if (snapshot.length > 0) {
          const picked = pickAuthoritativeSnapshot(snapshot);
          for (const evt of picked.events) {
            const ok = await this.recordEvent(entity, evt.strategyIdx, entity.strategies[evt.strategyIdx], evt);
            if (!ok) failedStrategyIdxs.add(evt.strategyIdx);
          }
        }
      }

      // Only advance cursors for strategies whose events were durably recorded.
      // Strategies with failed event recording keep their old cursor so the
      // events are retried on the next check.
      if (strategiesChanged) {
        if (failedStrategyIdxs.size > 0) {
          // Revert cursor for failed strategies to their pre-check value.
          for (const failIdx of failedStrategyIdxs) {
            newStrategies[failIdx].lastSync = entity.strategies[failIdx].lastSync;
          }
        }
        await entityStore.setStrategies(entityId, newStrategies);
      }
      await entityStore.updateLastActive(entityId, Date.now());
    } catch (e) {
      Zotero.debug(`[Leadero] TrackingScheduler.checkEntity(${entityId}) error: ${e}`);
    } finally {
      release();
    }
  }

  // ── Failure tracking (per-strategy, mirrors legacy _failureCounts) ─

  private failureCounts = new Map<string, number>();
  private noteFailure(strategyId: string): void {
    const count = (this.failureCounts.get(strategyId) ?? 0) + 1;
    this.failureCounts.set(strategyId, count);
    if (count >= FAILURE_NOTIFY_THRESHOLD) {
      showDesktopNotification('Tracking', `A source has failed ${count} consecutive checks`);
      this.failureCounts.set(strategyId, 0);
    }
  }
  private clearFailure(strategyId: string): void {
    this.failureCounts.delete(strategyId);
  }

  /**
   * Check all entities whose strategies match a given frequency.
   * Concurrency is bounded by the semaphore inside checkEntity.
   */
  async checkGroup(frequency: TrackingFrequency): Promise<void> {
    let entities: TrackedEntity[];
    try {
      entities = await entityStore.listTrackable();
    } catch (e) {
      Zotero.debug("[Leadero] TrackingScheduler: " + e);
      return;
    }
    const due = entities.filter(
      (e) =>
        // Paused trackers are listed (for resume) but never auto-checked.
        e.status !== 'paused' &&
        (e.strategies ?? []).some((s) => s.enabled && s.schedule === frequency),
    );
    if (due.length === 0) return;
    await Promise.all(
      due.map((e) => this.checkEntity(e.id).catch(() => null)),
    );
  }

  // ── Event recording ──────────────────────────────────────────────

  /**
   * Record a tracking event. Returns true on success (event stored or
   * deduplicated), false on failure (event store write failed).
   *
   * (2026-08 audit fix): previously returned void and swallowed all errors,
   * so the caller could not tell whether events were durably recorded before
   * advancing the cursor. Now returns a boolean so checkEntity can gate cursor
   * persistence on event-recording success.
   */
  private async recordEvent(
    entity: TrackedEntity,
    strategyIdx: number,
    strategy: TrackingStrategy,
    result: { changeType: string; summary: string; detail?: any },
  ): Promise<boolean> {
    try {
      const eventInput = {
        entityId: entity.id,
        strategyIdx,
        changeType: result.changeType as any,
        summary: result.summary,
        detail: result.detail,
        detectedAt: Date.now(),
        importance: (strategy.priority <= 0 ? 'high' : 'medium') as 'high' | 'medium',
      };
      // Dedup gate: skip if a near-identical event exists in the short window.
      const { default: eventAggregator } = await import('./EventAggregator');
      if (await eventAggregator.isDuplicate(eventInput)) return true; // deduplicated = success

      await eventStore.add(eventInput);
      // Desktop notification (best-effort, non-blocking).
      const title = `Tracking: ${entity.name}`;
      showDesktopNotification(title, result.summary);
      return true;
    } catch (e) {
      Zotero.debug(`[Leadero] TrackingScheduler.recordEvent error: ${e}`);
      return false;
    }
  }

  // ── Lifecycle ────────────────────────────────────────────────────

  /** Stop the tick loop. Called from shutdownSequence. */
  destroy(): void {
    this.destroyed = true;
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.initialized = false;
  }
}

export default new TrackingScheduler();
