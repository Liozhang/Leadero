/**
 * Hub Types — Research Hub shared abstractions.
 *
 * EvidenceAdapter: dispatcher pattern wrapping EvidenceStore (task mode)
 * or DiscoveryEvidenceArchiver (project mode). Presets call archive() with
 * optional opts.entityIds; the adapter routes to the correct backend.
 */

// ── Evidence Adapter ──

export interface EvidenceAdapter {
  /** Archive a tool result as evidence */
  archive(toolName: string, args: any, result: any, success: boolean,
           opts?: { entityIds?: number[] }): void;
  /** Flush pending evidence to storage */
  flush(): Promise<void>;
  /** Get human-readable summary of archived evidence */
  getManifestSummary(len?: number): string;
  /** Serialize adapter state for checkpoint persistence */
  serialize(): string;
  /** Restore adapter state from checkpoint */
  deserialize(s: string): void;
  /** Cancel pending operations */
  cancel(): void;
  /** Archive papers from pre-search pipeline, grouped by domain */
  archiveBatchFromPipeline(papers: any[], query?: string): void;
  /** Archive full text for high-scoring papers */
  archiveFullTexts(papers: any[]): void;
  /** Collect a pipeline search query */
  collectPipelineQuery(tool: string, query: string, metadata?: any): void;
  /** Archive a section draft as Zotero note */
  archiveSectionDraft(index: number, title: string, content: string, contentHtml?: string): Promise<number | null>;
  /** Archive all collected search keywords as a final note */
  archiveAllCollectedKeywords(query: string): Promise<number | null>;
  /** Set the current phase label for evidence categorization */
  setPhaseLabel(label: string, dimension?: string): void;
  /** Get all evidence entries */
  getEntries(): any[];
}
