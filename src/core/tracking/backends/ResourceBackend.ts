/**
 * ResourceBackend — Strategy interface for fetching + diffing a Zotero Item.
 *
 * Backends are stateless; all persistence lives in TrackingStore.
 * detectChange is a pure function — given two snapshots, returns a result.
 *
 * @module core/tracking/backends/ResourceBackend
 */

import type { ChangeType, FieldChange } from '../types';

export interface ZoteroItemRef {
  itemId: number;
  itemType: string;
  url: string;
  title?: string;
}

export interface BackendSnapshot {
  hash: string;
  content?: string;
  metadata?: Record<string, string>;
  releaseTags?: string[];
}

export interface ChangeResult {
  changed: boolean;
  changeType: ChangeType;
  fieldChanges?: FieldChange[];
  releaseTags?: string[];
  /** Batch paper payloads (new publications / new citing papers). */
  papers?: {
    title: string;
    doi?: string;
    year?: number;
    journalName?: string;
    citationCount?: number;
    url?: string;
    publicationDate?: string;
  }[];
}

export interface ResourceBackend {
  /** Fetch the current state of the Item's source page. Returns null on failure. */
  fetch(item: ZoteroItemRef): Promise<BackendSnapshot | null>;
  /** Pure-function diff between two snapshots from the same backend. */
  detectChange(old: BackendSnapshot, cur: BackendSnapshot): ChangeResult;
}

export class BackendError extends Error {
  constructor(
    message: string,
    public readonly backend: string,
    public readonly retryable: boolean = true,
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

// ── Shared helpers ───────────────────────────────────────────────────

export function md5Hash(text: string): string {
  if (!text) return '';
  try {
    return (Zotero as any).Utilities.Internal.md5(text);
  } catch (e) {
    Zotero.debug("[Leadero] ResourceBackend: " + e);
    return '';
  }
}

export function diffMetadata(
  oldMeta: Record<string, string> | undefined,
  curMeta: Record<string, string> | undefined,
): FieldChange[] {
  if (!oldMeta || !curMeta) return [];
  const keys = new Set([...Object.keys(oldMeta), ...Object.keys(curMeta)]);
  const out: FieldChange[] = [];
  for (const k of keys) {
    const a = oldMeta[k] ?? '';
    const b = curMeta[k] ?? '';
    if (a !== b) out.push({ field: k, from: a, to: b });
  }
  return out;
}
