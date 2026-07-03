// src/core/protocol/PipelineVersionStore.ts

import type { PipelineVersion } from './types';
import type { Pipeline } from './types';
import PipelineStore from './PipelineStore';

function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

class PipelineVersionStoreClass {
  async list(pipelineId: string): Promise<PipelineVersion[]> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipeline_versions WHERE pipeline_id = ? ORDER BY version DESC`,
      [pipelineId]
    )) as unknown[];
    return rows.map((r: any) => ({
      id: r.id,
      pipelineId: r.pipeline_id,
      version: r.version,
      snapshot: safeJsonParse<Pipeline>(r.snapshot, {} as Pipeline),
      changeSummary: r.change_summary || undefined,
      changedBy: r.changed_by,
      createdAt: r.created_at,
    }));
  }

  async restore(pipelineId: string, version: number): Promise<boolean> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT snapshot FROM leadero_pipeline_versions WHERE pipeline_id = ? AND version = ?`,
      [pipelineId, version]
    )) as unknown[];
    if (rows.length === 0) return false;

    const snapshot = safeJsonParse<Pipeline | null>(((rows as unknown[])[0] as any).snapshot, null);
    if (!snapshot || !snapshot.markdownSource) return false;

    await PipelineStore.updateMarkdown(pipelineId, snapshot.markdownSource, `恢复到 v${version}`);
    return true;
  }
}

export default new PipelineVersionStoreClass();
