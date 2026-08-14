// src/core/protocol/ProtocolStore.ts

import type { Protocol, ProtocolFilter, ProtocolSource, ProtocolStep } from './types';
import { safeJsonParse } from '../../utils/json';

function generateId(): string {
  return `protocol_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface ProtocolRow {
  id: string;
  name: string;
  category: string;
  subcategory: string | null;
  purpose: string | null;
  parameters: string;
  steps: string | null;
  source_type: string;
  source_item_id: number | null;
  source_url: string | null;
  source_ref: string | null;
  source_file_path: string | null;
  source_file_name: string | null;
  source_attachment_item_id: number | null;
  source_fetched_at: number | null;
  parent_protocol_id: string | null;
  version: number;
  is_preset: number;
  tags: string | null;
  execution_count: number;
  last_executed_at: number | null;
  created_at: number;
  updated_at: number;
  deleted: number;
}

function rowToProtocol(row: ProtocolRow): Protocol {
  return {
    id: row.id,
    name: row.name,
    category: row.category as Protocol['category'],
    subcategory: row.subcategory || undefined,
    purpose: row.purpose || undefined,
    parameters: safeJsonParse(row.parameters, {}),
    steps: safeJsonParse(row.steps, undefined),
    source: {
      type: row.source_type as ProtocolSource['type'],
      itemId: row.source_item_id || undefined,
      url: row.source_url || undefined,
      ref: row.source_ref || undefined,
      filePath: row.source_file_path || undefined,
      fileName: row.source_file_name || undefined,
      attachmentItemId: row.source_attachment_item_id || undefined,
      fetchedAt: row.source_fetched_at || undefined,
      parentProtocolId: row.parent_protocol_id || undefined,
    },
    version: row.version,
    isPreset: row.is_preset === 1,
    tags: safeJsonParse(row.tags, []),
    executionCount: row.execution_count,
    lastExecutedAt: row.last_executed_at || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deleted: row.deleted === 1,
  };
}

class ProtocolStoreClass {
  async create(data: {
    name: string;
    category: Protocol['category'];
    subcategory?: string;
    purpose?: string;
    parameters?: Record<string, any>;
    steps?: ProtocolStep[];
    source?: Partial<ProtocolSource>;
    tags?: string[];
    isPreset?: boolean;
  }): Promise<Protocol> {
    const id = generateId();
    const now = Date.now();
    const source: ProtocolSource = {
      type: (data.source?.type as ProtocolSource['type']) || 'manual',
      ...data.source,
    };

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_protocols
          (id, name, category, subcategory, purpose, parameters, steps,
           source_type, source_item_id, source_url, source_ref,
           source_file_path, source_file_name, source_attachment_item_id,
           source_fetched_at, parent_protocol_id,
           version, is_preset, tags, execution_count,
           created_at, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          id, data.name, data.category, data.subcategory || null, data.purpose || null,
          JSON.stringify(data.parameters || {}),
          data.steps ? JSON.stringify(data.steps) : null,
          source.type,
          source.itemId || null,
          source.url || null,
          source.ref || null,
          source.filePath || null,
          source.fileName || null,
          source.attachmentItemId || null,
          source.fetchedAt || null,
          source.parentProtocolId || null,
          1,
          data.isPreset ? 1 : 0,
          JSON.stringify(data.tags || []),
          0,
          now, now,
        ]
      );
    });

    return (await this.get(id))!;
  }

  async get(id: string): Promise<Protocol | null> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocols WHERE id = ?`,
      [id]
    )) as ProtocolRow[];
    return rows.length > 0 ? rowToProtocol(rows[0]) : null;
  }

  async list(filter?: ProtocolFilter): Promise<Protocol[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (!filter?.includeDeleted) {
      conditions.push('deleted = 0');
    }
    if (filter?.category) {
      conditions.push('category = ?');
      params.push(filter.category);
    }
    if (filter?.subcategory) {
      conditions.push('subcategory = ?');
      params.push(filter.subcategory);
    }
    if (filter?.sourceType) {
      conditions.push('source_type = ?');
      params.push(filter.sourceType);
    }
    if (filter?.tag) {
      conditions.push('tags LIKE ?');
      params.push(`%"${filter.tag}"%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocols ${where} ORDER BY updated_at DESC`,
      params
    )) as ProtocolRow[];
    return rows.map(rowToProtocol);
  }

  async update(id: string, changes: Partial<Protocol>, changeSummary?: string): Promise<Protocol | null> {
    const current = await this.get(id);
    if (!current) return null;

    const now = Date.now();
    const newVersion = current.version + 1;
    const updated: Protocol = {
      ...current,
      ...changes,
      id: current.id,
      version: newVersion,
      updatedAt: now,
    };

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_protocol_versions (id, protocol_id, version, snapshot, change_summary, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `pv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          current.id, current.version,
          JSON.stringify(current), changeSummary || null, 'user', now,
        ]
      );

      await Zotero.DB.queryAsync(
        `UPDATE leadero_protocols SET
          name = ?, category = ?, subcategory = ?, purpose = ?,
          parameters = ?, steps = ?,
          source_type = ?, source_item_id = ?, source_url = ?, source_ref = ?,
          source_file_path = ?, source_file_name = ?, source_attachment_item_id = ?,
          source_fetched_at = ?, parent_protocol_id = ?,
          version = ?, tags = ?, updated_at = ?
         WHERE id = ?`,
        [
          updated.name, updated.category, updated.subcategory || null, updated.purpose || null,
          JSON.stringify(updated.parameters),
          updated.steps ? JSON.stringify(updated.steps) : null,
          updated.source.type,
          updated.source.itemId || null,
          updated.source.url || null,
          updated.source.ref || null,
          updated.source.filePath || null,
          updated.source.fileName || null,
          updated.source.attachmentItemId || null,
          updated.source.fetchedAt || null,
          updated.source.parentProtocolId || null,
          newVersion,
          JSON.stringify(updated.tags),
          now, id,
        ]
      );
    });

    return this.get(id);
  }

  async softDelete(id: string): Promise<boolean> {
    // L-42: Zotero.DB.queryAsync returns undefined for UPDATE (no `changes`
    // property), so `(result as any)?.changes > 0` was always false. Check
    // existence first to return an honest boolean.
    const existing = await this.get(id);
    if (!existing) return false;
    await Zotero.DB.queryAsync(
      `UPDATE leadero_protocols SET deleted = 1, updated_at = ? WHERE id = ? AND deleted = 0`,
      [Date.now(), id]
    );
    return true;
  }

  async searchByParameters(query: string): Promise<Protocol[]> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocols WHERE deleted = 0 AND parameters LIKE ? ORDER BY updated_at DESC`,
      [`%${query}%`]
    )) as ProtocolRow[];
    return rows.map(rowToProtocol);
  }

  async incrementExecution(id: string): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_protocols SET execution_count = execution_count + 1, last_executed_at = ? WHERE id = ?`,
      [Date.now(), id]
    );
  }
}

export default new ProtocolStoreClass();
