/**
 * DomainLensStore - CRUD for the Domain Lens knowledge base
 *
 * Wraps the four Lens tables (defined in ./schema.ts) with typed CRUD
 * methods. Task 3 covers inquiries + external_sources; Task 4 will add
 * contradictions + property_annotations to this same singleton.
 *
 * Conventions follow AcademicBrainStore:
 *   - singleton class, lazy `initialize()`
 *   - all writes inside Zotero.DB.executeTransaction
 *   - INSERT followed by SELECT last_insert_rowid() to obtain the id
 *     (Zotero.DB.queryAsync does not return lastInsertRowID)
 *   - JSON fields (scope) stringified on write, parsed on read
 *
 * @module core/brain/domainLens/DomainLensStore
 */

import type {
  LensInquiry,
  InquiryScopeType,
  InquiryScope,
  InquiryStatus,
  ExternalSource,
  ExternalSourceKind,
} from './types';

class DomainLensStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Schema is initialized by domainLens/schema.ts in hooks.ts
    this.initialized = true;
  }

  // ─── inquiries ──────────────────────────────────────────────────

  async createInquiry(input: {
    question: string;
    scopeType: InquiryScopeType;
    scope: InquiryScope;
  }): Promise<number> {
    const now = Date.now();
    const scopeJson = JSON.stringify(input.scope ?? {});
    let id = 0;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_lens_inquiries (question, scope_type, scope, status, created_at)
         VALUES (?, ?, ?, 'pending', ?)`,
        [input.question, input.scopeType, scopeJson, now],
      );
      const rows = await Zotero.DB.queryAsync(
        'SELECT last_insert_rowid() AS lid',
      );
      id = (rows?.[0] as { lid?: number } | undefined)?.lid ?? 0;
    });
    return id;
  }

  async getInquiry(id: number): Promise<LensInquiry | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_lens_inquiries WHERE id = ?`,
        [id],
      );
      const row = rows?.[0] as Record<string, unknown> | undefined;
      return row ? this.rowToInquiry(row) : null;
    } catch (e) {
      Zotero.debug(`[Leadero] DomainLensStore.getInquiry failed: ${e}`);
      return null;
    }
  }

  async listInquiries(): Promise<LensInquiry[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_lens_inquiries ORDER BY created_at DESC`,
      );
      return (rows ?? []).map((r) => this.rowToInquiry(r as Record<string, unknown>));
    } catch (e) {
      Zotero.debug(`[Leadero] DomainLensStore.listInquiries failed: ${e}`);
      return [];
    }
  }

  async updateInquiryStatus(
    id: number,
    status: InquiryStatus,
  ): Promise<void> {
    const now = Date.now();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_lens_inquiries SET status = ?, last_run_at = ? WHERE id = ?`,
        [status, now, id],
      );
    });
  }

  async deleteInquiry(id: number): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_lens_inquiries WHERE id = ?`,
        [id],
      );
    });
  }

  private rowToInquiry(row: Record<string, unknown>): LensInquiry {
    return {
      id: row.id as number,
      question: row.question as string,
      scopeType: row.scope_type as InquiryScopeType,
      scope: this.safeParseScope(row.scope as string),
      status: row.status as InquiryStatus,
      createdAt: row.created_at as number,
      lastRunAt: (row.last_run_at as number | null) ?? null,
    };
  }

  private safeParseScope(raw: string): InquiryScope {
    try {
      return JSON.parse(raw) as InquiryScope;
    } catch {
      return {};
    }
  }

  // ─── external_sources ───────────────────────────────────────────

  async addExternalSource(input: {
    sourceKind: ExternalSourceKind;
    ref?: string | null;
    title?: string | null;
    rawText: string;
  }): Promise<number> {
    const now = Date.now();
    let id = 0;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_external_sources (source_kind, ref, title, raw_text, added_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          input.sourceKind,
          input.ref ?? null,
          input.title ?? null,
          input.rawText,
          now,
        ],
      );
      const rows = await Zotero.DB.queryAsync(
        'SELECT last_insert_rowid() AS lid',
      );
      id = (rows?.[0] as { lid?: number } | undefined)?.lid ?? 0;
    });
    return id;
  }

  async getExternalSource(id: number): Promise<ExternalSource | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_external_sources WHERE id = ?`,
        [id],
      );
      const row = rows?.[0] as Record<string, unknown> | undefined;
      return row ? this.rowToExternalSource(row) : null;
    } catch (e) {
      Zotero.debug(`[Leadero] DomainLensStore.getExternalSource failed: ${e}`);
      return null;
    }
  }

  async listExternalSources(filter?: {
    sourceKind?: ExternalSourceKind;
  }): Promise<ExternalSource[]> {
    const params: string[] = [];
    let sql = `SELECT * FROM leadero_external_sources`;
    if (filter?.sourceKind) {
      sql += ` WHERE source_kind = ?`;
      params.push(filter.sourceKind);
    }
    sql += ` ORDER BY added_at DESC`;
    try {
      const rows = await Zotero.DB.queryAsync(sql, params);
      return (rows ?? []).map((r) => this.rowToExternalSource(r as Record<string, unknown>));
    } catch (e) {
      Zotero.debug(`[Leadero] DomainLensStore.listExternalSources failed: ${e}`);
      return [];
    }
  }

  private rowToExternalSource(row: Record<string, unknown>): ExternalSource {
    return {
      id: row.id as number,
      sourceKind: row.source_kind as ExternalSourceKind,
      ref: (row.ref as string | null) ?? null,
      title: (row.title as string | null) ?? null,
      rawText: row.raw_text as string,
      addedAt: row.added_at as number,
    };
  }

  // ─── annotations (placeholder for Task 4) ───────────────────────
  // These stubs exist so the "deletes an inquiry (cascades annotations)"
  // test in domain-lens-store.spec.js can run end-to-end before Task 4
  // lands. Task 4 will replace them with real INSERT/SELECT against
  // leadero_brain_property_annotations.
  async addAnnotation(_input: {
    inquiryId: number;
    targetType: string;
    targetId: number;
    importance?: number;
    importanceReason?: string;
  }): Promise<number> {
    return 0;
  }

  async listAnnotationsByInquiry(_inquiryId: number): Promise<unknown[]> {
    return [];
  }
}

export default new DomainLensStore();
