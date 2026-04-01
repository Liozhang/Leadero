/**
 * Concept Tracker - Track concept evolution across papers
 *
 * Finds how a concept appears and evolves across different papers in the library,
 * building a timeline of conceptual development.
 */

export interface ConceptTimelineEntry {
  itemId: number;
  title: string;
  year: string;
  context: string;
  evolution: string;
}

export interface ConceptTrackResult {
  concept: string;
  timeline: ConceptTimelineEntry[];
  relatedConcepts: string[];
}

class ConceptTracker {
  async trackConcept(
    concept: string,
    maxItems: number = 15,
  ): Promise<ConceptTrackResult> {
    try {
      // Step 1: Find relevant papers
      const itemIds = await this.findConceptPapers(concept, maxItems);
      if (itemIds.length === 0) {
        return { concept, timeline: [], relatedConcepts: [] };
      }

      // Step 2: Build paper summaries
      const items = Zotero.Items.get(itemIds).filter(Boolean);
      const papers = items.map((item) => ({
        id: item.id,
        title: item.getField("title") || "Untitled",
        year: item.getField("date")?.slice(0, 4) || "n/a",
        abstract: (item.getField("abstractNote") || "").slice(0, 300),
        creators: (item.getCreators() || [])
          .map((c: any) => c.lastName || c.name)
          .slice(0, 3)
          .join(", "),
      }));

      papers.sort((a, b) => a.year.localeCompare(b.year));

      // Step 3: Use AI to analyze concept evolution
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const papersText = papers
        .map((p) => "[" + p.id + "] " + p.creators + " (" + p.year + ") " + p.title + "\n   " + p.abstract)
        .join("\n\n");

      const result = await AgentEngine.execute({
        message:
          "Track how the concept \"" + concept + "\" evolves across these papers.\n\n" +
          "For each paper, describe:\n" +
          "1. How this concept is used/defined\n" +
          "2. How it differs from or extends previous usage\n\n" +
          "Also list 3-5 related concepts that co-occur with \"" + concept + "\".\n\n" +
          "Papers (sorted chronologically):\n" + papersText + "\n\n" +
          'Respond in JSON: {"timeline":[{"itemId":1,"year":"2020","context":"...","evolution":"..."}],"relatedConcepts":["..."]}',
      });

      try {
        const cleaned = result.content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
        const parsed = JSON.parse(cleaned);

        const timeline: ConceptTimelineEntry[] = (parsed.timeline || []).map((t: any) => {
          const paper = papers.find((p) => p.id === t.itemId);
          return {
            itemId: t.itemId,
            title: paper?.title || "",
            year: t.year || paper?.year || "",
            context: t.context || "",
            evolution: t.evolution || "",
          };
        });

        return {
          concept,
          timeline,
          relatedConcepts: parsed.relatedConcepts || [],
        };
      } catch {
        return {
          concept,
          timeline: papers.map((p) => ({
            itemId: p.id,
            title: p.title,
            year: p.year,
            context: "Mentions " + concept,
            evolution: "",
          })),
          relatedConcepts: [],
        };
      }
    } catch (e) {
      return { concept, timeline: [], relatedConcepts: [] };
    }
  }

  async findConceptRelations(
    concept1: string,
    concept2: string,
  ): Promise<{
    sharedPapers: number[];
    relationDescription: string;
  }> {
    try {
      const papers1 = await this.findConceptPapers(concept1, 10);
      const papers2 = await this.findConceptPapers(concept2, 10);
      const shared = papers1.filter((id) => papers2.includes(id));

      if (shared.length === 0) {
        return { sharedPapers: [], relationDescription: "No shared papers found" };
      }

      const items = Zotero.Items.get(shared).filter(Boolean);
      const titles = items.map((i) => "- " + (i.getField("title") || "")).join("\n");

      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const result = await AgentEngine.execute({
        message:
          "Describe the relationship between \"" + concept1 + "\" and \"" + concept2 +
          "\" based on these shared papers:\n" + titles,
      });

      return {
        sharedPapers: shared,
        relationDescription: result.content,
      };
    } catch (e) {
      return { sharedPapers: [], relationDescription: "Error: " + (e as any).message };
    }
  }

  private async findConceptPapers(concept: string, maxItems: number): Promise<number[]> {
    try {
      const SemanticSearch = (await import("../search/SemanticSearch")).default;
      const results = await SemanticSearch.searchByQuery(concept, { threshold: 0.6, limit: maxItems });
      if (results.length > 0) return results.map((r) => r.itemID);
    } catch {
      // Fall through to keyword search
    }

    const s = new (Zotero as any).Search();
    s.addCondition("fulltextWord", "contains", concept);
    const ids = await s.search();
    return ids.slice(0, maxItems);
  }
}

export default new ConceptTracker();
