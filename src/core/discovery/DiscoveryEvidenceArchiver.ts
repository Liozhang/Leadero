/**
 * DiscoveryEvidenceArchiver — Lightweight evidence archiver for domain mining.
 *
 * Archives tool results as evidence items in leadero_entity_evidence.
 * Adapted from the EvidenceStore pattern (NOT reused — 1035 lines with
 * Research-specific logic). This is a minimal version focused on discovery.
 *
 * Only archives: pdf-text, webpage, academic-search evidence types.
 * Each evidence item is linked to its parent entity and mining run.
 *
 * @module core/discovery/DiscoveryEvidenceArchiver
 */

import type { EvidenceType } from '../../types/discovery';
import domainEntityStore from './DomainEntityStore';
import { truncate } from '../../utils/truncate';

/** Tool names whose results should be archived as evidence */
const ARCHIVABLE_TOOLS: Record<string, EvidenceType> = {
  'read-document': 'pdf-text',
  'visit-webpage': 'webpage',
  'search-web': 'webpage',
  'search-online-papers': 'academic-search',
  'deep-search': 'academic-search',
  'discover-search-domain': 'academic-search',
};

interface EvidenceRecord {
  entityId: number;
  evidenceType: EvidenceType;
  source: string;
  title: string;
  excerpt: string | null;
  confidence: string;
  parentItemId?: number;
}

export class DiscoveryEvidenceArchiver {
  private domainId: string;
  private miningRunId: string;
  private aborted = false;
  private pendingSaves: Promise<void>[] = [];
  private evidenceAdded = 0;
  /** Track which tool calls have been archived (by tool execution ID) */
  private archived = new Set<string>();

  constructor(domainId: string, miningRunId: string) {
    this.domainId = domainId;
    this.miningRunId = miningRunId;
  }

  /**
   * Archive a tool result as evidence if applicable.
   * Called from onToolResult callback in pipeline presets.
   *
   * @param toolName — The tool that was executed
   * @param toolArgs — Arguments passed to the tool (JSON string or object)
   * @param result — The tool's return value
   * @param success — Whether the tool succeeded
   * @param relatedEntityIds — Entity IDs this evidence is relevant to
   */
  archiveIfNeeded(
    toolName: string,
    toolArgs: any,
    result: any,
    success: boolean,
    relatedEntityIds: number[],
  ): void {
    if (this.aborted) return;
    if (!success) return;

    const evidenceType = ARCHIVABLE_TOOLS[toolName];
    if (!evidenceType) return;

    // Generate dedup key from tool name + first arg (query/url)
    const args = typeof toolArgs === 'string'
      ? (() => { try { return JSON.parse(toolArgs); } catch (e) {         Zotero.debug("[Leadero] DiscoveryEvidenceArchiver: " + e);  return {}; } })()
      : (toolArgs || {});
    const dedupKey = `${toolName}:${args.query || args.url || args.title || ''}`;

    if (this.archived.has(dedupKey)) return;
    this.archived.add(dedupKey);

    // Extract evidence data from tool result
    const records = this.extractEvidence(toolName, args, result, relatedEntityIds);
    for (const record of records) {
      if (relatedEntityIds.length === 0 && !record.entityId) continue;

      // Save asynchronously (fire-and-forget, tracked via pendingSaves).
      // Each save removes itself from pendingSaves on settle, so the array
      // only ever holds genuinely pending saves. flush() still uses
      // Promise.allSettled, which is a no-op for already-settled promises.
      const save = domainEntityStore.addEvidence({
        entityId: record.entityId,
        domainId: this.domainId,
        evidenceType: record.evidenceType,
        source: record.source,
        title: record.title,
        excerpt: record.excerpt ?? undefined,
        confidence: record.confidence,
        parentItemId: record.parentItemId,
        miningRunId: this.miningRunId,
      }).then(() => {
        this.evidenceAdded++;
      }).catch(() => {
        // Don't propagate — evidence archival is best-effort
      }).finally(() => {
        // Remove this save from the pending list once settled.
        // Avoids the broken prune heuristic that previously kept every
        // entry (filter predicate was `... || true`, always truthy).
        const idx = this.pendingSaves.indexOf(save);
        if (idx >= 0) this.pendingSaves.splice(idx, 1);
      });

      this.pendingSaves.push(save);
    }
  }

  /**
   * Wait for all pending evidence saves to complete.
   * Call between phases and in finally block.
   */
  async flush(): Promise<void> {
    await Promise.allSettled(this.pendingSaves);
    this.pendingSaves = [];
  }

  /**
   * Cancel archiver — reject new archives but wait for existing saves.
   */
  cancel(): void {
    this.aborted = true;
  }

  /** Number of evidence items successfully archived */
  getEvidenceCount(): number {
    return this.evidenceAdded;
  }

  private extractEvidence(
    toolName: string,
    args: any,
    result: any,
    relatedEntityIds: number[],
  ): EvidenceRecord[] {
    const records: EvidenceRecord[] = [];
    const confidence = toolName === 'read-document' ? 'high' : 'medium';

    if (toolName === 'read-document') {
      // PDF text result — link to parent item
      const title = args?.itemId ? `PDF content (item ${args.itemId})` : 'PDF content';
      const excerpt = typeof result === 'string' ? result.slice(0, 300) : null;
      for (const entityId of relatedEntityIds) {
        records.push({
          entityId,
          evidenceType: 'pdf-text',
          source: `zotero://select/library/items/${args?.itemId || ''}`,
          title,
          excerpt,
          confidence,
          parentItemId: args?.itemId,
        });
      }
    } else if (toolName === 'visit-webpage') {
      const title = args?.url || 'Webpage';
      const excerpt = typeof result === 'string' ? result.slice(0, 300) : null;
      for (const entityId of relatedEntityIds) {
        records.push({
          entityId,
          evidenceType: 'webpage',
          source: args?.url || '',
          title: truncate(title, 100),
          excerpt,
          confidence,
        });
      }
    } else if (toolName === 'discover-search-domain' || toolName === 'search-online-papers' || toolName === 'deep-search') {
      // Search results — create one evidence per result
      const results = result?.results || result?.papers || [];
      const query = args?.query || '';
      for (const r of results.slice(0, 5)) {
        for (const entityId of relatedEntityIds) {
          records.push({
            entityId,
            evidenceType: 'academic-search',
            source: r?.url || query,
            title: r?.title || query,
            excerpt: (r?.abstract || r?.snippet || '')?.slice(0, 300) || null,
            confidence: 'medium',
          });
        }
      }
    } else if (toolName === 'search-web') {
      const query = args?.query || '';
      for (const entityId of relatedEntityIds) {
        records.push({
          entityId,
          evidenceType: 'webpage',
          source: query,
          title: `Web search: ${query}`,
          excerpt: typeof result === 'string' ? result.slice(0, 300) : null,
          confidence: 'low',
        });
      }
    }

    return records;
  }
}

export default DiscoveryEvidenceArchiver;
