/**
 * Literature Review Generator
 *
 * Automatically generates literature reviews from items in the Zotero library,
 * organized by themes, methodologies, or chronology.
 */

import { log, logError } from "../../utils/logger";

export interface ReviewOptions {
  collectionId?: number;
  tag?: string;
  query?: string;
  style?: "thematic" | "chronological" | "methodological";
  maxItems?: number;
  language?: string;
}

export interface ReviewSection {
  title: string;
  content: string;
  citedItems: number[];
}

export interface ReviewResult {
  title: string;
  abstract: string;
  sections: ReviewSection[];
  conclusion: string;
  bibliography: Array<{ itemId: number; citation: string }>;
  totalItems: number;
}

class LiteratureReview {
  /**
   * Generate a literature review
   */
  async generateReview(options: ReviewOptions = {}): Promise<ReviewResult> {
    const maxItems = options.maxItems || 20;

    // Step 1: Gather items
    const itemIds = await this.gatherItems(options);
    if (itemIds.length === 0) {
      throw new Error("No items found matching criteria");
    }

    const items = Zotero.Items.get(itemIds.slice(0, maxItems)).filter(Boolean);

    // Step 2: Build paper summaries
    const summaries = items.map((item) => ({
      id: item.id,
      title: item.getField("title") || "Untitled",
      abstract: item.getField("abstractNote") || "",
      creators: (item.getCreators() || [])
        .map((c: any) => c.lastName || c.name)
        .slice(0, 3)
        .join(", "),
      year: item.getField("date")?.slice(0, 4) || "n/a",
      tags: (item.getTags() || []).map((t: any) => t.tag).join(", "),
    }));

    // Step 3: Generate review using AI
    const style = options.style || "thematic";
    const lang = options.language || "Chinese";

    const papersText = summaries
      .map(
        (s) =>
          "[" + s.id + "] " + s.creators + " (" + s.year + ") " + s.title +
          "\n   Tags: " + s.tags +
          "\n   Abstract: " + s.abstract.slice(0, 300),
      )
      .join("\n\n");

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Generate a " + style + " literature review in " + lang + " from these " + items.length + " papers.\n\n" +
          "Structure requirements:\n" +
          "1. Start with a title and abstract\n" +
          "2. Organize into " + style + " sections (3-5 sections)\n" +
          "3. Each section should synthesize (not just list) the relevant papers\n" +
          "4. End with a conclusion summarizing gaps and future directions\n" +
          "5. Cite papers by [ID] number\n\n" +
          "Papers:\n" + papersText + "\n\n" +
          'Respond in JSON: {"title":"...","abstract":"...","sections":[{"title":"...","content":"...","citedItems":[1,2]}],"conclusion":"..."}',
      });

      try {
        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        const parsed = JSON.parse(cleaned);

        const bibliography = summaries.map((s) => ({
          itemId: s.id,
          citation: s.creators + " (" + s.year + ") " + s.title,
        }));

        return {
          title: parsed.title || "Literature Review",
          abstract: parsed.abstract || "",
          sections: parsed.sections || [],
          conclusion: parsed.conclusion || "",
          bibliography,
          totalItems: items.length,
        };
      } catch {
        // Return raw content as single section
        return {
          title: "Literature Review",
          abstract: "",
          sections: [{ title: "Review", content: result.content, citedItems: itemIds }],
          conclusion: "",
          bibliography: summaries.map((s) => ({
            itemId: s.id,
            citation: s.creators + " (" + s.year + ") " + s.title,
          })),
          totalItems: items.length,
        };
      }
    } catch (e) {
      logError("LiteratureReview.generateReview error:", e);
      throw e;
    }
  }

  /**
   * Generate a review for a specific section/theme
   */
  async generateSectionReview(
    itemIds: number[],
    section: string,
  ): Promise<string> {
    const items = Zotero.Items.get(itemIds).filter(Boolean);
    const papersText = items
      .map(
        (item) =>
          "- [" + item.id + "] " +
          (item.getCreators() || []).map((c: any) => c.lastName || c.name).slice(0, 3).join(", ") +
          " (" + (item.getField("date")?.slice(0, 4) || "") + ") " +
          item.getField("title") +
          ": " + (item.getField("abstractNote") || "").slice(0, 200),
      )
      .join("\n");

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Write a literature review section about \"" + section + "\" based on these papers.\n\n" +
          "Papers:\n" + papersText,
      });
      return result.content;
    } catch (e) {
      logError("LiteratureReview.generateSectionReview error:", e);
      return "Error generating review: " + (e as any).message;
    }
  }

  /**
   * Save review as a Zotero note
   */
  async saveAsNote(
    result: ReviewResult,
    parentItemId?: number,
  ): Promise<number> {
    let html = "<h1>" + result.title + "</h1>";
    html += "<p><strong>Abstract:</strong> " + result.abstract + "</p>";

    for (const section of result.sections) {
      html += "<h2>" + section.title + "</h2>";
      html += "<p>" + section.content.replace(/\n/g, "</p><p>") + "</p>";
    }

    html += "<h2>Conclusion</h2>";
    html += "<p>" + result.conclusion.replace(/\n/g, "</p><p>") + "</p>";

    html += "<h2>References</h2><ul>";
    for (const ref of result.bibliography) {
      html += "<li>" + ref.citation + "</li>";
    }
    html += "</ul>";

    const note = new (Zotero as any).Item("note");
    note.libraryID = Zotero.Libraries.userLibraryID;
    if (parentItemId) note.parentID = parentItemId;
    note.setNote(html);
    await note.saveTx();

    log("Literature review saved as note: " + note.id);
    return note.id;
  }

  // ==================== Private ====================

  private async gatherItems(options: ReviewOptions): Promise<number[]> {
    if (options.collectionId) {
      const col = await Zotero.Collections.getAsync(options.collectionId);
      return col ? (await col.getChildItems()).map((i: any) => i.id) : [];
    }

    const s = new (Zotero as any).Search();
    if (options.tag) s.addCondition("tag", "is", options.tag);
    if (options.query) s.addCondition("quicksearch-titleCreatorYear", "contains", options.query);
    if (!options.tag && !options.query) {
      s.addCondition("itemType", "is", "journalArticle");
    }
    return s.search();
  }
}

export default new LiteratureReview();
