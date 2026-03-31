/**
 * Reading Workflow - AI-powered reading assistance
 *
 * Provides structured reading workflow:
 * 1. Paper structure analysis
 * 2. Context-aware text explanation with cross-references
 * 3. One-click structured note generation
 * 4. Cross-paper concept graph
 */

import { log, logError } from "../../utils/logger";

class ReadingWorkflow {
  /**
   * Analyze paper structure using AI
   */
  async analyzePaperStructure(itemId: number): Promise<{
    sections: Array<{ title: string; summary: string; pages?: string }>;
    methodology?: string;
    keyFindings?: string[];
    limitations?: string[];
  }> {
    const item = Zotero.Items.get(itemId);
    if (!item) throw new Error("Item not found: " + itemId);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Analyze the structure of this academic paper. Identify:\n" +
          "1. Main sections and their purpose\n" +
          "2. Research methodology used\n" +
          "3. Key findings (3-5 bullet points)\n" +
          "4. Stated limitations\n\n" +
          "Title: " + title + "\nAbstract: " + abstract + "\n\n" +
          'Respond in JSON format: {"sections":[{"title":"...","summary":"..."}],"methodology":"...","keyFindings":["..."],"limitations":["..."]}',
        context: { itemId },
      });

      try {
        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        return JSON.parse(cleaned);
      } catch {
        return {
          sections: [{ title: "Full Paper", summary: result.content.slice(0, 500) }],
        };
      }
    } catch (e) {
      logError("ReadingWorkflow.analyzePaperStructure error:", e);
      throw e;
    }
  }

  /**
   * Explain selected text with cross-reference to related papers
   */
  async explainWithContext(
    text: string,
    itemId: number,
  ): Promise<{
    explanation: string;
    relatedItems: Array<{ itemId: number; title: string; context: string }>;
  }> {
    try {
      // Find related papers via semantic search
      let relatedItems: Array<{ itemId: number; title: string; context: string }> = [];
      try {
        const SemanticSearch = (await import("../search/SemanticSearch")).default;
        const similar = await SemanticSearch.searchByQuery(text, { threshold: 0.7, limit: 3 });
        relatedItems = similar.map((s) => ({
          itemId: s.itemID,
          title: Zotero.Items.get(s.itemID)?.getField("title") || "Untitled",
          context: "Similarity: " + (s.similarity * 100).toFixed(0) + "%",
        }));
      } catch {
        // Semantic search unavailable, skip
      }

      // Generate explanation with context
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const relatedContext =
        relatedItems.length > 0
          ? "\n\nRelated papers in the library:\n" +
            relatedItems.map((r) => "- " + r.title + " (" + r.context + ")").join("\n")
          : "";

      const result = await AgentEngine.execute({
        message:
          "Explain the following text from an academic paper. " +
          "Make it clear for a graduate student. " +
          "If there are related papers mentioned, explain how this text relates to them.\n\n" +
          "Text: \"" + text + "\"" +
          relatedContext,
        context: { itemId, selectedText: text },
      });

      return {
        explanation: result.content,
        relatedItems,
      };
    } catch (e) {
      logError("ReadingWorkflow.explainWithContext error:", e);
      return { explanation: "Error generating explanation: " + (e as any).message, relatedItems: [] };
    }
  }

  /**
   * Generate a structured note for an item
   */
  async generateStructuredNote(itemId: number): Promise<string> {
    const item = Zotero.Items.get(itemId);
    if (!item) throw new Error("Item not found: " + itemId);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const creators = (item.getCreators() || [])
      .map((c: any) => c.lastName || c.name)
      .join(", ");
    const year = item.getField("date")?.slice(0, 4) || "";
    const tags = (item.getTags() || []).map((t: any) => t.tag).join(", ");

    // Get existing annotations
    let annotationsText = "";
    try {
      const attachmentIds = item.getAttachments();
      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (att?.isPDFAttachment?.()) {
          const annotIds = (att as any).getAnnotations?.() || [];
          for (const aid of annotIds) {
            const annot = Zotero.Items.get(aid);
            if (annot?.annotationText) {
              annotationsText += "- " + annot.annotationText + "\n";
            }
          }
        }
      }
    } catch {
      // Annotations unavailable
    }

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Generate a structured reading note for this paper. Use the following format:\n\n" +
          "## Summary\n(2-3 sentence summary)\n\n" +
          "## Research Question\n(What question does this paper address?)\n\n" +
          "## Methodology\n(What methods were used?)\n\n" +
          "## Key Findings\n(3-5 main findings)\n\n" +
          "## Innovation\n(What's new compared to prior work?)\n\n" +
          "## Limitations\n(What are the weaknesses?)\n\n" +
          "## Relation to My Research\n(How might this be relevant?)\n\n" +
          "Paper info:\n" +
          "Title: " + title + "\n" +
          "Authors: " + creators + "\n" +
          "Year: " + year + "\n" +
          "Tags: " + tags + "\n" +
          "Abstract: " + abstract + "\n" +
          (annotationsText ? "\nMy highlights:\n" + annotationsText : ""),
        context: { itemId },
      });

      return result.content;
    } catch (e) {
      logError("ReadingWorkflow.generateStructuredNote error:", e);
      throw e;
    }
  }

  /**
   * Build a concept graph across multiple items
   */
  async buildConceptGraph(
    itemIds: number[],
  ): Promise<Array<{ concept: string; items: number[]; relations: string[] }>> {
    const items = Zotero.Items.get(itemIds).filter(Boolean);
    if (items.length === 0) return [];

    const paperSummaries = items
      .map((item) => {
        const title = item.getField("title") || "";
        const abstract = (item.getField("abstractNote") || "").slice(0, 300);
        return "- [" + item.id + "] " + title + ": " + abstract;
      })
      .join("\n");

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Analyze these papers and extract a concept graph. " +
          "Find shared concepts, methods, and themes across them. " +
          "Identify how concepts relate to each other.\n\n" +
          "Papers:\n" + paperSummaries + "\n\n" +
          'Respond in JSON: [{"concept":"...","items":[1,2],"relations":["related to Y"]}]',
      });

      try {
        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        return JSON.parse(cleaned);
      } catch {
        return [];
      }
    } catch (e) {
      logError("ReadingWorkflow.buildConceptGraph error:", e);
      return [];
    }
  }
}

export default new ReadingWorkflow();
