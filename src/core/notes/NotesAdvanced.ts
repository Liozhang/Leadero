/**
 * Zotero Notes Advanced Integration
 *
 * Advanced note operations including full-text search, Markdown export, and linking
 */

import { log } from "../../utils/logger";

/**
 * Note link type
 */
export type NoteLinkType = "related" | "discusses" | "cites";

/**
 * Notes advanced manager
 */
class NotesAdvancedManager {
  /**
   * Search notes by full text
   */
  async searchNotes(
    query: string,
    options: {
      caseSensitive?: boolean;
      wholeWord?: boolean;
      regex?: boolean;
      libraryID?: number;
    } = {}
  ): Promise<Zotero.Item[]> {
    try {
      const advancedSearch = await import("../search/AdvancedSearch");

      const condition = {
        field: "note",
        operator: (options.wholeWord ? "is" : "contains") as any,
        value: query,
      };

      const results = await advancedSearch.default.search([condition], {
        libraryID: options.libraryID || Zotero.Libraries.userLibraryID,
      });

      return results.map((r: any) => Zotero.Items.get(r.id)).filter((i): i is Zotero.Item => !!i);
    } catch (e) {
      log("Note search failed:", e);
      return [];
    }
  }

  /**
   * Get linked notes
   */
  async getLinkedNotes(noteID: number): Promise<Zotero.Item[]> {
    try {
      const note = Zotero.Items.get(noteID);
      if (!note) return [];

      // Get notes linked via Zotero Relations
      const Relations = (Zotero as any).Relations;
      if (!Relations) return [];

      const related = await Relations.getAsync(note.id, "dc:relation");
      if (!related) return [];

      const linkedNoteIDs = related
        .map((r: string) => {
          const match = r.match(/zotero:\/\/items\/(\d+)/);
          return match ? parseInt(match[1]) : null;
        })
        .filter((id: number | null): id is number => {
          if (id === null) return false;
          const item = Zotero.Items.get(id);
          return item && item.isNote();
        });

      const items = await Zotero.Items.getAsync(linkedNoteIDs);
      return Array.isArray(items) ? items : [items];
    } catch (e) {
      log(`Failed to get linked notes for ${noteID}:`, e);
      return [];
    }
  }

  /**
   * Link two notes
   */
  async linkNotes(
    noteID1: number,
    noteID2: number,
    linkType: NoteLinkType = "related"
  ): Promise<boolean> {
    try {
      const Relations = (Zotero as any).Relations;
      if (!Relations) {
        log("Relations API not available");
        return false;
      }

      const uri2 = `zotero://items/${noteID2}`;
      await Relations.add(noteID1, `dc:relation`, uri2);

      // For bidirectional links, add the reverse
      if (linkType === "related") {
        const uri1 = `zotero://items/${noteID1}`;
        await Relations.add(noteID2, `dc:relation`, uri1);
      }

      log(`Linked notes ${noteID1} and ${noteID2}`);
      return true;
    } catch (e) {
      log(`Failed to link notes:`, e);
      return false;
    }
  }

  /**
   * Export note to Markdown
   */
  async toMarkdown(noteID: number): Promise<string> {
    try {
      const note = Zotero.Items.get(noteID);
      if (!note || !note.isNote()) {
        throw new Error("Item is not a note");
      }

      const noteContent = note.getNote();

      // Convert HTML note to Markdown
      let markdown = this.htmlToMarkdown(noteContent);

      // Add note title/metadata
      const parentItem = await Zotero.Items.getAsync(note.parentID || 0);
      if (parentItem) {
        const title = parentItem.getField("title") || "Untitled";
        const authors = parentItem.getCreators?.() || [];
        const authorStr = authors
          .slice(0, 2)
          .map((c: any) => `${c.firstName || ""} ${c.lastName || ""}`.trim())
          .join(", ");

        markdown = `# ${title}\n\n${authorStr ? `**Authors:** ${authorStr}\n\n` : ""}${markdown}`;
      }

      // Add export metadata
      markdown += `\n\n---\n\n*Exported from Zotero Claw on ${new Date().toISOString()}*`;

      return markdown;
    } catch (e) {
      log(`Failed to export note ${noteID} to Markdown:`, e);
      return "";
    }
  }

