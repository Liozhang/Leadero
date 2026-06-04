/** notes skill handlers. */

import {
  parseNoteHtml,
  serializeNoteHtml,
  collectTextNodes,
  replaceInTextNodes,
  extractSections,
  sanitizeNoteHtml,
} from "./noteHtmlUtils";
import noteVersionStore from "../../../notes/NoteVersionStore";
import { noteMarkdownToHtml } from "../../../utils/markdown";

const handlers = {

  async createNote(
    args: { content: string; parentItemId?: number },
  ): Promise<any> {
    const note = new Zotero.Item("note");

    // Convert markdown citation markers to Zotero-native citation spans
    // when content contains [[itemId:N]] patterns (AI-generated markdown)
    const hasCitationMarkers = /\[\[itemId:\d+\]\]/.test(args.content);
    note.setNote(hasCitationMarkers ? noteMarkdownToHtml(args.content) : args.content);

    if (args.parentItemId) {
      const parent = await Zotero.Items.getAsync(args.parentItemId);
      if (parent) {
        note.parentID = parent.id;
      }
    }

    await note.saveTx();
    return { id: note.id, success: true };
  },

  async updateNote(args: { noteId: number; content: string }, context?: any): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    // Save version before modifying
    const currentContent = note.getNote() || "";
    if (currentContent) {
      await noteVersionStore.saveVersion(
        args.noteId,
        currentContent,
        "ai",
        "update-note",
        context?.sessionId,
      );
    }

    note.setNote(args.content);
    await note.saveTx();

    return {
      id: note.id,
      success: true,
      updated: note.dateModified,
    };
  },

  async deleteNote(args: { noteId: number }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    note.deleted = true;
    await note.saveTx();

    return {
      id: args.noteId,
      success: true,
      deleted: true,
    };
  },

  async appendToNote(args: { noteId: number; content: string }, context?: any): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    // Save version before modifying
    const currentContent = note.getNote() || "";
    if (currentContent) {
      await noteVersionStore.saveVersion(
        args.noteId,
        currentContent,
        "ai",
        "append-to-note",
        context?.sessionId,
      );
    }

    note.setNote(currentContent + "\n\n" + args.content);
    await note.saveTx();

    return {
      id: note.id,
      success: true,
      newLength: (note.getNote() || "").length,
    };
  },

  // ── Local Operations ───────────────────────────────────────────

  /**
   * Replace text occurrences in a note using DOM-level manipulation.
   * Safely handles HTML entities and cross-node text spans.
   */
  async replaceInNote(args: {
    noteId: number;
    search: string;
    replace: string;
    replaceFormat?: "text" | "html";
    occurrence?: "first" | "all";
  }, context?: any): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    const html = note.getNote() || "";
    if (!html || !args.search) {
      return { success: false, error: "Search text not found", replacements: 0, newLength: html.length };
    }

    // Save version before modifying
    await noteVersionStore.saveVersion(
      args.noteId,
      html,
      "ai",
      "replace-in-note",
      context?.sessionId,
    );

    const format = args.replaceFormat || "text";
    const occurrence = args.occurrence || "first";

    const { doc, contentRoot } = parseNoteHtml(html);
    const textNodes = collectTextNodes(contentRoot);
    if (textNodes.length === 0) {
      return { success: false, error: "Search text not found", replacements: 0, newLength: html.length };
    }

    // Concatenate all text for searching
    const fullText = textNodes.map(n => n.textContent || "").join("");
    let replacements = 0;

    if (occurrence === "all") {
      // Replace all occurrences from end to start to preserve offsets
      // Re-collect text nodes after each replacement to keep offsets valid
      let remaining = fullText;
      let currentNodes = textNodes;
      while (true) {
        const idx = remaining.lastIndexOf(args.search);
        if (idx < 0) break;
        replaceInTextNodes(currentNodes, idx, args.search.length, args.replace, format);
        replacements++;
        // Re-collect text nodes for next iteration (DOM has changed)
        currentNodes = collectTextNodes(contentRoot);
        remaining = currentNodes.map(n => n.textContent || "").join("");
      }
    } else {
      // Replace first occurrence only
      const idx = fullText.indexOf(args.search);
      if (idx >= 0) {
        replaceInTextNodes(textNodes, idx, args.search.length, args.replace, format);
        replacements = 1;
      }
    }

    if (replacements === 0) {
      return { success: false, error: "Search text not found", replacements: 0, newLength: html.length };
    }

    const newHtml = serializeNoteHtml(doc);
    note.setNote(newHtml);
    await note.saveTx();

    return {
      success: true,
      replacements,
      newLength: newHtml.length,
    };
  },

  /**
   * Get the section structure of a note based on h1/h2/h3 headings.
   * Optionally filter by section title or heading level.
   */
  async getNoteSections(args: {
    noteId: number;
    sectionTitle?: string;
    headingLevel?: 1 | 2 | 3;
  }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    const html = note.getNote() || "";
    const { contentRoot } = parseNoteHtml(html);
    let sections = extractSections(contentRoot);

    // Optional heading level filter
    if (args.headingLevel) {
      sections = sections.filter(s => s.level === args.headingLevel);
    }

    // Optional title fuzzy match
    if (args.sectionTitle) {
      const lowerQuery = args.sectionTitle.toLowerCase();
      sections = sections.filter(
        s => s.title.toLowerCase().includes(lowerQuery),
      );
    }

    return {
      noteId: args.noteId,
      totalSections: sections.length,
      sections: sections.map(s => ({
        title: s.title,
        level: s.level,
        content: s.content,
        charCount: stripHtml(s.content).length,
      })),
    };
  },

  /**
   * Insert content relative to a heading in a note.
   * Supports inserting after, before, or replacing the section under a heading.
   */
  async insertAtHeading(args: {
    noteId: number;
    afterHeading: string;
    content: string;
    position?: "after" | "before" | "replace-section";
  }, context?: any): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    const html = note.getNote() || "";

    // Save version before modifying
    if (html) {
      await noteVersionStore.saveVersion(
        args.noteId,
        html,
        "ai",
        "insert-at-heading",
        context?.sessionId,
      );
    }

    const { doc, contentRoot } = parseNoteHtml(html);
    const sections = extractSections(contentRoot);

    // Find heading by fuzzy match
    const lowerQuery = args.afterHeading.toLowerCase();
    const match = sections.find(s => s.title.toLowerCase().includes(lowerQuery));
    if (!match) {
      return { success: false, error: `Heading "${args.afterHeading}" not found` };
    }

    const position = args.position || "after";
    const safeContent = sanitizeNoteHtml(args.content);

    // Parse the insertion content into DOM nodes
    const tempDiv = doc.createElement("div");
    tempDiv.innerHTML = safeContent;
    const insertNodes = Array.from(tempDiv.childNodes).filter((n): n is Node => n !== null);

    if (position === "replace-section") {
      // Delete all sibling nodes between this heading and the next same/higher-level heading
      const headingLevel = match.level;
      let sibling = match.headingNode.nextElementSibling;
      const toRemove: Element[] = [];

      while (sibling) {
        const tag = sibling.tagName;
        // Stop at a heading of same or higher level (lower number)
        if (tag === "H1" && headingLevel >= 1) break;
        if (tag === "H2" && headingLevel >= 2) break;
        if (tag === "H3" && headingLevel >= 3) break;
        toRemove.push(sibling);
        sibling = sibling.nextElementSibling;
      }

      for (const el of toRemove) {
        el.remove();
      }

      // Insert new content right after the heading
      for (const node of insertNodes) {
        match.headingNode.after(node);
      }
    } else if (position === "before") {
      // Insert content before the heading element
      for (const node of insertNodes) {
        match.headingNode.before(node);
      }
    } else {
      // "after" — insert content right after the heading element
      for (const node of insertNodes) {
        match.headingNode.after(node);
      }
    }

    const newHtml = serializeNoteHtml(doc);
    note.setNote(newHtml);
    await note.saveTx();

    return {
      success: true,
      matchedHeading: match.title,
      position,
      newLength: newHtml.length,
    };
  },

};

export default handlers;

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "");
}
