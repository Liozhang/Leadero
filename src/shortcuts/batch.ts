import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection, showBatchResult } from "./helpers";
import { getString } from "../utils/locale";
import { toErrorMessage } from "../utils/error";

export const batchShortcuts: Record<string, ShortcutHandler> = {
  batchNormalize: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.batchNormalizeMetadata({
      itemIds: ids,
    });
    await showBatchResult(getString("batch-title-normalize"), result);
  },

  batchCheckAttachments: async (ctx: ShortcutContext) => {
    const result = await ctx.executeTool.batchCheckAttachments({
      maxResults: 200,
    });
    const cw1 = await ctx.chatWindowManager.openChat();
    if (!cw1) return;
    await new Promise((r) => setTimeout(r, 500));
    await cw1.addSystemMessage(
      `**${getString("batch-attachment-check-title")}**\n\n` +
        `${getString("batch-attachment-check-scanned", { args: { count: result.scanned } })}\n` +
        `${getString("batch-attachment-check-issues", { args: { count: result.problemItems.length } })}\n` +
        `  - ${getString("batch-attachment-check-missing", { args: { count: result.issues.missing } })}\n` +
        `  - ${getString("batch-attachment-check-empty-type", { args: { count: result.issues.emptyType } })}\n\n` +
        (result.problemItems.length > 0
          ? result.problemItems
              .slice(0, 20)
              .map(
                (p: any) =>
                  `- [${p.parentId}] ${p.parentTitle}: ${p.attachmentTitle} (${p.issues.join(", ")})`,
              )
              .join("\n")
          : getString("batch-attachment-check-none")),
    );
  },

  batchRenameAttachments: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.batchRenameAttachments({
      itemIds: ids,
    });
    await showBatchResult(getString("batch-title-rename"), result);
  },

  mergeDuplicates: async (ctx: ShortcutContext) => {
    const result = await ctx.executeTool.mergeAllDuplicates({ dryRun: true });
    const cw2 = await ctx.chatWindowManager.openChat();
    if (!cw2) return;
    await new Promise((r) => setTimeout(r, 500));
    if (result.sets && result.sets.length > 0) {
      const list = result.sets
        .map(
          (s: any) =>
            `Set ${s.setID}: ${s.items.map((i: any) => `[${i.id}] ${i.title} (${i.year || "N/A"})`).join(" / ")}`,
        )
        .join("\n");
      await cw2.addSystemMessage(
        `**${getString("batch-duplicate-detect-title")}**\n\n${getString("batch-duplicate-detect-found", { args: { count: result.total } })}\n\n${list}\n\n${getString("ux3-menu-duplicates-merge-hint" as any)}`,
      );
    } else {
      await cw2.addSystemMessage(
        `**${getString("batch-duplicate-detect-title")}**: ${getString("batch-duplicate-detect-none")}`,
      );
    }
  },

  batchFormatCreators: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const Services = (globalThis as any).Services || (Zotero as any).Services;
    const formats = [
      {
        format: "last-first" as const,
        label: getString("batch-format-creators-option-last-first"),
      },
      {
        format: "first-last" as const,
        label: getString("batch-format-creators-option-first-last"),
      },
      {
        format: "initial-last" as const,
        label: getString("batch-format-creators-option-initial-last"),
      },
    ];
    const formatLabels = formats.map((f) => f.label);
    const choice = Services?.prompt?.select?.(
      null,
      "Leadero",
      getString("batch-format-creators-prompt"),
      formatLabels,
      {},
    );
    const selectedIndex = typeof choice?.value === "number" ? choice.value : 0;
    const selected = formats[selectedIndex];
    const result = await ctx.executeTool.batchFormatCreators({
      itemIds: ids,
      format: selected.format,
    });
    await showBatchResult(getString("batch-title-format-creators"), result);
  },

  deduplicatePdfs: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;

    // 进度反馈:先发"正在扫描"消息
    const cw0 = await ctx.openChatAndReady();
    if (!cw0) return;

    try {
      await cw0.addSystemMessage(
        getString("deduplicate-pdfs-scan-start", {
          args: { count: ids.length },
        }),
      );

      // 扫描(用 dryRun=true 走 tool 路径,统一返回结构)
      const scanResult = await ctx.executeTool.batchDeduplicatePdfs({
        itemIds: ids,
        dryRun: true,
      });

      // 收集所有 set
      const allSets: Array<{ itemId: number; itemTitle: string; set: any }> =
        [];
      for (const r of scanResult.results) {
        if (r.dryRun && r.sets) {
          for (const set of r.sets) {
            allSets.push({
              itemId: r.itemId,
              itemTitle: r.itemTitle || "",
              set,
            });
          }
        }
      }

      if (allSets.length === 0) {
        await cw0.addSystemMessage(
          `**${getString("deduplicate-pdfs-result-title")}**\n\n${getString("deduplicate-pdfs-no-duplicates", { args: { count: ids.length } })}`,
        );
        return;
      }

      // 构造 confirm 对话框文本
      const totalMigrated = allSets.reduce(
        (s, x) => s + x.set.migratedCount,
        0,
      );
      const totalSkipped = allSets.reduce((s, x) => s + x.set.skippedCount, 0);
      const itemGroups = new Map<string, typeof allSets>();
      for (const entry of allSets) {
        const key = entry.itemTitle || `Item ${entry.itemId}`;
        if (!itemGroups.has(key)) itemGroups.set(key, []);
        itemGroups.get(key)!.push(entry);
      }

      const MAX_GROUPS_IN_DIALOG = 20;
      const groupEntries = [...itemGroups.entries()];
      const shownGroups = groupEntries.slice(0, MAX_GROUPS_IN_DIALOG);
      const hiddenCount = groupEntries.length - shownGroups.length;

      const skippedClause =
        totalSkipped > 0
          ? getString("deduplicate-pdfs-skipped-clause", {
              args: { count: totalSkipped },
            })
          : "";
      const bodyLines: string[] = [
        getString("deduplicate-pdfs-confirm-summary", {
          args: {
            sets: allSets.length,
            items: itemGroups.size,
            annots: totalMigrated,
            skippedClause,
            pdfs: allSets.length,
          },
        }),
        "",
      ];
      for (const [itemTitle, entries] of shownGroups) {
        bodyLines.push(`─ ${itemTitle} ─`);
        for (const entry of entries) {
          bodyLines.push(
            getString("deduplicate-pdfs-confirm-row-keep", {
              args: { name: entry.set.keep.title },
            }),
          );
          bodyLines.push(
            getString("deduplicate-pdfs-confirm-row-remove", {
              args: { name: entry.set.remove.title },
            }),
          );
          bodyLines.push(
            getString("deduplicate-pdfs-confirm-row-detail", {
              args: {
                migrated: entry.set.migratedCount,
                skipped: entry.set.skippedCount,
              },
            }),
          );
        }
      }
      if (hiddenCount > 0) {
        bodyLines.push(
          getString("deduplicate-pdfs-confirm-groups-overflow", {
            args: { total: groupEntries.length, hidden: hiddenCount },
          }),
        );
      }

      // 弹 XUL confirm
      const Services = (globalThis as any).Services || (Zotero as any).Services;
      const win = (Zotero as any).getMainWindow?.() || window;
      const confirm = Services.prompt.confirm(
        win,
        getString("deduplicate-pdfs-confirm-title"),
        bodyLines.join("\n"),
      );
      if (!confirm) {
        await cw0.addSystemMessage(
          `**${getString("deduplicate-pdfs-cancelled")}**`,
        );
        return;
      }

      // 执行 — 结果直接发到 cw0(不用 showBatchResult,因为它会打开新窗口导致消息分叉)
      const execResult = await ctx.executeTool.batchDeduplicatePdfs({
        itemIds: ids,
        dryRun: false,
      });
      const failed = execResult.results.filter((r: any) => !r.success).length;
      await cw0.addSystemMessage(
        `**${getString("deduplicate-pdfs-result-title")}**\n\n` +
          getString("deduplicate-pdfs-result-summary", {
            args: {
              total: execResult.total,
              succeeded: execResult.succeeded,
              failed: execResult.failed,
            },
          }) +
          (failed > 0
            ? `\n\n${getString("deduplicate-pdfs-result-errors-header")}\n${execResult.results
                .filter((r: any) => !r.success)
                .slice(0, 5)
                .map((r: any) => `- [${r.itemId}] ${r.error}`)
                .join("\n")}`
            : `\n\n${getString("deduplicate-pdfs-result-all-done")}`),
      );

      // 额外报告 set 级错误细节(executeDedupePlan 返回的 errors 数组,与 handler 层的 results.errors 互补)
      const allErrors = execResult.results.flatMap((r: any) => r.errors || []);
      if (allErrors.length > 0) {
        await cw0.addSystemMessage(
          `**${getString("deduplicate-pdfs-partial-fail")}**\n${allErrors
            .slice(0, 10)
            .map((e: string) => `- ${e}`)
            .join("\n")}`,
        );
      }
    } catch (e: any) {
      await cw0.addSystemMessage(
        `**${getString("deduplicate-pdfs-operation-failed", { args: { message: toErrorMessage(e) } })}**`,
      );
    }
  },
};
