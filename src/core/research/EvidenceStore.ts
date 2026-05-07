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

export type { EvidenceEntry };

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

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
    return `search:${entry.source}`;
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
