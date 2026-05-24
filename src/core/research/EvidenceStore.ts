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

export type { EvidenceEntry };

export class EvidenceStore {
  private entries: EvidenceEntry[] = [];
  private archived: Set<string> = new Set();
  private pendingSaves: Promise<void>[] = [];
  private sessionId: string;
  private collectionId?: number;

  constructor(sessionId: string, collectionId?: number) {
    this.sessionId = sessionId;
    this.collectionId = collectionId;
  }

  /**
   * Rebuild internal state from previously saved entries (for session resumption).
   * Restores the entries array and dedup set so evidence is not re-archived.
   */
  hydrateFromEntries(savedEntries: EvidenceEntry[]): void {
    this.entries = savedEntries;
    this.archived = new Set(savedEntries.map(e => this.dedupKeyFor(e)));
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
      });
    } catch {
      return JSON.stringify({ entries: [], archivedKeys: [] });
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

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Archive a tool result to a Zotero note if applicable.
   * Synchronous — triggers async note saving internally (fire-and-forget).
   * Never throws.
   */
  archiveIfNeeded(
    toolName: string,
    args: Record<string, any>,
    rawResult: string,
    success: boolean,
  ): void {
    if (!success) return;

    const parsed = this.safeParse(rawResult);
    if (!parsed || parsed.error) return;

    switch (toolName) {
      case "get-pdf-text":
        this.archivePdfText(args, parsed);
        break;
      case "visit-webpage":
        this.archiveWebpage(args, parsed);
        break;
      case "search-online-papers":
        this.archiveAcademicSearch(args, parsed);
        break;
      case "deep-search":
        this.archiveDeepSearch(args, parsed);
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
    const lines = [`[研究证据库 - 已归档 ${this.entries.length} 条]`];
    let totalLen = lines[0].length;

    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      const parent = e.parentItemId ? `, 条目:${e.parentItemId}` : "";
      const idx = e.type === "section-draft" ? ` (第${e.index}节)` : "";
      const confLabel = e.confidence ? ` [${e.confidence.toUpperCase()}]` : '';

      // Use longer excerpt when requested, re-slicing from stored excerpt or truncating
      const excerpt = e.excerpt
        ? (excerptLength > 100 && e.excerpt.length >= 100 ? e.excerpt : e.excerpt.slice(0, excerptLength))
        : '';
      const source = e.source ? ` | 来源: ${e.source}` : "";

      const line = `#${i + 1}${confLabel} [${e.type}] "${e.title}" (笔记:${e.noteId}${parent}${idx})${source}`
        + (excerpt ? `\n   摘要: ${excerpt}` : '');

      if (totalLen + line.length + 1 > MAX_MANIFEST_LENGTH) {
        lines.push(`\n... 还有 ${this.entries.length - i} 条未显示，使用 list-item-notes 读取`);
        break;
      }
      lines.push(line);
      totalLen += line.length + 1;
    }
    lines.push("综合报告时，请使用 list-item-notes 工具按笔记ID读取证据内容。");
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
      `第${sectionIndex + 1}节: ${title}`,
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
      title: `第${sectionIndex + 1}节: ${title}`,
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
        const score = Math.round(p.fusedScore || 0);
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
      const idx = this.entries.indexOf(entry);
      if (idx >= 0) this.entries.splice(idx, 1);
    });
    const tracked: Promise<void> = savePromise.then(onDone, onDone);
    this.pendingSaves.push(tracked);
  }

  private dedupKeyFor(entry: EvidenceEntry): string {
    if (entry.type === "pdf-text") return `pdf:${entry.source}`;
    if (entry.type === "webpage") return `web:${entry.source}`;
    if (entry.type === "section-draft") return `draft:${entry.index}`;
    // academic-search, deep-search
    return `${entry.type}:${entry.source}`;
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
    this.trackSave(entry, this.saveNote(html));
  }

  private archiveAcademicSearch(args: Record<string, any>, parsed: any): void {
    const query = args.query as string | undefined;
    if (!query) return;

    const dedupKey = `search:${query}`;
    if (this.archived.has(dedupKey)) return;

    // Build structured list from articles
    const articles: any[] = parsed.articles || parsed.results || [];
    if (articles.length === 0) return;

    let content = `<p><b>查询:</b> ${escapeHtml(query)} | <b>结果:</b> ${articles.length} 篇</p><ul>`;
    for (const article of articles.slice(0, 30)) {
      const title = escapeHtml(article.title || "Untitled");
      const authorsStr = Array.isArray(article.authors)
        ? article.authors.join(", ")
        : (typeof article.authors === "string" ? article.authors : "");
      const authors = escapeHtml(authorsStr);
      const year = article.year || article.publishedYear || "";
      const doi = article.doi ? `<a href="https://doi.org/${escapeHtml(article.doi)}">DOI</a>` : "";
      const articleUrl = article.url || article.oaUrl ? `<a href="${escapeHtml(article.url || article.oaUrl)}">链接</a>` : "";
      const itemId = article.itemId ? ` [Zotero:${article.itemId}]` : "";
      content += `<li>${title}${year ? ` (${year})` : ""}${authors ? ` — ${authors}` : ""} ${doi} ${articleUrl}${itemId}</li>`;
    }
    content += "</ul>";

    const html = this.buildNoteHtml(`学术搜索: ${query}`, query, "academic-search", content, true);

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "academic-search",
      source: query,
      title: `学术搜索: ${query}`,
      confidence: 'low',
    };
    this.trackSave(entry, this.saveNote(html));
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
        const score = Math.round(p.fusedScore || 0);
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

    const header = `<h1>[研究证据] ${escapedTitle}</h1>` +
      `<p><b>来源:</b> ${escapedSource} | <b>类型:</b> ${escapedType} | <b>归档:</b> ${timestamp}</p><hr/>`;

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
      if (this.collectionId) await this.addToCollection(note.id);
      return note.id;
    } catch {
      return null;
    }
  }

  private async addToCollection(noteId: number): Promise<void> {
    try {
      const collection = Zotero.Collections.get(this.collectionId!);
      if (collection) await Zotero.DB.executeTransaction(async () => { collection.addItem(noteId); });
    } catch { /* best-effort */ }
  }

  private safeParse(raw: string): any {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
}
