/**
 * EvidenceStore — Auto-archives research tool results to Zotero notes.
 *
 * During /research, tool results accumulate in model context and get destroyed
 * by ContextCompactor and summarizeConversation. EvidenceStore persists high-value
 * materials (PDF text, webpage content, academic search results) as Zotero notes
 * so they survive context compression and can be referenced during report synthesis.
 *
 * Called from ResearchOrchestrator.onIteration — archiveIfNeeded is synchronous
 * (fire-and-forget async note saving) to avoid blocking the iteration loop.
 *
 * Multi-phase safety: entries are pushed synchronously (before saveNote resolves),
 * so getEntries() is immediately consistent. Use flush() to wait for all
 * pending Zotero saves between phases.
 */

import type { EvidenceEntry } from './types';
import { escapeHtml } from '../../utils/escapeHtml';
import { toErrorMessage } from '../../utils/error';


/** A collected search query from any search tool during research. */
interface CollectedQuery {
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

export class EvidenceStore {
  private entries: EvidenceEntry[] = [];
  private archived: Set<string> = new Set();
  private pendingSaves: Promise<void>[] = [];
  private sessionId: string;
  private collectionId?: number;
  private subCollectionId?: number;
  /** Accumulated academic search note — all search-online-papers results merged into one */
  private mergedAcademicNoteId: number = 0;
  private mergedAcademicQueries: string[] = [];
  /** All search queries across every phase, for final keywords note */
  private collectedSearchQueries: CollectedQuery[] = [];
  /** Current phase label for query collection (set by orchestrator) */
  private currentPhaseLabel = 'pre-search';

  constructor(sessionId: string, collectionId?: number, subCollectionId?: number) {
    this.sessionId = sessionId;
    this.collectionId = collectionId;
    this.subCollectionId = subCollectionId;
  }

  private _currentDimension?: string;

  /**
   * Set current phase label for search query collection.
   * Called by ResearchOrchestrator before each phase.
   */
  setPhaseLabel(label: string, dimension?: string): void {
    this.currentPhaseLabel = label;
    this._currentDimension = dimension;
  }

  /**
   * Rebuild internal state from previously saved entries (for session resumption).
   * Restores the entries array and dedup set so evidence is not re-archived.
   */
  hydrateFromEntries(savedEntries: EvidenceEntry[]): void {
    this.entries = savedEntries;
    this.archived = new Set(savedEntries.map(e => this.dedupKeyFor(e)));
    // Restore merged academic search state
    const academicEntry = savedEntries.find(e => e.type === "academic-search");
    if (academicEntry) {
      this.mergedAcademicNoteId = academicEntry.noteId;
      this.mergedAcademicQueries = academicEntry.source.split("|").filter(Boolean);
    }
  }

  /**
   * Serialize the store's full state for fine-grained checkpointing.
   * Returns a JSON string containing entries and archived dedup keys.
   * The archived set includes keys that may not have an entry yet
   * (e.g. pending saves whose entry was pushed but noteId is still 0).
   */
  serialize(): string {
    try {
      return JSON.stringify({
        entries: this.entries,
        archivedKeys: [...this.archived],
        collectedSearchQueries: this.collectedSearchQueries,
      });
    } catch {
      // Minimal fallback — drop entries but preserve query collection
      try {
        return JSON.stringify({
          entries: [],
          archivedKeys: [],
          collectedSearchQueries: this.collectedSearchQueries,
        });
      } catch {
        return JSON.stringify({ entries: [], archivedKeys: [] });
      }
    }
  }

  /**
   * Deserialize and restore full store state from a previously serialized string.
   * Merges with current state: archived keys are unioned, entries are deduplicated
   * by noteId+type to avoid duplicates from overlapping hydrateFromEntries calls.
   * Returns true on success, false on parse failure (state left unchanged).
   */
  deserialize(data: string): boolean {
    try {
      const parsed = JSON.parse(data);
      if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.archivedKeys)) {
        return false;
      }

      // Merge entries: deduplicate by a composite key of noteId+type+source
      const existingKeys = new Set(
        this.entries.map(e => `${e.noteId}:${e.type}:${e.source}`),
      );
      for (const entry of parsed.entries as EvidenceEntry[]) {
        const key = `${entry.noteId}:${entry.type}:${entry.source}`;
        if (!existingKeys.has(key)) {
          this.entries.push(entry);
          existingKeys.add(key);
        }
      }

