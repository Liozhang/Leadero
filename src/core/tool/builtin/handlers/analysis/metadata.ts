/** Analysis handlers — metadata / library / journal recommendation. */

import FulltextSearch from "../../../../search/FulltextSearch";

// ==================== Journal Helpers ====================

async function analyzeLibraryJournals(): Promise<Array<{ journal: string; count: number }>> {
  const journalCount = new Map<string, number>();
  try {
    const search = new Zotero.Search();
    search.addCondition("itemType", "is", "journalArticle");
    const ids = await search.search();
    for (const id of ids) {
      const item = Zotero.Items.get(id);
      if (item) {
        const pub = item.getField("publicationTitle");
        if (pub) {
          journalCount.set(pub, (journalCount.get(pub) ?? 0) + 1);
        }
      }
    }
  } catch {
    // Search may fail in some contexts
  }
  return Array.from(journalCount.entries())
    .map(([journal, count]) => ({ journal, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
}

async function getJournalStats(
  journalName: string,
): Promise<{ totalPapers: number; topTopics: string[]; yearRange: string }> {
  const topTopics: string[] = [];
  const years: number[] = [];
  let totalPapers = 0;

  try {
    const search = new Zotero.Search();
    search.addCondition("itemType", "is", "journalArticle");
    search.addCondition("publicationTitle", "is", journalName);
    const ids = await search.search();
    totalPapers = ids.length;

    const tagCount = new Map<string, number>();
    for (const id of ids) {
      const item = Zotero.Items.get(id);
      if (item) {
        const dateStr = item.getField("date") || "";
        const year = parseInt(dateStr.match(/\d{4}/)?.[0] || "0", 10);
        if (year > 0) years.push(year);
        for (const t of item.getTags()) {
          const tag = (t as any).tag || t;
          tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
        }
      }
    }

    topTopics.push(
      ...Array.from(tagCount.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([tag]) => tag),
    );
  } catch {
    // Search may fail
  }

  const minYear = years.length > 0 ? Math.min(...years) : 0;
  const maxYear = years.length > 0 ? Math.max(...years) : 0;

  return {
    totalPapers,
    topTopics,
    yearRange: minYear > 0 ? `${minYear}-${maxYear}` : "N/A",
  };
}

// ==================== Handlers ====================

const handlers = {
  async suggestTags(args: {
    itemId: number;
    maxTags?: number;
    source?: "keyword" | "fulltext" | "similar";
  }): Promise<any> {
    const maxTags = args.maxTags ?? 10;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const existingTags = new Set(item.getTags().map((t: any) => t.tag.toLowerCase()));
    const suggestions: any[] = [];

    // Source 1: keyword extraction from title + abstract
    if (!args.source || args.source === "keyword" || args.source === "similar") {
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
      const tagCounts: Map<string, number> = new Map();
      for (const s of similar) {
        const simItem = Zotero.Items.get(s.itemID);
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
    const seen = new Set<string>();
    const unique: any[] = [];
    for (const s of suggestions.sort((a, b) => b.score - a.score)) {
      if (!seen.has(s.tag.toLowerCase())) {
        seen.add(s.tag.toLowerCase());
        unique.push(s);
        if (unique.length >= maxTags) break;
      }
    }

    return { itemId: args.itemId, suggestions: unique };
  },

  async findItemBacklinks(args: {
    itemId: number;
    includeTransitive?: boolean;
  }): Promise<any> {
    const item = Zotero.Items.get(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const itemURI = Zotero.URI.getItemURI(item);

    // Direct: find items whose relations point to us
    const sql = `SELECT itemID FROM itemRelations WHERE object = ?`;
    const rows = await Zotero.DB.queryAsync(sql, [itemURI]) as unknown[];

    const backlinks: any[] = [];
    for (const row of rows) {
      const sourceItem = Zotero.Items.get((row as any).itemID);
      if (!sourceItem || sourceItem.isNote() || sourceItem.isAttachment()) continue;

      // Find which predicate links to us
      const rels = sourceItem.getRelations();
      let relationType = "dc:relation";
      for (const [pred, objs] of Object.entries(rels)) {
        if ((objs as string[]).includes(itemURI)) {
          relationType = pred;
          break;
        }
      }

      backlinks.push({
        itemId: sourceItem.id,
        title: sourceItem.getField("title"),
        firstCreator: sourceItem.getField("firstCreator"),
        relationType,
        date: sourceItem.getField("date"),
      });
    }

    // Transitive: BFS depth 2
    if (args.includeTransitive) {
      const visited = new Set<number>([args.itemId]);
      const queue = [...backlinks.map(b => b.itemId)];
      while (queue.length > 0) {
        const currentId = queue.shift()!;
        if (visited.has(currentId)) continue;
        visited.add(currentId);
        const currentItem = Zotero.Items.get(currentId);
        if (!currentItem) continue;
        const currentURI = Zotero.URI.getItemURI(currentItem);
        const tRows = await Zotero.DB.queryAsync(sql, [currentURI]) as unknown[];
        for (const tRow of tRows) {
          if (visited.has((tRow as any).itemID)) continue;
          const tItem = Zotero.Items.get((tRow as any).itemID);
          if (!tItem || tItem.isNote() || tItem.isAttachment()) continue;
          if (!backlinks.find(b => b.itemId === tItem.id)) {
            backlinks.push({
              itemId: tItem.id,
              title: tItem.getField("title"),
              firstCreator: tItem.getField("firstCreator"),
              relationType: "transitive",
              date: tItem.getField("date"),
            });
          }
          queue.push(tItem.id);
        }
        if (visited.size > 100) break; // Safety limit
      }
    }

    return { itemId: args.itemId, total: backlinks.length, backlinks };
  },

  async researchTrends(args: {
    collectionId?: number;
    dimensions?: string[];
  }): Promise<any> {
    const dims = args.dimensions || ["year", "publicationType", "creator", "tag"];
    const result: any = {};

    // Collect items via Zotero API (Zotero 8 compatible)
    let items: any[];
    if (args.collectionId) {
      const col = (Zotero as any).Collections.get(args.collectionId);
      if (!col) throw new Error(`Collection ${args.collectionId} not found`);
      items = col.getChildItems();
    } else {
      items = (await Zotero.Items.getAll(Zotero.Libraries.userLibraryID) as unknown[]).filter((i: any) => i.isRegularItem());
    }

    result.totalItems = items.length;

    // Year distribution
    if (dims.includes("year")) {
      const yearMap = new Map<string, number>();
      for (const item of items) {
        const date = (item.getField("date") || "").slice(0, 4);
        if (/^\d{4}$/.test(date)) {
          yearMap.set(date, (yearMap.get(date) ?? 0) + 1);
        }
      }
      result.yearDistribution = Array.from(yearMap.entries())
        .map(([year, count]) => ({ year, count }))
        .sort((a, b) => a.year.localeCompare(b.year));
    }

    // Publication type distribution
    if (dims.includes("publicationType")) {
      const typeMap = new Map<string, number>();
      for (const item of items) {
        const typeName = item.getItemType(true) || "other";
        typeMap.set(typeName, (typeMap.get(typeName) ?? 0) + 1);
      }
      result.typeDistribution = Array.from(typeMap.entries())
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
    }

    // Top authors
    if (dims.includes("creator")) {
      const authorMap = new Map<string, number>();
      for (const item of items) {
        const creators = item.getCreators?.() || [];
        for (const c of creators) {
          if (c.creatorTypeID === (Zotero as any).CreatorTypes.getID("author")) {
            const name = [c.lastName, c.firstName].filter(Boolean).join(", ");
            if (name) authorMap.set(name, (authorMap.get(name) ?? 0) + 1);
          }
        }
      }
      result.topAuthors = Array.from(authorMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
    }

    // Top tags
    if (dims.includes("tag")) {
      const tagMap = new Map<string, number>();
      for (const item of items) {
        const tags = item.getTags?.() || [];
        for (const t of tags) {
          tagMap.set(t.tag, (tagMap.get(t.tag) ?? 0) + 1);
        }
      }
      result.topTags = Array.from(tagMap.entries())
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 30);
    }

    return result;
  },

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
      } catch {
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
      } catch {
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

  // ==================== Journal Recommendation ====================

  async recommendJournals(args: {
    itemId: number;
    field?: string;
    openAccess?: boolean;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const tags = (item.getTags() || []).map((t: any) => t.tag).join(", ");
    const doi = item.getField("DOI") || "";

    const libraryJournals = await analyzeLibraryJournals();

    return {
      itemId: args.itemId,
      paperTitle: title,
      abstract: abstract.slice(0, 800),
      tags,
      doi,
      field: args.field || "",
      openAccess: args.openAccess || false,
      libraryJournals,
      instruction:
        "Based on this paper's topic, methodology, and scope, recommend 5 suitable journals for submission. " +
        "Consider the user's library journal distribution as context for their research area. " +
        (args.openAccess ? "Prioritize open access journals. " : "") +
        (args.field ? `Field: ${args.field}. ` : "") +
        'Respond with a ranked list: [{"journal":"...","reason":"...","fitScore":0.9,"openAccess":true}].',
    };
  },

  async analyzeJournalFit(args: {
    itemId: number;
    journalName: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const journalStats = await getJournalStats(args.journalName);

    return {
      itemId: args.itemId,
      paperTitle: title,
      abstract: abstract.slice(0, 600),
      journalName: args.journalName,
      journalStats,
      instruction:
        `Analyze the fit between this paper and the journal "${args.journalName}". ` +
        "Evaluate scope match, methodology alignment, audience fit, and novelty contribution. " +
        "Provide a fit score (0-1), list strengths and concerns, and give a recommendation.",
    };
  },
};

export default handlers;
