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
  Contradiction,
  ContradictionType,
  ContradictionStatus,
  PropertyAnnotation,
  AnnotationTargetType,
  ConsensusState,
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
      const row0 = rows?.[0];
      if (row0) {
        try {
          id = Number(row0.getResultByName('lid'));
        } catch (e) {
          Zotero.debug("[Leadero] DomainLensStore.createInquiry: getResultByName('lid') failed: " + e);
          id = Number((row0 as any).lid ?? 0);
        }
      }
      Zotero.debug(`[Leadero] createInquiry: last_insert_rowid=${id}`);
    });
    return id;
  }

  async getInquiry(id: number): Promise<LensInquiry | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_lens_inquiries WHERE id = ?`,
        [id],
      );
      Zotero.debug(`[Leadero] getInquiry(${id}) raw rows count=${rows?.length}`);
      if (rows?.length > 0 && rows[0]) {
        Zotero.debug(`[Leadero] getInquiry(${id}) raw row keys: id=${rows[0].id}, question=${String(rows[0].question).substring(0, 50)}`);
      }
      const row = rows?.[0] as Record<string, unknown> | undefined;
      if (!row) {
        Zotero.debug(`[Leadero] getInquiry(${id}) returned null: no row found`);
        return null;
      }
      const result = this.rowToInquiry(row);
      Zotero.debug(`[Leadero] getInquiry(${id}) success: question=${result.question.substring(0, 50)}`);
      return result;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Zotero.debug(`[Leadero] DomainLensStore.getInquiry(${id}) failed: ${msg}`);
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
    } catch (e) {
      Zotero.debug("[Leadero] DomainLensStore.safeParseScope failed: " + e);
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
      const row0 = rows?.[0];
      if (row0) {
        try {
          id = Number(row0.getResultByName('lid'));
        } catch (e) {
          Zotero.debug("[Leadero] DomainLensStore.createInquiry: getResultByName('lid') failed: " + e);
          id = Number((row0 as any).lid ?? 0);
        }
      }
      Zotero.debug(`[Leadero] createInquiry: last_insert_rowid=${id}`);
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

  // ─── contradictions ─────────────────────────────────────────────

  async addContradiction(input: {
    inquiryId: number | null;
    claimId: number | null;
    type: ContradictionType;
    severity: number;
    stanceA?: string | null;
    stanceB?: string | null;
    evidenceAIds: number[];
    evidenceBIds: number[];
  }): Promise<number> {
    const now = Date.now();
    let id = 0;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_brain_contradictions
         (inquiry_id, claim_id, type, severity, stance_a, stance_b,
          evidence_a_ids, evidence_b_ids, detected_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
        [
          input.inquiryId,
          input.claimId,
          input.type,
          input.severity,
          input.stanceA ?? null,
          input.stanceB ?? null,
          JSON.stringify(input.evidenceAIds),
          JSON.stringify(input.evidenceBIds),
          now,
        ],
      );
      const rows = await Zotero.DB.queryAsync(
        'SELECT last_insert_rowid() AS lid',
      );
      const row0 = rows?.[0];
      if (row0) {
        try {
          id = Number(row0.getResultByName('lid'));
        } catch (e) {
          Zotero.debug("[Leadero] DomainLensStore.createInquiry: getResultByName('lid') failed: " + e);
          id = Number((row0 as any).lid ?? 0);
        }
      }
      Zotero.debug(`[Leadero] createInquiry: last_insert_rowid=${id}`);
    });
    return id;
  }

  async listContradictions(filter?: {
    inquiryId?: number;
    status?: ContradictionStatus;
    type?: ContradictionType;
    claimId?: number;
    /**
     * If true and inquiryId is set, also include rows with inquiry_id IS NULL
     * (global contradictions synced from Deep Research pipeline).
     * Per spec §6: 矛盾本身全库持久化（不绑定 inquiry），视图查询时按 inquiry.scope 过滤显示。
     */
    includeGlobal?: boolean;
    /**
     * Cap on returned rows. Defaults to 100 to prevent UI flooding when
     * many global contradictions (inquiry_id IS NULL) accumulate from
     * repeated Deep Research runs. Callers requiring exhaustive iteration
     * should pass `limit: 0` (no limit).
     */
    limit?: number;
  }): Promise<Contradiction[]> {
    const params: Array<string | number> = [];
    const conditions: string[] = [];
    if (filter?.inquiryId !== undefined) {
      if (filter.includeGlobal) {
        conditions.push('(inquiry_id = ? OR inquiry_id IS NULL)');
      } else {
        conditions.push('inquiry_id = ?');
      }
      params.push(filter.inquiryId);
    }
    if (filter?.status) {
      conditions.push('status = ?');
      params.push(filter.status);
    }
    if (filter?.type) {
      conditions.push('type = ?');
      params.push(filter.type);
    }
    if (filter?.claimId !== undefined) {
      conditions.push('claim_id = ?');
      params.push(filter.claimId);
    }
    const where =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limitClause =
      filter?.limit != null && filter.limit > 0
        ? `LIMIT ${Math.floor(filter.limit)}`
        : '';
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_brain_contradictions ${where} ORDER BY detected_at DESC ${limitClause}`,
        params,
      );
      return (rows ?? []).map((r) =>
        this.rowToContradiction(r as Record<string, unknown>),
      );
    } catch (e) {
      Zotero.debug(`[Leadero] DomainLensStore.listContradictions failed: ${e}`);
      return [];
    }
  }

  async resolveContradiction(id: number, resolution: string): Promise<void> {
    const now = Date.now();
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_brain_contradictions
         SET status = 'resolved', resolution = ?, resolved_at = ?
         WHERE id = ?`,
        [resolution, now, id],
      );
    });
  }

  private rowToContradiction(row: Record<string, unknown>): Contradiction {
    return {
      id: row.id as number,
      inquiryId: (row.inquiry_id as number | null) ?? null,
      claimId: (row.claim_id as number | null) ?? null,
      type: row.type as ContradictionType,
      severity: row.severity as number,
      stanceA: (row.stance_a as string | null) ?? null,
      stanceB: (row.stance_b as string | null) ?? null,
      evidenceAIds: this.safeParseIdArray(row.evidence_a_ids as string | null),
      evidenceBIds: this.safeParseIdArray(row.evidence_b_ids as string | null),
      detectedAt: row.detected_at as number,
      resolvedAt: (row.resolved_at as number | null) ?? null,
      resolution: (row.resolution as string | null) ?? null,
      status: row.status as ContradictionStatus,
    };
  }

  private safeParseIdArray(raw: string | null): number[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      Zotero.debug("[Leadero] DomainLensStore.parseArrayField failed: " + e);
      return [];
    }
  }

  // ─── property_annotations ───────────────────────────────────────

  async addAnnotation(input: {
    inquiryId: number;
    targetType: AnnotationTargetType;
    targetId: number;
    importance?: number | null;
    importanceReason?: string | null;
    necessity?: number | null;
    necessityReason?: string | null;
    novelty?: number | null;
    noveltyReason?: string | null;
    consensusState?: ConsensusState | null;
    consensusReason?: string | null;
  }): Promise<number> {
    const now = Date.now();
    let id = 0;
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_brain_property_annotations
         (inquiry_id, target_type, target_id,
          importance, importance_reason, necessity, necessity_reason,
          novelty, novelty_reason, consensus_state, consensus_reason, computed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(inquiry_id, target_type, target_id) DO UPDATE SET
          importance = excluded.importance,
          importance_reason = excluded.importance_reason,
          necessity = excluded.necessity,
          necessity_reason = excluded.necessity_reason,
          novelty = excluded.novelty,
          novelty_reason = excluded.novelty_reason,
          consensus_state = excluded.consensus_state,
          consensus_reason = excluded.consensus_reason,
          computed_at = excluded.computed_at`,
        [
          input.inquiryId,
          input.targetType,
          input.targetId,
          input.importance ?? null,
          input.importanceReason ?? null,
          input.necessity ?? null,
          input.necessityReason ?? null,
          input.novelty ?? null,
          input.noveltyReason ?? null,
          input.consensusState ?? null,
          input.consensusReason ?? null,
          now,
        ],
      );
      const rows = await Zotero.DB.queryAsync(
        'SELECT last_insert_rowid() AS lid',
      );
      const row0 = rows?.[0];
      if (row0) {
        try {
          id = Number(row0.getResultByName('lid'));
        } catch (e) {
          Zotero.debug("[Leadero] DomainLensStore.createInquiry: getResultByName('lid') failed: " + e);
          id = Number((row0 as any).lid ?? 0);
        }
      }
      Zotero.debug(`[Leadero] createInquiry: last_insert_rowid=${id}`);
    });
    return id;
  }

  async listAnnotationsByInquiry(
    inquiryId: number,
  ): Promise<PropertyAnnotation[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_brain_property_annotations WHERE inquiry_id = ?`,
        [inquiryId],
      );
      return (rows ?? []).map((r) =>
        this.rowToAnnotation(r as Record<string, unknown>),
      );
    } catch (e) {
      Zotero.debug(
        `[Leadero] DomainLensStore.listAnnotationsByInquiry failed: ${e}`,
      );
      return [];
    }
  }

  private rowToAnnotation(row: Record<string, unknown>): PropertyAnnotation {
    return {
      id: row.id as number,
      inquiryId: row.inquiry_id as number,
      targetType: row.target_type as AnnotationTargetType,
      targetId: row.target_id as number,
      importance: (row.importance as number | null) ?? null,
      importanceReason: (row.importance_reason as string | null) ?? null,
      necessity: (row.necessity as number | null) ?? null,
      necessityReason: (row.necessity_reason as string | null) ?? null,
      novelty: (row.novelty as number | null) ?? null,
      noveltyReason: (row.novelty_reason as string | null) ?? null,
      consensusState: (row.consensus_state as ConsensusState | null) ?? null,
      consensusReason: (row.consensus_reason as string | null) ?? null,
      computedAt: row.computed_at as number,
    };
  }
}

export default new DomainLensStore();
