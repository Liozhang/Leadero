/** Analysis handlers — tag suggestions. */

import FulltextSearch from "../../../../search/FulltextSearch";

const handlers = {
  async suggestTags(args: {
    itemId: number;
    maxTags?: number;
    source?: "keyword" | "similar";
  }): Promise<any> {
    const maxTags = args.maxTags ?? 10;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const existingTags = new Set(item.getTags().map((t: any) => t.tag.toLowerCase()));
    const suggestions = [];

    // Source 1: keyword extraction from title + abstract
    // (source unset = run BOTH keyword and similar extraction)
    if (!args.source || args.source === "keyword") {
      const { extractPaperKeywords } = await import("../../atomic/keyword-extractor");
      const keywords = extractPaperKeywords(
        item.getField("title") || "",
        item.getField("abstractNote") || "",
        undefined,
        maxTags * 2,
      );
      for (const kw of keywords) {
        if (!existingTags.has(kw.keyword.toLowerCase())) {
          suggestions.push({ tag: kw.keyword, score: kw.score, source: "keyword" });
        }
      }
    }

    // Source 2: tags from similar items
    if (!args.source || args.source === "similar") {
      const similar = await FulltextSearch.findSimilar(args.itemId, 10);
      const tagCounts = new Map();
      for (const s of similar) {
        const simItem = await Zotero.Items.getAsync(s.itemID);
        if (!simItem) continue;
        for (const t of simItem.getTags()) {
          const tag = (t as any).tag || t;
          if (!existingTags.has(tag.toLowerCase())) {
            tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
          }
        }
      }
      for (const [tag, count] of tagCounts) {
        suggestions.push({ tag, score: count / 10, source: "similar" });
      }
    }

    // Deduplicate and sort
    const seen = new Set();
    const unique = [];
    for (const s of suggestions.sort((a, b) => b.score - a.score)) {
      if (!seen.has(s.tag.toLowerCase())) {
        seen.add(s.tag.toLowerCase());
        unique.push(s);
        if (unique.length >= maxTags) break;
      }
    }

    return { itemId: args.itemId, suggestions: unique };
  },
};

export default handlers;
