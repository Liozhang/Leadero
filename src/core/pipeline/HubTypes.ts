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
}
