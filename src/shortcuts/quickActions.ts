import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection } from "./helpers";
import RetractionAdapter from "../core/zotero/retractionAdapter";
import { getString } from "../utils/locale";

export const quickActionShortcuts: Record<string, ShortcutHandler> = {
  checkRetraction: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw18 = await ctx.chatWindowManager.openChat();
    if (!cw18) return;
    await new Promise((r) => setTimeout(r, 500));
    const checkCount = Math.min(ids.length, 20);
    await cw18.addSystemMessage(
      `**${getString("quickaction-retraction-title")}** — ${getString("quickaction-retraction-checking", { args: { count: checkCount } })}\n`,
    );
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
    const retracted = retractionResults.filter((r) => r.isRetracted);
    const clean = retractionResults.filter((r) => !r.isRetracted && !r.error);
    let retMsg = getString("quickaction-retraction-summary", {
      args: {
        total: retractionResults.length,
        retracted: retracted.length,
        clean: clean.length,
      },
    });
    if (retracted.length > 0) {
      retMsg += `\n\n**${getString("quickaction-retraction-section")}:**\n`;
      retMsg += retracted
        .map((r) => `- [${r.id}] **${r.title}**: ${r.reason} (${r.source})`)
        .join("\n");
    } else {
      retMsg += `\n\n${getString("quickaction-retraction-all-clean")}`;
    }
    await cw18.addSystemMessage(retMsg);
  },
};
