/**
 * EvidenceAdapter — Dispatcher pattern for evidence storage.
 *
 * TaskEvidenceAdapter wraps EvidenceStore (Zotero Notes).
 * ProjectEvidenceAdapter wraps DiscoveryEvidenceArchiver (SQLite).
 *
 * Presets call archive() with optional opts.entityIds; the adapter
 * routes to the correct backend.
 */

import type { EvidenceAdapter } from './HubTypes';

/** Task mode — wraps EvidenceStore (Zotero Notes) */
export class TaskEvidenceAdapter implements EvidenceAdapter {
  private store: any;

  constructor(sessionId: string, collectionId?: number, subCollectionId?: number) {
    // Dynamic import to avoid circular dependency
    this.store = null;
    this._init(sessionId, collectionId, subCollectionId);
  }

  private async _init(sessionId: string, collectionId?: number, subCollectionId?: number) {
    try {
      const { EvidenceStore } = await import('../research/EvidenceStore');
      this.store = new EvidenceStore(sessionId, collectionId, subCollectionId);
    } catch { /* non-blocking */ }
  }

  archive(toolName: string, args: any, result: any, success: boolean, _opts?: { entityIds?: number[] }): void {
    if (!this.store?.archiveIfNeeded) return;
    this.store.archiveIfNeeded(toolName, args,
      typeof result === 'string' ? result : JSON.stringify(result), success);
  }

  flush(): Promise<void> {
    return this.store?.flush?.() || Promise.resolve();
  }

  getManifestSummary(len?: number): string {
    return this.store?.getManifestSummary?.(len) || '';
  }

  serialize(): string {
    return this.store?.serialize?.() || '';
  }

  deserialize(s: string): void {
    this.store?.deserialize?.(s);
  }

  cancel(): void {
    this.store?.cancel?.();
  }

  /** Expose getEntries for citation verification */
  getEntries(): any[] {
    return this.store?.getEntries?.() || [];
  }
}

/** Project mode — wraps DiscoveryEvidenceArchiver (SQLite) */
export class ProjectEvidenceAdapter implements EvidenceAdapter {
  private archiver: any;

  constructor(domainId: string, miningRunId: string) {
    this.archiver = null;
    this._init(domainId, miningRunId);
  }

  private async _init(domainId: string, miningRunId: string) {
    try {
      const { default: DiscoveryEvidenceArchiver } = await import('../discovery/DiscoveryEvidenceArchiver');
      this.archiver = new DiscoveryEvidenceArchiver(domainId, miningRunId);
    } catch { /* non-blocking */ }
  }

  archive(toolName: string, args: any, result: any, success: boolean, opts?: { entityIds?: number[] }): void {
    if (!this.archiver?.archiveIfNeeded) return;
    const entityIds = opts?.entityIds || [];
    if (entityIds.length === 0) return; // Project mode requires entityIds
    this.archiver.archiveIfNeeded(toolName, args, result, success, entityIds);
  }

  flush(): Promise<void> {
    return this.archiver?.flush?.() || Promise.resolve();
  }

  getManifestSummary(): string {
    return ''; // Project mode doesn't need manifest
  }

  serialize(): string {
    return '';
  }

  deserialize(): void { /* no-op */ }

  cancel(): void {
    this.archiver?.cancel?.();
  }
}