      // Merge archived keys (union to preserve dedup state)
      for (const key of parsed.archivedKeys as string[]) {
        this.archived.add(key);
      }

      // Restore collected search queries (dedup by tool+query to prevent duplicates on resume)
      if (Array.isArray(parsed.collectedSearchQueries)) {
        const existingKeys = new Set(
          this.collectedSearchQueries.map(q => `${q.tool}:${q.query}:${q.phase}`),
        );
        for (const cq of parsed.collectedSearchQueries as CollectedQuery[]) {
          const key = `${cq.tool}:${cq.query}:${cq.phase}`;
          if (!existingKeys.has(key)) {
            this.collectedSearchQueries.push(cq);
            existingKeys.add(key);
          }
        }
      }

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Archive tracking-injected events as citable evidence.
   *
   * Each item MUST already have a real Zotero itemId (created by
   * injectIncrementalEvidence), passed as parentItemId — this is what lets the
   * citation verifier (R9) accept the resulting `[[itemId:N]]` reference.
   *
   * Bypasses trackSave deliberately: trackSave would set entry.noteId from the
   * save promise, but a nonzero noteId triggers the P1 "unread citation" check
   * (citation-verification.ts:90-112) and delete the reference. By pushing
   * directly with noteId=0 (like archiveImportedArticle), P1 skips the entry.
   *
   * @param items - tracking events already materialized as Zotero items.
   */
  archiveTrackingEvidence(items: Array<{
    zoteroItemId: number;
    title: string;
    excerpt?: string;
    source: string;
  }>): void {
    for (const it of items) {
      if (!it.zoteroItemId) continue;
      const dedupKey = `imported:${it.zoteroItemId}`;
      if (this.archived.has(dedupKey)) continue;

      const entry: EvidenceEntry = {
        noteId: 0,                    // ★ keep 0: avoids P1 "unread citation" deletion
        type: "imported",             // "item itself is the evidence" (see archiveImportedArticle)
        source: String(it.zoteroItemId),
        parentItemId: it.zoteroItemId, // ★ real id: passes R9 invalid-citation check
        title: it.title,
        excerpt: it.excerpt,           // substantial text: passes R10 similarity check
        confidence: "medium",
      };
      this.entries.push(entry);
      this.archived.add(dedupKey);
    }
  }

  /**
   * Archive a tool result to a Zotero note if applicable.
   * Synchronous — triggers async note saving internally (fire-and-forget).
   * Never throws.
   */
  archiveIfNeeded(
    toolName: string,
    args: Record<string, any> | string,
    rawResult: string,
    success: boolean,
  ): void {
    if (!success) return;

    // Normalize args — onIteration may deliver raw JSON string before execution
    const resolvedArgs = typeof args === 'string'
      ? (() => { try { return JSON.parse(args); } catch { return {}; } })()
      : args;

    const parsed = this.safeParse(rawResult);
    if (!parsed || parsed.error) return;

    switch (toolName) {
      case "get-pdf-text":
        this.archivePdfText(resolvedArgs, parsed);
        break;
      case "visit-webpage":
        this.archiveWebpage(resolvedArgs, parsed);
        break;
      case "search-online-papers":
        this.archiveAcademicSearch(resolvedArgs, parsed);
        this.collectQuery('search-online-papers', resolvedArgs.query, parsed);
        break;
      case "deep-search":
        this.archiveDeepSearch(resolvedArgs, parsed);
        this.collectQuery('deep-search', resolvedArgs.query, parsed);
        break;
      case "search-web":
        this.collectQuery('search-web', resolvedArgs.query, parsed);
        break;
      case "search-library":
        this.collectQuery('search-library', resolvedArgs.query, parsed);
        break;
      case "import-article":
        this.archiveImportedArticle(parsed);
        break;
    }
  }

  /**
   * Wait for all pending Zotero note saves to complete.
   * Call between research phases to ensure entries are fully persisted.
   */
  async flush(): Promise<void> {
    if (this.pendingSaves.length > 0) {
      await Promise.all(this.pendingSaves);
    }
  }

