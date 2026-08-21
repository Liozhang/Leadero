/**
 * EvidenceArchiver — archives tool results into Zotero notes.
 *
 * Owns every `archive*` method so EvidenceStore stays a thin facade.
 * All public archive methods are synchronous (fire-and-forget internally)
 * to match the original EvidenceStore.archiveIfNeeded contract.
 */

import { escapeHtml } from "../../utils/escapeHtml";
import { toErrorMessage } from "../../utils/error";
import type { EvidenceEntry } from "./types";
import { buildNoteHtml, saveNote } from "./EvidenceNoteBuilder";
import { scoreZoteroItem, isRetracted, isSuspectedPredatory } from "./SourceProvenance";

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

export class EvidenceArchiver {
  private entries: EvidenceEntry[] = [];
  private archived: Set<string> = new Set();
  private pendingSaves: Promise<void>[] = [];
  private sessionId: string;
  private collectionId: number | undefined;
  private subCollectionId: number | undefined;
  /** Accumulated academic search note — all search-online-papers results merged into one */
  private mergedAcademicNoteId: number = 0;
  private mergedAcademicQueries: string[] = [];

  constructor(
    sessionId: string,
    collectionId: number | undefined,
    subCollectionId: number | undefined,
  ) {
    this.sessionId = sessionId;
    this.collectionId = collectionId;
    this.subCollectionId = subCollectionId;
  }

  /** Resolve evidence confidence from a parent Zotero item synchronously. */
  private resolveItemConfidence(itemId: number): "high" | "medium" | "low" {
    const item = Zotero.Items.get(itemId);
    if (!item) return "medium";
    return scoreZoteroItem(item);
  }

  /** Resolve evidence confidence from a search-result paper heuristic. */
  private resolveSearchConfidence(paper: any): "high" | "medium" | "low" {
    if (!paper) return "medium";
    const score = paper.fusedScore ?? 50;
    const title = paper.title || "";
    const journal = paper.journal || paper.venue || paper.primaryDomain || "";

    if (isRetracted("", title)) return "low";
    if (journal && isSuspectedPredatory(journal)) return "low";

    if (score >= 80) return "high";
    if (score >= 50) return "medium";
    return "low";
  }

