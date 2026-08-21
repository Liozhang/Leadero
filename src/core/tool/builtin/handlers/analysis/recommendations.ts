/** Analysis handlers — paper recommendations. */

import FulltextSearch from "../../../../search/FulltextSearch";

const handlers = {
  async recommendPapers(args: {
    itemId: number;
    strategy?: "keyword" | "fulltext" | "citation" | "hybrid";
    maxResults?: number;
  }): Promise<any> {
    const strategy = args.strategy || "hybrid";
    const maxResults = args.maxResults ?? 10;
    const item = Zotero.Items.get(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const scoreMap = new Map<number, { score: number; strategy: string }>();
    const seedId = args.itemId;

    // Strategy: fulltext similarity
    if (strategy === "fulltext" || strategy === "hybrid") {
      try {
        const similar = await FulltextSearch.findSimilar(seedId, maxResults * 2);
        for (const s of similar) {
          if (s.itemID === seedId) continue;
          const existing = scoreMap.get(s.itemID);
          const newScore = existing ? existing.score + s.similarity * 0.4 : s.similarity * 0.4;
          scoreMap.set(s.itemID, { score: newScore, strategy: "fulltext" });
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\recommendations: " + e);
        // FulltextSearch may fail if no index
      }
    }

    // Strategy: keyword matching
    if (strategy === "keyword" || strategy === "hybrid") {
      const { extractPaperKeywords } = await import("../../atomic/keyword-extractor");
      const keywords = extractPaperKeywords(
        item.getField("title") || "",
        item.getField("abstractNote") || "",
        undefined,
        10,
      );
      const searchTerms = keywords.map(k => k.keyword).join(" ");
      const s = new Zotero.Search();
      // User library only — unscoped searches span all group libraries
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
      s.addCondition("quicksearch-titleCreatorYear", "contains", searchTerms);
      s.addCondition("itemType", "isNot", "attachment");
      s.addCondition("itemType", "isNot", "note");
      const ids = await s.search();
      for (const id of ids) {
        if (id === seedId) continue;
        const existing = scoreMap.get(id);
        const newScore = existing ? existing.score + 0.3 : 0.3;
        scoreMap.set(id, { score: newScore, strategy: "keyword" });
      }
    }

    // Strategy: citation network
    if (strategy === "citation" || strategy === "hybrid") {
      try {
        const { default: CitationNetwork } = await import("../../../../research/CitationNetwork");
        const influential = await CitationNetwork.getInfluentialPapers([seedId], maxResults);
        for (const paper of influential) {
          if (paper.itemId === seedId) continue;
          const existing = scoreMap.get(paper.itemId);
          const newScore = existing ? existing.score + 0.3 : 0.3;
          scoreMap.set(paper.itemId, { score: newScore, strategy: "citation" });
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\recommendations: " + e);
        // CitationNetwork may not be available
      }
    }

    // Sort and return
    const sorted = [...scoreMap.entries()]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, maxResults);

    return {
      itemId: seedId,
      strategy,
      recommendations: sorted.map(([itemId, data]) => {
        const recItem = Zotero.Items.get(itemId);
        return {
          itemId,
          title: recItem ? recItem.getField("title") : "Unknown",
          firstCreator: recItem ? recItem.getField("firstCreator") : "",
          score: Math.round(data.score * 100) / 100,
          matchedBy: data.strategy,
        };
      }),
    };
  },
};

export default handlers;
