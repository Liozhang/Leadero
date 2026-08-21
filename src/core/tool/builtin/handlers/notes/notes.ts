/** notes skill handlers. */

import {
  parseNoteHtml,
  serializeNoteHtml,
  collectTextNodes,
  replaceInTextNodes,
  extractSections,
  sanitizeNoteHtml,
} from "./noteHtmlUtils";
import noteVersionStore from "../../../../notes/NoteVersionStore";
import { noteMarkdownToHtml } from "../../../../../utils/markdown";
import { MathRenderer } from "../../../../utils/MathRenderer";

const handlers = {
  /**
   * `write-note` handler — note writing in one action-dispatch tool.
   * Absorbs create-note / replace-note-content / append-to-note /
   * replace-in-note / insert-at-heading / add-citation-to-note. Pure
   * delegation to the retained handlers (note versioning, citation rendering
   * and HTML pipelines stay inside them); the signal/context arg is passed
   * through unchanged.
   */
  async writeNote(args: {
    action: "create" | "replace" | "append" | "replaceIn" | "insertAtHeading" | "cite";
    content?: string;
    parentItemId?: number;
    noteId?: number;
    search?: string;
    replace?: string;
    replaceFormat?: "text" | "html";
    occurrence?: "first" | "all";
    afterHeading?: string;
    position?: string;
    itemId?: number;
    heading?: string;
    locator?: string;
    locatorLabel?: string;
  }, context?: any): Promise<any> {
    switch (args.action) {
      case "create":
        if (!args.content) throw new Error("content is required for action=create");
        return handlers.createNote({ content: args.content, parentItemId: args.parentItemId });
      case "replace":
        if (!args.noteId) throw new Error("noteId is required for action=replace");
        if (!args.content) throw new Error("content is required for action=replace");
        return handlers.replaceNoteContent({ noteId: args.noteId, content: args.content }, context);
      case "append":
        if (!args.noteId) throw new Error("noteId is required for action=append");
        if (!args.content) throw new Error("content is required for action=append");
        return handlers.appendToNote({ noteId: args.noteId, content: args.content }, context);
      case "replaceIn":
        if (!args.noteId) throw new Error("noteId is required for action=replaceIn");
        if (!args.search) throw new Error("search is required for action=replaceIn");
        if (args.replace === undefined) throw new Error("replace is required for action=replaceIn");
        return handlers.replaceInNote({
          noteId: args.noteId, search: args.search, replace: args.replace,
          replaceFormat: args.replaceFormat, occurrence: args.occurrence,
        } as any, context);
      case "insertAtHeading":
        if (!args.noteId) throw new Error("noteId is required for action=insertAtHeading");
        if (!args.afterHeading) throw new Error("afterHeading is required for action=insertAtHeading");
        if (!args.content) throw new Error("content is required for action=insertAtHeading");
        return handlers.insertAtHeading({
          noteId: args.noteId, afterHeading: args.afterHeading, content: args.content,
          position: args.position as any,
        }, context);
      case "cite":
        if (!args.noteId) throw new Error("noteId is required for action=cite");
        if (!args.itemId) throw new Error("itemId is required for action=cite");
        return handlers.addCitationToNote({
          noteId: args.noteId, itemId: args.itemId, position: args.position as any,
          heading: args.heading, locator: args.locator, locatorLabel: args.locatorLabel,
        } as any, context);
      default:
        throw new Error(
          `Unknown action "${args.action}". Use one of: create, replace, append, replaceIn, insertAtHeading, cite.`,
        );
    }
  },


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

  async replaceNoteContent(args: { noteId: number; content: string }, context?: any): Promise<any> {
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
        "replace-note-content",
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

  // deleteNote merged into the `trash` tool (handlers/library/manageTrash.ts)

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

    note.setNote(currentContent + "\n\n" + resolveCitationContent(args.content));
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
    const safeContent = resolveCitationContent(args.content);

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

  // ── Citation Operations ──────────────────────────────────────

  /**
   * Extract all Zotero-native citations from a note.
   * Pure code: DOMParser + querySelectorAll + Zotero.URI API.
   */
  async getNoteCitations(args: { noteId: number }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) throw new Error(`Note ${args.noteId} not found`);
    if (!note.isNote()) throw new Error(`Item ${args.noteId} is not a note`);

    const html = note.getNote() || "";
    if (!html) {
      return { noteId: args.noteId, totalCitations: 0, citations: [] };
    }

    const { contentRoot } = parseNoteHtml(html);
    const citationSpans = contentRoot.querySelectorAll('span.citation[data-citation]');

    const citations: any[] = [];

    for (const span of citationSpans) {
      const dataCitation = span.getAttribute("data-citation");
      if (!dataCitation) continue;

      try {
        const citation = JSON.parse(decodeURIComponent(dataCitation));
        const citationItems = citation.citationItems;
        if (!citationItems || citationItems.length === 0) continue;

        // Collect ALL URIs/IDs for this span (no dedup at span level)
        const itemIds: number[] = [];
        const uris: string[] = [];
        for (const ci of citationItems) {
          const uri = ci.uris?.[0];
          if (!uri) continue;
          uris.push(uri);

          const parsed = Zotero.URI.getURIItemLibraryKey(uri);
          if (parsed && parsed.libraryID != null && parsed.key) {
            const item = await Zotero.Items.getByLibraryAndKeyAsync(parsed.libraryID, parsed.key);
            if (item) itemIds.push(item.id);
          }
        }

        // Extract locator from properties
        const props = citation.properties || {};
        const locator = props.locator
          ? `${props.label || "p."} ${props.locator}`.trim()
          : undefined;

        citations.push({
          itemIds,
          uris,
          formatted: (span.textContent || "").trim(),
          locator,
          prefix: props.prefix || undefined,
          suffix: props.suffix || undefined,
        });
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\notes\notes: " + e);
        // Malformed data-citation JSON — skip
      }
    }

    return {
      noteId: args.noteId,
      totalCitations: citations.length,
      uniqueItemIds: [...new Set(citations.flatMap(c => c.itemIds))],
      citations,
    };
  },

  /**
   * Insert a Zotero-native citation span into a note.
   * Pure code: builds citation JSON → encodes → inserts into note DOM → updates data-citation-items.
   */
  async addCitationToNote(
    args: {
      noteId: number;
      itemId: number;
      position?: "end" | "after-heading";
      heading?: string;
      locator?: string;
    },
    context?: any,
  ): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) throw new Error(`Note ${args.noteId} not found`);
    if (!note.isNote()) throw new Error(`Item ${args.noteId} is not a note`);

    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    // Save version before modifying
    const currentHtml = note.getNote() || "";
    if (currentHtml) {
      await noteVersionStore.saveVersion(
        args.noteId,
        currentHtml,
        "ai",
        "add-citation-to-note",
        context?.sessionId,
      );
    }

    // Build citation JSON
    const uri = Zotero.URI.getItemURI(item);
    if (!uri) {
      return { success: false, error: "Cannot generate URI for item" };
    }

    let itemData: any;
    try {
      itemData = Zotero.Utilities.Item.itemToCSLJSON(item);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\notes\notes: " + e);
      return { success: false, error: `Cannot convert item ${args.itemId} to citation format` };
    }

    const properties: any = {};
    if (args.locator) {
      properties.label = (args as any).locatorLabel || "page";
      properties.locator = args.locator;
    }

    const citation = {
      citationItems: [{ uris: [uri] }],
      properties,
    };

    const encoded = encodeURIComponent(JSON.stringify(citation));

    // Get formatted display text (|| not ?? — empty string is also invalid)
    const formatted = Zotero.EditorInstanceUtilities?.formatCitation({
      citationItems: [{ uris: [uri], itemData }],
      properties,
    }) || (item.getField("title") || "").slice(0, 30);

    // Build citation span element
    const citationHtml = `<span class="citation" data-citation="${encoded}">${formatted}</span>`;

    const { doc, contentRoot } = parseNoteHtml(currentHtml);

    // Insert at specified position
    const position = args.position || "end";
    if (position === "after-heading" && args.heading) {
      const sections = extractSections(contentRoot);
      const lowerQuery = args.heading.toLowerCase();
      const match = sections.find(s => s.title.toLowerCase().includes(lowerQuery));
      if (!match) {
        return { success: false, error: `Heading "${args.heading}" not found` };
      }
      // Insert after the heading element
      const tempDiv = doc.createElement("div");
      tempDiv.innerHTML = citationHtml;
      for (const node of Array.from(tempDiv.childNodes)) {
        if (!node) continue;
        match.headingNode.after(node);
      }
    } else {
      // Default: append to end of note
      const tempDiv = doc.createElement("div");
      tempDiv.innerHTML = `<p>${citationHtml}</p>`;
      for (const node of Array.from(tempDiv.childNodes)) {
        if (!node) continue;
        contentRoot.appendChild(node);
      }
    }

    // Update data-citation-items container (Schema v2) via DOM attributes
    // instead of regex — avoids fragile string matching on serialized HTML.
    const allCitationSpans = contentRoot.querySelectorAll('span.citation[data-citation]');
    const citationItemsByUri = new Map<string, any>();

    for (const span of allCitationSpans) {
      const dataAttr = span.getAttribute("data-citation");
      if (!dataAttr) continue;
      try {
        const c = JSON.parse(decodeURIComponent(dataAttr));
        for (const ci of c.citationItems) {
          const u = ci.uris?.[0];
          if (u && !citationItemsByUri.has(u)) {
            const parsed = Zotero.URI.getURIItemLibraryKey(u);
            if (parsed && parsed.libraryID != null && parsed.key) {
              const ciItem = await Zotero.Items.getByLibraryAndKeyAsync(parsed.libraryID, parsed.key);
              if (ciItem) {
                let ciItemData: any;
                try {
                  ciItemData = Zotero.Utilities.Item.itemToCSLJSON(ciItem);
                } catch (e) {
                  Zotero.debug("[Leadero] src\core\tool\builtin\handlers\notes\notes: " + e);
                  continue;
                }
                citationItemsByUri.set(u, { uris: [u], itemData: ciItemData });
              }
            }
          }
        }
      } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\notes\notes: " + e);  /* skip malformed */ }
    }

    // Set data-citation-items directly on the contentRoot element (the Schema v2 <div>)
    // before serializing. This avoids the fragile regex approach entirely.
    if (citationItemsByUri.size > 0) {
      const aggregated = JSON.stringify([...citationItemsByUri.values()]);
      const encodedItems = encodeURIComponent(aggregated);

      if (contentRoot.tagName === "DIV") {
        contentRoot.setAttribute("data-citation-items", encodedItems);
        contentRoot.setAttribute("data-schema-version", "2");
      } else {
        // contentRoot is <body> (no existing wrapper) — wrap in a Schema v2 <div>
        const wrapper = doc.createElement("div");
        wrapper.setAttribute("data-schema-version", "2");
        wrapper.setAttribute("data-citation-items", encodedItems);
        wrapper.innerHTML = contentRoot.innerHTML;
        const body = doc.body;
        if (!body) return { success: false, error: 'Document has no body element' };
        body.appendChild(wrapper);
        body.removeChild(contentRoot as Element);
      }
    }

    const finalHtml = serializeNoteHtml(doc);
    note.setNote(finalHtml);
    await note.saveTx();

    return {
      success: true,
      noteId: args.noteId,
      citedItemId: args.itemId,
      uri,
      formatted,
      locator: args.locator,
      position,
      newLength: finalHtml.length,
    };
  },

};

export default handlers;

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "");
}

/**
 * Convert AI-generated content containing [[itemId:N]] citation markers
 * to Zotero-native HTML with proper citation spans.
 * If no citation markers are present, return the content as-is.
 */
function resolveCitationContent(content: string): string {
  let result: string;
  if (!/\[\[itemId:\d+\]\]/.test(content)) {
    result = sanitizeNoteHtml(content);
  } else {
    result = noteMarkdownToHtml(content);
  }
  // Render any remaining LaTeX that marked-katex missed
  try {
    result = MathRenderer.getInstance().renderText(result);
  } catch (e) {     Zotero.debug("[Leadero] src\core\tool\builtin\handlers\notes\notes: " + e);  /* MathRenderer may not be initialized in all contexts */ }
  return result;
}
