/**
 * QueryCollector — collects and archives search queries during research.
 *
 * Owns the CollectedQuery data structure and all query-related methods so
 * EvidenceStore stays focused on entry management.
 */

import { escapeHtml } from "../../utils/escapeHtml";
import { buildNoteHtml } from "./EvidenceNoteBuilder";

/** A collected search query from any search tool during research. */
export interface CollectedQuery {
  tool: string;
  query: string;
  phase: string;
  dimension?: string;
  /** Extra queries discovered by the tool (e.g. deep-search pipeline) */
  discovered?: string[];
  /** Pipeline round info (only for deep-search) */
  rounds?: number;
  totalResults?: number;
}

export class QueryCollector {
  private collectedSearchQueries: CollectedQuery[] = [];
  private currentPhaseLabel = 'pre-search';
  private _currentDimension?: string;

  setPhaseLabel(label: string, dimension?: string): void {
    this.currentPhaseLabel = label;
    this._currentDimension = dimension;
  }

  getCurrentPhaseLabel(): string {
    return this.currentPhaseLabel;
  }

  /**
   * Collect search query for the final keywords index note.
   * Called from archiveIfNeeded — synchronous, never throws.
   */
  collectQuery(tool: string, query: string | undefined, parsed: any): void {
    if (!query || !query.trim()) return;
    const entry: CollectedQuery = {
      tool,
      query: query.trim(),
      phase: this.currentPhaseLabel,
      dimension: this._currentDimension,
    };
    // Extract extra metadata from deep-search results
    if (tool === 'deep-search' && parsed) {
      if (parsed.discoveredQueries?.length) entry.discovered = parsed.discoveredQueries;
      if (parsed.rounds) entry.rounds = parsed.rounds;
      if (parsed.totalPapers) entry.totalResults = parsed.totalPapers;
    }
    if (tool === 'search-online-papers' && parsed) {
      entry.totalResults = parsed.returned ?? parsed.total ?? undefined;
    }
    this.collectedSearchQueries.push(entry);
    // Cap to prevent unbounded growth during long sessions
    if (this.collectedSearchQueries.length > 500) {
      this.collectedSearchQueries.splice(0, this.collectedSearchQueries.length - 500);
    }
  }

  /**
   * Public version for pre-search pipeline queries (not routed through archiveIfNeeded).
   */
  collectPipelineQuery(
    tool: string,
    query: string,
    metadata?: {
      rounds?: number;
      discoveredQueries?: string[];
      enrichedQueriesFromReviews?: string[];
      decomposedEventQueries?: string[];
    },
  ): void {
    if (!query.trim()) return;
    const entry: CollectedQuery = {
      tool,
      query: query.trim(),
      phase: this.currentPhaseLabel,
    };
    if (metadata?.discoveredQueries?.length) entry.discovered = metadata.discoveredQueries;
    if (metadata?.rounds) entry.rounds = metadata.rounds;
    this.collectedSearchQueries.push(entry);
    // Also collect enriched and decomposed queries as separate entries.
    // Tags follow the existing raw-string convention (rendered as [tag] in the
    // keywords index note — see archiveAllCollectedKeywords) and have no i18n.
    if (metadata?.enrichedQueriesFromReviews?.length) {
      for (const q of metadata.enrichedQueriesFromReviews) {
        this.collectedSearchQueries.push({ tool: 'review-search', query: q.trim(), phase: this.currentPhaseLabel });
      }
    }
    if (metadata?.decomposedEventQueries?.length) {
      for (const q of metadata.decomposedEventQueries) {
        this.collectedSearchQueries.push({ tool: 'deep-search', query: q.trim(), phase: this.currentPhaseLabel });
      }
    }
    // Cap to prevent unbounded growth during long sessions
    if (this.collectedSearchQueries.length > 500) {
      this.collectedSearchQueries.splice(0, this.collectedSearchQueries.length - 500);
    }
  }