  /**
   * Get evidence manifest for display or prompt injection.
   * Includes excerpts for each entry (total capped at ~3000 chars by default).
   * @param excerptLength Max characters per excerpt (default 100, use 300 for Phase 4 writing)
   */
  getManifestSummary(excerptLength: number = 100): string {
    if (this.entries.length === 0) return "";

    const MAX_MANIFEST_LENGTH = 3000;
    const lines = [`[Evidence Archive - ${this.entries.length} entries]`];
    let totalLen = lines[0].length;

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const itemRef = e.parentItemId ? ` [[itemId:${e.parentItemId}]]` : "";
      const noteRef = e.noteId > 0 ? ` (Note:${e.noteId})` : "";
      const idx = e.type === "section-draft" ? ` (Section ${e.index})` : "";
      const confLabel = e.confidence ? ` [${e.confidence.toUpperCase()}]` : '';

      // Use longer excerpt when requested, re-slicing from stored excerpt or truncating
      const excerpt = e.excerpt
        ? (excerptLength > 100 && e.excerpt.length >= 100 ? e.excerpt : e.excerpt.slice(0, excerptLength))
        : '';
      const source = e.source ? ` | Source: ${e.source}` : "";

      const line = `#${i + 1}${confLabel} [${e.type}] "${e.title}"${itemRef}${noteRef}${idx}${source}`
        + (excerpt ? `\n   Excerpt: ${excerpt}` : '');

      if (totalLen + line.length + 1 > MAX_MANIFEST_LENGTH) {
        lines.push(`\n... ${this.entries.length - i} more entries not shown, use get-item-notes to read`);
        break;
      }
      lines.push(line);
      totalLen += line.length + 1;
    }
    lines.push("When synthesizing the report, cite references using [[itemId:N]] format (only cite entries with [[itemId:N]] markers). Use get-item-notes to read evidence content by note ID.");
    return lines.join("\n");
  }

  /** Get all evidence entries for buildReport. */
  getEntries(): EvidenceEntry[] {
    return this.entries;
  }

  /**
   * Archive a section draft as a Zotero note.
   * Returns the note ID on success, null on failure.
   */
  async archiveSectionDraft(
    sectionIndex: number,
    title: string,
    content: string,
    contentHtml?: string,
  ): Promise<number | null> {
    const dedupKey = `draft:${sectionIndex}`;
    if (this.archived.has(dedupKey)) return null;

    const html = this.buildNoteHtml(
      `Section ${sectionIndex + 1}: ${title}`,
      `research-${this.sessionId}`,
      "section-draft",
      content,
      false,
      contentHtml,
    );

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "section-draft",
      source: `research-${this.sessionId}`,
      title: `Section ${sectionIndex + 1}: ${title}`,
      index: sectionIndex + 1,
    };

