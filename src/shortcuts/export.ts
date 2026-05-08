import { ShortcutContext, ShortcutHandler } from "./types";

export const exportShortcuts: Record<string, ShortcutHandler> = {
  exportNoteAsDocx: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const { MarkdownToDocConverter } = await import("../core/export/MarkdownToDocConverter");
    const { exportBinaryToFile } = await import("../utils/filePicker");
    for (const id of ids.slice(0, 10)) {
      try {
        const item = Zotero.Items.get(id);
        if (!item || !item.isNote()) continue;
        const noteContent = item.getNote() || "";
        const uint8array = await MarkdownToDocConverter.convert(noteContent);
        const filePath = await exportBinaryToFile(uint8array, `${item.getField("title") || "note"}.docx`);
        const cw21 = await ctx.chatWindowManager.openChat();
        if (cw21) {
          await new Promise(r => setTimeout(r, 300));
          await cw21.addSystemMessage(filePath
            ? `**Export Note**: Saved as \`${filePath}\``
            : `**Export Note**: Cancelled.`);
        }
      } catch (e: any) {
        const cw22 = await ctx.chatWindowManager.openChat();
        if (cw22) {
          await new Promise(r => setTimeout(r, 300));
          await cw22.addSystemMessage(`**Export Note**: Failed — ${e.message}`);
        }
      }
    }
  },

  exportNotes: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cwEN = await ctx.chatWindowManager.openChat();
    if (!cwEN) return;
    await new Promise(r => setTimeout(r, 500));
    try {
      const result = await ctx.executeSkill.exportNotes({ itemId: ids[0], format: "markdown" });
      const content = (result as any).content ?? (result as any).notes ?? "";
      await cwEN.addSystemMessage(`**Export Notes**\n\n${String(content).slice(0, 3000)}${String(content).length > 3000 ? "\n\n(truncated — use AI to export full content)" : ""}`);
    } catch (e: any) {
      await cwEN.addSystemMessage(`**Export Notes**: Failed — ${e.message}`);
    }
  },

  exportBibtex: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cwEB = await ctx.chatWindowManager.openChat();
    if (!cwEB) return;
    await new Promise(r => setTimeout(r, 500));
    try {
      const result = await ctx.executeSkill.exportBibtex({ itemIds: ids });
      const bibtex = (result as any).bibtex ?? "";
      await cwEB.addSystemMessage(`**BibTeX Export** (${ids.length} items)\n\n\`\`\`bibtex\n${bibtex.slice(0, 3000)}${bibtex.length > 3000 ? "\n... (truncated)" : ""}\n\`\`\``);
    } catch (e: any) {
      await cwEB.addSystemMessage(`**BibTeX Export**: Failed — ${e.message}`);
    }
  },
};
