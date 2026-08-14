import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection } from "./helpers";

export const annotationShortcuts: Record<string, ShortcutHandler> = {
  syncAnnotationTags: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.syncAnnotationTagsToParent({
      itemIds: ids,
      mode: "add",
    });
    const cw13 = await ctx.chatWindowManager.openChat();
    if (!cw13) return;
    await new Promise((r) => setTimeout(r, 500));
    const lines = result.results
      .filter((r: any) => !r.error)
      .map((r: any) => {
        const item = Zotero.Items.get(r.itemId);
        const title = item ? item.getField("title") : `Item ${r.itemId}`;
        const tags = r.newTags ? r.newTags.join(", ") : "";
        return tags
          ? `- **${title}**: +${tags}`
          : `- **${title}**: No new tags`;
      })
      .join("\n");
    await cw13.addSystemMessage(
      `**Sync Annotation Tags to Parent**\n\n${lines || "No changes needed."}`,
    );
  },

  exportAnnotationsGrouped: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.exportAnnotationsGrouped({
      itemIds: ids,
      groupBy: "color",
      format: "markdown",
    });
    const cw14 = await ctx.chatWindowManager.openChat();
    if (!cw14) return;
    await new Promise((r) => setTimeout(r, 500));
    await cw14.addSystemMessage(
      `**Grouped Annotations** (by color, ${result.total} annotations)\n\n${result.content}`,
    );
  },

  exportImageAnnotations: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.exportImageAnnotations({
      itemIds: ids,
    });
    const cw16 = await ctx.chatWindowManager.openChat();
    if (!cw16) return;
    await new Promise((r) => setTimeout(r, 500));
    const lines = result.results
      .map((r: any) => {
        if (r.error) return `- Item ${r.itemId}: Error - ${r.error}`;
        return `- Item ${r.itemId}: ${r.exported} image notes created`;
      })
      .join("\n");
    await cw16.addSystemMessage(`**Export Image Annotations**\n\n${lines}`);
  },
};