  /**
   * Simple HTML to Markdown converter
   */
  private htmlToMarkdown(html: string): string {
    // Basic conversion
    let markdown = html;

    // Headers
    markdown = markdown.replace(/<h1[^>]*>(.*?)<\/h1>/gi, "# $1\n\n");
    markdown = markdown.replace(/<h2[^>]*>(.*?)<\/h2>/gi, "## $1\n\n");
    markdown = markdown.replace(/<h3[^>]*>(.*?)<\/h3>/gi, "### $1\n\n");

    // Bold and italic
    markdown = markdown.replace(/<strong[^>]*>(.*?)<\/strong>/gi, "**$1**");
    markdown = markdown.replace(/<b[^>]*>(.*?)<\/b>/gi, "**$1**");
    markdown = markdown.replace(/<em[^>]*>(.*?)<\/em>/gi, "*$1*");
    markdown = markdown.replace(/<i[^>]*>(.*?)<\/i>/gi, "*$1*");

    // Links
    markdown = markdown.replace(/<a href="([^"]*)"[^>]*>(.*?)<\/a>/gi, "[$2]($1)");

    // Paragraphs and line breaks
    markdown = markdown.replace(/<p[^>]*>(.*?)<\/p>/gi, "$1\n\n");
    markdown = markdown.replace(/<br\s*\/?>/gi, "\n");

    // Lists
    markdown = markdown.replace(/<ul[^>]*>(.*?)<\/ul>/gis, (match, content) => {
      return content.replace(/<li[^>]*>(.*?)<\/li>/gi, "- $1\n");
    });
    markdown = markdown.replace(/<ol[^>]*>(.*?)<\/ol>/gis, (match, content) => {
      let index = 1;
      return content.replace(/<li[^>]*>(.*?)<\/li>/gi, () => `${index++}. $1\n`);
    });

    // Code blocks
    markdown = markdown.replace(/<code[^>]*>(.*?)<\/code>/gi, "`$1`");
    markdown = markdown.replace(/<pre[^>]*>(.*?)<\/pre>/gis, "```\n$1\n```");

