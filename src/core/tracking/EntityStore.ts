/**
 * EntityStore — CRUD for unified tracked entities.
 *
 * Pure data-access layer over leadero_entities. SQL is isolated via the shared
 * queryPlain helper (NOT a private copy) so the layer is injectable for unit
 * tests that have no real Zotero.DB. Business logic (multi-source fallback,
 * ID resolution) lives in TrackingScheduler / resolvers, not here.
 *
 * `strategies` is a JSON column holding TrackingStrategy[]. Reading parses to
 * an array; writing serializes back. An empty array means the entity exists but
 * has nothing to track yet (e.g. a discovered concept with no external ID).
 *
 * @module core/tracking/EntityStore
 */

import { queryPlain } from '../data/queryPlain';
import type {
  EntityKind,
  EntityStatus,
  TrackedEntity,
  TrackingStrategy,
} from './types';

const TABLE = 'leadero_entities';
const SCHEMA_VERSION = 1;

class EntityStore {
  private initialized = false;

  async initialize(): Promise<void> {
    // Schema is created by TrackingSchema; this is a no-op guard so the store
    // can be listed in servicesInit alongside its schema (mirrors JCRStore etc.).
    if (this.initialized) return;
    this.initialized = true;
  }

  // ── Row mapping ──────────────────────────────────────────────────

  /** Map a raw DB row (plain object from queryPlain) to TrackedEntity. */
  private toEntity(row: any): TrackedEntity {
    if (!row) throw new Error('EntityStore.toEntity: null row');
    let strategies: TrackingStrategy[] = [];
    if (row.strategies) {
      try {
        const parsed = JSON.parse(row.strategies);
        if (Array.isArray(parsed)) strategies = parsed;
      } catch (e) {
        Zotero.debug("[Leadero] EntityStore: " + e);
        // Corrupt JSON — treat as empty; caller may re-set strategies.
      }
    }
    let aliases: string[] | undefined;
    if (row.aliases) {
      try {
        const parsed = JSON.parse(row.aliases);
        if (Array.isArray(parsed)) aliases = parsed;
      } catch (e) {         Zotero.debug("[Leadero] EntityStore: " + e);  /* ignore */ }
    }
    let metadata: Record<string, any> | undefined;
    if (row.metadata) {
      try {
        metadata = JSON.parse(row.metadata);
      } catch (e) {         Zotero.debug("[Leadero] EntityStore: " + e);  /* ignore */ }
    }
    return {
      id: row.id,
      kind: row.kind as EntityKind,
      name: row.name,
      aliases,
      description: row.description ?? '',
      metadata,
      strategies,
      status: (row.status ?? 'idle') as EntityStatus,
      lastActiveAt: row.last_active_at ?? undefined,
      source: row.source ?? 'ai',
    };
  }

  // ── Create ───────────────────────────────────────────────────────