  /**
   * Generate a comprehensive keywords index note from ALL collected search queries,
   * save it as a Zotero note, then clear the in-memory cache.
   * Called once at the end of research by ResearchOrchestrator.
   */
  async archiveAllCollectedKeywords(
    originalQuery: string,
    saveNote: (html: string, subCollectionId?: number) => Promise<number | null>,
    subCollectionId?: number,
  ): Promise<number | null> {
    if (this.collectedSearchQueries.length === 0) return null;

    // Group by phase
    const byPhase = new Map<string, CollectedQuery[]>();
    for (const cq of this.collectedSearchQueries) {
      const key = cq.dimension
        ? `${cq.phase}: ${cq.dimension.slice(0, 40)}`
        : cq.phase;
      if (!byPhase.has(key)) byPhase.set(key, []);
      byPhase.get(key)!.push(cq);
    }

    const sections: string[] = [];
    sections.push(`<h2>Original Query</h2><p>${escapeHtml(originalQuery)}</p>`);
    sections.push(`<p><b>Total search calls:</b> ${this.collectedSearchQueries.length}</p>`);

    for (const [phaseLabel, queries] of byPhase) {
      const dimLabel = phaseLabel.startsWith('Phase') ? phaseLabel : `**${phaseLabel}**`;
      sections.push(`<h2>${escapeHtml(dimLabel)} (${queries.length} calls)</h2>`);

      const seenQueries = new Set<string>();
      for (const q of queries) {
        const queryKey = q.query.toLowerCase().trim();
        if (seenQueries.has(queryKey)) continue;
        seenQueries.add(queryKey);
        const toolTag = q.tool;
        const resultInfo = q.totalResults ? ` → ${q.totalResults} results` : '';
        const roundInfo = q.rounds ? ` [${q.rounds} rounds]` : '';
        sections.push(`<p>• <b>[${toolTag}]</b> ${escapeHtml(q.query)}${roundInfo}${resultInfo}</p>`);

        if (q.discovered?.length) {
          sections.push(`<p style="margin-left:1.5em;color:#666"><i>Discovered:</i> ${q.discovered.map(d => escapeHtml(d)).join('; ')}</p>`);
        }
      }
    }

    // Deduplicated unique query list
    const allQueries = [
      ...this.collectedSearchQueries.map(q => q.query),
      ...this.collectedSearchQueries.flatMap(q => q.discovered || []),
    ].filter(Boolean);
    const uniqueQueries = [...new Set(allQueries.map(q => q.toLowerCase().trim()))];
    if (uniqueQueries.length > 0) {
      sections.push(`<h2>All Unique Queries (${uniqueQueries.length})</h2><ol>`);
      for (const q of uniqueQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ol>");
    }

    const html = `[SearchQuery] ${originalQuery.slice(0, 60)}`;
    const content = sections.join("\n");

    const fullHtml = buildNoteHtml(html, "keywords-index", "deep-search", content, true);
    const noteId = await saveNote(fullHtml, subCollectionId);

    if (!noteId) {
      return null;
    }

    // Clear collected data only after successful archiving
    this.collectedSearchQueries = [];

    return noteId;
  }

  /** Get collected search queries count (for debugging/stats). */
  getCollectedQueryCount(): number {
    return this.collectedSearchQueries.length;
  }

  // ==================== Serialization ====================

  serialize(): CollectedQuery[] {
    return this.collectedSearchQueries;
  }

  /**
   * Merge previously-collected queries back in (e.g. after session resume).
   * Deduplicates by tool+query+phase to avoid duplicates on resume.
   */
  deserialize(queries: CollectedQuery[]): void {
    if (!Array.isArray(queries)) return;
    const existingKeys = new Set(
      this.collectedSearchQueries.map(q => `${q.tool}:${q.query}:${q.phase}`),
    );
    for (const cq of queries) {
      const key = `${cq.tool}:${cq.query}:${cq.phase}`;
      if (!existingKeys.has(key)) {
        this.collectedSearchQueries.push(cq);
        existingKeys.add(key);
      }
    }
    // Re-cap after merge
    if (this.collectedSearchQueries.length > 500) {
      this.collectedSearchQueries.splice(0, this.collectedSearchQueries.length - 500);
    }
  }
}
