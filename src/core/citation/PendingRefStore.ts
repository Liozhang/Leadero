/**
 * PendingRefStore — Persistent storage for unmatched references.
 *
 * When CitationResolver extracts references that don't match any local
 * library item, they are stored here. Later, when a new item is added
 * to the library (e.g., via BibTeX import), PendingRefMatcher checks
 * whether its DOI matches any pending references and automatically
 * creates dc:relation (Zotero native Related) links.
 *
 * Performance design:
 * - item-add callback: DOI exact match only (B-tree indexed, O(log n))
 * - Title fuzzy match: deferred to manual resolve (O(n) scan)
 * - Matched entries deleted immediately
 *
 * @module core/citation/PendingRefStore
 */

import { SQLITE_MAX_VARIABLES } from "../../utils/constants";

// ── Types ──────────────────────────────────────────────────────

export interface PendingRefRow {
  id: number;
  source_item_id: number;
  doi: string | null;
  title: string | null;
  year: string | null;
  authors: string | null;
  raw_text: string;
  source: "pdf" | "s2";
  created_at: number;
}

// ── Store ───────────────────────────────────────────────────────

const SCHEMA_VERSION = 2;
const PREF_KEY = "leadero.pendingRefsSchemaVersion";

class PendingRefStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const _currentVersion =
      (Zotero.Prefs.get(PREF_KEY, true) as number) ?? 0;

    try {
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_pending_refs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_item_id INTEGER NOT NULL,
            doi TEXT,
            title TEXT,
            year TEXT,
            authors TEXT,
            raw_text TEXT NOT NULL,
            source TEXT NOT NULL DEFAULT 'pdf',
            created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            UNIQUE(source_item_id, raw_text)
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_pending_refs_doi
          ON leadero_pending_refs(doi)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_pending_refs_source
          ON leadero_pending_refs(source_item_id)
        `);

        // Parse-attempt log (schema v2): records every item whose PDF was
        // successfully citation-parsed, including zero-reference outcomes —
        // those write neither relations nor pending rows, so without this
        // marker the backfill would re-parse them every session.
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_citation_attempts (
            source_item_id INTEGER PRIMARY KEY,
            attempted_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
            ref_count INTEGER NOT NULL DEFAULT 0
          )
        `);
      });

      Zotero.Prefs.set(PREF_KEY, SCHEMA_VERSION, true);
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] PendingRefStore initialize error: " + e);
    }
  }

  /**
   * Insert a single pending reference. Skips if duplicate
   * (same source_item_id + same raw_text hash).
   */
  async insert(
    sourceItemId: number,
    ref: { doi?: string; title?: string; year?: string; authors?: string; text: string },
    source: "pdf" | "s2" = "pdf",
  ): Promise<void> {
    if (!this.initialized) return;
    try {
      await Zotero.DB.queryAsync(
        `INSERT OR IGNORE INTO leadero_pending_refs
          (source_item_id, doi, title, year, authors, raw_text, source)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          sourceItemId,
          ref.doi || null,
          ref.title || null,
          ref.year || null,
          ref.authors || null,
          ref.text,
          source,
        ],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.insert error: ${e}`);
    }
  }

  /**
   * Batch insert pending references.
   */
  async batchInsert(
    sourceItemId: number,
    refs: Array<{ doi?: string; title?: string; year?: string; authors?: string; text: string }>,
    source: "pdf" | "s2" = "pdf",
  ): Promise<number> {
    if (!this.initialized) return 0;
    let count = 0;
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (const ref of refs) {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_pending_refs
              (source_item_id, doi, title, year, authors, raw_text, source)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              sourceItemId,
              ref.doi || null,
              ref.title || null,
              ref.year || null,
              ref.authors || null,
              ref.text,
              source,
            ],
          );
          count++;
        }
      });
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.batchInsert error: ${e}`);
    }
    return count;
  }

  /**
   * Find pending refs by DOI exact match (B-tree indexed).
   */
  async matchByDOI(doi: string): Promise<PendingRefRow[]> {
    if (!this.initialized) return [];
    try {
      return await Zotero.DB.queryAsync(
        `SELECT id, source_item_id, doi, title, year, authors, raw_text, source, created_at
         FROM leadero_pending_refs WHERE doi = ?`,
        [doi.toLowerCase()],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.matchByDOI error: ${e}`);
      return [];
    }
  }

  /**
   * Batch find pending refs by multiple DOIs.
   */
  async matchByDOIs(dois: string[]): Promise<Map<string, PendingRefRow[]>> {
    if (!this.initialized || dois.length === 0) return new Map();
    try {
      const normalized = dois.map(d => d.toLowerCase());
      // SQLite IN clause limit is 999
      const chunks: string[][] = [];
      for (let i = 0; i < normalized.length; i += SQLITE_MAX_VARIABLES) {
        chunks.push(normalized.slice(i, i + SQLITE_MAX_VARIABLES));
      }

      const result = new Map<string, PendingRefRow[]>();
      for (const chunk of chunks) {
        const placeholders = chunk.map(() => "?").join(",");
        const rows = await Zotero.DB.queryAsync(
          `SELECT id, source_item_id, doi, title, year, authors, raw_text, source, created_at
           FROM leadero_pending_refs WHERE doi IN (${placeholders})`,
          chunk,
        );
        for (const row of rows) {
          const doi = row.doi as string;
          if (!result.has(doi)) result.set(doi, []);
          result.get(doi)!.push(row as PendingRefRow);
        }
      }
      return result;
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.matchByDOIs error: ${e}`);
      return new Map();
    }
  }

  /**
   * Find pending refs by title fuzzy match (O(n) scan).
   * Only for manual/deferred use, not in event callbacks.
   */
  async matchByTitle(title: string, threshold: number = 0.6): Promise<PendingRefRow[]> {
    if (!this.initialized) return [];
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT id, source_item_id, doi, title, year, authors, raw_text, source, created_at
         FROM leadero_pending_refs WHERE title IS NOT NULL`,
        [],
      );
      const lower = title.toLowerCase().trim();
      const queryWords = new Set(lower.split(/\s+/).filter(w => w.length > 2));
      if (queryWords.size === 0) return [];

      return (rows as PendingRefRow[]).filter(row => {
        const rowTitle = (row.title || "").toLowerCase().trim();
        const rowWords = new Set(rowTitle.split(/\s+/).filter(w => w.length > 2));
        if (rowWords.size === 0) return false;
        let overlap = 0;
        for (const w of queryWords) {
          if (rowWords.has(w)) overlap++;
        }
        const score = overlap / (queryWords.size + rowWords.size - overlap);
        return score >= threshold;
      });
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.matchByTitle error: ${e}`);
      return [];
    }
  }

  /**
   * Delete matched entries by their IDs.
   */
  async deleteMatched(ids: number[]): Promise<void> {
    if (!this.initialized || ids.length === 0) return;
    try {
      const chunks: number[][] = [];
      for (let i = 0; i < ids.length; i += SQLITE_MAX_VARIABLES) {
        chunks.push(ids.slice(i, i + SQLITE_MAX_VARIABLES));
      }
      for (const chunk of chunks) {
        const placeholders = chunk.map(() => "?").join(",");
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_pending_refs WHERE id IN (${placeholders})`,
          chunk,
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.deleteMatched error: ${e}`);
    }
  }

  /**
   * Delete all pending refs for a source item (on item delete).
   * Also drops the citation parse-attempt marker — a re-added item
   * (same DOI) should be parsed fresh.
   */
  async deleteBySourceItemId(sourceItemId: number): Promise<void> {
    if (!this.initialized) return;
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_pending_refs WHERE source_item_id = ?`,
        [sourceItemId],
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_citation_attempts WHERE source_item_id = ?`,
        [sourceItemId],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.deleteBySourceItemId error: ${e}`);
    }
  }

  // ── Citation parse-attempt log (backfill idempotency) ──────────

  /**
   * Mark an item's PDF as citation-parsed. Called after a non-throwing
   * resolveFromPDF — infra failures throw and skip this mark so the
   * backfill retries them next session.
   */
  async markAttempted(sourceItemId: number, refCount: number): Promise<void> {
    if (!this.initialized) return;
    try {
      await Zotero.DB.queryAsync(
        `INSERT OR REPLACE INTO leadero_citation_attempts
          (source_item_id, attempted_at, ref_count)
         VALUES (?, strftime('%s','now') * 1000, ?)`,
        [sourceItemId, refCount],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.markAttempted error: ${e}`);
    }
  }

  /** All item IDs whose PDF has been citation-parsed (any ref count). */
  async getAttemptedIds(): Promise<Set<number>> {
    if (!this.initialized) return new Set();
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT source_item_id FROM leadero_citation_attempts`,
      );
      return new Set((rows as any[]).map((r) => r.source_item_id as number));
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.getAttemptedIds error: ${e}`);
      return new Set();
    }
  }

  /** All source item IDs that have pending refs (parse already ran). */
  async getSourceItemIds(): Promise<Set<number>> {
    if (!this.initialized) return new Set();
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT DISTINCT source_item_id FROM leadero_pending_refs`,
      );
      return new Set((rows as any[]).map((r) => r.source_item_id as number));
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.getSourceItemIds error: ${e}`);
      return new Set();
    }
  }

  /**
   * Get all pending refs for a source item.
   */
  async getBySourceItemId(sourceItemId: number): Promise<PendingRefRow[]> {
    if (!this.initialized) return [];
    try {
      return await Zotero.DB.queryAsync(
        `SELECT id, source_item_id, doi, title, year, authors, raw_text, source, created_at
         FROM leadero_pending_refs WHERE source_item_id = ? ORDER BY id`,
        [sourceItemId],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] PendingRefStore.getBySourceItemId error: ${e}`);
      return [];
    }
  }
}

export default new PendingRefStore();
