/**
 * EventAggregator — quality layer: dedup, rollup, decay.
 *
 * Without this layer, multi-source tracking + frequent checks flood the user
 * with redundant events. Three mechanisms:
 *
 * 1. dedup (write-time): before EventStore.add, check if a near-identical event
 *    already exists in a short window (same entity + changeType + normalized
 *    summary). Prevents the same paper/page-change from being recorded twice
 *    when two sources report it within minutes.
 *
 * 2. rollup (read-time): collapse a burst of events for one entity into a single
 *    summary notification ("X: 3 new publications") instead of 3 separate toasts.
 *
 * 3. decay (periodic task): strategies that haven't reported a change in N checks
 *    get their frequency lowered (daily→weekly) to save resources. Entities with
 *    no enabled strategies go idle.
 *
 * @module core/tracking/EventAggregator
 */

import entityStore from './EntityStore';
import eventStore from './EventStore';
import type { TrackingEvent, TrackingFrequency } from './types';
import type { AddEventInput } from './EventStore';

/** Dedup window: events within this many ms are candidates for suppression. */
const DEDUP_WINDOW_MS = 60 * 60 * 1000; // 1 hour

/** Consecutive no-change checks before decaying a strategy's frequency. */
const DECAY_THRESHOLD = 14; // ~2 weeks of daily checks with no change

const FREQUENCY_DECAY: Record<TrackingFrequency, TrackingFrequency | null> = {
  hourly: 'daily',
  daily: 'weekly',
  weekly: 'monthly',
  monthly: null, // already lowest; no further decay
};

class EventAggregator {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  // ── 1. Dedup (write-time gate) ───────────────────────────────────

  /**
   * Check whether an event should be suppressed as a near-duplicate of a recent
   * one. Returns true if a duplicate exists (caller should skip the add).
   *
   * Key: entityId + changeType + normalized summary. Only checks the dedup
   * window so genuinely-new events (same topic, different paper) still pass.
   */
  async isDuplicate(input: AddEventInput): Promise<boolean> {
    try {
      const recent = await eventStore.listByEntity(input.entityId, { limit: 20 });
      const cutoff = Date.now() - DEDUP_WINDOW_MS;
      const normalized = normalizeSummary(input.summary);
      return recent.some(
        e => e.detectedAt > cutoff &&
          e.changeType === input.changeType &&
          normalizeSummary(e.summary) === normalized,
      );
    } catch (e) {
      Zotero.debug("[Leadero] EventAggregator: " + e);
      return false; // on error, allow the event through
    }
  }

  // ── 2. Rollup (read-time grouping) ───────────────────────────────

  /**
   * Group unread events by entity and produce one summary per group. Used by
   * the notification layer to avoid N toasts for N events.
   */
  async rollupUnread(): Promise<Array<{ entityId: number; entityName?: string; count: number; preview: string; latestAt: number }>> {
    try {
      const unread = await eventStore.listUnread(100);
      const groups = new Map<number, TrackingEvent[]>();
      for (const evt of unread) {
        const arr = groups.get(evt.entityId) ?? [];
        arr.push(evt);
        groups.set(evt.entityId, arr);
      }
      const rollups: Array<{ entityId: number; entityName?: string; count: number; preview: string; latestAt: number }> = [];
      for (const [entityId, events] of groups) {
        events.sort((a, b) => b.detectedAt - a.detectedAt);
        rollups.push({
          entityId,
          count: events.length,
          preview: events[0].summary,
          latestAt: events[0].detectedAt,
        });
      }
      rollups.sort((a, b) => b.latestAt - a.latestAt);
      return rollups;
    } catch (e) {
      Zotero.debug("[Leadero] EventAggregator: " + e);
      return [];
    }
  }

  // ── 3. Decay (periodic strategy down-tiering) ────────────────────

  /**
   * Scan all trackable entities; for strategies that haven't advanced their
   * cursor recently (stale), lower their frequency. Idle entities (no enabled
   * strategies) go to 'idle' status.
   *
   * Should be called by a periodic task (e.g. daily). Never throws.
   */
  async runDecay(): Promise<{ decayed: number; idled: number }> {
    let decayed = 0;
    let idled = 0;
    try {
      const entities = await entityStore.listTrackable();
      const now = Date.now();
      const staleCutoff = now - DECAY_THRESHOLD * 24 * 60 * 60 * 1000;

      for (const entity of entities) {
        let anyEnabled = false;
        let changed = false;
        const newStrategies = entity.strategies.map((s) => {
          if (!s.enabled) return s;
          anyEnabled = true;
          const lastSyncAt = s.lastSync?.at ?? 0;
          // Stale = no cursor advance in DECAY_THRESHOLD days.
          if (lastSyncAt > 0 && lastSyncAt < staleCutoff) {
            const next = FREQUENCY_DECAY[s.schedule];
            if (next) {
              changed = true;
              decayed++;
              return { ...s, schedule: next };
            }
          }
          return s;
        });

        if (changed) {
          await entityStore.setStrategies(entity.id, newStrategies);
        }
        // If no enabled strategies remain, mark idle.
        if (!anyEnabled) {
          await entityStore.setStatus(entity.id, 'idle');
          idled++;
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] EventAggregator.runDecay error: ${e}`);
    }
    return { decayed, idled };
  }
}

/** Normalize a summary for dedup: lowercase, strip punctuation, collapse spaces. */
function normalizeSummary(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
}

export default new EventAggregator();
