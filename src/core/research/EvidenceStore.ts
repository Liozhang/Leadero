/**
 * EvidenceStore — Auto-archives research tool results to Zotero notes.
 *
 * Facade that composes EvidenceArchiver (archive/dedup/save), QueryCollector
 * (search-query lifecycle), and EvidenceNoteBuilder (HTML + Zotero I/O).
 *
 * During /research, tool results accumulate in model context and get destroyed
 * by ContextCompactor and summarizeConversation. EvidenceStore persists high-value
 * materials (PDF text, webpage content, academic search results) as Zotero notes
 * so they survive context compression and can be referenced during report synthesis.
 *
 * Called from ResearchOrchestrator.onIteration — archiveIfNeeded is synchronous
 * (fire-and-forget async note saving) to avoid blocking the iteration loop.
 */

import type { EvidenceEntry } from './types';
import { escapeHtml } from '../../utils/escapeHtml';
import { buildNoteHtml, saveNote } from './EvidenceNoteBuilder';
import { EvidenceArchiver, CollectedQuery } from './EvidenceArchiver';
import { QueryCollector } from './QueryCollector';

export class EvidenceStore {
  private archiver: EvidenceArchiver;
  private queryCollector: QueryCollector;
  readonly sessionId: string;
  private collectionId: number | undefined;
  private subCollectionId: number | undefined;

  constructor(sessionId: string, collectionId?: number, subCollectionId?: number) {
    this.sessionId = sessionId;
    this.collectionId = collectionId;
    this.subCollectionId = subCollectionId;
    this.archiver = new EvidenceArchiver(
      sessionId,
      collectionId,
      subCollectionId,
    );
    this.queryCollector = new QueryCollector();
  }

  // ==================== Public archive API ====================

  setPhaseLabel(label: string, dimension?: string): void {
    this.queryCollector.setPhaseLabel(label, dimension);
  }

  /**
   * Archive tracking-injected events as citable evidence.
   */
  archiveTrackingEvidence(items: Array<{
    zoteroItemId: number;
    title: string;
    excerpt?: string;
    source: string;
  }>): void {
    this.archiver.archiveTrackingEvidence(items);
  }

  /**
   * Archive papers from deep-search pipeline as Zotero notes (pre-search).
   */
  archiveBatchFromPipeline(papers: Array<{
    title: string; authors?: string; year?: number | string;
    doi?: string; abstract?: string; primaryDomain: string;
    fusedScore: number; tags?: string[]; relevanceReason?: string;
    keyContribution?: string; url?: string; round?: number;
  }>, query?: string): void {
    this.archiver.archiveBatchFromPipeline(papers, query);
  }

