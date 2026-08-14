import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection } from "./helpers";
import { getString } from "../utils/locale";

export const exportShortcuts: Record<string, ShortcutHandler> = {
  exportNoteAsDocx: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const { MarkdownToDocConverter } =
      await import("../core/export/MarkdownToDocConverter");
    const { exportBinaryToFile } = await import("../utils/filePicker");
    for (const id of ids.slice(0, 10)) {
      try {
        const item = Zotero.Items.get(id);
        if (!item || !item.isNote()) continue;
        const noteContent = item.getNote() || "";
        const uint8array = await MarkdownToDocConverter.convert(noteContent);
        const filePath = await exportBinaryToFile(
          uint8array,
          `${item.getField("title") || "note"}.docx`,
        );
        const cw21 = await ctx.chatWindowManager.openChat();
        if (cw21) {
          await new Promise((r) => setTimeout(r, 300));
          await cw21.addSystemMessage(
            filePath
              ? `**${getString("export-note-title")}**: ${getString("export-note-saved", { args: { path: filePath } })}`
              : `**${getString("export-note-title")}**: ${getString("export-note-cancelled")}.`,
          );
        }
      } catch (e: any) {
        const cw22 = await ctx.chatWindowManager.openChat();
        if (cw22) {
          await new Promise((r) => setTimeout(r, 300));
          await cw22.addSystemMessage(
            `**${getString("export-note-title")}**: ${getString("export-failed", { args: { error: e.message } })}`,
          );
        }
      }
    }
  },

  exportNotes: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cwEN = await ctx.chatWindowManager.openChat();
    if (!cwEN) return;
    await new Promise((r) => setTimeout(r, 500));
    try {
      const result = await ctx.executeTool.exportNotes({
        itemId: ids[0],
        format: "markdown",
      });
      const content = (result as any).content ?? (result as any).notes ?? "";
      await cwEN.addSystemMessage(
        `**${getString("export-notes-title")}**\n\n${String(content).slice(0, 3000)}${String(content).length > 3000 ? `\n\n${getString("export-notes-truncated")}` : ""}`,
      );
    } catch (e: any) {
      await cwEN.addSystemMessage(
        `**${getString("export-notes-title")}**: ${getString("export-failed", { args: { error: e.message } })}`,
      );
    }
  },

  exportBibtex: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cwEB = await ctx.chatWindowManager.openChat();
    if (!cwEB) return;
    await new Promise((r) => setTimeout(r, 500));
    try {
      const result = await ctx.executeTool.exportBibtex({ itemIds: ids });
      const bibtex = (result as any).bibtex ?? "";
      await cwEB.addSystemMessage(
        `**${getString("export-bibtex-title")}** ${getString("export-bibtex-items", { args: { count: ids.length } })}\n\n\`\`\`bibtex\n${bibtex.slice(0, 3000)}${bibtex.length > 3000 ? `\n${getString("export-bibtex-truncated")}` : ""}\n\`\`\``,
      );
    } catch (e: any) {
      await cwEB.addSystemMessage(
        `**${getString("export-bibtex-title")}**: ${getString("export-failed", { args: { error: e.message } })}`,
      );
    }
  },
};
