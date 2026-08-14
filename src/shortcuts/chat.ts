import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection } from "./helpers";
import { getString } from "../utils/locale";

export const chatShortcuts: Record<string, ShortcutHandler> = {
  askLeadero: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    const cw = await ctx.chatWindowManager.openChat();
    if (cw) {
      await new Promise((r) => setTimeout(r, 300));
      if (ids.length > 0) {
        await cw.addSystemMessage(
          `**${getString("shortcut-ask-about", { args: { count: ids.length } })}** — ${getString("shortcut-ask-about-hint")}`,
        );
      }
    }
  },

  summarize: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise((r) => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const r = await ctx.executeTool.summarizePaper({
        itemId: id,
        mode: "extractive",
      });
      await cw.addSystemMessage(
        `**${r.title}** (${r.firstCreator}, ${r.date})\n\n${r.summary}`,
      );
    }
  },

  findBacklinks: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise((r) => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      try {
        const r = await ctx.executeTool.findItemBacklinks({ itemId: id });
        const count = (r as any).backlinks?.length ?? 0;
        await cw.addSystemMessage(`**${title}** — ${count} backlink(s) found.`);
      } catch (e: any) {
        await cw.addSystemMessage(`**${title}**: ${e.message}`);
      }
    }
  },

  importArticle: async (ctx: ShortcutContext) => {
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise((r) => setTimeout(r, 300));
    await cw.addSystemMessage(
      `**${getString("shortcut-import-article")}** — ${getString("shortcut-import-article-hint")}\n\n` +
        `${getString("shortcut-import-examples")}:\n` +
        "- `10.1038/s41586-021-03819-2`\n" +
        "- `arXiv:2301.07041`\n" +
        "- `https://doi.org/...`",
    );
  },

  fulltextQA: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise((r) => setTimeout(r, 300));
    await cw.addSystemMessage(
      `**${getString("shortcut-fulltext-qa")}** — ${getString("shortcut-fulltext-qa-hint")}\n\n` +
        "Type your question in the chat, e.g.:\n" +
        '- "What methodology did they use?"\n' +
        '- "What are the main limitations?"\n' +
        '- "How does this compare to prior work?"',
    );
  },

  formatCitation: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise((r) => setTimeout(r, 500));
    for (const id of ids.slice(0, 5)) {
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      try {
        const r = await ctx.executeTool.formatCitation({ itemId: id });
        await cw.addSystemMessage(
          r.citation
            ? `**${title}**\n${r.citation}`
            : `**${title}**: ${getString("shortcut-citation-failed")}`,
        );
      } catch (e: any) {
        await cw.addSystemMessage(`**${title}**: ${e.message}`);
      }
    }
  },

  generateBibliography: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise((r) => setTimeout(r, 500));
    try {
      const r = await ctx.executeTool.generateBibliography({ itemIds: ids });
      await cw.addSystemMessage(
        r.bibliography
          ? `**${getString("shortcut-bibliography")}** ${getString("shortcut-bibliography-items", { args: { count: ids.length } })}\n\n${r.bibliography}`
          : `**${getString("shortcut-bibliography")}**: ${getString("shortcut-bibliography-failed")}`,
      );
    } catch (e: any) {
      await cw.addSystemMessage(
        `**${getString("shortcut-bibliography")}**: ${e.message}`,
      );
    }
  },
};
