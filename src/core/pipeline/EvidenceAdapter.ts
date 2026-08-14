/**
 * EvidenceAdapter — Dispatcher pattern for evidence storage.
 *
 * TaskEvidenceAdapter wraps EvidenceStore (Zotero Notes).
 * ProjectEvidenceAdapter wraps DiscoveryEvidenceArchiver (SQLite).
 *
 * Presets call archive() with optional opts.entityIds; the adapter
 * routes to the correct backend.
 */

import type { EvidenceAdapter } from './types';

/** Task mode — wraps EvidenceStore (Zotero Notes) */
export class TaskEvidenceAdapter implements EvidenceAdapter {
  private store: any;
  private initPromise: Promise<void>;
  /**
   * Async mutex serializing archive calls across concurrent sub-tasks.
   *
   * The shared EvidenceStore/EvidenceArchiver has a check-then-act race on
   * `mergedAcademicNoteId` (the first-search branch creates a note async; a
   * concurrent second search that fires before the .then() resolves also sees
   * the id===0 branch and creates a SECOND note instead of appending). The
   * synchronous archive() cannot await, so parallel sub-tasks pipeline through
   * this chain via archiveSerialized() — each call waits for the prior one's
   * store-side work to finish before issuing its own. Sequential callers
   * (serial pipeline path) keep using the synchronous archive() and bypass this.
   */
  private archiveChain: Promise<void> = Promise.resolve();

  constructor(sessionId: string, collectionId?: number, subCollectionId?: number) {
    // Dynamic import to avoid circular dependency
    this.store = null;
    this.initPromise = this._init(sessionId, collectionId, subCollectionId);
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

  /**
   * Serialized archive for parallel sub-task execution.
   *
   * Pipelines this archive call onto `archiveChain` so concurrent sub-tasks
   * issue store-side work one after another, AND flushes pending note saves
   * before the next call runs. The flush is required because the
   * mergedAcademicNoteId race has a real async gap: the first academic search
   * creates the note via saveNote() and only sets mergedAcademicNoteId in a
   * .then() after the save resolves. A second search that fires before that
   * .then() would also see id===0 and create a SECOND note. Serializing only
   * the sync prefix wouldn't close this gap — we must await the save (via
   * archiver.flush, which awaits all pendingSaves) so the next caller sees the
   * resolved id.
   *
   * Slower than the synchronous archive() because every archive call in
   * parallel mode waits for prior note saves. Acceptable because (a) it only
   * applies to the parallel path, and (b) evidence dedup correctness is more
   * important than archive throughput. The serial pipeline path keeps using
   * archive() unchanged.
   */
  archiveSerialized(toolName: string, args: any, result: any, success: boolean, _opts?: { entityIds?: number[] }): Promise<void> {
    const run = async (): Promise<void> => {
      if (!this.store?.archiveIfNeeded) return;
      this.store.archiveIfNeeded(toolName, args,
        typeof result === 'string' ? result : JSON.stringify(result), success);
      // Await fire-and-forget saves so the next serialized call observes the
      // settled shared state (mergedAcademicNoteId in particular).
      await this.store?.flush?.();
    };
    // Chain onto the previous archive; swallow rejections so one failed save
    // doesn't permanently break the chain (each call is independent).
    const next = this.archiveChain.then(run, run);
    this.archiveChain = next.then(() => undefined, () => undefined);
    return this.archiveChain;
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

  /** Expose underlying EvidenceStore for PipelineEngine checkpoint integration */
  getStore(): any { return this.store; }

  /** Explicitly initialize store — call from preset's beforePipeline */
  async init(): Promise<void> {
    await this.initPromise;
  }

  archiveBatchFromPipeline(papers: any[], query?: string): void {
    this.store?.archiveBatchFromPipeline(papers, query);
  }

  archiveFullTexts(papers: any[]): void {
    this.store?.archiveFullTexts(papers);
  }

  collectPipelineQuery(tool: string, query: string, metadata?: any): void {
    this.store?.collectPipelineQuery(tool, query, metadata);
  }

  async archiveSectionDraft(index: number, title: string, content: string, contentHtml?: string): Promise<number | null> {
    return this.store?.archiveSectionDraft(index, title, content, contentHtml) ?? null;
  }

  async archiveAllCollectedKeywords(query: string): Promise<number | null> {
    return this.store?.archiveAllCollectedKeywords(query) ?? null;
  }

  setPhaseLabel(label: string, dimension?: string): void {
    this.store?.setPhaseLabel(label, dimension);
  }
}

/** Project mode — wraps DiscoveryEvidenceArchiver (SQLite) */
export class ProjectEvidenceAdapter implements EvidenceAdapter {
  private archiver: any;
  /**
   * Promise that resolves when the underlying DiscoveryEvidenceArchiver
   * has been dynamically imported and constructed. Callers MUST
   * `await adapter.init()` before invoking archive() — otherwise archiver
   * may still be null (the dynamic import has not yet settled) and archive
   * calls will be silently dropped.
   *
   * Mirrors TaskEvidenceAdapter.initPromise.
   */
  private initPromise: Promise<void>;

  constructor(domainId: string, miningRunId: string) {
    this.archiver = null;
    // Fire-and-forget start, but tracked so callers can synchronize.
    this.initPromise = this._init(domainId, miningRunId);
  }

  private async _init(domainId: string, miningRunId: string): Promise<void> {
    try {
      const { default: DiscoveryEvidenceArchiver } = await import('../discovery/DiscoveryEvidenceArchiver');
      this.archiver = new DiscoveryEvidenceArchiver(domainId, miningRunId);
    } catch { /* non-blocking — archive() will no-op */ }
  }

  /**
   * Resolve the underlying archiver. Callers (preset afterInit / onResume)
   * must await this before relying on archive(). Mirrors TaskEvidenceAdapter.init.
   */
  async init(): Promise<void> {
    await this.initPromise;
  }

  archive(toolName: string, args: any, result: any, success: boolean, opts?: { entityIds?: number[] }): void {
    if (!this.archiver?.archiveIfNeeded) return;
    const entityIds = opts?.entityIds ?? [];
    if (entityIds.length === 0) return; // Project mode requires entityIds
    this.archiver.archiveIfNeeded(toolName, args, result, success, entityIds);
  }

  flush(): Promise<void> {
    return this.archiver?.flush?.() ?? Promise.resolve();
  }

  getManifestSummary(): string {
    return ''; // Project mode doesn't need manifest
  }

  serialize(): string {
    return '';
  }

  deserialize(): void { /* no-op */ }

  // V2: proxy getEvidenceCount so research-project preset records real counts
  // instead of always 0 (the adapter didn't expose this method).
  getEvidenceCount(): number {
    return this.archiver?.getEvidenceCount?.() ?? 0;
  }

  cancel(): void {
    this.archiver?.cancel?.();
  }

  archiveBatchFromPipeline(_papers: any[], _query?: string): void { /* no-op */ }

  archiveFullTexts(_papers: any[]): void { /* no-op */ }

  collectPipelineQuery(_tool: string, _query: string, _metadata?: any): void { /* no-op */ }

  async archiveSectionDraft(_index: number, _title: string, _content: string, _contentHtml?: string): Promise<number | null> {
    return null;
  }

  async archiveAllCollectedKeywords(_query: string): Promise<number | null> {
    return null;
  }

  setPhaseLabel(_label: string, _dimension?: string): void { /* no-op */ }

  getEntries(): any[] {
    return [];
  }
}
