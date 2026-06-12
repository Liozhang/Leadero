import { ShortcutContext, ShortcutHandler } from "./types";
import RetractionAdapter from "../core/zotero/retractionAdapter";

export const quickActionShortcuts: Record<string, ShortcutHandler> = {
  checkRetraction: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw18 = await ctx.chatWindowManager.openChat();
    if (!cw18) return;
    await new Promise(r => setTimeout(r, 500));
    await cw18.addSystemMessage(`**Retraction Check** — checking ${Math.min(ids.length, 20)} item(s)...\n`);
    const retractionResults: any[] = [];
    for (const id of ids.slice(0, 20)) {
      try {
        const r = await RetractionAdapter.checkItem(id);
        const item = Zotero.Items.get(id);
        retractionResults.push({
          id,
          title: item ? item.getField("title") : `Item ${id}`,
          isRetracted: r.isRetracted,
          reason: r.reason,
          source: r.source,
        });
      } catch (e: any) {
        retractionResults.push({ id, error: e.message });
      }
    }
    const retracted = retractionResults.filter(r => r.isRetracted);
    const clean = retractionResults.filter(r => !r.isRetracted && !r.error);
    let retMsg = `Checked: ${retractionResults.length} | Retracted: ${retracted.length} | Clean: ${clean.length}`;
    if (retracted.length > 0) {
      retMsg += `\n\n**Retracted:**\n`;
      retMsg += retracted.map(r =>
        `- [${r.id}] **${r.title}**: ${r.reason} (${r.source})`
      ).join("\n");
    } else {
      retMsg += `\n\nAll checked items are clean.`;
    }
    await cw18.addSystemMessage(retMsg);
  },

};
