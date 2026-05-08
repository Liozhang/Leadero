import { ShortcutContext, ShortcutHandler } from "./types";
import RetractionAdapter from "../core/zotero/retractionAdapter";
import DuplicateAdapter from "../core/zotero/duplicateAdapter";

export const quickActionShortcuts: Record<string, ShortcutHandler> = {
  checkRetraction: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw18 = await ctx.chatWindowManager.openChat();
    if (!cw18) return;
    await new Promise(r => setTimeout(r, 500));
    await cw18.addSystemMessage(`**Retraction Check** — checking ${Math.min(ids.length, 20)} item(s)...\n`);
    await RetractionAdapter.checkItem(ids[0]); // triggers init internally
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

  findPdf: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw19 = await ctx.chatWindowManager.openChat();
    if (!cw19) return;
    await new Promise(r => setTimeout(r, 500));
    await cw19.addSystemMessage(`**Finding PDFs** for ${Math.min(ids.length, 5)} item(s)...\n`);
    for (const id of ids.slice(0, 5)) {
      try {
        const result = await ctx.executeSkill.findAndAttachPDF({ itemId: id });
        const item = Zotero.Items.get(id);
        const title = item ? item.getField("title") : `Item ${id}`;
        if (result.success) {
          await cw19.addSystemMessage(`- [${id}] **${title}**: PDF attached`);
        } else {
          await cw19.addSystemMessage(`- [${id}] **${title}**: ${result.reason || "PDF not found"}`);
        }
      } catch (e: any) {
        await cw19.addSystemMessage(`- [${id}] Error: ${e.message}`);
      }
    }
  },

  libraryHealthCheck: async (ctx: ShortcutContext) => {
    const cw20 = await ctx.chatWindowManager.openChat();
    if (!cw20) return;
    await new Promise(r => setTimeout(r, 500));

    // 1. Duplicate detection
    await cw20.addSystemMessage("**Library Health Check**\n\n**1/4 Duplicates...**");
    try {
      const dupResult = await DuplicateAdapter.findDuplicates(0, 50);
      if (dupResult.length === 0) {
        await cw20.addSystemMessage("  No duplicates found.");
      } else {
        const list = dupResult.slice(0, 10).map((s: any) =>
          `  Set ${s.setID}: ${s.items.map((i: any) => `[${i.id}] ${i.title}`).join(" / ")}`
        ).join("\n");
        await cw20.addSystemMessage(`  Found ${dupResult.length} duplicate set(s):\n${list}${dupResult.length > 10 ? "\n  ..." : ""}`);
      }
    } catch (e: any) {
      await cw20.addSystemMessage(`  Failed: ${e.message}`);
    }

    // 2. Missing PDFs
    await cw20.addSystemMessage("\n**2/4 Missing PDFs...**");
    try {
      const missResult = await ctx.executeSkill.listMissingPdfs({ maxResults: 20 });
      if (missResult.total === 0) {
        await cw20.addSystemMessage("  All items have PDFs.");
      } else {
        const list = missResult.items.slice(0, 10).map((i: any) =>
          `  - [${i.id}] ${i.title} (${i.firstCreator}, ${i.year || "N/A"})`
        ).join("\n");
        await cw20.addSystemMessage(`  ${missResult.total} item(s) missing PDFs:\n${list}${missResult.total > 10 ? "\n  ..." : ""}`);
      }
    } catch (e: any) {
      await cw20.addSystemMessage(`  Failed: ${e.message}`);
    }

    // 3. Attachment health
    await cw20.addSystemMessage("\n**3/4 Attachment Health...**");
    try {
      const attResult = await ctx.executeSkill.batchCheckAttachments({ maxResults: 100 });
      if (attResult.problemItems.length === 0) {
        await cw20.addSystemMessage("  All attachments are healthy.");
      } else {
        const list = attResult.problemItems.slice(0, 10).map((p: any) =>
          `  - [${p.parentId}] ${p.parentTitle}: ${p.issues.join(", ")}`
        ).join("\n");
        await cw20.addSystemMessage(
          `  ${attResult.problemItems.length} issue(s) (missing: ${attResult.issues.missing}, empty type: ${attResult.issues.emptyType}):\n${list}${attResult.problemItems.length > 10 ? "\n  ..." : ""}`
        );
      }
    } catch (e: any) {
      await cw20.addSystemMessage(`  Failed: ${e.message}`);
    }

    // 4. Retraction scan
    await cw20.addSystemMessage("\n**4/4 Retractions...**");
    try {
      const retResult = await RetractionAdapter.scanLibrary(0);
      if (retResult.retracted === 0) {
        await cw20.addSystemMessage("  No retracted items found.");
      } else {
        const list = retResult.items.slice(0, 10).map((i: any) =>
          `  - [${i.id}] ${i.title} (${i.doi || "no DOI"}): ${i.reason}`
        ).join("\n");
        await cw20.addSystemMessage(`  ${retResult.retracted} retracted item(s):\n${list}${retResult.retracted > 10 ? "\n  ..." : ""}`);
      }
    } catch (e: any) {
      await cw20.addSystemMessage(`  Failed: ${e.message}`);
    }

    await cw20.addSystemMessage("\n**Health check complete.**");
  },
};