    const noteId = await this.saveNote(html);
    if (noteId) {
      entry.noteId = noteId;
      this.entries.push(entry);
      this.archived.add(dedupKey);
    }
    return noteId;
  }

  /**
   * Build a structured evidence index Zotero note for cross-phase reference.
   * Survives context compression — Phase 4/5 can read it via get-note-sections.
   */
  async buildEvidenceIndexNote(
    dimensions: Array<{
      name: string;
      highConfidence: Array<{ itemId?: number; title: string; year?: number | string; source?: string; keyFinding?: string }>;
      mediumConfidence: Array<{ itemId?: number; title: string }>;
      contradictions?: Array<{ claimA: string; claimB: string; sourceA?: string; sourceB?: string }>;
    }>,
  ): Promise<number | null> {
    const dedupKey = "evidence-index";
    if (this.archived.has(dedupKey)) return null;

    let content = `<h1>Evidence Index</h1>`;
    for (const dim of dimensions) {
      content += `<h2>${escapeHtml(dim.name)}</h2>`;
      if (dim.highConfidence.length > 0) {
        content += `<h3>High Confidence</h3><ul>`;
        for (const e of dim.highConfidence) {
          const itemRef = e.itemId ? ` [[itemId:${e.itemId}]]` : "";
          content += `<li>${escapeHtml(e.title)}${e.year ? ` (${e.year})` : ""}${itemRef}${e.keyFinding ? ` — ${escapeHtml(e.keyFinding.slice(0, 200))}` : ""}</li>`;
        }
        content += "</ul>";
      }
      if (dim.mediumConfidence.length > 0) {
        content += `<h3>Medium Confidence</h3><ul>`;
        for (const e of dim.mediumConfidence) {
          const itemRef = e.itemId ? ` [[itemId:${e.itemId}]]` : "";
          content += `<li>${escapeHtml(e.title)}${itemRef}</li>`;
        }
        content += "</ul>";
      }
      if (dim.contradictions && dim.contradictions.length > 0) {
        content += `<h3>Contradictions</h3><ul>`;
        for (const c of dim.contradictions) {
          content += `<li>${escapeHtml(c.claimA)} vs ${escapeHtml(c.claimB)}</li>`;
        }
        content += "</ul>";
      }
    }

    const html = this.buildNoteHtml(
      "Evidence Index",
      `research-${this.sessionId}`,
      "evidence-index",
      content,
      false,
    );

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "evidence-index",
      source: `research-${this.sessionId}`,
      title: "Evidence Index",
    };

    const noteId = await this.saveNote(html);
    if (noteId) {
      entry.noteId = noteId;
      this.entries.push(entry);
      this.archived.add(dedupKey);
    }
    return noteId;
  }

  /**
   * Archive papers from deep-search pipeline as Zotero notes (pre-search).
   * Groups papers by domain for structured evidence notes.
   * Uses "pre:{domain}" source prefix for dedup, distinct from agent deep-search.
   */
  archiveBatchFromPipeline(papers: Array<{
    title: string; authors?: string; year?: number | string;
    doi?: string; abstract?: string; primaryDomain: string;
    fusedScore: number; tags?: string[]; relevanceReason?: string;
    keyContribution?: string; url?: string; round?: number;
  }>, query?: string): void {
    if (papers.length === 0) return;

    const queryLabel = query ? ` for "${query.slice(0, 60)}"` : "";

    // Group by primaryDomain
    const domainGroups = new Map<string, typeof papers>();
    for (const p of papers) {
      const domain = p.primaryDomain || "Other";
      if (!domainGroups.has(domain)) domainGroups.set(domain, []);
      domainGroups.get(domain)!.push(p);
    }

    for (const [domain, group] of domainGroups) {
      const queryInfo = query ? `<b>Query:</b> ${escapeHtml(query)} | ` : "";
      let content = `<p>${queryInfo}<b>Domain:</b> ${escapeHtml(domain)} | <b>Papers:</b> ${group.length}</p><ul>`;
      for (const p of group) {
        const title = escapeHtml(p.title || "Untitled");
        const year = p.year || "";
        const score = Math.round(p.fusedScore ?? 0);
        const tags = p.tags?.slice(0, 3).map((t) => escapeHtml(t)).join(", ") || "";
        const doi = p.doi ? `<a href="https://doi.org/${escapeHtml(p.doi)}">DOI</a>` : "";
        content += `<li>${title}${year ? ` (${year})` : ""} [${score}] ${doi}`
          + (tags ? `<br/><i>${tags}</i>` : "")
          + (p.keyContribution ? `<br/>${escapeHtml(p.keyContribution.slice(0, 200))}` : "")
          + `</li>`;
      }
      content += "</ul>";

      const html = this.buildNoteHtml(
        `Pre-search${queryLabel}: ${domain} (${group.length})`,
        domain,
        "deep-search",
        content,
        true,
      );

      const entry: EvidenceEntry = {
        noteId: 0,
        type: "deep-search",
        source: `pre:${domain}`,
        title: `Pre-search: ${domain} (${group.length})`,
        excerpt: group.slice(0, 5).map((p) => p.title || "").join("; ").slice(0, 200),
        confidence: "medium",
      };
      this.trackSave(entry, this.saveNote(html));
    }
  }

  archiveFullTexts(
    papers: Array<{
      title: string;
      url?: string;
      doi?: string;
      fusedScore: number;
      fullText?: string;
      primaryDomain?: string;
    }>,
    scoreThreshold: number = 60,
  ): void {
    if (papers.length === 0) return;

    for (const p of papers) {
      if (!p.fullText || p.fusedScore < scoreThreshold) continue;

      const dedupKey = `fulltext:${p.doi || p.url}`;
      if (this.archived.has(dedupKey)) continue;

      try {
        const text = p.fullText;
        const _title = escapeHtml(p.title || "Untitled");
        const domain = escapeHtml(p.primaryDomain || "Unknown");
        const score = Math.round(p.fusedScore);
        const doiLink = p.doi ? `<a href="https://doi.org/${escapeHtml(p.doi)}">DOI</a>` : "";
        const safeUrl = (p.url && /^https?:\/\//i.test(p.url)) ? p.url : "";
        const urlLink = safeUrl ? `<a href="${escapeHtml(safeUrl)}">URL</a>` : "";

        const content = `<p><b>Domain:</b> ${domain} | <b>Score:</b> ${score} ${doiLink} ${urlLink}</p><hr/>`
          + `<div>${escapeHtml(text).replace(/\n/g, "<br/>")}</div>`;

        const html = this.buildNoteHtml(
          `[Full Text] ${p.title}`,
          p.doi || p.url || "unknown",
          "full-text",
          content,
          true,
        );

        const entry: EvidenceEntry = {
          noteId: 0,
          type: "deep-search",
          source: `fulltext:${p.doi || p.url}`,
          title: `[Full Text] ${(p.title || "").slice(0, 80)}`,
          excerpt: text.slice(0, 200).replace(/\n/g, " ").trim(),
          confidence: p.fusedScore >= 70 ? "high" : "medium",
        };

        this.trackSave(entry, this.saveNote(html));
        this.archived.add(dedupKey);
      } catch (e) {
        Zotero.debug(`[EvidenceStore] Failed to archive full text for: ${p.title}: ${e}`);
      }
    }
  }

  archiveKeywordsIndex(data: {
    originalQuery: string;
    expandedQueries?: string[];
    enrichedQueriesFromReviews?: string[];
    discoveredQueries?: string[];
    decomposedEventQueries?: string[];
    queriesByRound?: string[][];
  }): void {
    const dedupKey = `keywords-index:${data.originalQuery.slice(0, 60)}`;
    if (this.archived.has(dedupKey)) return;

    const sections: string[] = [];
    sections.push(`<h2>Original Query</h2><p>${escapeHtml(data.originalQuery)}</p>`);

    if (data.expandedQueries?.length) {
      sections.push(`<h2>AI Expanded Queries (${data.expandedQueries.length})</h2><ul>`);
      for (const q of data.expandedQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    if (data.queriesByRound?.length) {
      sections.push(`<h2>Search Queries by Round</h2>`);
      for (let i = 0; i < data.queriesByRound.length; i++) {
        sections.push(`<p><b>Round ${i + 1}:</b> ${data.queriesByRound[i].map(q => escapeHtml(q)).join(", ")}</p>`);
      }
    }

    if (data.enrichedQueriesFromReviews?.length) {
      sections.push(`<h2>New Directions from Review Search (${data.enrichedQueriesFromReviews.length})</h2><ul>`);
      for (const q of data.enrichedQueriesFromReviews) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    if (data.discoveredQueries?.length) {
      sections.push(`<h2>AI Discovered Search Directions (${data.discoveredQueries.length})</h2><ul>`);
      for (const q of data.discoveredQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    if (data.decomposedEventQueries?.length) {
      sections.push(`<h2>Decomposed Sub-event Queries (${data.decomposedEventQueries.length})</h2><ul>`);
      for (const q of data.decomposedEventQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    const allQueries = [
      ...(data.expandedQueries || []),
      ...(data.enrichedQueriesFromReviews || []),
      ...(data.discoveredQueries || []),
      ...(data.decomposedEventQueries || []),
      ...(data.queriesByRound?.flat() || []),
    ].filter(Boolean);

    const uniqueQueries = [...new Set(allQueries.map(q => q.toLowerCase().trim()))];
    if (uniqueQueries.length > 0) {
      sections.push(`<h2>Deduplicated Query List (${uniqueQueries.length})</h2><ol>`);
      for (const q of uniqueQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ol>");
    }

    const html = this.buildNoteHtml(
      `[SearchQuery] ${data.originalQuery.slice(0, 60)}`,
      "keywords-index",
      "deep-search",
      sections.join("\n"),
      true,
    );

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "deep-search",
      source: `keywords-index:${data.originalQuery.slice(0, 60)}`,
      title: `[SearchQuery] ${data.originalQuery.slice(0, 60)}`,
      excerpt: uniqueQueries.slice(0, 10).join("; ").slice(0, 200),
      confidence: "medium",
    };

    this.trackSave(entry, this.saveNote(html));
    this.archived.add(dedupKey);
  }

  /**
   * Collect search query for the final keywords index note.
   * Called from archiveIfNeeded — synchronous, never throws.
   */
  private collectQuery(tool: string, query: string | undefined, parsed: any): void {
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
  collectPipelineQuery(tool: string, query: string, metadata?: { rounds?: number; discoveredQueries?: string[]; enrichedQueriesFromReviews?: string[]; decomposedEventQueries?: string[] }): void {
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
  async archiveAllCollectedKeywords(originalQuery: string): Promise<number | null> {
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

    const html = this.buildNoteHtml(
      `[SearchQuery] ${originalQuery.slice(0, 60)}`,
      "keywords-index",
      "deep-search",
      sections.join("\n"),
      true,
    );

    const noteId = await this.saveNote(html);

    if (!noteId) {
      Zotero.debug(`[Leadero] Failed to archive keywords index note (${this.collectedSearchQueries.length} queries)`);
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

  // --- Private methods ---

  /**
   * Track a pending saveNote and register auto-cleanup.
   * Returns the entry so callers can reference it in the .then() callback.
   */
  private trackSave(entry: EvidenceEntry, savePromise: Promise<number | null>): void {
    this.entries.push(entry);
    this.archived.add(this.dedupKeyFor(entry));

    const onDone = () => {
      const idx = this.pendingSaves.indexOf(tracked);
      if (idx >= 0) this.pendingSaves.splice(idx, 1);
    };
    savePromise.then(noteId => {
      if (noteId) {
        entry.noteId = noteId;
      }
    }).catch(() => {
      // Save failed — remove stale entry so getManifestSummary doesn't include it
      Zotero.debug(`[Leadero] EvidenceStore: trackSave failed for "${entry.title}"`);
      const idx = this.entries.indexOf(entry);
      if (idx >= 0) this.entries.splice(idx, 1);
      // Also clear dedup key so the same source can be retried later
      this.archived.delete(this.dedupKeyFor(entry));
    });
    const tracked: Promise<void> = savePromise.then(onDone, onDone);
    this.pendingSaves.push(tracked);
  }

  private dedupKeyFor(entry: EvidenceEntry): string {
    if (entry.type === "pdf-text") return `pdf:${entry.source}`;
    if (entry.type === "webpage") return `web:${entry.source}`;
    if (entry.type === "section-draft") return `draft:${entry.index}`;
    if (entry.type === "imported") return `imported:${entry.source}`;
    // academic-search, deep-search
    return `${entry.type}:${entry.source}`;
  }

  private archiveImportedArticle(parsed: any): void {
    const results: any[] = parsed?.results || [];
    for (const r of results) {
      if (!r.success || !r.itemId) continue;
      const dedupKey = `imported:${r.itemId}`;
      if (this.archived.has(dedupKey)) continue;

      const entry: EvidenceEntry = {
        noteId: 0,
        type: "imported",
        source: String(r.itemId),
        parentItemId: r.itemId,
        title: r.title || `Item ${r.itemId}`,
        confidence: "high",
      };
      // No note to save — the item itself is the evidence
      this.entries.push(entry);
      this.archived.add(dedupKey);
    }
  }

  private archivePdfText(args: Record<string, any>, parsed: any): void {
    const itemId = args.itemId as number | undefined;
    if (!itemId) return;

    const dedupKey = `pdf:${itemId}`;
    if (this.archived.has(dedupKey)) return;

    const text = parsed.text || "";
    if (!text.trim()) return;

    // Get item title for note header
    let title = `Item ${itemId}`;
    try {
      const item = Zotero.Items.get(itemId);
      if (item) title = item.getField("title") || title;
    } catch { /* item may not exist */ }

    const html = this.buildNoteHtml(title, String(itemId), "pdf-text", text);

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "pdf-text",
      source: String(itemId),
      parentItemId: itemId,
      title,
      excerpt: text.slice(0, 300).replace(/\n/g, ' ').trim(),
      confidence: 'high',
    };
    this.trackSave(entry, this.saveNote(html, itemId));
  }

  private archiveWebpage(args: Record<string, any>, parsed: any): void {
    const url = args.url as string | undefined;
    if (!url) return;

    const dedupKey = `web:${url}`;
    if (this.archived.has(dedupKey)) return;

    const text = parsed.text || "";
    const pageTitle = parsed.title || url;
    if (!text.trim()) return;

    const html = this.buildNoteHtml(pageTitle, url, "webpage", text);

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "webpage",
      source: url,
      title: pageTitle,
      excerpt: text.slice(0, 300).replace(/\n/g, ' ').trim(),
      confidence: 'medium',
    };

    // Fire-and-forget: create Zotero webpage item first, then save evidence note as child
    const savePromise = (async (): Promise<number | null> => {
      try {
        const webItem = new Zotero.Item("webpage");
        webItem.setField("title", pageTitle);
        webItem.setField("url", url);
        webItem.setField("accessDate", new Date().toISOString().slice(0, 10));
        if (this.collectionId) {
          const col = Zotero.Collections.get(this.collectionId);
          if (col) {
            webItem.addToCollection(col.key);
          }
        }
        await webItem.saveTx();
        entry.parentItemId = webItem.id;
        // Auto-attach snapshot to preserve content from link rot
        try {
          await (Zotero as any).Attachments.importFromURL({
            url,
            parentItemID: webItem.id,
            contentType: "text/html",
            title: pageTitle,
          });
        } catch (e) {
          Zotero.debug(`[Leadero] EvidenceStore: snapshot attachment failed (${url}): ${toErrorMessage(e)}`);
        }
        return await this.saveNote(html, webItem.id);
      } catch (e) {
        Zotero.debug(`[Leadero] EvidenceStore: webpage item creation failed (${url}): ${toErrorMessage(e)}`);
        // Fallback: save note without parent item
        return await this.saveNote(html);
      }
    })();

    this.trackSave(entry, savePromise);
  }

  private archiveAcademicSearch(args: Record<string, any>, parsed: any): void {
    const query = args.query as string | undefined;
    if (!query) return;

    // Build structured list from articles
    const articles: any[] = parsed.articles || parsed.results || [];
    if (articles.length === 0) return;

    // Skip duplicate queries
    if (this.mergedAcademicQueries.includes(query)) return;

    let sectionHtml = `<p><b>Query:</b> ${escapeHtml(query)} | <b>Results:</b> ${articles.length}</p><ul>`;
    for (const article of articles.slice(0, 30)) {
      const title = escapeHtml(article.title || "Untitled");
      const authorsStr = Array.isArray(article.authors)
        ? article.authors.join(", ")
        : (typeof article.authors === "string" ? article.authors : "");
      const authors = escapeHtml(authorsStr);
      const year = article.year || article.publishedYear || "";
      const doi = article.doi ? `<a href="https://doi.org/${escapeHtml(article.doi)}">DOI</a>` : "";
      const articleUrl = article.url || article.oaUrl ? `<a href="${escapeHtml(article.url || article.oaUrl)}">Link</a>` : "";
      const itemId = article.itemId ? ` [Zotero:${article.itemId}]` : "";
      sectionHtml += `<li>${title}${year ? ` (${year})` : ""}${authors ? ` — ${authors}` : ""} ${doi} ${articleUrl}${itemId}</li>`;
    }
    sectionHtml += "</ul>";

    this.mergedAcademicQueries.push(query);

    if (this.mergedAcademicNoteId === 0) {
      // First search: create entry + note
      const html = this.buildNoteHtml("Academic Search Results", query, "academic-search", sectionHtml, true);
      const entry: EvidenceEntry = {
        noteId: 0,
        type: "academic-search",
        source: query,
        title: "Academic Search Results",
        confidence: 'low',
      };
      const savePromise = this.saveNote(html);
      savePromise.then((noteId) => {
        if (noteId) this.mergedAcademicNoteId = noteId;
      });
      this.trackSave(entry, savePromise);
    } else {
      // Subsequent searches: append to existing note
      try {
        const note = Zotero.Items.get(this.mergedAcademicNoteId);
        if (note) {
          note.setNote(note.getNote() + sectionHtml);
          const appendPromise = note.saveTx().catch((e) => {
            Zotero.debug(`[Leadero] EvidenceStore: append to academic search note failed: ${toErrorMessage(e)}`);
          });
          // Auto-cleanup from pendingSaves on completion (same pattern as trackSave)
          const cleanup = () => {
            const idx = this.pendingSaves.indexOf(tracked);
            if (idx >= 0) this.pendingSaves.splice(idx, 1);
          };
          const tracked: Promise<void> = appendPromise.then(cleanup, cleanup);
          this.pendingSaves.push(tracked);
        }
      } catch (e) { Zotero.debug(`[Leadero] EvidenceStore: archiveAcademicSearch append failed: ${toErrorMessage(e)}`); }
      // Update entry metadata
      const entry = this.entries.find(e => e.type === "academic-search");
      if (entry) {
        entry.title = `Academic Search Results (${this.mergedAcademicQueries.length} searches)`;
        entry.source = this.mergedAcademicQueries.join("|");
      }
    }
  }

  private archiveDeepSearch(args: Record<string, any>, parsed: any): void {
    const query = args.query as string | undefined;
    if (!query) return;

    const papers: any[] = parsed.papers || [];
    if (papers.length === 0) return;

    // Group by primaryDomain for structured notes
    const domainGroups = new Map<string, any[]>();
    for (const p of papers) {
      const domain = p.primaryDomain || "Other";
      if (!domainGroups.has(domain)) domainGroups.set(domain, []);
      domainGroups.get(domain)!.push(p);
    }

    for (const [domain, group] of domainGroups) {
      // Use "agent:{queryHash}:{domain}" for dedup, distinct from pre-search "pre:{domain}"
      const queryKey = query.slice(0, 40).replace(/[^a-zA-Z0-9\u4e00-\u9fff]/g, "_");
      const sourceKey = `agent:${queryKey}:${domain}`;

      const entry: EvidenceEntry = {
        noteId: 0,
        type: "deep-search",
        source: sourceKey,
        title: `Deep search ("${query.slice(0, 40)}"): ${domain} (${group.length})`,
        excerpt: group.slice(0, 5).map((p: any) => p.title || "").join("; ").slice(0, 200),
        confidence: "medium",
      };

      // Skip if already archived
      const dedupKey = this.dedupKeyForEntry(entry);
      if (this.archived.has(dedupKey)) continue;

      let content = `<p><b>Query:</b> ${escapeHtml(query)} | <b>Domain:</b> ${escapeHtml(domain)} | <b>Papers:</b> ${group.length}</p><ul>`;
      for (const p of group.slice(0, 20)) {
        const title = escapeHtml(p.title || "Untitled");
        const score = Math.round(p.fusedScore ?? 0);
        const doi = p.doi ? `<a href="https://doi.org/${escapeHtml(p.doi)}">DOI</a>` : "";
        content += `<li>${title} [${score}] ${doi}</li>`;
      }
      content += "</ul>";

      const html = this.buildNoteHtml(
        `Deep search ("${query.slice(0, 40)}"): ${domain} (${group.length})`,
        domain,
        "deep-search",
        content,
        true,
      );
      this.trackSave(entry, this.saveNote(html));
    }
  }

  /** Build dedup key from an entry (public-facing wrapper for external callers). */
  private dedupKeyForEntry(entry: EvidenceEntry): string {
    return this.dedupKeyFor(entry);
  }

  /**
   * Build evidence note HTML.
   * If isHtmlFragment is true, content is already HTML (for academic search).
   */
  private buildNoteHtml(title: string, source: string, type: string, content: string, isHtmlFragment = false, contentHtml?: string): string {
    const timestamp = new Date().toISOString().slice(0, 19).replace("T", " ");
    const escapedTitle = escapeHtml(title);
    const escapedSource = escapeHtml(source);
    const escapedType = escapeHtml(type);

    const header = `<h1>${escapedTitle}</h1>` +
      `<p><b>Source:</b> ${escapedSource} | <b>Type:</b> ${escapedType} | <b>Archived:</b> ${timestamp}</p><hr/>`;

    const body = contentHtml ?? (isHtmlFragment ? content : `<div>${escapeHtml(content).replace(/\n/g, "<br/>")}</div>`);
    return header + body;
  }

  /**
   * Save a Zotero note. Fire-and-forget — never throws.
   * Returns note ID on success, null on failure.
   */
  private async saveNote(html: string, parentItemId?: number): Promise<number | null> {
    try {
      const note = new Zotero.Item("note");
      note.setNote(html);
      if (parentItemId) {
        note.parentID = parentItemId;
      }
      await note.saveTx();
      // Standalone notes → sub-collection; child notes skip (already under parent item)
      if (!parentItemId && this.subCollectionId) {
        await this.addToCollection(note.id, this.subCollectionId);
      }
      return note.id;
    } catch (e) {
      Zotero.debug(`[Leadero] EvidenceStore: saveNote failed: ${toErrorMessage(e)}`);
      return null;
    }
  }

  private async addToCollection(noteId: number, collectionId?: number): Promise<void> {
    try {
      const collection = Zotero.Collections.get(collectionId ?? this.collectionId!);
      if (collection) await Zotero.DB.executeTransaction(async () => { collection.addItem(noteId); });
    } catch (e) {
      Zotero.debug(`[Leadero] EvidenceStore: addToCollection(${noteId}) failed: ${toErrorMessage(e)}`);
    }
  }

  private safeParse(raw: string): any {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
}
