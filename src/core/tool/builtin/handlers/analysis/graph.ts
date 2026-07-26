/** Analysis handlers — relationship graph and full-text QA. */

import { getPdfAttachmentIds } from "../annotationsShared";

// ==================== Handlers ====================

const handlers = {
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

      const { extractKeywords } = await import("../../atomic/keyword-extractor");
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
    const maxNodes = args.maxNodes ?? 50;
    const depth = args.depth ?? 1;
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
            for (const [_pred, objs] of Object.entries(rels)) {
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
                { firstName: c.firstName || "", lastName: c.lastName || "", fieldMode: c.fieldMode ?? 0 },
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
    let attachmentIds: number[];
    if (args.itemId) {
      const item = Zotero.Items.get(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      attachmentIds = getPdfAttachmentIds(item);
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
        for (const m of matches as unknown[]) {
          const att = Zotero.Items.get((m as any).id);
          if (!att) continue;
          const parent = att.parentItem;
          const snippet = ((m as any).match || "").trim();
          if (snippet.length > 0) {
            passages.push({
              itemId: parent ? parent.id : att.id,
              title: parent ? parent.getField("title") : att.getField("title"),
              snippet,
              source: "fulltext",
              page: (m as any).page || null,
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
};

export default handlers;