  async create(input: {
    kind: EntityKind;
    name: string;
    aliases?: string[];
    description?: string;
    metadata?: Record<string, any>;
    strategies?: TrackingStrategy[];
    source?: string;
  }): Promise<TrackedEntity> {
    const now = Date.now();
    const aliases = JSON.stringify(input.aliases ?? []);
    const metadata = JSON.stringify(input.metadata ?? {});
    const strategies = JSON.stringify(input.strategies ?? []);
    const source = input.source ?? 'ai';

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_entities
       (kind, name, aliases, description, metadata, strategies, status, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'idle', ?, ?, ?)`,
      [
        input.kind,
        input.name,
        aliases,
        input.description ?? '',
        metadata,
        strategies,
        source,
        now,
        now,
      ],
    );

    // Re-fetch by unique (kind, name) to get the autoincrement id.
    const rows = await queryPlain(
      `SELECT * FROM leadero_entities WHERE kind = ? AND name = ? ORDER BY id DESC`,
      [input.kind, input.name],
    );
    return this.toEntity(rows[0]);
  }

  // ── Read ─────────────────────────────────────────────────────────

  async get(id: number): Promise<TrackedEntity | null> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_entities WHERE id = ?`,
      [id],
    );
    return rows[0] ? this.toEntity(rows[0]) : null;
  }

  async getByName(kind: EntityKind, name: string): Promise<TrackedEntity | null> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_entities WHERE kind = ? AND name = ? ORDER BY id DESC`,
      [kind, name],
    );
    return rows[0] ? this.toEntity(rows[0]) : null;
  }

  /**
   * Get-or-create by (kind, name). If an existing entity is found, it is
   * returned as-is (higher layers merge strategies). Used by discovery flow
   * and Item-tracking flow where the same subject may be added twice.
   */
  async upsert(input: {
    kind: EntityKind;
    name: string;
    metadata?: Record<string, any>;
    source?: string;
  }): Promise<TrackedEntity> {
    const existing = await this.getByName(input.kind, input.name);
    if (existing) return existing;
    return this.create(input);
  }

  // ── Update ───────────────────────────────────────────────────────

  async setStrategies(id: number, strategies: TrackingStrategy[]): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      `UPDATE leadero_entities SET strategies = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(strategies), now, id],
    );
  }

  /** Rename an entity. CustomTracker edit 用（name otherwise write-once at create). */
  async updateName(id: number, name: string): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      `UPDATE leadero_entities SET name = ?, updated_at = ? WHERE id = ?`,
      [name, now, id],
    );
  }

  /** Append a strategy, deduplicating by (source, identifier) — keeps higher priority. */
  async addStrategy(id: number, strategy: TrackingStrategy): Promise<TrackedEntity | null> {
    const entity = await this.get(id);
    if (!entity) return null;
    const existing = entity.strategies ?? [];
    // Dedup: replace any same (source, identifier), else append.
    const without = existing.filter(
      s => !(s.source === strategy.source && s.identifier === strategy.identifier),
    );
    without.push(strategy);
    // Sort by priority (lower first); stable for ties.
    without.sort((a, b) => a.priority - b.priority);
    await this.setStrategies(id, without);
    entity.strategies = without;
    return entity;
  }

  /** Remove a strategy by its id. Returns updated entity or null if not found. */
  async removeStrategy(id: number, strategyId: string): Promise<TrackedEntity | null> {
    const entity = await this.get(id);
    if (!entity) return null;
    const filtered = (entity.strategies ?? []).filter(s => s.id !== strategyId);
    await this.setStrategies(id, filtered);
    entity.strategies = filtered;
    return entity;
  }

  async setStatus(id: number, status: EntityStatus): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      `UPDATE leadero_entities SET status = ?, updated_at = ? WHERE id = ?`,
      [status, now, id],
    );
  }

  async updateLastActive(id: number, ts: number): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_entities SET last_active_at = ?, updated_at = ? WHERE id = ?`,
      [ts, Date.now(), id],
    );
  }

  /** Merge new fields into the entity's metadata JSON (shallow merge). */
  async mergeMetadata(id: number, patch: Record<string, any>): Promise<void> {
    const entity = await this.get(id);
    if (!entity) return;
    const merged = { ...(entity.metadata ?? {}), ...patch };
    await Zotero.DB.queryAsync(
      `UPDATE leadero_entities SET metadata = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(merged), Date.now(), id],
    );
  }

  // ── List ─────────────────────────────────────────────────────────

  async listByStatus(status: EntityStatus): Promise<TrackedEntity[]> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_entities WHERE status = ? ORDER BY updated_at DESC`,
      [status],
    );
    return rows.map(r => this.toEntity(r));
  }

  /** Entities that have at least one enabled strategy (candidates for checking). */
  async listTrackable(): Promise<TrackedEntity[]> {
    // JSON column can't be queried structurally in SQLite without functions;
    // fetch active+idle+paused and filter in JS (tracking population is small).
    // 'paused' is included so the UI can list (and resume) paused trackers —
    // excluding them made pause a one-way trap.
    const rows = await queryPlain(
      `SELECT * FROM leadero_entities WHERE status IN ('active', 'idle', 'paused') ORDER BY updated_at DESC`,
    );
    return rows
      .map(r => this.toEntity(r))
      .filter(e => (e.strategies ?? []).some(s => s.enabled));
  }

  /**
   * Entities associated with a theme. Joins via leadero_theme_entities.
   * Note: queryPlain parses only single-table SELECTs, so we run two simple
   * queries (ids, then entities) rather than a JOIN.
   */
  async listByTheme(themeId: string): Promise<TrackedEntity[]> {
    const idRows = await queryPlain(
      `SELECT entity_id FROM leadero_theme_entities WHERE theme_id = ?`,
      [themeId],
    );
    if (idRows.length === 0) return [];
    const ids = idRows.map(r => r.entity_id);
    const placeholders = ids.map(() => '?').join(',');
    const rows = await queryPlain(
      `SELECT * FROM leadero_entities WHERE id IN (${placeholders})`,
      ids,
    );
    return rows.map(r => this.toEntity(r));
  }

  // ── Delete ───────────────────────────────────────────────────────

  async delete(id: number): Promise<void> {
    // CASCADE handles tracking_events + theme_entities links.
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_entities WHERE id = ?`,
      [id],
    );
  }
}

export default new EntityStore();
