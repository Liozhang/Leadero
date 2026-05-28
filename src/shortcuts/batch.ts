import { ShortcutContext, ShortcutHandler } from "./types";
import { showBatchResult } from "./helpers";

export const batchShortcuts: Record<string, ShortcutHandler> = {
  batchNormalize: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.batchNormalizeMetadata({ itemIds: ids });
    await showBatchResult("Normalize Metadata", result);
  },

  batchCheckAttachments: async (ctx: ShortcutContext) => {
    const result = await ctx.executeSkill.batchCheckAttachments({ maxResults: 200 });
    const cw1 = await ctx.chatWindowManager.openChat();
    if (!cw1) return;
    await new Promise(r => setTimeout(r, 500));
    await cw1.addSystemMessage(
      `**Attachment Check Results**\n\n` +
      `Scanned: ${result.scanned} items\n` +
      `Issues found: ${result.problemItems.length}\n` +
      `  - Missing files: ${result.issues.missing}\n` +
      `  - Empty content type: ${result.issues.emptyType}\n\n` +
      (result.problemItems.length > 0
        ? result.problemItems.slice(0, 20).map((p: any) =>
            `- [${p.parentId}] ${p.parentTitle}: ${p.attachmentTitle} (${p.issues.join(", ")})`
          ).join("\n")
        : "No issues found.")
    );
  },

  batchRenameAttachments: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.batchRenameAttachments({ itemIds: ids });
    await showBatchResult("Rename Attachments", result);
  },

  mergeDuplicates: async (ctx: ShortcutContext) => {
    const result = await ctx.executeSkill.mergeAllDuplicates({ dryRun: true });
    const cw2 = await ctx.chatWindowManager.openChat();
    if (!cw2) return;
    await new Promise(r => setTimeout(r, 500));
    if (result.sets && result.sets.length > 0) {
      const list = result.sets.map((s: any) =>
        `Set ${s.setID}: ${s.items.map((i: any) => `[${i.id}] ${i.title} (${i.year || "N/A"})`).join(" / ")}`
      ).join("\n");
      await cw2.addSystemMessage(
        `**Duplicate Detection** (dry-run)\n\nFound ${result.total} duplicate sets:\n\n${list}\n\nTo merge, use: batch-merge-duplicates with dryRun=false`
      );
    } else {
      await cw2.addSystemMessage("**Duplicate Detection**: No duplicates found.");
    }
  },

  batchFormatCreators: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const Services = (globalThis as any).Services || (Zotero as any).Services;
    const formats = [
      { format: "last-first" as const, label: "LastName, FirstName (e.g. Smith, John)" },
      { format: "first-last" as const, label: "FirstName LastName (e.g. John Smith)" },
      { format: "initial-last" as const, label: "F. LastName (e.g. J. Smith)" },
    ];
    const formatLabels = formats.map(f => f.label);
    const choice = Services?.prompt?.select?.(
      null, "Leadero", "Choose creator name format:", formatLabels, {}
    );
    const selectedIndex = typeof choice?.value === "number" ? choice.value : 0;
    const selected = formats[selectedIndex];
    const result = await ctx.executeSkill.batchFormatCreators({ itemIds: ids, format: selected.format });
    await showBatchResult("Format Creators", result);
  },

  batchReplaceField: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw4 = await ctx.chatWindowManager.openChat();
    if (!cw4) return;
    await new Promise(r => setTimeout(r, 300));
    const itemTitles = ids.slice(0, 5).map(id => {
      const item = Zotero.Items.get(id);
      return `- [${id}] ${item ? item.getField("title") : "Unknown"}`;
    }).join("\n");
    await cw4.addSystemMessage(
      `**Batch Replace Field** — ${ids.length} item(s) selected:\n${itemTitles}${ids.length > 5 ? "\n..." : ""}\n\n` +
      "Please describe what you want to replace. For example:\n" +
      "- \"Replace 'old text' with 'new text' in the title field\"\n" +
      "- \"Change publicationTitle from 'Old Journal' to 'New Journal'\"\n\n" +
      "Available fields: title, abstractNote, DOI, url, publicationTitle, journalAbbreviation, volume, issue, pages, series, place, publisher"
    );
  },

  batchMoveAttachments: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw5 = await ctx.chatWindowManager.openChat();
    if (!cw5) return;
    await new Promise(r => setTimeout(r, 300));
    await cw5.addSystemMessage(
      `**Batch Move Attachments** — ${ids.length} item(s) selected.\n\n` +
      "Please choose a mode:\n" +
      "- **linked-to-embedded**: Convert linked files → stored copies in Zotero\n" +
      "- **embedded-to-linked**: Move stored copies → linked files (requires base directory)\n" +
      "- **relink**: Fix broken linked file paths\n\n" +
      "Example: \"Convert all linked-to-embedded\" or \"relink broken paths\""
    );
  },
};
