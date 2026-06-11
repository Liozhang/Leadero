import { ShortcutContext, ShortcutHandler } from "./types";

export const chatShortcuts: Record<string, ShortcutHandler> = {
  askLeadero: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    const cw = await ctx.chatWindowManager.openChat();
    if (cw) {
      await new Promise(r => setTimeout(r, 300));
      if (ids.length > 0) {
        await cw.addSystemMessage(
          `**Ask About ${ids.length} Item(s)** — Type your question in the chat.`
        );
      }
    }
  },

  // TODO: not implemented — only shows "coming soon" placeholder
  commandMode: async (ctx: ShortcutContext) => {
    const cw = await ctx.chatWindowManager.openChat();
    if (cw) {
      await new Promise(r => setTimeout(r, 300));
      await cw.addSystemMessage(
        "**Command Mode** — This feature is coming soon.\n\n" +
        "Command mode will allow you to type direct commands (e.g., `tag:add ML`, `export:bibtex`) " +
        "without natural language wrapping."
      );
    }
  },

  summarize: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const r = await ctx.executeSkill.summarizePaper({ itemId: id, mode: "extractive" });
      await cw.addSystemMessage(
        `**${r.title}** (${r.firstCreator}, ${r.date})\n\n${r.summary}`
      );
    }
  },

  // TODO: not implemented — only shows placeholder message, never calls executeSkill
  generateNotes: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 300));
    await cw.addSystemMessage(
      `**Generating notes for ${ids.length} item(s)...**\n\nPlease wait while I create reading notes.`
    );
  },

  findBacklinks: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      try {
        const r = await ctx.executeSkill.findItemBacklinks({ itemId: id });
        const count = (r as any).backlinks?.length ?? 0;
        await cw.addSystemMessage(
          `**${title}** — ${count} backlink(s) found.`
        );
      } catch (e: any) {
        await cw.addSystemMessage(`**${title}**: ${e.message}`);
      }
    }
  },

  importArticle: async (ctx: ShortcutContext) => {
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 300));
    await cw.addSystemMessage(
      "**Import Article** — Paste a DOI, arXiv ID, PMID, ISBN, or URL to import.\n\n" +
      "Examples:\n" +
      "- `10.1038/s41586-021-03819-2`\n" +
      "- `arXiv:2301.07041`\n" +
      "- `https://doi.org/...`"
    );
  },

  fulltextQA: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 300));
    await cw.addSystemMessage(
      "**Full-text Q&A** — Ask any question about the selected paper(s).\n\n" +
      "Type your question in the chat, e.g.:\n" +
      "- \"What methodology did they use?\"\n" +
      "- \"What are the main limitations?\"\n" +
      "- \"How does this compare to prior work?\""
    );
  },

  formatCitation: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 500));
    for (const id of ids.slice(0, 5)) {
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      try {
        const r = await ctx.executeSkill.formatCitation({ itemId: id });
        await cw.addSystemMessage(
          r.citation
            ? `**${title}**\n${r.citation}`
            : `**${title}**: Failed to generate citation.`
        );
      } catch (e: any) {
        await cw.addSystemMessage(`**${title}**: ${e.message}`);
      }
    }
  },

  generateBibliography: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 500));
    try {
      const r = await ctx.executeSkill.generateBibliography({ itemIds: ids });
      await cw.addSystemMessage(
        r.bibliography
          ? `**Bibliography** (${ids.length} items, APA)\n\n${r.bibliography}`
          : `**Bibliography**: Failed to generate.`
      );
    } catch (e: any) {
      await cw.addSystemMessage(`**Bibliography**: ${e.message}`);
    }
  },
};