    // Blockquotes
    markdown = markdown.replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gis, (match, content) => {
      const lines = content.replace(/<p[^>]*>/gi, "").split("\n");
      return lines.map((line: string) => `> ${line}`).join("\n");
    });

    // Clean up remaining tags
    markdown = markdown.replace(/<[^>]+>/g, "");

    // Decode HTML entities
    markdown = markdown.replace(/&nbsp;/g, " ");
    markdown = markdown.replace(/&amp;/g, "&");
    markdown = markdown.replace(/&lt;/g, "<");
    markdown = markdown.replace(/&gt;/g, ">");
    markdown = markdown.replace(/&quot;/g, '"');

    return markdown.trim();
  }

  /**
   * Get note template
   */
  async getTemplate(templateID: string): Promise<string | null> {
    try {
      const NoteAPI = (Zotero as any).Note?.template;
      if (NoteAPI && NoteAPI.get) {
        const template = await NoteAPI.get(templateID);
        return template || null;
      }

      log("Note.template API not available");
      return null;
    } catch (e) {
      log(`Failed to get note template ${templateID}:`, e);
      return null;
    }
  }

  /**
   * Create note from template
   */
  async createFromTemplate(
    templateID: string,
    itemID: number,
    variables: Record<string, string> = {}
  ): Promise<number | null> {
    try {
      const template = await this.getTemplate(templateID);
      if (!template) return null;

      // Replace variables
      let content = template;
      for (const [key, value] of Object.entries(variables)) {
        const regex = new RegExp(`{{{${key}}}`, "g");
        content = content.replace(regex, value);
      }

      // Create note
      const note = new Zotero.Item("note");
      note.parentID = itemID;
      note.setNote(content);
      await note.saveTx();

      log(`Created note from template ${templateID} for item ${itemID}`);
      return note.id;
    } catch (e) {
      log(`Failed to create note from template ${templateID}:`, e);
      return null;
    }
  }

  /**
   * Get note statistics
   */
  async getNoteStats(itemID?: number): Promise<{
    totalNotes: number;
    totalWords: number;
    avgWordsPerNote: number;
    totalChars: number;
  }> {
    try {
      let notes: Zotero.Item[];

      if (itemID) {
        const item = Zotero.Items.get(itemID);
        if (!item) return { totalNotes: 0, totalWords: 0, avgWordsPerNote: 0, totalChars: 0 };

        const noteIDs = item.getNotes();
        notes = await Zotero.Items.getAsync(noteIDs);
      } else {
        // Get all notes in library
        const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
        notes = allItems.filter((item) => item.isNote());
      }

      let totalWords = 0;
      let totalChars = 0;

      for (const note of notes) {
        const content = note.getNote() || "";
        // Strip HTML tags for word count
        const text = content.replace(/<[^>]+>/g, " ");
        const words = text.split(/\s+/).filter(w => w.length > 0);
        totalWords += words.length;
        totalChars += content.length;
      }

      return {
        totalNotes: notes.length,
        totalWords,
        avgWordsPerNote: notes.length > 0 ? totalWords / notes.length : 0,
        totalChars,
      };
    } catch (e) {
      log("Failed to get note stats:", e);
      return { totalNotes: 0, totalWords: 0, avgWordsPerNote: 0, totalChars: 0 };
    }
  }

  /**
   * Find notes referencing an item
   */
  async findNotesReferencing(itemID: number): Promise<Zotero.Item[]> {
    try {
      const uri = `zotero://items/${itemID}`;
      const Relations = (Zotero as any).Relations;

      if (!Relations) return [];

      // This requires searching through all notes
      const allItems = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
      const allNotes = allItems.filter((item) => item.isNote());

      const referencingNotes: Zotero.Item[] = [];

      for (const note of allNotes) {
        const noteContent = note.getNote() || "";

        // Check for direct link in note content
        if (noteContent.includes(uri)) {
          referencingNotes.push(note);
          continue;
        }

        // Check Relations
        const relations = await Relations.getAsync(note.id, "dc:relation");
        if (relations && relations.includes(uri)) {
          referencingNotes.push(note);
        }
      }

      return referencingNotes;
    } catch (e) {
      log(`Failed to find notes referencing item ${itemID}:`, e);
      return [];
    }
  }

  /**
   * Update all notes referencing an item
   */
  async updateNotesReferencing(
    itemID: number,
    updateFn: (content: string) => string
  ): Promise<number> {
    const notes = await this.findNotesReferencing(itemID);
    let updated = 0;

    for (const note of notes) {
      try {
        const oldContent = note.getNote() || "";
        const newContent = updateFn(oldContent);

        if (newContent !== oldContent) {
          note.setNote(newContent);
          await note.saveTx();
          updated++;
        }
      } catch (e) {
        log(`Failed to update note ${note.id}:`, e);
      }
    }

    log(`Updated ${updated} notes referencing item ${itemID}`);
    return updated;
  }

  /**
   * Consolidate multiple notes into one
   */
  async consolidateNotes(
    noteIDs: number[],
    targetParentID?: number
  ): Promise<number | null> {
    if (noteIDs.length === 0) return null;

    try {
      // Get all notes
      const notes = await Zotero.Items.getAsync(noteIDs);
      const validNotes = notes.filter((n): n is Zotero.Item => !!n && n.isNote());

      if (validNotes.length === 0) return null;

      // Combine content
      let combinedContent = "";
      for (const note of validNotes) {
        const content = note.getNote() || "";
        combinedContent += `${content}\n\n---\n\n`;
      }

      // Create consolidated note
      const consolidatedNote = new Zotero.Item("note");
      if (targetParentID) {
        consolidatedNote.parentID = targetParentID;
      } else {
        // Use parent of first note
        consolidatedNote.parentID = validNotes[0].parentID;
      }
      consolidatedNote.setNote(combinedContent.trim());
      await consolidatedNote.saveTx();

      log(`Consolidated ${validNotes.length} notes into ${consolidatedNote.id}`);

      // Delete old notes (optional - uncomment if needed)
      // for (const note of validNotes) {
      //   await note.eraseTx();
      // }

      return consolidatedNote.id;
    } catch (e) {
      log("Failed to consolidate notes:", e);
      return null;
    }
  }

  /**
   * Split note into multiple notes by heading
   */
  async splitNoteByHeading(noteID: number): Promise<number[]> {
    const newNoteIDs: number[] = [];

    try {
      const note = Zotero.Items.get(noteID);
      if (!note || !note.isNote()) {
        return [];
      }

      const content = note.getNote() || "";
      const parentID = note.parentID;

      // Split by H2 headers
      const sections = content.split(/<h2[^>]*>(.*?)<\/h2>/gi);
      if (sections.length <= 1) {
        log(`Note ${noteID} has no H2 headers to split by`);
        return [];
      }

      for (let i = 1; i < sections.length; i++) {
        const sectionContent = sections[i].trim();
        if (!sectionContent) continue;

        const newNote = new Zotero.Item("note");
        newNote.parentID = parentID;
        newNote.setNote(`<h2>${sections[i - 1]}</h2>${sectionContent}`);
        await newNote.saveTx();
        newNoteIDs.push(newNote.id);
      }

      log(`Split note ${noteID} into ${newNoteIDs.length} notes`);
      return newNoteIDs;
    } catch (e) {
      log(`Failed to split note ${noteID}:`, e);
      return [];
    }
  }
}

// Singleton instance
const notesAdvancedManager = new NotesAdvancedManager();

// Export
export default notesAdvancedManager;
export { NotesAdvancedManager };
