// src/core/protocol/PipelineVersionStore.ts

import type { PipelineVersion } from './types';
import PipelineStore from './PipelineStore';

class PipelineVersionStoreClass {
  async list(pipelineId: string): Promise<PipelineVersion[]> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_pipeline_versions WHERE pipeline_id = ? ORDER BY version DESC`,
      [pipelineId]
    )) as any[];
    return rows.map(r => ({
      id: r.id,
      pipelineId: r.pipeline_id,
      version: r.version,
      snapshot: JSON.parse(r.snapshot),
      changeSummary: r.change_summary || undefined,
      changedBy: r.changed_by,
      createdAt: r.created_at,
    }));
  }

  async restore(pipelineId: string, version: number): Promise<boolean> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT snapshot FROM leadero_pipeline_versions WHERE pipeline_id = ? AND version = ?`,
      [pipelineId, version]
    )) as any[];
    if (rows.length === 0) return false;

    const snapshot = JSON.parse(rows[0].snapshot);
    await PipelineStore.updateMarkdown(pipelineId, snapshot.markdownSource, `恢复到 v${version}`);
    return true;
  }
}

export default new PipelineVersionStoreClass();
