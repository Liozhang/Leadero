/** Analysis handlers — full-text QA. */

import { getPdfAttachmentIds } from "../annotations/annotationsShared";

const handlers = {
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
      // User library only — unscoped searches span all group libraries
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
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
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\fulltextQA: " + e);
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
