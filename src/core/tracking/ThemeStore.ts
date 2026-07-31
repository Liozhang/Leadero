/**
 * ThemeStore — View-only entity grouping over leadero_themes + theme_entities.
 *
 * Themes do NOT own tracking strategies (entities are global; strategies live on
 * the entity). A theme only decides which entities' activities appear in a given
 * view, and which entities are "key" (priority anchors for research backflow).
 *
 * Detaching a theme-entity link does NOT delete the entity or stop tracking —
 * it only removes the view association.
 *
 * `last_research_at` is the research-backflow time cursor: injectIncrementalEvidence
 * (T7) reads events newer than this, then bumps it forward.
 *
 * Uses the shared queryPlain helper.
 *
 * @module core/tracking/ThemeStore
 */

import { queryPlain } from '../data/queryPlain';

export interface Theme {
  id: string;
  name: string;
  seedKeywords?: string[];
  seedPaperIds?: number[];
  scope?: string;
  collectionId?: number;
  lastResearchAt?: number;
  config?: Record<string, any>;
}

export interface ThemeEntityLink {
  themeId: string;
  entityId: number;
  isKey: boolean;
  addedAt: number;
}

class ThemeStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
  }

  // ── Row mapping ──────────────────────────────────────────────────

  private toTheme(row: any): Theme {
    if (!row) throw new Error('ThemeStore.toTheme: null row');
    let seedKeywords: string[] | undefined;
    if (row.seed_keywords) {
      try {
        const parsed = JSON.parse(row.seed_keywords);
        if (Array.isArray(parsed)) seedKeywords = parsed;
      } catch { /* ignore */ }
    }
    let seedPaperIds: number[] | undefined;
    if (row.seed_paper_ids) {
      try {
        const parsed = JSON.parse(row.seed_paper_ids);
        if (Array.isArray(parsed)) seedPaperIds = parsed;
      } catch { /* ignore */ }
    }
    let config: Record<string, any> | undefined;
    if (row.config) {
      try { config = JSON.parse(row.config); } catch { /* ignore */ }
    }
    return {
      id: row.id,
      name: row.name,
      seedKeywords,
      seedPaperIds,
      scope: row.scope ?? undefined,
      collectionId: row.collection_id ?? undefined,
      lastResearchAt: row.last_research_at ?? undefined,
      config,
    };
  }

  private toLink(row: any): ThemeEntityLink {
    return {
      themeId: row.theme_id,
      entityId: row.entity_id,
      isKey: row.is_key === 1,
      addedAt: row.added_at,
    };
  }

  // ── Theme CRUD ───────────────────────────────────────────────────

  async create(input: {
    id: string;
    name: string;
    seedKeywords?: string[];
    seedPaperIds?: number[];
    scope?: string;
    collectionId?: number;
    config?: Record<string, any>;
  }): Promise<Theme> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_themes
       (id, name, seed_keywords, seed_paper_ids, scope, collection_id, config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.name,
        JSON.stringify(input.seedKeywords ?? []),
        JSON.stringify(input.seedPaperIds ?? []),
        input.scope ?? null,
        input.collectionId ?? null,
        input.config ? JSON.stringify(input.config) : null,
        now,
        now,
      ],
    );
    return (await this.get(input.id))!;
  }

  async get(id: string): Promise<Theme | null> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_themes WHERE id = ?`,
      [id],
    );
    return rows[0] ? this.toTheme(rows[0]) : null;
  }

  async list(): Promise<Theme[]> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_themes ORDER BY updated_at DESC`,
    );
    return rows.map(r => this.toTheme(r));
  }

  async update(id: string, patch: Partial<Pick<Theme, 'name' | 'scope' | 'collectionId' | 'seedKeywords' | 'seedPaperIds' | 'config'>>): Promise<void> {
    const fields: string[] = [];
    const values: any[] = [];
    if (patch.name !== undefined) { fields.push('name = ?'); values.push(patch.name); }
    if (patch.scope !== undefined) { fields.push('scope = ?'); values.push(patch.scope); }
    if (patch.collectionId !== undefined) { fields.push('collection_id = ?'); values.push(patch.collectionId); }
    if (patch.seedKeywords !== undefined) { fields.push('seed_keywords = ?'); values.push(JSON.stringify(patch.seedKeywords)); }
    if (patch.seedPaperIds !== undefined) { fields.push('seed_paper_ids = ?'); values.push(JSON.stringify(patch.seedPaperIds)); }
    if (patch.config !== undefined) { fields.push('config = ?'); values.push(patch.config ? JSON.stringify(patch.config) : null); }
    if (fields.length === 0) return;
    fields.push('updated_at = ?');
    values.push(Date.now(), id);
    await Zotero.DB.queryAsync(
      `UPDATE leadero_themes SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async delete(id: string): Promise<void> {
    // CASCADE handles theme_entities links.
    await Zotero.DB.queryAsync(`DELETE FROM leadero_themes WHERE id = ?`, [id]);
  }

  // ── Backflow cursor ──────────────────────────────────────────────

  /** Set the research-backflow cursor. Called at the end of a Deep Research run (T7). */
  async setLastResearchAt(id: string, ts: number): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_themes SET last_research_at = ?, updated_at = ? WHERE id = ?`,
      [ts, Date.now(), id],
    );
  }

  // ── Theme ↔ Entity association ───────────────────────────────────

  /** Attach an entity to a theme. idempotent (re-attach updates is_key). */
  async attachEntity(themeId: string, entityId: number, isKey = false): Promise<void> {
    // INSERT OR REPLACE to handle re-attach; added_at preserved only on first.
    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_theme_entities (theme_id, entity_id, is_key, added_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(theme_id, entity_id) DO UPDATE SET is_key = excluded.is_key`,
      [themeId, entityId, isKey ? 1 : 0, Date.now()],
    );
  }

  async detachEntity(themeId: string, entityId: number): Promise<void> {
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_theme_entities WHERE theme_id = ? AND entity_id = ?`,
      [themeId, entityId],
    );
  }

  /** Entity ids associated with a theme. */
  async listEntityIds(themeId: string): Promise<number[]> {
    const rows = await queryPlain(
      `SELECT entity_id FROM leadero_theme_entities WHERE theme_id = ?`,
      [themeId],
    );
    return rows.map(r => r.entity_id);
  }

  /** Key (anchor) entity ids for a theme — research backflow priorities. */
  async listKeyEntityIds(themeId: string): Promise<number[]> {
    const rows = await queryPlain(
      `SELECT entity_id FROM leadero_theme_entities WHERE theme_id = ? AND is_key = 1`,
      [themeId],
    );
    return rows.map(r => r.entity_id);
  }

  /** Full link records for a theme. */
  async listLinks(themeId: string): Promise<ThemeEntityLink[]> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_theme_entities WHERE theme_id = ? ORDER BY added_at ASC`,
      [themeId],
    );
    return rows.map(r => this.toLink(r));
  }
}

export default new ThemeStore();
