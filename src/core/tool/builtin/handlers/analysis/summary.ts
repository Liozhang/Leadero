/** Analysis handlers — paper summary. */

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
};

export default handlers;
