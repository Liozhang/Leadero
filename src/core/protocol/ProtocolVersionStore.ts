// src/core/protocol/ProtocolVersionStore.ts

import type { ProtocolVersion } from './types';
import type { Protocol } from './types';
import ProtocolStore from './ProtocolStore';

function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

class ProtocolVersionStoreClass {
  async list(protocolId: string): Promise<ProtocolVersion[]> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_protocol_versions WHERE protocol_id = ? ORDER BY version DESC`,
      [protocolId]
    )) as unknown[];
    return (rows as any[]).map(r => ({
      id: r.id,
      protocolId: r.protocol_id,
      version: r.version,
      snapshot: safeJsonParse<Protocol>(r.snapshot, {} as Protocol),
      changeSummary: r.change_summary || undefined,
      changedBy: r.changed_by,
      createdAt: r.created_at,
    }));
  }

  async restore(protocolId: string, version: number): Promise<boolean> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT snapshot FROM leadero_protocol_versions WHERE protocol_id = ? AND version = ?`,
      [protocolId, version]
    )) as unknown[];
    if (rows.length === 0) return false;

    const snapshot = safeJsonParse<Protocol | null>(((rows as unknown[])[0] as any).snapshot, null);
    if (!snapshot) return false;
    await ProtocolStore.update(protocolId, {
      name: snapshot.name,
      category: snapshot.category,
      subcategory: snapshot.subcategory,
      purpose: snapshot.purpose,
      parameters: snapshot.parameters,
      steps: snapshot.steps,
      source: snapshot.source,
      tags: snapshot.tags,
    }, `恢复到 v${version}`);
    return true;
  }

  async compare(protocolId: string, versionA: number, versionB: number): Promise<{ a: ProtocolVersion | null; b: ProtocolVersion | null }> {
    const list = await this.list(protocolId);
    return {
      a: list.find(v => v.version === versionA) || null,
      b: list.find(v => v.version === versionB) || null,
    };
  }
}

export default new ProtocolVersionStoreClass();
