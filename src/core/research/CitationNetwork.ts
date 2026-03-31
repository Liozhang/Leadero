/**
 * Citation Network - Build and analyze citation graphs
 *
 * Constructs citation graphs from Zotero items, finds citation paths,
 * and identifies influential papers in a research network.
 */

import { log, logError } from "../../utils/logger";

export interface CitationNode {
  itemId: number;
  title: string;
  year: string;
  citationCount: number;
}

export interface CitationEdge {
  from: number;
  to: number;
  type: "cites" | "cited-by" | "related";
}

export interface CitationGraph {
  nodes: CitationNode[];
  edges: CitationEdge[];
}

class CitationNetwork {
  /**
   * Build a citation graph starting from an item
   */
  async buildCitationGraph(
    itemId: number,
    depth: number = 2,
  ): Promise<CitationGraph> {
    const nodes: Map<number, CitationNode> = new Map();
    const edges: CitationEdge[] = [];
    const visited = new Set<number>();

    await this.expandGraph(itemId, depth, nodes, edges, visited);

    return {
      nodes: Array.from(nodes.values()),
      edges,
    };
  }

  /**
   * Find citation path between two items
   */
  async findCitationPath(
    fromItemId: number,
    toItemId: number,
    maxDepth: number = 5,
  ): Promise<number[]> {
    // BFS from fromItemId looking for toItemId
    const queue: Array<{ id: number; path: number[] }> = [{ id: fromItemId, path: [fromItemId] }];
    const visited = new Set<number>([fromItemId]);

    while (queue.length > 0) {
      const { id, path } = queue.shift()!;

      if (id === toItemId) return path;
      if (path.length >= maxDepth) continue;

      // Get related/cited items
      const related = await this.getRelatedItems(id);
      for (const relId of related) {
        if (!visited.has(relId)) {
          visited.add(relId);
          queue.push({ id: relId, path: [...path, relId] });
        }
      }
    }

    return []; // No path found
  }

  /**
   * Find the most influential papers in a set of items
   */
  async getInfluentialPapers(
    itemIds: number[],
    topN: number = 10,
  ): Promise<Array<CitationNode & { influenceScore: number }>> {
    const citationCounts = new Map<number, number>();

    for (const id of itemIds) {
      const related = await this.getRelatedItems(id);
      for (const relId of related) {
        citationCounts.set(relId, (citationCounts.get(relId) || 0) + 1);
      }
    }

    const items = Zotero.Items.get(itemIds).filter(Boolean);
    return items
      .map((item) => ({
        itemId: item.id,
        title: item.getField("title") || "",
        year: item.getField("date")?.slice(0, 4) || "",
        citationCount: citationCounts.get(item.id) || 0,
        influenceScore: (citationCounts.get(item.id) || 0) / itemIds.length,
      }))
      .sort((a, b) => b.influenceScore - a.influenceScore)
      .slice(0, topN);
  }

  /**
   * Analyze research lineage for an item
   */
  async analyzeResearchLineage(
    itemId: number,
    depth: number = 3,
  ): Promise<{
    lineage: Array<{ itemId: number; title: string; year: string; role: string }>;
    summary: string;
  }> {
    const item = Zotero.Items.get(itemId);
    if (!item) return { lineage: [], summary: "Item not found" };

    // Build citation graph
    const graph = await this.buildCitationGraph(itemId, depth);

    // Use AI to analyze lineage
    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const graphText = graph.nodes
        .map(
          (n) =>
            "- [" + n.itemId + "] " + n.title + " (" + n.year + ") [cited " + n.citationCount + "x]",
        )
        .join("\n");

      const result = await AgentEngine.execute({
        message:
          "Analyze the research lineage of this paper based on its citation network.\n" +
          "Identify the intellectual heritage: what prior work it builds on, " +
          "what methodological traditions it follows, and what research gaps it addresses.\n\n" +
          "Paper: " + (item.getField("title") || "") + "\n\n" +
          "Citation network:\n" + graphText,
      });

      const lineage = graph.nodes.map((n) => ({
        itemId: n.itemId,
        title: n.title,
        year: n.year,
        role: "citation",
      }));

      return { lineage, summary: result.content };
    } catch (e) {
      logError("CitationNetwork.analyzeResearchLineage error:", e);
      return { lineage: [], summary: "Analysis failed" };
    }
  }

  // ==================== Private ====================

  private async expandGraph(
    itemId: number,
    depth: number,
    nodes: Map<number, CitationNode>,
    edges: CitationEdge[],
    visited: Set<number>,
  ): Promise<void> {
    if (depth <= 0 || visited.has(itemId)) return;
    visited.add(itemId);

    const item = Zotero.Items.get(itemId);
    if (!item) return;

    // Add node
    if (!nodes.has(itemId)) {
      nodes.set(itemId, {
        itemId,
        title: item.getField("title") || "",
        year: item.getField("date")?.slice(0, 4) || "",
        citationCount: 0,
      });
    }

    // Get related items via Zotero Relations
    const related = await this.getRelatedItems(itemId);
    for (const relId of related) {
      if (!visited.has(relId)) {
        const relItem = Zotero.Items.get(relId);
        if (relItem) {
          nodes.set(relId, {
            itemId: relId,
            title: relItem.getField("title") || "",
            year: relItem.getField("date")?.slice(0, 4) || "",
            citationCount: 0,
          });

          edges.push({ from: itemId, to: relId, type: "related" });

          // Update citation count
          const node = nodes.get(relId)!;
          node.citationCount++;

          // Recurse
          await this.expandGraph(relId, depth - 1, nodes, edges, visited);
        }
      }
    }
  }

  private async getRelatedItems(itemId: number): Promise<number[]> {
    const related: number[] = [];

    try {
      // Get relations from Zotero
      const item = Zotero.Items.get(itemId);
      if (!item) return related;

      // Check dc:relation
      const relations = (item as any).relations || {};
      const dcRelation = relations["dc:relation"] || [];
      for (const uri of dcRelation) {
        const match = uri.match(/items\/(\d+)/);
        if (match) related.push(parseInt(match[1]));
      }

      // Also search for items with similar tags
      const tags = item.getTags().slice(0, 3).map((t: any) => t.tag);
      if (tags.length > 0) {
        const s = new (Zotero as any).Search();
        s.addCondition("tag", "is", tags[0]);
        s.addCondition("id", "isNot", String(itemId));
        const ids = await s.search();
        related.push(...ids.slice(0, 5));
      }
    } catch {
      // Relations unavailable
    }

    return [...new Set(related)];
  }
}

export default new CitationNetwork();