  /**
   * Archive full-text papers from deep-search that exceeded the score threshold.
   */
  archiveFullTexts(papers: Array<{
    title: string;
    url?: string;
    doi?: string;
    fusedScore: number;
    fullText?: string;
    primaryDomain?: string;
  }>, scoreThreshold: number = 60): void {
    this.archiver.archiveFullTexts(papers, scoreThreshold);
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
      ? (() => { try { return JSON.parse(args); } catch (e) {         Zotero.debug("[Leadero] src\core\research\EvidenceStore: " + e);  return {}; } })()
      : args;

    const parsed = this.safeParse(rawResult);
    if (!parsed || parsed.error) return;

    switch (toolName) {
      case "read-document":
        this.archiver.archivePdfText(resolvedArgs.itemId, parsed.text, parsed.title);
        break;
      case "visit-webpage":
        this.archiver.archiveWebpage(resolvedArgs.url, parsed.text, parsed.title || resolvedArgs.url);
        break;
      case "search-online-papers":
        this.archiver.archiveAcademicSearch(resolvedArgs, parsed);
        this.queryCollector.collectQuery('search-online-papers', resolvedArgs.query, parsed);
        break;
      case "deep-search":
        this.archiver.archiveDeepSearch(resolvedArgs, parsed);
        this.queryCollector.collectQuery('deep-search', resolvedArgs.query, parsed);
        break;
      case "search-web":
        this.queryCollector.collectQuery('search-web', resolvedArgs.query, parsed);
        break;
      case "search-items":
        this.queryCollector.collectQuery('search-items', resolvedArgs.query, parsed);
        break;
      case "create-item":
        this.archiver.archiveImportedArticle(parsed);
        break;
    }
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
    // (2026-08 audit fix): entry.index = sectionIndex + 1 (1-based), so the
    // dedup key must match dedupKeyFor's `draft:${entry.index}` format. The
    // prior `draft:${sectionIndex}` (0-based) diverged from hydrateFromEntries
    // which rebuilds keys from the 1-based entry, causing off-by-one mismatches
    // after session resume (section 0 re-archived, sections shifted).
    const dedupKey = `draft:${sectionIndex + 1}`;
    if (this.archiver.hasArchived(dedupKey)) return null;

    const html = buildNoteHtml(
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

    const noteId = await saveNote(html, this.subCollectionId);
    if (noteId) {
      entry.noteId = noteId;
      this.archiver.addEntry(entry);
      this.archiver.markArchived(dedupKey);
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
    if (this.archiver.hasArchived(dedupKey)) return null;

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

    const html = buildNoteHtml(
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

    const noteId = await saveNote(html, this.subCollectionId);
    if (noteId) {
      entry.noteId = noteId;
      this.archiver.addEntry(entry);
      this.archiver.markArchived(dedupKey);
    }
    return noteId;
  }

  // ==================== State / lifecycle ====================

  /**
   * Wait for all pending Zotero note saves to complete.
   */
  async flush(): Promise<void> {
    await this.archiver.flush();
  }

  /**
   * Get evidence manifest for display or prompt injection.
   */
  getManifestSummary(excerptLength: number = 100): string {
    const entries = this.archiver.getEntries();
    if (entries.length === 0) return "";

    const MAX_MANIFEST_LENGTH = 3000;
    const lines = [`[Evidence Archive - ${entries.length} entries]`];
    let totalLen = lines[0].length;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const itemRef = e.parentItemId ? ` [[itemId:${e.parentItemId}]]` : "";
      const noteRef = e.noteId > 0 ? ` (Note:${e.noteId})` : "";
      const idx = e.type === "section-draft" ? ` (Section ${e.index})` : "";
      const confLabel = e.confidence ? ` [${e.confidence.toUpperCase()}]` : '';

      const excerpt = e.excerpt
        ? (excerptLength > 100 && e.excerpt.length >= 100 ? e.excerpt : e.excerpt.slice(0, excerptLength))
        : '';
      const source = e.source ? ` | Source: ${e.source}` : "";

      const line = `#${i + 1}${confLabel} [${e.type}] "${e.title}"${itemRef}${noteRef}${idx}${source}`
        + (excerpt ? `\n   Excerpt: ${excerpt}` : '');

      if (totalLen + line.length + 1 > MAX_MANIFEST_LENGTH) {
        lines.push(`\n... ${entries.length - i} more entries not shown, use get-item-notes to read`);
        break;
      }
      lines.push(line);
      totalLen += line.length + 1;
    }
    lines.push("When synthesizing the report, cite references using [[itemId:N]] format (only cite entries with [[itemId:N]] markers). Use get-item (includeNotes=true) to read evidence content by note ID.");
    return lines.join("\n");
  }

  /** Get all evidence entries for buildReport. */
  getEntries(): EvidenceEntry[] {
    return this.archiver.getEntries();
  }

  /** Get collected search queries count (for debugging/stats). */
  getCollectedQueryCount(): number {
    return this.queryCollector.getCollectedQueryCount();
  }

  /**
   * Generate a comprehensive keywords index note from ALL collected search queries.
   */
  async archiveAllCollectedKeywords(originalQuery: string): Promise<number | null> {
    return this.queryCollector.archiveAllCollectedKeywords(originalQuery, saveNote, this.subCollectionId);
  }

  // ==================== Hydration / serialization ====================

  /**
   * Serialize the store's full state for fine-grained checkpointing.
   * Returns a JSON string compatible with the pre-refactor format.
   */
  serialize(): string {
    try {
      return JSON.stringify({
        entries: this.archiver.getEntries(),
        archivedKeys: this.archiver.getArchivedKeys(),
        collectedSearchQueries: this.queryCollector.serialize(),
      });
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\EvidenceStore: " + e);
      // Minimal fallback — drop entries but preserve query collection
      try {
        return JSON.stringify({
          entries: [],
          archivedKeys: [],
          collectedSearchQueries: this.queryCollector.serialize(),
        });
      } catch (e) {
        Zotero.debug("[Leadero] src\core\research\EvidenceStore: " + e);
        return JSON.stringify({ entries: [], archivedKeys: [] });
      }
    }
  }

  /**
   * Deserialize and restore full store state from a previously serialized string.
   * Merges with current state to avoid duplicates from overlapping calls.
   * Returns true on success, false on parse failure (state left unchanged).
   */
  deserialize(data: string): boolean {
    try {
      const parsed = JSON.parse(data);
      if (!parsed || !Array.isArray(parsed.entries) || !Array.isArray(parsed.archivedKeys)) {
        return false;
      }

      const archiverOk = this.archiver.deserialize({
        entries: parsed.entries,
        archivedKeys: parsed.archivedKeys,
      });
      if (!archiverOk) return false;

      this.queryCollector.deserialize(parsed.collectedSearchQueries);
      return true;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\EvidenceStore: " + e);
      return false;
    }
  }

  // ==================== Private helpers ====================

  private safeParse(raw: string): any {
    try {
      return JSON.parse(raw);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\EvidenceStore: " + e);
      return null;
    }
  }
}
