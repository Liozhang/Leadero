/** export skill handlers. */

const handlers = {

  async exportDocx(args: { content: string; filename?: string }): Promise<any> {
    try {
      const { MarkdownToDocConverter } = await import("../../../export/MarkdownToDocConverter");
      const { exportBinaryToFile } = await import("../../../../utils/filePicker");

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
      return { success: false, error: e.message || "Failed to generate DOCX" };
    }
  },

  async exportNotes(args: { itemId?: number; format?: "markdown" | "json" }): Promise<any> {
    // Dynamic import to get getNotes from items handler
    const itemsHandlers = (await import("./items")).default;
    const notes = await itemsHandlers.getNotes(args);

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

  async formatCitation(args: { itemId: number; style?: string }): Promise<{ success: boolean; citation?: string }> {
    try {
      const CiteManager = (await import("../../../cite/CiteManager")).default;
      const citation = await CiteManager.makeCitation(args.itemId, args.style || "apa");
      return { success: !!citation, citation };
    } catch {
      return { success: false };
    }
  },

  async generateBibliography(args: { itemIds: number[] | string; style?: string }): Promise<{ success: boolean; bibliography?: string }> {
    try {
      const CiteManager = (await import("../../../cite/CiteManager")).default;
      const ids: number[] = typeof args.itemIds === "string"
        ? args.itemIds.split(",").map(s => parseInt(s.trim())).filter((n): n is number => !isNaN(n))
        : args.itemIds;
      if (ids.length === 0) return { success: false };
      const bibliography = await CiteManager.makeBibliography(ids, args.style || "apa");
      return { success: !!bibliography, bibliography };
    } catch {
      return { success: false };
    }
  },

};

export default handlers;
