import { ShortcutContext, ShortcutHandler } from "./types";
import { ensureSelection } from "./helpers";
import { truncate } from "../utils/truncate";
import { getString } from "../utils/locale";

export const analysisShortcuts: Record<string, ShortcutHandler> = {
  suggestTags: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const results: any[] = [];
    for (const id of ids.slice(0, 20)) {
      try {
        const r = await ctx.executeTool.suggestTags({ itemId: id });
        results.push(r);
      } catch (e: any) {
        results.push({ itemId: id, error: e.message });
      }
    }
    const cw6 = await ctx.chatWindowManager.openChat();
    if (!cw6) return;
    await new Promise((r) => setTimeout(r, 500));
    const lines = results
      .map((r: any) => {
        const item = Zotero.Items.get(r.itemId);
        const title = item ? item.getField("title") : `Item ${r.itemId}`;
        if (r.error)
          return `- **${title}**: ${getString("ux3-menu-error" as any, { args: { message: r.error } })}`;
        const tags = r.suggestions
          .map((s: any) => `${s.tag} (${(s.score * 100).toFixed(0)}%)`)
          .join(", ");
        return `- **${title}**: ${tags || getString("ux3-menu-no-suggestions" as any)}`;
      })
      .join("\n");
    await cw6.addSystemMessage(
      `**${getString("ux3-menu-tag-suggestions" as any)}**\n\n${lines}`,
    );
  },

  findBacklinks: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const results: any[] = [];
    for (const id of ids.slice(0, 5)) {
      try {
        const r = await ctx.executeTool.findItemBacklinks({
          itemId: id,
          includeTransitive: false,
        });
        results.push(r);
      } catch (e: any) {
        results.push({ itemId: id, error: e.message });
      }
    }
    const cw7 = await ctx.chatWindowManager.openChat();
    if (!cw7) return;
    await new Promise((r) => setTimeout(r, 500));
    const lines = results
      .map((r: any) => {
        const item = Zotero.Items.get(r.itemId);
        const title = item ? item.getField("title") : `Item ${r.itemId}`;
        if (r.error)
          return `- **${title}**: ${getString("ux3-menu-error" as any, { args: { message: r.error } })}`;
        if (r.backlinks.length === 0)
          return `- **${title}**: ${getString("ux3-menu-backlinks-none" as any)}`;
        const bl = r.backlinks
          .map((b: any) => `  - [${b.itemId}] ${b.title} (${b.relationType})`)
          .join("\n");
        return `- **${title}** (${getString("ux3-menu-backlinks-count" as any, { args: { count: r.total } })}):\n${bl}`;
      })
      .join("\n");
    await cw7.addSystemMessage(
      `**${getString("ux3-menu-backlinks" as any)}**\n\n${lines}`,
    );
  },

  researchTrends: async (ctx: ShortcutContext) => {
    const result = await ctx.executeTool.researchTrends({});
    const cw8 = await ctx.chatWindowManager.openChat();
    if (!cw8) return;
    await new Promise((r) => setTimeout(r, 500));
    let report = `**${getString("ux3-menu-research-trends" as any)}** (${getString("ux3-menu-items-count" as any, { args: { count: result.totalItems } })})\n\n`;
    if (result.yearDistribution) {
      report +=
        `**${getString("ux3-menu-trend-years" as any)}:**\n` +
        result.yearDistribution
          .map((y: any) => `${y.year}: ${y.count}`)
          .join(" | ") +
        "\n\n";
    }
    if (result.typeDistribution) {
      report +=
        `**${getString("ux3-menu-trend-types" as any)}:**\n` +
        result.typeDistribution
          .map((t: any) => `${t.type}: ${t.count}`)
          .join(" | ") +
        "\n\n";
    }
    if (result.topAuthors) {
      report +=
        `**${getString("ux3-menu-trend-top-authors" as any)}:**\n` +
        result.topAuthors.map((a: any) => `${a.name} (${a.count})`).join(", ") +
        "\n\n";
    }
    if (result.topTags) {
      report +=
        `**${getString("ux3-menu-trend-top-tags" as any)}:**\n` +
        result.topTags
          .slice(0, 15)
          .map((t: any) => `${t.tag} (${t.count})`)
          .join(", ") +
        "\n";
    }
    await cw8.addSystemMessage(report);
  },

  smartRecommend: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.recommendPapers({
      itemId: ids[0],
      strategy: "hybrid",
    });
    const cw9 = await ctx.chatWindowManager.openChat();
    if (!cw9) return;
    await new Promise((r) => setTimeout(r, 500));
    if (result.recommendations.length === 0) {
      await cw9.addSystemMessage(
        `**${getString("ux3-menu-smart-recommend" as any)}**: ${getString("ux3-menu-smart-recommend-none" as any)}`,
      );
    } else {
      const list = result.recommendations
        .map(
          (r: any) =>
            `- [${r.itemId}] ${r.title} (${r.firstCreator}) [${r.matchedBy}]`,
        )
        .join("\n");
      await cw9.addSystemMessage(
        `**${getString("ux3-menu-recommended-papers" as any)}** (${getString("ux3-menu-recommended-papers-for" as any, { args: { id: ids[0] } })})\n\n${list}`,
      );
    }
  },

  buildGraph: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const result = await ctx.executeTool.buildRelationshipGraph({
      seedItemIds: ids,
      depth: 1,
      maxNodes: 30,
    });
    const cw11 = await ctx.chatWindowManager.openChat();
    if (!cw11) return;
    await new Promise((r) => setTimeout(r, 500));
    let graphMsg = `**${getString("ux3-menu-relationship-graph" as any)}** (${getString("ux3-menu-graph-stats" as any, { args: { nodes: result.totalNodes, edges: result.totalEdges } })})\n\n`;
    // Generate Mermaid diagram
    const _typeColors: Record<string, string> = {
      item: "",
      author: "((...))",
      tag: "{{...}}",
      journal: "[[...]]",
      publisher: "[...]",
    };
    const _typeStyles: Record<string, string> = {
      item: "",
      author: "fill:#bbf,stroke:#333,stroke-width:1px",
      tag: "fill:#f9f,stroke:#333,stroke-width:1px",
      journal: "fill:#fdb,stroke:#333,stroke-width:1px",
      publisher: "fill:#bfb,stroke:#333,stroke-width:1px",
    };
    graphMsg += "```mermaid\ngraph LR\n";
    const edgeTypes = new Set<string>();
    for (const e of result.edges.slice(0, 60)) {
      const src = result.nodes.find((n: any) => n.id === e.source);
      const tgt = result.nodes.find((n: any) => n.id === e.target);
      if (src && tgt) {
        const srcLabel = truncate(src.title, 22);
        const tgtLabel = truncate(tgt.title, 22);
        const srcId = src.id.replace(/[^a-zA-Z0-9]/g, "_");
        const tgtId = tgt.id.replace(/[^a-zA-Z0-9]/g, "_");
        graphMsg += `  ${srcId}["${srcLabel}"] -->|${e.type}| ${tgtId}["${tgtLabel}"]\n`;
        edgeTypes.add(e.type);
      }
    }
    graphMsg += "```\n";
    await cw11.addSystemMessage(graphMsg);
  },

  askPaper: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cw12 = await ctx.chatWindowManager.openChat();
    if (!cw12) return;
    await new Promise((r) => setTimeout(r, 300));
    await cw12.addSystemMessage(
      "**Full-text Q&A** — Ask any question about the selected paper(s).\n\n" +
        "Type your question in the chat, e.g.:\n" +
        '- "What methodology did they use?"\n' +
        '- "What are the main limitations?"\n' +
        '- "How does this compare to prior work?"',
    );
  },

  scorePaper: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const cwScore = await ctx.chatWindowManager.openChat();
    if (!cwScore) return;
    await new Promise((r) => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const r = await ctx.executeTool.scorePaper({ itemId: id });
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      if (r.error) {
        await cwScore.addSystemMessage(
          `- **${title}**: ${getString("ux3-menu-error" as any, { args: { message: r.error } })}`,
        );
      } else {
        const dims = r.dimensions
          ? Object.entries(r.dimensions)
              .map(([k, v]) => `${k}: ${v}`)
              .join(", ")
          : "";
        await cwScore.addSystemMessage(
          `**${title}** — Overall: ${r.overall ?? "N/A"} (${r.method})\n${dims ? "  " + dims : ""}`,
        );
      }
    }
  },

  extractReferences: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (!ensureSelection(ids)) return;
    const itemIds = ids.slice(0, 10);
    const pwm = ctx.progressWindowManager;

    const pwId = pwm.create({
      title: getString("shortcut-extract-references"),
    });
    if (!pwId) return;

    try {
      // Step 1: Resolve references (per-item for progress)
      let totalMatched = 0;
      for (let i = 0; i < itemIds.length; i++) {
        const id = itemIds[i];
        const item = Zotero.Items.get(id);
        const title = item
          ? item.getField("title") || `Item ${id}`
          : `Item ${id}`;
        const shortTitle = truncate(title, 37);

        pwm.addLines(pwId, `[${i + 1}/${itemIds.length}] ${shortTitle}...`);

        try {
          const r1 = await ctx.executeTool.resolveReferences({ itemIds: [id] });
          const paper = r1.results?.[0];
          if (paper?.error) {
            pwm.addLines(
              pwId,
              `  ${getString("ux3-menu-error" as any, { args: { message: paper.error } })}`,
            );
          } else {
            totalMatched += paper?.matchedCount || 0;
            pwm.addLines(
              pwId,
              `  ${getString("ux3-menu-refs-matched-count" as any, { args: { count: paper?.matchedCount || 0 } })}`,
            );
          }
        } catch (e: any) {
          pwm.addLines(
            pwId,
            `  ${getString("ux3-menu-error" as any, { args: { message: e.message } })}`,
          );
        }
      }

      if (totalMatched === 0) {
        pwm.showWarning(pwId, getString("ux3-menu-refs-no-match" as any));
        setTimeout(() => pwm.close(pwId), 3000);
        return;
      }

      // Step 2: Link extracted references
      pwm.addLines(
        pwId,
        getString("ux3-menu-refs-linking" as any, {
          args: { count: totalMatched },
        }),
      );
      let totalNew = 0;
      let totalExisted = 0;

      try {
        const r2 = await ctx.executeTool.linkExtractedReferences({ itemIds });
        totalNew = r2.totalNew || 0;
        totalExisted = r2.totalExisted || 0;
      } catch (e: any) {
        pwm.showError(
          pwId,
          getString("ux3-menu-refs-link-failed" as any, {
            args: { message: e.message },
          }),
        );
        setTimeout(() => pwm.close(pwId), 3000);
        return;
      }

      // Summary
      pwm.showSuccess(
        pwId,
        getString("ux3-menu-refs-summary" as any, {
          args: { matched: totalMatched, new: totalNew, existed: totalExisted },
        }),
      );
      setTimeout(() => pwm.close(pwId), 3000);
    } catch (e: any) {
      pwm.showError(pwId, e.message);
      setTimeout(() => pwm.close(pwId), 3000);
    }
  },

  resetCitationTracking: async (_ctx: ShortcutContext) => {
    const ids = (Zotero.getActiveZoteroPane()?.getSelectedItems() || []).map(
      (i: any) => i.id,
    );
    if (!ensureSelection(ids)) return;

    const { default: itemMetricsTracker } =
      await import("../core/metrics/ItemMetricsTracker");
    const count = await itemMetricsTracker.resetCitationTracking(ids);

    const pw = new (Zotero as any).ProgressWindow();
    pw.changeHeadline(getString("menuitem-leadero-label"));
    pw.addDescription(
      getString("ux3-menu-reset-tracking-done" as any, { args: { count } }),
    );
    pw.show();
    pw.startCloseTimer(3000);
  },
};
