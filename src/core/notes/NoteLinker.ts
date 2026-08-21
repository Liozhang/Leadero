/**
 * Note Linker - Automatically discover and create links between notes
 *
 * Uses embedding similarity + keyword matching to find related notes
 * across different items in the Zotero library.
 */

const LINKS_TABLE = "leadero_note_links";
const SCHEMA_VERSION = 1;
const SCHEMA_VERSION_NAME = "noteLinks";

export interface NoteLink {
  fromNoteId: number;
  toNoteId: number;
  fromItemId: number;
  toItemId: number;
  similarity: number;
  sharedConcepts: string[];
  createdAt: number;
}

class NoteLinker {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // 先创建 versions 表（保证后续 SELECT 不报错）
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
        );

        // 读取版本号（此时表一定存在）
        const rows = await Zotero.DB.queryAsync(
          "SELECT version FROM leadero_schema_versions WHERE name = ?",
          [SCHEMA_VERSION_NAME],
        );
        const currentVersion = (((rows as unknown[]))[0] as any)?.version ?? 0;

        await Zotero.DB.queryAsync(
          "CREATE TABLE IF NOT EXISTS " + LINKS_TABLE + " (" +
            "from_note_id INTEGER NOT NULL," +
            "to_note_id INTEGER NOT NULL," +
            "from_item_id INTEGER NOT NULL," +
            "to_item_id INTEGER NOT NULL," +
            "similarity REAL NOT NULL," +
            "shared_concepts TEXT," +
            "created_at INTEGER NOT NULL," +
            "PRIMARY KEY (from_note_id, to_note_id))"
        );

        // 写版本号
        if (currentVersion < SCHEMA_VERSION) {
          await Zotero.DB.queryAsync(
            "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
            [SCHEMA_VERSION_NAME, SCHEMA_VERSION],
          );
        }
      });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] NoteLinker initialize error: " + e);
      throw e;
    }
  }

  async findRelatedNotes(
    noteId: number,
    threshold: number = 0.75,
    maxResults: number = 10,
  ): Promise<NoteLink[]> {
    try {
      const note = Zotero.Items.get(noteId);
      if (!note) return [];

      const noteText = this.extractNoteText(note);
      if (!noteText) return [];

      // Get all other notes in the library
      const allNotes = await this.getAllNotes();
      const candidates = allNotes.filter((n) => n.id !== noteId);

      if (candidates.length === 0) return [];

      // Use embedding similarity via SemanticSearch if available
      const links: NoteLink[] = [];

      try {
        const SemanticSearch = (await import("../search/SemanticSearch")).default;
        const similar = await SemanticSearch.searchByQuery(noteText.slice(0, 500), {
          threshold,
          limit: maxResults,
        });

        for (const result of similar) {
          const item = Zotero.Items.get(result.itemID);
          if (!item) continue;
          const noteIds = item.getNotes();
          for (const nid of noteIds) {
            if (nid !== noteId) {
              links.push({
                fromNoteId: noteId,
                toNoteId: nid,
                fromItemId: note.parentID || noteId,
                toItemId: result.itemID,
                similarity: result.similarity,
                sharedConcepts: [],
                createdAt: Date.now(),
              });
            }
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\notes\NoteLinker: " + e);
        // Fallback: keyword matching
        const keywords = this.extractKeywords(noteText);
        for (const candidate of candidates.slice(0, 50)) {
          const candidateText = this.extractNoteText(candidate);
          if (!candidateText) continue;

          const candidateKeywords = this.extractKeywords(candidateText);
          const overlap = keywords.filter((k) => candidateKeywords.includes(k));
          const similarity = overlap.length / Math.max(keywords.length, 1);

          if (similarity >= threshold) {
            links.push({
              fromNoteId: noteId,
              toNoteId: candidate.id,
              fromItemId: note.parentID || noteId,
              toItemId: candidate.parentID || candidate.id,
              similarity,
              sharedConcepts: overlap,
              createdAt: Date.now(),
            });
          }
        }
      }

      return links.sort((a, b) => b.similarity - a.similarity).slice(0, maxResults);
    } catch (_e) {
      return [];
    }
  }

  async linkNotes(noteId1: number, noteId2: number, relationType: string = "related"): Promise<boolean> {
    try {
      const note1 = Zotero.Items.get(noteId1);
      const note2 = Zotero.Items.get(noteId2);
      if (!note1 || !note2) return false;

      await (Zotero as any).DB.queryAsync(
        "INSERT OR REPLACE INTO " + LINKS_TABLE +
          " (from_note_id, to_note_id, from_item_id, to_item_id, similarity, shared_concepts, created_at)" +
          " VALUES (?, ?, ?, ?, 1.0, ?, ?)",
        [noteId1, noteId2, note1.parentID || noteId1, note2.parentID || noteId2, relationType, Date.now()]
      );

      const item1Title = note1.parentID ? Zotero.Items.get(note1.parentID)?.getField("title") || "Unknown" : "Unknown";
      const item2Title = note2.parentID ? Zotero.Items.get(note2.parentID)?.getField("title") || "Unknown" : "Unknown";

      const link1 = `<p>Related note (${item2Title}): <a href="zotero://select/items/${note1.libraryID}_${note2.key}">link</a></p>`;
      const link2 = `<p>Related note (${item1Title}): <a href="zotero://select/items/${note2.libraryID}_${note1.key}">link</a></p>`;

      note1.setNote((note1.getNote() || "") + link1);
      note2.setNote((note2.getNote() || "") + link2);
      await note1.saveTx();
      await note2.saveTx();

      return true;
    } catch (_e) {
      return false;
    }
  }

  async autoLinkLibrary(threshold: number = 0.75): Promise<{ linked: number; scanned: number }> {
    const allNotes = await this.getAllNotes();
    let linked = 0;

    for (let i = 0; i < allNotes.length; i++) {
      const related = await this.findRelatedNotes(allNotes[i].id, threshold, 3);
      for (const link of related) {
        const existing = await this.linkExists(link.fromNoteId, link.toNoteId);
        if (!existing) {
          await this.linkNotes(link.fromNoteId, link.toNoteId);
          linked++;
        }
      }
    }

    return { linked, scanned: allNotes.length };
  }

  private async linkExists(noteId1: number, noteId2: number): Promise<boolean> {
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT 1 FROM " + LINKS_TABLE + " WHERE (from_note_id = ? AND to_note_id = ?) OR (from_note_id = ? AND to_note_id = ?) LIMIT 1",
      [noteId1, noteId2, noteId2, noteId1],
    );
    return rows?.length > 0;
  }

  private async getAllNotes(): Promise<Zotero.Item[]> {
    const s = new (Zotero as any).Search();
    s.addCondition("itemType", "is", "note");
    const ids = await s.search();
    return Zotero.Items.get(ids as number[]) as Zotero.Item[];
  }

  private extractNoteText(note: Zotero.Item): string {
    const html = note.getNote() || "";
    return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  private extractKeywords(text: string): string[] {
    const stopWords = new Set([
      "the", "a", "an", "is", "are", "was", "were", "be", "been", "being",
      "have", "has", "had", "do", "does", "did", "will", "would", "could",
      "should", "may", "might", "shall", "can", "need", "dare", "ought",
      "used", "to", "of", "in", "for", "on", "with", "at", "by", "from",
      "as", "into", "through", "during", "before", "after", "above", "below",
      "between", "out", "off", "over", "under", "again", "further", "then",
      "once", "that", "this", "these", "those", "it", "its", "and", "but",
      "or", "nor", "not", "so", "yet", "both", "either", "neither", "each",
      "every", "all", "any", "few", "more", "most", "other", "some", "such",
      "no", "only", "own", "same", "than", "too", "very", "just", "because",
    ]);

    return text
      .toLowerCase()
      .split(/[^a-z0-9\u4e00-\u9fff]+/)
      .filter((w) => w.length > 2 && !stopWords.has(w))
      .slice(0, 50);
  }

  /**
   * Delete all links referencing the given item ID.
   */
  async deleteLinksForItem(itemId: number): Promise<void> {
    try {
      await (Zotero as any).DB.queryAsync(
        "DELETE FROM " + LINKS_TABLE + " WHERE from_item_id = ? OR to_item_id = ?",
        [itemId, itemId],
      );
    } catch (e) {       Zotero.debug("[Leadero] src\core\notes\NoteLinker: " + e);  /* table may not exist yet */ }
  }
}

export default new NoteLinker();
