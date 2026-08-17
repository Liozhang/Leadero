/**
 * EventStore — Unified tracking event stream over leadero_tracking_events.
 *
 * Pure data-access layer. The `digested` column is the research-backflow
 * anchor: injectIncrementalEvidence (T7) reads undigested events and marks them
 * consumed so they are not re-injected on the next Deep Research run.
 *
 * `id` is a client-generated string ('evt_<ts>_<rand>'), not autoincrement,
 * because events are produced by backends that benefit from stable ids for
 * dedup/dedup (phase 3 EventAggregator).
 *
 * Uses the shared queryPlain helper. Multi-table joins (events → entities →
 * theme_entities) are avoided because queryPlain parses only single-table
 * SELECTs; the theme-scoped undigested query therefore takes entityIds from the
 * caller (EntityStore.listByTheme) rather than joining here.
 *
 * @module core/tracking/EventStore
 */

import { queryPlain } from '../data/queryPlain';
import type {
  ChangeType,
  FieldChange,
  Importance,
  TrackingEvent,
} from './types';

/** Generate a unique event id. */
export function generateEventId(): string {
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Input shape for add(): all required event fields except id/read/digested. */
export interface AddEventInput {
  entityId: number;
  strategyIdx: number;
  changeType: ChangeType;
  summary: string;
  detail?: TrackingEvent['detail'];
  detectedAt: number;
  importance?: Importance;
}

class EventStore {
  private initialized = false;

  async initialize(): Promise<void> {
    // Tables are created by TrackingSchema; no-op guard for servicesInit parity.
    if (this.initialized) return;
    this.initialized = true;
  }

  // ── Row mapping ──────────────────────────────────────────────────

  private toEvent(row: any): TrackingEvent {
    if (!row) throw new Error('EventStore.toEvent: null row');
    let detail: TrackingEvent['detail'];
    if (row.detail) {
      try {
        detail = JSON.parse(row.detail);
      } catch { /* corrupt — leave undefined */ }
    }
    return {
      id: row.id,
      entityId: row.entity_id,
      strategyIdx: row.strategy_idx,
      changeType: row.change_type as ChangeType,
      summary: row.summary,
      detail,
      detectedAt: row.detected_at,
      importance: (row.importance ?? 'medium') as Importance,
      read: row.read === 1,
      digested: row.digested === 1,
    };
  }

  // ── Create ───────────────────────────────────────────────────────

  async add(input: AddEventInput): Promise<string> {
    const id = generateEventId();
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_tracking_events
       (id, entity_id, strategy_idx, change_type, summary, detail,
        detected_at, importance, read, digested)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      [
        id,
        input.entityId,
        input.strategyIdx,
        input.changeType,
        input.summary,
        input.detail ? JSON.stringify(input.detail) : null,
        input.detectedAt,
        input.importance ?? 'medium',
      ],
    );
    return id;
  }

  /** Bulk-add events in a single transaction. Returns the ids in order. */
  async addMany(inputs: AddEventInput[]): Promise<string[]> {
    if (inputs.length === 0) return [];
    const ids = inputs.map(() => generateEventId());
    await Zotero.DB.executeTransaction(async () => {
      for (let i = 0; i < inputs.length; i++) {
        const input = inputs[i];
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_tracking_events
           (id, entity_id, strategy_idx, change_type, summary, detail,
            detected_at, importance, read, digested)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
          [
            ids[i],
            input.entityId,
            input.strategyIdx,
            input.changeType,
            input.summary,
            input.detail ? JSON.stringify(input.detail) : null,
            input.detectedAt,
            input.importance ?? 'medium',
          ],
        );
      }
    });
    return ids;
  }

  // ── Read ─────────────────────────────────────────────────────────

  async get(id: string): Promise<TrackingEvent | null> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_tracking_events WHERE id = ?`,
      [id],
    );
    return rows[0] ? this.toEvent(rows[0]) : null;
  }

  /** Events for one entity, newest first. */
  async listByEntity(
    entityId: number,
    opts?: { unreadOnly?: boolean; limit?: number; offset?: number },
  ): Promise<TrackingEvent[]> {
    const limit = opts?.limit ?? 100;
    const offset = opts?.offset ?? 0;
    if (opts?.unreadOnly) {
      const rows = await queryPlain(
        `SELECT * FROM leadero_tracking_events WHERE entity_id = ? AND read = 0 ORDER BY detected_at DESC`,
        [entityId],
      );
      return rows.slice(offset, offset + limit).map(r => this.toEvent(r));
    }
    const rows = await queryPlain(
      `SELECT * FROM leadero_tracking_events WHERE entity_id = ? ORDER BY detected_at DESC`,
      [entityId],
    );
    return rows.slice(offset, offset + limit).map(r => this.toEvent(r));
  }

  /** All unread events across all entities, for the global notifications badge. */
  async listUnread(limit?: number): Promise<TrackingEvent[]> {
    const cap = limit ?? 200;
    const rows = await queryPlain(
      `SELECT * FROM leadero_tracking_events WHERE read = 0 ORDER BY detected_at DESC`,
    );
    return rows.slice(0, cap).map(r => this.toEvent(r));
  }

  /**
   * Undigested events for research backflow (T7). Callers may scope to a set of
   * entity ids (e.g. those belonging to a theme) and/or a `since` timestamp.
   * Returns events NOT yet consumed by a research run, oldest first so the
   * research sees the full chronology.
   *
   * Note: entityIds filtering is done in JS because queryPlain can't parse
   * `IN (?,?,?)` reliably when combined with other clauses in all cases — the
   * ids are passed explicitly to keep the SQL a simple parametrized form.
   */
  async listUndigested(opts?: {
    entityIds?: number[];
    since?: number;
    limit?: number;
  }): Promise<TrackingEvent[]> {
    const cap = opts?.limit ?? 50;
    if (opts?.entityIds && opts.entityIds.length > 0) {
      const placeholders = opts.entityIds.map(() => '?').join(',');
      const params: any[] = [...opts.entityIds];
      let sql = `SELECT * FROM leadero_tracking_events WHERE digested = 0 AND entity_id IN (${placeholders})`;
      if (opts.since) {
        sql += ` AND detected_at > ?`;
        params.push(opts.since);
      }
      sql += ` ORDER BY detected_at ASC`;
      const rows = await queryPlain(sql, params);
      return rows.slice(0, cap).map(r => this.toEvent(r));
    }
    const params: any[] = [];
    let sql = `SELECT * FROM leadero_tracking_events WHERE digested = 0`;
    if (opts?.since) {
      sql += ` AND detected_at > ?`;
      params.push(opts.since);
    }
    sql += ` ORDER BY detected_at ASC`;
    const rows = await queryPlain(sql, params);
    return rows.slice(0, cap).map(r => this.toEvent(r));
  }

  /** Count of unread events (for badge / notifications). */
  async unreadCount(): Promise<number> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) AS cnt FROM leadero_tracking_events WHERE read = 0`,
    );
    return (((rows as unknown[] ?? [])[0] as any)?.cnt) ?? 0;
  }

  // ── Mutation ─────────────────────────────────────────────────────

  async markRead(id: string): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_tracking_events SET read = 1 WHERE id = ?`,
      [id],
    );
  }

  async markAllRead(entityId?: number): Promise<void> {
    if (entityId) {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_tracking_events SET read = 1 WHERE entity_id = ?`,
        [entityId],
      );
    } else {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_tracking_events SET read = 1 WHERE read = 0`,
      );
    }
  }

  /**
   * Mark events as digested by research backflow (T7). Called after
   * injectIncrementalEvidence writes them into EvidenceStore so they are never
   * re-injected.
   */
  async markDigested(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    await Zotero.DB.queryAsync(
      `UPDATE leadero_tracking_events SET digested = 1 WHERE id IN (${placeholders})`,
      ids,
    );
  }

  /**
   * Delete events whose detected_at is older than an absolute cutoff
   * (epoch ms). `cutoff` is NOT a duration — the caller computes
   * `Date.now() - retentionMs` and passes the resulting timestamp directly
   * (see TrackingScheduler's daily retention loop, the only caller).
   * Returns the number of rows actually deleted.
   *
   * Deletes at most `limit` rows per call (keep ≤ 999: SQLite's default
   * host-parameter bound) so callers can loop until a short batch without
   * an unbounded transaction.
   *
   * (2026-08 fix, two bugs): the cutoff was previously treated as a
   * duration and subtracted from Date.now() again, so the scheduler's
   * already-absolute timestamp produced a cutoff near 1970 and nothing was
   * ever deleted; and `DELETE ... LIMIT ?` requires
   * SQLITE_ENABLE_UPDATE_DELETE_LIMIT, which mozStorage's SQLite build does
   * not enable — the statement failed outright and the scheduler logged it
   * as a debug line. Now a SELECT ids + DELETE ... IN () pair (the repo's
   * standard bulk-delete shape), which is plain SQL everywhere.
   */
  async deleteOlderThan(cutoff: number, limit = 500): Promise<number> {
    const rows = await queryPlain(
      `SELECT id FROM leadero_tracking_events WHERE detected_at < ? LIMIT ?`,
      [cutoff, limit],
    );
    if (rows.length === 0) return 0;
    const ids = rows.map(r => r.id as string);
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_tracking_events WHERE id IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    // The ids were just selected under the same cutoff and are deleted by
    // primary key, so this is the real count (queryAsync's return shape for
    // DELETE is not relied upon).
    return ids.length;
  }
}

export default new EventStore();
