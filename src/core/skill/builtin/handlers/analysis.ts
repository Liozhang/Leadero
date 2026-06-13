/** analysis skill handlers. */

import EmbeddingsManager from "../../../ai/EmbeddingsManager";
import FulltextSearch from "../../../search/FulltextSearch";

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
          journalCount.set(pub, (journalCount.get(pub) || 0) + 1);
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
          tagCount.set(tag, (tagCount.get(tag) || 0) + 1);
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

const handlers = {
  async suggestTags(args: {
    itemId: number;
    maxTags?: number;
    source?: "keyword" | "fulltext" | "similar";
  }): Promise<any> {
    const maxTags = args.maxTags || 10;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const existingTags = new Set(item.getTags().map((t: any) => t.tag.toLowerCase()));
    const suggestions: any[] = [];

    // Source 1: keyword extraction from title + abstract
    if (!args.source || args.source === "keyword" || args.source === "similar") {
      const { extractPaperKeywords } = await import("../atomic/keyword-extractor");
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
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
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
    const rows = await Zotero.DB.queryAsync(sql, [itemURI]) as any[];

    const backlinks: any[] = [];
    for (const row of rows) {
      const sourceItem = Zotero.Items.get(row.itemID);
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
        const tRows = await Zotero.DB.queryAsync(sql, [currentURI]) as any[];
        for (const tRow of tRows) {
          if (visited.has(tRow.itemID)) continue;
          const tItem = Zotero.Items.get(tRow.itemID);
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
      items = (await Zotero.Items.getAll(Zotero.Libraries.userLibraryID) as any[]).filter((i: any) => i.isRegularItem());
    }

    result.totalItems = items.length;

    // Year distribution
    if (dims.includes("year")) {
      const yearMap = new Map<string, number>();
      for (const item of items) {
        const date = (item.getField("date") || "").slice(0, 4);
        if (/^\d{4}$/.test(date)) {
          yearMap.set(date, (yearMap.get(date) || 0) + 1);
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
        typeMap.set(typeName, (typeMap.get(typeName) || 0) + 1);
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
            if (name) authorMap.set(name, (authorMap.get(name) || 0) + 1);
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
          tagMap.set(t.tag, (tagMap.get(t.tag) || 0) + 1);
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
    const maxResults = args.maxResults || 10;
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
      const { extractPaperKeywords } = await import("../atomic/keyword-extractor");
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
        const { default: CitationNetwork } = await import("../../../research/CitationNetwork");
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

  async summarizePaper(args: {
    itemId: number;
    mode?: "extractive" | "abstractive";
    maxLength?: number;
  }): Promise<any> {
    const mode = args.mode || "extractive";
    const maxLength = args.maxLength || 500;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const firstCreator = item.getField("firstCreator") || "";
    const date = item.getField("date") || "";

    if (mode === "extractive") {
      // Extract key sentences from abstract based on keyword scoring
      const sentences = abstract.split(/(?<=[.!?])\s+/).filter(s => s.length > 20);
      if (sentences.length === 0) {
        return { itemId: args.itemId, mode, summary: abstract.substring(0, maxLength) || "No abstract available" };
      }

      const { extractKeywords } = await import("../atomic/keyword-extractor");
      const keywords = extractKeywords(title + " " + abstract, 15, 0.05);
      const kwSet = new Set(keywords.map(k => k.keyword.toLowerCase()));

      // Score each sentence by keyword density
      const scored = sentences.map(sentence => {
        const lower = sentence.toLowerCase();
        let hits = 0;
        for (const kw of kwSet) {
          if (lower.includes(kw)) hits++;
        }
        return { sentence, score: hits / Math.max(sentence.length / 50, 1) };
      });

      scored.sort((a, b) => b.score - a.score);
      const topSentences = scored.slice(0, 5);
      // Re-order by original position
      const selected = topSentences.map(s => s.sentence);
      let summary = selected.join(" ");
      if (summary.length > maxLength) {
        summary = summary.substring(0, maxLength).replace(/\s+\S*$/, "...");
      }

      return {
        itemId: args.itemId,
        mode: "extractive",
        title,
        firstCreator,
        date,
        sentencesUsed: selected.length,
        totalSentences: sentences.length,
        summary,
      };
    } else {
      // Abstractive: return metadata for AI to generate summary
      return {
        itemId: args.itemId,
        mode: "abstractive",
        title,
        firstCreator,
        date,
        DOI: item.getField("DOI"),
        abstract,
        abstractLength: abstract.length,
        instruction: "Generate a concise summary of this paper based on the provided metadata and abstract.",
      };
    }
  },

  async buildRelationshipGraph(args: {
    seedItemIds?: number[];
    depth?: number;
    types?: string[];
    maxNodes?: number;
  }): Promise<any> {
    const maxNodes = args.maxNodes || 50;
    const depth = args.depth || 1;
    const types = args.types || ["relation", "author-cooccurrence", "tag-cooccurrence", "publication", "publisher"];
    const seeds = args.seedItemIds || [];

    const nodes = new Map<string, { id: string; title: string; type: string }>();
    const edges: Array<{ source: string; target: string; type: string; weight: number }> = [];
    const visitedItems = new Set<number>(seeds);

    function addNode(id: string, title: string, type: string) {
      if (!nodes.has(id) && nodes.size < maxNodes) {
        nodes.set(id, { id, title, type });
      }
    }
    function addEdge(source: string, target: string, type: string, weight: number = 1) {
      if (nodes.has(source) && nodes.has(target)) {
        edges.push({ source, target, type, weight });
      }
    }

    // Add seed nodes
    for (const id of seeds) {
      const item = Zotero.Items.get(id);
      if (item) {
        addNode(`item-${id}`, item.getField("title") || `Item ${id}`, "item");
      }
    }

    // BFS
    let frontier = [...seeds];
    for (let d = 0; d < depth && frontier.length > 0 && nodes.size < maxNodes; d++) {
      const nextFrontier: number[] = [];

      for (const itemId of frontier) {
        const item = Zotero.Items.get(itemId);
        if (!item) continue;

        // 1. Zotero relations
        if (types.includes("relation")) {
          try {
            const rels = item.getRelations();
            for (const [pred, objs] of Object.entries(rels)) {
              for (const obj of objs as string[]) {
                const match = obj.match(/items\/([A-Z0-9]+)/);
                if (match) {
                  const relatedItem = await Zotero.Items.getByLibraryAndKeyAsync(
                    Zotero.Libraries.userLibraryID, match[1]
                  );
                  if (relatedItem && !visitedItems.has(relatedItem.id)) {
                    visitedItems.add(relatedItem.id);
                    nextFrontier.push(relatedItem.id);
                    addNode(`item-${relatedItem.id}`, relatedItem.getField("title") || `Item ${relatedItem.id}`, "item");
                    addEdge(`item-${itemId}`, `item-${relatedItem.id}`, "relation");
                  }
                }
              }
            }
          } catch {
            // Relations may fail
          }
        }

        // 2. Author co-occurrence
        if (types.includes("author-cooccurrence")) {
          const creators = item.getCreators();
          for (const c of creators) {
            const authorName = [c.lastName, c.firstName].filter(Boolean).join(", ");
            if (!authorName) continue;
            const authorKey = `author-${authorName}`;
            addNode(authorKey, authorName, "author");
            addEdge(`item-${itemId}`, authorKey, "authored-by");

            // Find other items by this author
            try {
              const creatorID = await (Zotero as any).Creators.getIDFromData(
                { firstName: c.firstName || "", lastName: c.lastName || "", fieldMode: c.fieldMode || 0 },
                false,
              );
              if (creatorID) {
                const coItems = await (Zotero as any).Creators.getItemsWithCreator(creatorID);
                for (const coId of coItems as number[]) {
                  if (coId !== itemId && !visitedItems.has(coId) && nodes.size < maxNodes) {
                    visitedItems.add(coId);
                    nextFrontier.push(coId);
                    const coItem = Zotero.Items.get(coId);
                    if (coItem) {
                      addNode(`item-${coId}`, coItem.getField("title") || `Item ${coId}`, "item");
                      addEdge(`item-${coId}`, authorKey, "authored-by");
                    }
                  }
                }
              }
            } catch {
              // Creator lookup may fail
            }
          }
        }

        // 3. Tag co-occurrence
        if (types.includes("tag-cooccurrence")) {
          for (const t of item.getTags()) {
            const tagName = (t as any).tag || t;
            addNode(`tag-${tagName}`, tagName, "tag");
            addEdge(`item-${itemId}`, `tag-${tagName}`, "has-tag");
          }
        }

        // 4. Publication / Journal
        if (types.includes("publication")) {
          const pub = item.getField("publicationTitle");
          if (pub) {
            addNode(`journal-${pub}`, pub, "journal");
            addEdge(`item-${itemId}`, `journal-${pub}`, "published-in");
          }
        }

        // 5. Publisher
        if (types.includes("publisher")) {
          const publisher = item.getField("publisher");
          if (publisher) {
            addNode(`publisher-${publisher}`, publisher, "publisher");
            addEdge(`item-${itemId}`, `publisher-${publisher}`, "published-by");
          }
        }
      }

      frontier = nextFrontier;
    }

    return {
      totalNodes: nodes.size,
      totalEdges: edges.length,
      nodes: [...nodes.values()],
      edges,
    };
  },

  async fulltextQA(args: {
    question: string;
    itemId?: number;
    collectionId?: number;
    maxPassages?: number;
  }): Promise<any> {
    const maxPassages = args.maxPassages || 5;

    // Determine search scope
    let attachmentIds: number[] = [];
    if (args.itemId) {
      const item = Zotero.Items.get(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      attachmentIds = item.getAttachments().filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });
    } else {
      // Search all items (optionally scoped by collection)
      const s = new Zotero.Search();
      s.addCondition("itemType", "is", "attachment");
      if (args.collectionId) {
        s.addCondition("collectionID", "is", String(args.collectionId));
      }
      const allAttachmentIds = await s.search();
      // Filter for PDF attachments (contentType condition not reliable in Zotero 8)
      attachmentIds = allAttachmentIds.filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      }).slice(0, 200);
    }

    // Full-text search via Zotero's built-in indexer
    const Fulltext = (Zotero as any).FullText || (Zotero as any).Fulltext;
    const passages: any[] = [];

    if (Fulltext?.findTextInItems && attachmentIds.length > 0) {
      const items = attachmentIds.map((id: number) => Zotero.Items.get(id)).filter(Boolean);
      try {
        const matches = await Fulltext.findTextInItems(items, args.question, "phrase");
        for (const m of matches as any[]) {
          const att = Zotero.Items.get(m.id);
          if (!att) continue;
          const parent = att.parentItem;
          const snippet = (m.match || "").trim();
          if (snippet.length > 0) {
            passages.push({
              itemId: parent ? parent.id : att.id,
              title: parent ? parent.getField("title") : att.getField("title"),
              snippet,
              source: "fulltext",
              page: m.page || null,
            });
          }
        }
      } catch {
        // Fulltext search may fail
      }
    }

    // Sort by relevance (snippet length and question keyword overlap)
    const questionTerms = new Set(args.question.toLowerCase().split(/\s+/).filter(w => w.length > 2));
    passages.sort((a, b) => {
      const aScore = questionTerms.size > 0
        ? [...questionTerms].filter(t => a.snippet.toLowerCase().includes(t)).length
        : a.snippet.length;
      const bScore = questionTerms.size > 0
        ? [...questionTerms].filter(t => b.snippet.toLowerCase().includes(t)).length
        : b.snippet.length;
      return bScore - aScore;
    });

    const topPassages = passages.slice(0, maxPassages);

    return {
      question: args.question,
      totalMatches: passages.length,
      returnedPassages: topPassages.length,
      passages: topPassages,
      instruction: topPassages.length > 0
        ? `Based on the ${topPassages.length} passages above, answer the question: "${args.question}". Cite the source title for each claim.`
        : "No relevant passages found in the full-text index. Try rephrasing the question or checking if the PDFs are indexed.",
    };
  },

  // ==================== Annotation Management ====================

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

  async analyzePdfStructure(args: {
    itemId: number;
    maxPages?: number;
    includeMarkdown?: boolean;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    const { analyzePdfStructure } = await import("../atomic/pdf-structure-analyzer");
    const result = await analyzePdfStructure(
      args.itemId,
      { maxPages: args.maxPages },
      args.includeMarkdown,
    );

    if (!result.success) {
      return { error: result.error, itemId: args.itemId };
    }

    return result;
  },

  async extractPdfTables(args: {
    itemId: number;
    pageNumber?: number;
    maxPages?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    const { analyzePdf } = await import("../../../pdf/PdfAnalyzerPipeline");
    // When pageNumber is specified, only analyze up to that page (optimization)
    // The actual filtering is done below by t.pageNumber === args.pageNumber
    // maxPages takes precedence; otherwise default to pageNumber as upper bound
    const effectiveMaxPages = args.maxPages || args.pageNumber || undefined;
    const analysis = await analyzePdf(args.itemId, {
      maxPages: effectiveMaxPages,
    });

    if (analysis.totalPages === 0) {
      return { error: "No PDF attachment found", itemId: args.itemId, tables: [] };
    }

    let tables = analysis.allTables;
    if (args.pageNumber) {
      tables = tables.filter((t) => t.pageNumber === args.pageNumber);
    }

    if (tables.length === 0) {
      return {
        success: true,
        itemId: args.itemId,
        tables: [],
        total: 0,
        note: args.pageNumber
          ? `No tables detected on page ${args.pageNumber}`
          : "No tables detected in this PDF",
      };
    }

    return {
      success: true,
      itemId: args.itemId,
      total: tables.length,
      tables: tables.map((t, i) => ({
        index: i + 1,
        pageNumber: t.pageNumber,
        caption: t.caption || undefined,
        rows: t.rows.length,
        columns: t.rows.length > 0 ? t.rows[0].cells.length : 0,
        confidence: Math.round(t.confidence * 100) / 100,
        data: t.rows.map((r) => r.cells.map((c) => c.text.trim())),
      })),
    };
  },

  async getPdfBodyText(args: {
    itemId: number;
    maxPages?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    const { extractPdfBodyText } = await import("../atomic/pdf-body-text-extractor");
    const result = await extractPdfBodyText(args.itemId, args.maxPages);

    if (!result.success) {
      return { error: result.error, itemId: args.itemId };
    }

    return {
      success: true,
      itemId: args.itemId,
      totalPages: result.totalPages,
      analyzedPages: result.analyzedPages,
      charCount: result.charCount,
      columnPages: result.columnPages,
      filteredElements: result.filteredElements,
      processingMs: result.processingMs,
      markdown: result.markdown,
    };
  },

  async parsePaperStructure(args: {
    itemId: number;
    sections?: string[];
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const { default: AICache, CacheKeys } = await import("../../../cache/AICache");

    // Check cache
    const cached = await AICache.get<any>(CacheKeys.paperStructure(args.itemId, "heading"));
    if (cached) return cached;

    // Get markdown content (reuse ContextBudgetManager priority chain)
    const { getPdfFullText, getFirstPdfAttachment } = await import("../../../pdf/PdfTextProvider");
    const attId = getFirstPdfAttachment(args.itemId);
    if (!attId) throw new Error(`No PDF attachment found for item ${args.itemId}`);

    // Try MinerU cache → native markdown cache → plain text
    const mineruMd = await AICache.get<string>(CacheKeys.mineruMarkdown(args.itemId));
    const nativeMd = await AICache.get<string>(CacheKeys.nativeMarkdown(args.itemId));

    let markdown: string | null = null;
    let totalPages = 0;
    let source = "plain";

    if (mineruMd) {
      markdown = mineruMd;
      source = "mineru";
    } else if (nativeMd) {
      markdown = nativeMd;
      source = "native";
    } else {
      // On-demand native conversion
      try {
        const { isNativePdfParserEnabled, convertPdfToMarkdown } = await import("../../../pdf/PdfMarkdownConverter");
        if (isNativePdfParserEnabled()) {
          const result = await convertPdfToMarkdown(attId, { maxPages: 50 });
          if (result.success && result.markdown) {
            await AICache.set(CacheKeys.nativeMarkdown(args.itemId), result.markdown);
            markdown = result.markdown;
            source = "native";
            if (result.stats) totalPages = result.stats.pageCount;
          }
        }
      } catch {}
    }

    // Plain text fallback
    if (!markdown) {
      const textResult = await getPdfFullText(attId);
      if (textResult && textResult.text && textResult.text.length > 100) {
        markdown = textResult.text;
        source = "plain";
      }
    }

    if (!markdown) throw new Error(`Failed to extract text from item ${args.itemId}`);

    // Estimate total pages if not known
    if (totalPages === 0) {
      const textResult = await getPdfFullText(attId);
      totalPages = textResult?.totalPages || Math.ceil(markdown.length / 3000);
    }

    // Parse structure
    const { parseStructureFromMarkdown } = await import("../atomic/paper-structure-parser");
    const structure = await parseStructureFromMarkdown(
      args.itemId,
      markdown,
      totalPages,
      args.sections,
    );

    // Cache result (24h)
    await AICache.set(CacheKeys.paperStructure(args.itemId, "heading"), structure, 24 * 60 * 60 * 1000);

    return { ...structure, source };
  },

  // ── Format Review ──────────────────────────────────────────────────

  async formatReview(args: {
    itemId: number;
    specSource?: string;
    specText?: string;
    specPdfItemId?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    // Check PDF attachment
    const { getFirstPdfAttachment } = await import("../../../pdf/PdfTextProvider");
    const pdfAtt = await getFirstPdfAttachment(args.itemId);
    if (!pdfAtt) {
      return {
        error: "No PDF attachment found for this item",
        itemId: args.itemId,
        hint: "Make sure this item has an imported PDF file.",
      };
    }

    // Gather paper metadata
    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const authors = item.getCreators?.()?.map((c: any) => c.lastName || c.name || "").join(", ") || "";
    const doi = item.getField("DOI") || "";

    // Load format specification
    const specSource = args.specSource || "";
    let specText = "";

    if (specSource === "custom") {
      specText = args.specText || "";
      if (!specText) {
        return {
          error: "Custom specification text is required when specSource is 'custom'",
          itemId: args.itemId,
          hint: "Ask the user to provide their formatting specification as text.",
        };
      }
    } else if (specSource === "attachment" || specSource === "pdf") {
      // Attachment-based spec: PDF, LaTeX (.tex), or DOCX (.docx)
      if (!args.specPdfItemId) {
        return {
          error: "specPdfItemId is required when specSource is 'attachment'",
          itemId: args.itemId,
          hint: "Ask the user which Zotero item contains the format guide document (PDF, LaTeX, or DOCX).",
        };
      }
      const { loadAttachmentSpec } = await import("../atomic/attachment-text-extractor");
      specText = await loadAttachmentSpec(args.specPdfItemId);
      if (!specText) {
        return {
          error: "Could not extract text from the guide document",
          itemId: args.itemId,
          specPdfItemId: args.specPdfItemId,
          hint: "The file may be empty or in an unsupported format (.doc). Ask the user to provide text directly.",
        };
      }
    } else if (specSource) {
      // Predefined template
      const { loadFormatSpec, getCslStyleId } = await import("../atomic/format-spec-loader");
      specText = (await loadFormatSpec(specSource)) || "";
      if (!specText) {
        return {
          error: `Format template '${specSource}' not found`,
          itemId: args.itemId,
          hint: "Available templates: ieee, apa, springer, elsevier, gb-t7714. Call list-format-templates for details.",
        };
      }
    } else {
      return {
        error: "No format specification provided",
        itemId: args.itemId,
        hint: "Ask the user to choose a format template. Call list-format-templates to show options.",
      };
    }

    // Get paper structure via existing handler
    let sections: any[] = [];
    try {
      const structure = await handlers.parsePaperStructure({ itemId: args.itemId });
      sections = structure?.sections || [];
    } catch {
      // Non-critical — AI can fall back to get-pdf-text
    }

    // Determine CSL style ID for citation reformatting
    const { getCslStyleId } = await import("../atomic/format-spec-loader");
    const cslStyleId = getCslStyleId(specSource);

    return {
      itemId: args.itemId,
      paperTitle: title,
      authors,
      abstract: abstract.slice(0, 800),
      doi,
      sections: sections.map((s: any) => ({
        name: s.name,
        startPage: s.startPage,
        endPage: s.endPage,
        wordCount: s.wordCount,
      })),
      specSource,
      specText,
      cslStyleId,
      instruction:
        `Review this paper against the "${specSource}" formatting specification. ` +
        "Step 1: Check metadata (title case, abstract word count, required sections, section order). " +
        "Step 2: For each body section, call get-pdf-text to get text. Check heading numbering style, figure/table captions. " +
        "Step 3: Call extract-paper-references to check citation style and reference format. " +
        "Step 4: Output a Format Violation Report as a markdown table (columns: # | Category | Location | Severity | Issue | Original | Suggested Fix). " +
        "Step 5: If user confirms, generate corrected markdown. " +
        `Step 6: Call export-formatted-docx with formatSpec='${specSource}' to export.` +
        (cslStyleId ? ` For references in Zotero, use generate-bibliography with style='${cslStyleId}'.` : "") +
        " CRITICAL: Only change formatting, never change meaning. Mark uncertain changes as [UNCERTAIN].",
    };
  },

  async listFormatTemplates(): Promise<any> {
    const { listTemplates } = await import("../atomic/format-spec-loader");
    return { templates: listTemplates() };
  },

  // ── Journal Metrics (JCR + CASS + Warning) ──────────────────────

  async getJournalMetrics(args: {
    journalName: string;
    issn?: string;
  }): Promise<any> {
    const { journalName, issn } = args;
    if (!journalName && !issn) {
      return { error: "journalName or issn is required" };
    }

    const result: {
      journalName: string;
      jcr?: Record<string, any>;
      cass?: Record<string, any>;
      warnings?: Array<Record<string, any>>;
    } = { journalName: journalName || "" };

    // JCR lookup
    try {
      const jcrStore = (await import("../../../data/JCRStore")).default;
      const jcrRecord = await jcrStore.lookup(
        issn ? { issn } : { journalName },
      );
      if (jcrRecord) {
        result.jcr = {
          year: jcrRecord.jcr_year,
          jif: jcrRecord.jif,
          fiveYearJif: jcrRecord.five_year_jif,
          jifQuartile: jcrRecord.jif_quartile,
          jifRank: jcrRecord.jif_rank,
          jci: jcrRecord.jci,
          totalCites: jcrRecord.total_cites,
          totalArticles: jcrRecord.total_articles,
        };
        if (!result.journalName) result.journalName = jcrRecord.journal_name;
      }
    } catch { /* JCR store may not be available */ }

    // CASS lookup
    try {
      const cassStore = (await import("../../../data/CASSStore")).default;
      const cassRecord = await cassStore.lookup(
        issn ? { issn } : { journalName },
      );
      if (cassRecord) {
        result.cass = {
          year: cassRecord.cass_year,
          majorCategory: cassRecord.major_category,
          majorCategoryEn: cassRecord.major_category_en,
          majorQuartile: cassRecord.major_quartile,
          majorRank: cassRecord.major_rank,
          majorTotal: cassRecord.major_total,
          isTop: cassRecord.is_top,
          isReview: cassRecord.is_review,
          isOA: cassRecord.is_oa,
          minorCategories: cassRecord.minor_categories,
        };
        if (!result.journalName) result.journalName = cassRecord.journal_name;
      }
    } catch { /* CASS store may not be available */ }

    // Warning lookup
    try {
      const warningStore = (await import("../../../data/WarningListStore")).default;
      const warnings = await warningStore.lookup(result.journalName);
      if (warnings.length > 0) {
        result.warnings = warnings.map((w: { warning_year: number; warning_level: string | null; warning_level_en: string | null; warning_reason: string | null; warning_reason_en: string | null }) => ({
          year: w.warning_year,
          level: w.warning_level,
          levelEn: w.warning_level_en,
          reason: w.warning_reason,
          reasonEn: w.warning_reason_en,
        }));
      }
    } catch { /* Warning store may not be available */ }

    return result;
  },
};

export default handlers;
