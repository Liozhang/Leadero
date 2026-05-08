import { ShortcutContext, ShortcutHandler } from "./types";

export const annotationShortcuts: Record<string, ShortcutHandler> = {
  syncAnnotationTags: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.syncAnnotationTagsToParent({ itemIds: ids, mode: "add" });
    const cw13 = await ctx.chatWindowManager.openChat();
    if (!cw13) return;
    await new Promise(r => setTimeout(r, 500));
    const lines = result.results.filter((r: any) => !r.error).map((r: any) => {
      const item = Zotero.Items.get(r.itemId);
      const title = item ? item.getField("title") : `Item ${r.itemId}`;
      const tags = r.newTags ? r.newTags.join(", ") : "";
      return tags ? `- **${title}**: +${tags}` : `- **${title}**: No new tags`;
    }).join("\n");
    await cw13.addSystemMessage(`**Sync Annotation Tags to Parent**\n\n${lines || "No changes needed."}`);
  },

  exportAnnotationsGrouped: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.exportAnnotationsGrouped({ itemIds: ids, groupBy: "color", format: "markdown" });
    const cw14 = await ctx.chatWindowManager.openChat();
    if (!cw14) return;
    await new Promise(r => setTimeout(r, 500));
    await cw14.addSystemMessage(`**Grouped Annotations** (by color, ${result.total} annotations)\n\n${result.content}`);
  },

  exportAnnotationsStructured: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.exportAnnotationsStructured({ itemIds: ids, format: "csv" });
    const cw15 = await ctx.chatWindowManager.openChat();
    if (!cw15) return;
    await new Promise(r => setTimeout(r, 500));
    await cw15.addSystemMessage(
      `**Structured Export** (${result.total} annotations)\n\nCSV preview (first 5 rows):\n${result.content.split("\n").slice(0, 6).join("\n")}\n\nFull export saved. Use the AI to export in other formats (markdown, json, tsv).`
    );
  },

  exportImageAnnotations: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.exportImageAnnotations({ itemIds: ids });
    const cw16 = await ctx.chatWindowManager.openChat();
    if (!cw16) return;
    await new Promise(r => setTimeout(r, 500));
    const lines = result.results.map((r: any) => {
      if (r.error) return `- Item ${r.itemId}: Error - ${r.error}`;
      return `- Item ${r.itemId}: ${r.exported} image notes created`;
    }).join("\n");
    await cw16.addSystemMessage(`**Export Image Annotations**\n\n${lines}`);
  },

  detectExternalAnnotations: async (ctx: ShortcutContext) => {
    const result = await ctx.executeSkill.detectExternalAnnotations({});
    const cw17 = await ctx.chatWindowManager.openChat();
    if (!cw17) return;
    await new Promise(r => setTimeout(r, 500));
    if (result.items.length === 0) {
      await cw17.addSystemMessage("**External Annotations**: No external annotations found in the 50 most recently modified items.");
    } else {
      const lines = result.items.map((i: any) =>
        `- **${i.title}**: ${i.externalCount} external annotation(s) by "${i.authorName}"`
      ).join("\n");
      await cw17.addSystemMessage(`**External Annotations Detected** (${result.total} items)\n\n${lines}`);
    }
  },
};