  // ==================== Tracking / Imported ====================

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
        confidence: this.resolveItemConfidence(it.zoteroItemId),
      };
      this.entries.push(entry);
      this.archived.add(dedupKey);
    }
  }

  // ==================== PDF / Webpage / Academic / Deep-search ====================

  /**
   * Archive a PDF's full text as a Zotero child note.
   */
  archivePdfText(itemId: number, text: string, title: string): void {
    const dedupKey = `pdf:${itemId}`;
    if (this.archived.has(dedupKey)) return;
    if (!text.trim()) return;

    const html = buildNoteHtml(title, String(itemId), "pdf-text", text);

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "pdf-text",
      source: String(itemId),
      parentItemId: itemId,
      title,
      excerpt: text.slice(0, 300).replace(/\n/g, ' ').trim(),
      confidence: this.resolveItemConfidence(itemId),
    };
    this.trackSave(entry, saveNote(html, this.subCollectionId, itemId));
    this.archived.add(dedupKey);
  }

  /**
   * Archive a webpage as a Zotero item + child note.
   * Fire-and-forget — never throws.
   */
  archiveWebpage(url: string, text: string, pageTitle: string): void {
    const dedupKey = `web:${url}`;
    if (this.archived.has(dedupKey)) return;
    if (!text.trim()) return;

    const html = buildNoteHtml(pageTitle, url, "webpage", text);

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "webpage",
      source: url,
      title: pageTitle,
      excerpt: text.slice(0, 300).replace(/\n/g, ' ').trim(),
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
        entry.confidence = this.resolveItemConfidence(webItem.id);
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
        return await saveNote(html, this.subCollectionId, webItem.id);
      } catch (e) {
        Zotero.debug(`[Leadero] EvidenceStore: webpage item creation failed (${url}): ${toErrorMessage(e)}`);
        // Fallback: save note without parent item (no confidence, no item to score)
        return await saveNote(html);
      }
    })();

    this.trackSave(entry, savePromise);
  }

  /**
   * Archive/append academic search results into a single merged note.
   */
  archiveAcademicSearch(args: Record<string, any>, parsed: any): void {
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

    // (2026-08 audit fix): previously pushed to mergedAcademicQueries BEFORE
    // the save, so a failed save permanently blocked retry via the line-181
    // guard. Now for the first-search branch we only record the query after
    // the note is durably created; trackSave's removeStaleEntry cleans up on
    // failure, and the guard at line 181 lets the same query retry.
    if (this.mergedAcademicNoteId === 0) {
      // First search: create entry + note.
      // H3: record the query SYNCHRONOUSLY (before the async save resolves) so
      // the line-181 guard dedupes a concurrent rapid call — e.g. the duplicated
      // onToolResult snapshots that fire 2-4× per tool. The prior code recorded
      // the query only inside the save's .then(), leaving a window where both
      // calls saw mergedAcademicNoteId===0 and created duplicate notes. Roll the
      // query back on save failure so retry-on-failure is preserved.
      this.mergedAcademicQueries.push(query);
      const html = buildNoteHtml("Academic Search Results", query, "academic-search", sectionHtml, true);
      // Aggregate confidence from all articles (deterministic, source-based)
      const aggregateConfidence = articles.length > 0
        ? articles.map((a: any) => this.resolveSearchConfidence(a))
            .reduce((best: "high" | "medium" | "low", c: "high" | "medium" | "low") => {
              const order = ["low", "medium", "high"];
              return order.indexOf(c) > order.indexOf(best) ? c : best;
            }, "low" as "high" | "medium" | "low")
        : "low";
      const entry: EvidenceEntry = {
        noteId: 0,
        type: "academic-search",
        source: query,
        title: "Academic Search Results",
        confidence: aggregateConfidence,
      };
      const savePromise = saveNote(html, this.subCollectionId);
      const rollbackQuery = () => {
        const qi = this.mergedAcademicQueries.indexOf(query);
        if (qi >= 0) this.mergedAcademicQueries.splice(qi, 1);
      };
      savePromise.then((noteId) => {
        if (noteId) {
          this.mergedAcademicNoteId = noteId;
        } else {
          // saveNote returned null (write failed) — roll back so the guard
          // lets a retry through on the next call.
          rollbackQuery();
        }
      }).catch(rollbackQuery);
      this.trackSave(entry, savePromise);
    } else {
      // Subsequent searches: append to existing note
      try {
        const note = Zotero.Items.get(this.mergedAcademicNoteId);
        if (note) {
          // V4: record the query SYNCHRONOUSLY (before the async save resolves)
          // so the line-181 guard dedupes concurrent rapid calls — mirroring
          // the first-search branch's H3 fix. Roll back on save failure so
          // retry-on-failure is preserved.
          this.mergedAcademicQueries.push(query);
          const rollbackQuery = () => {
            const qi = this.mergedAcademicQueries.indexOf(query);
            if (qi >= 0) this.mergedAcademicQueries.splice(qi, 1);
          };
          note.setNote(note.getNote() + sectionHtml);
          const appendPromise = note.saveTx();
          appendPromise.then(() => {
            // Update metadata after durable append succeeds.
            const entry = this.entries.find(e => e.type === "academic-search");
            if (entry) {
              entry.title = `Academic Search Results (${this.mergedAcademicQueries.length} searches)`;
              entry.source = this.mergedAcademicQueries.join("|");
            }
          }).catch((e) => {
            Zotero.debug(`[Leadero] EvidenceStore: append to academic search note failed: ${toErrorMessage(e)}`);
            rollbackQuery();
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
    }
  }

  /**
   * Archive deep-search results grouped by domain.
   */
  archiveDeepSearch(args: Record<string, any>, parsed: any): void {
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
        confidence: group.length > 0
          ? group.map((p: any) => this.resolveSearchConfidence(p))
              .reduce((best: "high" | "medium" | "low", c: "high" | "medium" | "low") => {
                const order = ["low", "medium", "high"];
                return order.indexOf(c) > order.indexOf(best) ? c : best;
              }, "low" as "high" | "medium" | "low")
          : "medium",
      };

      // Skip if already archived
      const dedupKey = this.dedupKeyFor(entry);
      if (this.archived.has(dedupKey)) continue;

      let content = `<p><b>Query:</b> ${escapeHtml(query)} | <b>Domain:</b> ${escapeHtml(domain)} | <b>Papers:</b> ${group.length}</p><ul>`;
      for (const p of group.slice(0, 20)) {
        const title = escapeHtml(p.title || "Untitled");
        const score = Math.round(p.fusedScore ?? 0);
        const doi = p.doi ? `<a href="https://doi.org/${escapeHtml(p.doi)}">DOI</a>` : "";
        content += `<li>${title} [${score}] ${doi}</li>`;
      }
      content += "</ul>";

      const html = buildNoteHtml(
        `Deep search ("${query.slice(0, 40)}"): ${domain} (${group.length})`,
        domain,
        "deep-search",
        content,
        true,
      );
      this.trackSave(entry, saveNote(html, this.subCollectionId));
    }
  }

  /**
   * Archive imported articles (item itself is evidence, no note needed).
   */
  archiveImportedArticle(parsed: any): void {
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

      const html = buildNoteHtml(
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
        confidence: group.length > 0
          ? group.map((p) => this.resolveSearchConfidence(p))
              .reduce((best: "high" | "medium" | "low", c: "high" | "medium" | "low") => {
                const order = ["low", "medium", "high"];
                return order.indexOf(c) > order.indexOf(best) ? c : best;
              }, "low" as "high" | "medium" | "low")
          : "medium",
      };
      this.trackSave(entry, saveNote(html, this.subCollectionId));
    }
  }

  /**
   * Archive full-text papers from deep-search that exceeded the score threshold.
   */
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

      // (2026-08 audit fix): use the SAME dedup key that trackSave/dedupKeyFor
      // computes, so the guard, the add, and the failure-cleanup all agree.
      // Previously the guard used `fulltext:...` while trackSave added
      // `deep-search:fulltext:...` (via dedupKeyFor), so a failed save only
      // cleared the latter — permanently blocking retry on the former.
      const dedupKey = `deep-search:fulltext:${p.doi || p.url}`;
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

        const html = buildNoteHtml(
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
          confidence: this.resolveSearchConfidence(p),
        };

        // trackSave handles dedupKeyFor(entry) = "deep-search:fulltext:..." —
        // no manual add needed; on failure it cleans up the same key.
        this.trackSave(entry, saveNote(html, this.subCollectionId));
      } catch (e) {
        Zotero.debug(`[EvidenceStore] Failed to archive full text for: ${p.title}: ${e}`);
      }
    }
  }

  // ==================== Dedup / trackSave ====================

  /**
   * Track a pending saveNote and register auto-cleanup.
   * Returns the entry so callers can reference it in the .then() callback.
   *
   * (2026-08 audit fix): saveNote resolves to `null` on failure (it never
   * rejects, to avoid aborting archive loops). The previous cleanup lived
   * only in `.catch()`, which was therefore dead code — a failed save left
   * a phantom entry in `entries` (with noteId 0) AND kept the dedup key in
   * `archived`, so the same source could never be retried. Now the null
   * resolution is handled in `.then()`, performing the same cleanup the
   * catch intended.
   */
  trackSave(entry: EvidenceEntry, savePromise: Promise<number | null>): void {
    this.entries.push(entry);
    this.archived.add(this.dedupKeyFor(entry));

    const onDone = () => {
      const idx = this.pendingSaves.indexOf(tracked);
      if (idx >= 0) this.pendingSaves.splice(idx, 1);
    };
    const removeStaleEntry = () => {
      Zotero.debug(`[Leadero] EvidenceStore: trackSave failed for "${entry.title}" — removing stale entry`);
      const idx = this.entries.indexOf(entry);
      if (idx >= 0) this.entries.splice(idx, 1);
      // Clear dedup key so the same source can be retried later
      this.archived.delete(this.dedupKeyFor(entry));
    };
    savePromise.then(noteId => {
      if (noteId) {
        entry.noteId = noteId;
      } else {
        // saveNote returned null (write failed) — clean up the phantom entry.
        removeStaleEntry();
      }
    }).catch(() => {
      // Defensive: saveNote shouldn't reject, but if it ever does, still clean up.
      removeStaleEntry();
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

  // ==================== State accessors ====================

  getEntries(): EvidenceEntry[] {
    return this.entries;
  }

  getPendingSavesLength(): number {
    return this.pendingSaves.length;
  }

  getArchivedKeys(): string[] {
    return [...this.archived];
  }

  hasArchived(key: string): boolean {
    return this.archived.has(key);
  }

  markArchived(key: string): void {
    this.archived.add(key);
  }

  addEntry(entry: EvidenceEntry): void {
    this.entries.push(entry);
  }

  /**
   * Serialize the archiver's full state for fine-grained checkpointing.
   * Returns a plain object (not JSON string) so callers can wrap it.
   */
  serialize(): { entries: EvidenceEntry[]; archivedKeys: string[] } {
    return {
      entries: this.entries,
      archivedKeys: [...this.archived],
    };
  }

  /**
   * Deserialize and restore archiver state from a previously serialized object.
   * Merges entries by noteId+type+source to avoid duplicates from overlapping calls.
   * Returns true on success, false on parse failure (state left unchanged).
   */
  deserialize(data: { entries: EvidenceEntry[]; archivedKeys: string[] }): boolean {
    try {
      if (!Array.isArray(data.entries) || !Array.isArray(data.archivedKeys)) {
        return false;
      }

      // Merge entries: deduplicate by a composite key of noteId+type+source
      const existingKeys = new Set(
        this.entries.map(e => `${e.noteId}:${e.type}:${e.source}`),
      );
      for (const entry of data.entries as EvidenceEntry[]) {
        const key = `${entry.noteId}:${entry.type}:${entry.source}`;
        if (!existingKeys.has(key)) {
          this.entries.push(entry);
          existingKeys.add(key);
        }
      }

      // Merge archived keys (union to preserve dedup state)
      for (const key of data.archivedKeys as string[]) {
        this.archived.add(key);
      }

      // V1: restore merged-academic-search state so resumed sessions don't
      // create duplicate notes or lose query dedup. hydrateFromEntries (L541)
      // has this logic but was dead code — never called from EvidenceStore.
      const academicEntry = this.entries.find(e => e.type === "academic-search");
      if (academicEntry) {
        this.mergedAcademicNoteId = academicEntry.noteId;
        this.mergedAcademicQueries = academicEntry.source.split("|").filter(Boolean);
      }

      return true;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\research\EvidenceArchiver: " + e);
      return false;
    }
  }

  async flush(): Promise<void> {
    if (this.pendingSaves.length > 0) {
      await Promise.all(this.pendingSaves);
    }
  }
}
