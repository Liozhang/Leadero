// src/core/protocol/PipelineStore.ts

import type { Pipeline, PipelineFilter, PipelineStep } from './types';
import { parseMarkdownToSteps } from './MarkdownPipelineParser';
import { safeJsonParse } from '../../utils/json';

function generateId(): string {
  return `pipeline_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

interface PipelineRow {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  markdown_source: string;
  source_type: string | null;
  source_item_id: number | null;
  parent_pipeline_id: string | null;
  version: number;
  is_preset: number;
  tags: string | null;
  execution_count: number;
  created_at: number;
  updated_at: number;
  deleted: number;
}

function rowToPipeline(row: PipelineRow, steps: PipelineStep[]): Pipeline {
  return {
    id: row.id,
    name: row.name,
    description: row.description || undefined,
    category: (row.category as Pipeline['category']) || 'mixed',
    markdownSource: row.markdown_source,
    steps,
    source: {
      type: row.source_type || 'manual',
      itemId: row.source_item_id || undefined,
      parentPipelineId: row.parent_pipeline_id || undefined,
    },
    version: row.version,
    isPreset: row.is_preset === 1,
    tags: safeJsonParse(row.tags, []),
    executionCount: row.execution_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deleted: row.deleted === 1,
  };
}

class PipelineStoreClass {
  async create(data: {
    name: string;
    description?: string;
    category?: Pipeline['category'];
    markdownSource: string;
    tags?: string[];
  }): Promise<Pipeline> {
    const id = generateId();
    const now = Date.now();
    const steps = parseMarkdownToSteps(data.markdownSource, id);

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_pipelines
          (id, name, description, category, markdown_source,
           version, is_preset, tags, execution_count, created_at, updated_at, deleted)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          id, data.name, data.description || null, data.category || 'mixed',
          data.markdownSource,
          1, 0, JSON.stringify(data.tags || []), 0, now, now,
        ]
      );
      await this._insertSteps(id, steps);
    });

    return (await this.get(id))!;
  }

  async get(id: string): Promise<Pipeline | null> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipelines WHERE id = ?`,
      [id]
    )) as PipelineRow[];
    if (rows.length === 0) return null;

    const stepRows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipeline_steps WHERE pipeline_id = ? ORDER BY step_order`,
      [id]
    )) as unknown[];
    const steps: PipelineStep[] = stepRows.map((r: any) => ({
      id: r.id, order: r.step_order, protocolId: r.protocol_id || undefined,
      rawText: r.raw_text,
      parametersOverride: safeJsonParse(r.parameters_override, undefined),
      branchLabel: r.branch_label || undefined,
    }));

    return rowToPipeline(rows[0], steps);
  }

  async list(filter?: PipelineFilter): Promise<Pipeline[]> {
    const conditions: string[] = [];
    const params: any[] = [];

    if (!filter?.includeDeleted) conditions.push('deleted = 0');
    if (filter?.category) { conditions.push('category = ?'); params.push(filter.category); }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipelines ${where} ORDER BY updated_at DESC`,
      params
    )) as PipelineRow[];

    const result: Pipeline[] = [];
    for (const row of rows) {
      const stepRows = (await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_pipeline_steps WHERE pipeline_id = ? ORDER BY step_order`,
        [row.id]
      )) as unknown[];
      const steps: PipelineStep[] = stepRows.map((r: any) => ({
        id: r.id, order: r.step_order, protocolId: r.protocol_id || undefined,
        rawText: r.raw_text,
        parametersOverride: safeJsonParse(r.parameters_override, undefined),
        branchLabel: r.branch_label || undefined,
      }));
      result.push(rowToPipeline(row, steps));
    }
    return result;
  }

  async updateMarkdown(id: string, markdown: string, changeSummary?: string): Promise<Pipeline | null> {
    const current = await this.get(id);
    if (!current) return null;

    const now = Date.now();
    const newVersion = current.version + 1;
    const newSteps = parseMarkdownToSteps(markdown, id);

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_pipeline_versions (id, pipeline_id, version, snapshot, change_summary, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `plv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          current.id, current.version,
          JSON.stringify(current), changeSummary || null, 'user', now,
        ]
      );
      await Zotero.DB.queryAsync(
        `UPDATE leadero_pipelines SET markdown_source = ?, version = ?, updated_at = ? WHERE id = ?`,
        [markdown, newVersion, now, id]
      );
      await Zotero.DB.queryAsync(`DELETE FROM leadero_pipeline_steps WHERE pipeline_id = ?`, [id]);
      await this._insertSteps(id, newSteps);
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
      `UPDATE leadero_pipelines SET deleted = 1, updated_at = ? WHERE id = ? AND deleted = 0`,
      [Date.now(), id]
    );
    return true;
  }

  private async _insertSteps(pipelineId: string, steps: PipelineStep[]): Promise<void> {
    const now = Date.now();
    for (const step of steps) {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_pipeline_steps
          (id, pipeline_id, step_order, protocol_id, raw_text, parameters_override, branch_label, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          `step_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${step.order}`,
          pipelineId, step.order, step.protocolId || null,
          step.rawText,
          step.parametersOverride ? JSON.stringify(step.parametersOverride) : null,
          step.branchLabel || null,
          now,
        ]
      );
    }
  }
}

export default new PipelineStoreClass();
