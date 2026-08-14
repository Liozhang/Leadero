/** export tool handlers. */

import { toErrorMessage } from "../../../../../utils/error";

const handlers = {

  async exportDocx(args: { content: string; filename?: string }): Promise<any> {
    try {
      const { MarkdownToDocConverter } = await import("../../../../export/MarkdownToDocConverter");
      const { exportBinaryToFile } = await import("../../../../../utils/filePicker");

      const uint8array = await MarkdownToDocConverter.convert(args.content);
      const filePath = await exportBinaryToFile(
        uint8array,
        `${args.filename || "document"}.docx`,
      );

      if (!filePath) {
        return { success: false, error: "User cancelled save dialog" };
      }
      return { success: true, filePath };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e, "Failed to generate DOCX") };
    }
  },

  async exportFormattedDocx(args: { content: string; formatSpec?: string; filename?: string }): Promise<any> {
    try {
      const { AcademicDocConverter } = await import("../../../../export/AcademicDocConverter");
      const { exportBinaryToFile } = await import("../../../../../utils/filePicker");

      const uint8array = await AcademicDocConverter.convert(
        args.content,
        args.formatSpec,
      );
      const filePath = await exportBinaryToFile(
        uint8array,
        `${args.filename || "formatted-document"}.docx`,
      );

      if (!filePath) {
        return { success: false, error: "User cancelled save dialog" };
      }
      return {
        success: true,
        filePath,
        formatSpec: args.formatSpec || "default",
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e, "Failed to generate formatted DOCX") };
    }
  },

  async exportNotes(args: { itemId?: number; format?: "markdown" | "json" }): Promise<any> {
    // Dynamic import to get getNotes from items handler
    const itemsHandlers = (await import("../items")).default;
    const notes = await itemsHandlers.getItemNotes(args);

    if (args.format === "json") {
      return {
        format: "json",
        count: notes.length,
        data: JSON.stringify(notes, null, 2),
      };
    } else if (args.format === "markdown") {
      const md = notes
        .map((note: any) => {
          const date = new Date(note.dateAdded).toLocaleDateString();
          return `# Note (${date})\n\n${note.note}\n\n---\n`;
        })
        .join("\n");

      return {
        format: "markdown",
        count: notes.length,
        data: md,
      };
    } else {
      return {
        format: "text",
        count: notes.length,
        data: notes.map((n: any) => `[${n.dateAdded}] ${n.note}`).join("\n\n"),
      };
    }
  },

  async formatCitation(args: { itemId: number; style?: string }): Promise<{ success: boolean; citation?: string; error?: string }> {
    try {
      const CiteManager = (await import("../../../../citation/CiteManager")).default;
      const citation = await CiteManager.makeCitation(args.itemId, args.style || "apa");
      return { success: !!citation, citation };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e, "Citation generation failed") };
    }
  },

  async generateBibliography(args: { itemIds: number[] | string; style?: string }): Promise<{ success: boolean; bibliography?: string; error?: string }> {
    try {
      const CiteManager = (await import("../../../../citation/CiteManager")).default;
      const ids: number[] = typeof args.itemIds === "string"
        ? args.itemIds.split(",").map(s => parseInt(s.trim())).filter((n): n is number => !isNaN(n))
        : args.itemIds;
      if (ids.length === 0) return { success: false, error: "No valid item IDs" };
      const bibliography = await CiteManager.makeBibliography(ids, args.style || "apa");
      return { success: !!bibliography, bibliography };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e, "Bibliography generation failed") };
    }
  },

  async exportCitations(args: { itemIds: number[]; style?: string; format?: "text" | "html" | "rtf" }): Promise<any> {
    try {
      const CiteManager = (await import("../../../../citation/CiteManager")).default;
      if (args.itemIds.length === 0) return { success: false, error: "No valid item IDs" };
      const citations = await CiteManager.exportCitations(args.itemIds, args.style || "apa", args.format || "text");
      if (!citations) return { success: false, error: "Export produced empty result" };
      return { success: true, citations, format: args.format || "text" };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e, "Citation export failed") };
    }
  },

  async exportBibtex(args: { itemIds: number[] | string }): Promise<{ success: boolean; bibtex?: string; error?: string }> {
    try {
      const ids: number[] = typeof args.itemIds === "string"
        ? args.itemIds.split(",").map(s => parseInt(s.trim())).filter((n): n is number => !isNaN(n))
        : args.itemIds;
      if (ids.length === 0) return { success: false, error: "No valid item IDs" };

      const items = ids.map(id => Zotero.Items.get(id)).filter(Boolean) as Zotero.Item[];

      // Try Zotero's built-in export translator
      try {
        const QuickCopy = (Zotero as any).QuickCopy;
        if (QuickCopy && QuickCopy.getContentFromItems) {
          const result = await QuickCopy.getContentFromItems(items, "biblatex", "bib");
          if (result && result.length > 0 && result[0][1]) {
            return { success: true, bibtex: result.map((r: any) => r[1]).join("\n\n") };
          }
        }
      } catch {
        // Fall through to manual generation
      }

      // Fallback: manual BibTeX generation
      const entries = items.map(item => {
        const creators = item.getCreators() || [];
        const authorTypeId = (Zotero as any).CreatorTypes.getID("author");
        const authors = creators
          .filter((c: any) => c.creatorTypeID === authorTypeId)
          .map((c: any) => `${c.lastName}, ${c.firstName}`)
          .join(" and ");
        const year = (item.getField("date") || "").match(/\d{4}/)?.[0] || "";
        const title = item.getField("title") || "";
        const journal = item.getField("publicationTitle") || "";
        const volume = item.getField("volume") || "";
        const issue = item.getField("issue") || "";
        const pages = item.getField("pages") || "";
        const doi = item.getField("DOI") || "";
        const itemType = Zotero.ItemTypes.getName(item.itemTypeID) || "journalArticle";

        const firstAuthor = creators[0]?.lastName || "unknown";
        const citeKey = `${firstAuthor.toLowerCase()}${year}`.replace(/[^a-z0-9]/g, "");

        const typeMap: Record<string, string> = {
          journalArticle: "article",
          conferencePaper: "inproceedings",
          book: "book",
          bookChapter: "incollection",
          thesis: "phdthesis",
          preprint: "misc",
          webpage: "misc",
          report: "techreport",
        };
        const bibType = typeMap[itemType] || "misc";

        // L-35: escape BibTeX metacharacters — a `}` in a field value (titles
        // come from external metadata) used to truncate the entry and inject
        // arbitrary fields/macros that expand on the victim's LaTeX install.
        const esc = (v: string) => v.replace(/([{}\\])/g, "\\$1");
        let entry = `@${bibType}{${citeKey},\n  title = {${esc(title)}},\n`;
        if (authors) entry += `  author = {${esc(authors)}},\n`;
        if (journal) entry += `  journal = {${esc(journal)}},\n`;
        if (year) entry += `  year = {${esc(year)}},\n`;
        if (volume) entry += `  volume = {${esc(volume)}},\n`;
        if (issue) entry += `  number = {${esc(issue)}},\n`;
        if (pages) entry += `  pages = {${esc(pages)}},\n`;
        if (doi) entry += `  doi = {${esc(doi)}},\n`;
        entry += "}";
        return entry;
      });

      return { success: true, bibtex: entries.join("\n\n") };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e, "BibTeX export failed") };
    }
  },

};

export default handlers;
