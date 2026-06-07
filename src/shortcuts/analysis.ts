import { ShortcutContext, ShortcutHandler } from "./types";

export const analysisShortcuts: Record<string, ShortcutHandler> = {
  suggestTags: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const results: any[] = [];
    for (const id of ids.slice(0, 20)) {
      try {
        const r = await ctx.executeSkill.suggestTags({ itemId: id });
        results.push(r);
      } catch (e: any) {
        results.push({ itemId: id, error: e.message });
      }
    }
    const cw6 = await ctx.chatWindowManager.openChat();
    if (!cw6) return;
    await new Promise(r => setTimeout(r, 500));
    const lines = results.map((r: any) => {
      const item = Zotero.Items.get(r.itemId);
      const title = item ? item.getField("title") : `Item ${r.itemId}`;
      if (r.error) return `- **${title}**: Error - ${r.error}`;
      const tags = r.suggestions.map((s: any) => `${s.tag} (${(s.score * 100).toFixed(0)}%)`).join(", ");
      return `- **${title}**: ${tags || "No suggestions"}`;
    }).join("\n");
    await cw6.addSystemMessage(`**Tag Suggestions**\n\n${lines}`);
  },

  findBacklinks: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const results: any[] = [];
    for (const id of ids.slice(0, 5)) {
      try {
        const r = await ctx.executeSkill.findBacklinks({ itemId: id, includeTransitive: false });
        results.push(r);
      } catch (e: any) {
        results.push({ itemId: id, error: e.message });
      }
    }
    const cw7 = await ctx.chatWindowManager.openChat();
    if (!cw7) return;
    await new Promise(r => setTimeout(r, 500));
    const lines = results.map((r: any) => {
      const item = Zotero.Items.get(r.itemId);
      const title = item ? item.getField("title") : `Item ${r.itemId}`;
      if (r.error) return `- **${title}**: Error - ${r.error}`;
      if (r.backlinks.length === 0) return `- **${title}**: No backlinks found`;
      const bl = r.backlinks.map((b: any) => `  - [${b.itemId}] ${b.title} (${b.relationType})`).join("\n");
      return `- **${title}** (${r.total} backlinks):\n${bl}`;
    }).join("\n");
    await cw7.addSystemMessage(`**Backlinks**\n\n${lines}`);
  },

  researchTrends: async (ctx: ShortcutContext) => {
    const result = await ctx.executeSkill.researchTrends({});
    const cw8 = await ctx.chatWindowManager.openChat();
    if (!cw8) return;
    await new Promise(r => setTimeout(r, 500));
    let report = `**Research Trends** (${result.totalItems} items)\n\n`;
    if (result.yearDistribution) {
      report += "**Publication Years:**\n" + result.yearDistribution.map((y: any) => `${y.year}: ${y.count}`).join(" | ") + "\n\n";
    }
    if (result.typeDistribution) {
      report += "**Item Types:**\n" + result.typeDistribution.map((t: any) => `${t.type}: ${t.count}`).join(" | ") + "\n\n";
    }
    if (result.topAuthors) {
      report += "**Top Authors:**\n" + result.topAuthors.map((a: any) => `${a.name} (${a.count})`).join(", ") + "\n\n";
    }
    if (result.topTags) {
      report += "**Top Tags:**\n" + result.topTags.slice(0, 15).map((t: any) => `${t.tag} (${t.count})`).join(", ") + "\n";
    }
    await cw8.addSystemMessage(report);
  },

  smartRecommend: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.recommendPapers({ itemId: ids[0], strategy: "hybrid" });
    const cw9 = await ctx.chatWindowManager.openChat();
    if (!cw9) return;
    await new Promise(r => setTimeout(r, 500));
    if (result.recommendations.length === 0) {
      await cw9.addSystemMessage("**Smart Recommend**: No similar papers found.");
    } else {
      const list = result.recommendations.map((r: any) => `- [${r.itemId}] ${r.title} (${r.firstCreator}) [${r.matchedBy}]`).join("\n");
      await cw9.addSystemMessage(`**Recommended Papers** (for: ${ids[0]})\n\n${list}`);
    }
  },

  smartSummary: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cw10 = await ctx.chatWindowManager.openChat();
    if (!cw10) return;
    await new Promise(r => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const r = await ctx.executeSkill.summarizePaper({ itemId: id, mode: "extractive" });
      await cw10.addSystemMessage(
        `**${r.title}** (${r.firstCreator}, ${r.date})\n\n${r.summary}`
      );
    }
  },

  buildGraph: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const result = await ctx.executeSkill.buildRelationshipGraph({ seedItemIds: ids, depth: 1, maxNodes: 30 });
    const cw11 = await ctx.chatWindowManager.openChat();
    if (!cw11) return;
    await new Promise(r => setTimeout(r, 500));
    let graphMsg = `**Relationship Graph** (${result.totalNodes} nodes, ${result.totalEdges} edges)\n\n`;
    // Generate Mermaid diagram
    const typeColors: Record<string, string> = { item: "", author: "((...))", tag: "{{...}}", journal: "[[...]]", publisher: "[...]" };
    const typeStyles: Record<string, string> = {
      item: "", author: "fill:#bbf,stroke:#333,stroke-width:1px",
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
        const srcLabel = src.title.length > 25 ? src.title.substring(0, 22) + "..." : src.title;
        const tgtLabel = tgt.title.length > 25 ? tgt.title.substring(0, 22) + "..." : tgt.title;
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
    if (ids.length === 0) return;
    const cw12 = await ctx.chatWindowManager.openChat();
    if (!cw12) return;
    await new Promise(r => setTimeout(r, 300));
    await cw12.addSystemMessage(
      "**Full-text Q&A** — Ask any question about the selected paper(s).\n\n" +
      "Type your question in the chat, e.g.:\n" +
      "- \"What methodology did they use?\"\n" +
      "- \"What are the main limitations?\"\n" +
      "- \"How does this compare to prior work?\""
    );
  },

  scorePaper: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cwScore = await ctx.chatWindowManager.openChat();
    if (!cwScore) return;
    await new Promise(r => setTimeout(r, 500));
    for (const id of ids.slice(0, 3)) {
      const r = await ctx.executeSkill.scorePaper({ itemId: id });
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      if (r.error) {
        await cwScore.addSystemMessage(`- **${title}**: Error - ${r.error}`);
      } else {
        const dims = r.dimensions
          ? Object.entries(r.dimensions).map(([k, v]) => `${k}: ${v}`).join(", ")
          : "";
        await cwScore.addSystemMessage(
          `**${title}** — Overall: ${r.overall ?? "N/A"} (${r.method})\n${dims ? "  " + dims : ""}`
        );
      }
    }
  },

  recommendJournals: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const cwJ = await ctx.chatWindowManager.openChat();
    if (!cwJ) return;
    await new Promise(r => setTimeout(r, 300));
    await cwJ.addSystemMessage("**Journal Recommendation** — Analyzing selected paper(s)...\n");
    for (const id of ids.slice(0, 3)) {
      const item = Zotero.Items.get(id);
      const title = item ? item.getField("title") : `Item ${id}`;
      try {
        const r = await ctx.executeSkill.recommendJournals({ itemId: id });
        if (r.libraryJournals?.length > 0) {
          const list = r.libraryJournals.slice(0, 5).map((j: any) => `- **${j.journal}** (${j.count} papers in library)`).join("\n");
          await cwJ.addSystemMessage(`**${title}**\n${list}`);
        } else {
          await cwJ.addSystemMessage(`**${title}**: No journals found.`);
        }
      } catch (e: any) {
        await cwJ.addSystemMessage(`**${title}**: Error - ${e.message}`);
      }
    }
  },

  extractReferences: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length === 0) return;
    const itemIds = ids.slice(0, 10);
    const cw = await ctx.chatWindowManager.openChat();
    if (!cw) return;
    await new Promise(r => setTimeout(r, 500));

    await cw.addSystemMessage(`**Extract References** — processing ${itemIds.length} paper(s)...\n`);

    // Step 1: Resolve references (per-item for progress)
    let totalMatched = 0;
    for (let i = 0; i < itemIds.length; i++) {
      const id = itemIds[i];
      const item = Zotero.Items.get(id);
      const title = item ? (item.getField('title') || `Item ${id}`) : `Item ${id}`;
      const shortTitle = title.length > 40 ? title.slice(0, 37) + '...' : title;

      try {
        const r1 = await ctx.executeSkill.resolveReferences({ itemIds: [id] });
        const paper = r1.results?.[0];
        if (paper?.error) {
          await cw.addSystemMessage(`[${i + 1}/${itemIds.length}] **${shortTitle}**: Error - ${paper.error}`);
        } else {
          totalMatched += paper?.matchedCount || 0;
          await cw.addSystemMessage(
            `[${i + 1}/${itemIds.length}] **${shortTitle}**: ${paper?.matchedCount || 0} matched`
          );
        }
      } catch (e: any) {
        await cw.addSystemMessage(`[${i + 1}/${itemIds.length}] **${shortTitle}**: Error - ${e.message}`);
      }
    }

    if (totalMatched === 0) {
      await cw.addSystemMessage('\nNo references matched in library.');
      return;
    }

    // Step 2: Link extracted references
    await cw.addSystemMessage('\nLinking matched references...');
    let totalNew = 0;
    let totalExisted = 0;
    const newLinks: string[] = [];

    try {
      const r2 = await ctx.executeSkill.linkExtractedReferences({ itemIds });
      totalNew = r2.totalNew || 0;
      totalExisted = r2.totalExisted || 0;

      for (const result of r2.results || []) {
        for (const link of result.linked || []) {
          newLinks.push(`  → ${link.targetTitle}`);
        }
      }
    } catch (e: any) {
      await cw.addSystemMessage(`Linking error: ${e.message}`);
      return;
    }

    // Summary
    let summaryMsg = `\n**Summary**: ${totalMatched} matched | ${totalNew} new links | ${totalExisted} already existed`;
    if (newLinks.length > 0 && newLinks.length <= 20) {
      summaryMsg += '\n\n**New links:**\n' + newLinks.join('\n');
    } else if (newLinks.length > 20) {
      summaryMsg += '\n\n**New links (first 20):**\n' + newLinks.slice(0, 20).join('\n') + `\n  ...and ${newLinks.length - 20} more`;
    }
    await cw.addSystemMessage(summaryMsg);
  },
};
