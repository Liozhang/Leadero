/**
 * Citation Network - Build and analyze citation graphs
 *
 * Constructs citation graphs from Zotero items, finds citation paths,
 * and finds influential papers in a research network.
 */

import agentExecutionGate from "../agent/agentExecutionGate";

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

/** Lightweight relation based on Zotero metadata overlap (no API calls) */
export interface MetadataRelation {
  itemId: number;
  relatedItemId: number;
  relationType: 'shared-author' | 'shared-tag' | 'same-journal' | 'same-year';
  score: number;
}

class CitationNetwork {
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

  async getInfluentialPapers(
    itemIds: number[],
    topN: number = 10,
  ): Promise<Array<CitationNode & { influenceScore: number }>> {
    const citationCounts = new Map<number, number>();

    for (const id of itemIds) {
      const related = await this.getRelatedItems(id);
      for (const relId of related) {
        citationCounts.set(relId, (citationCounts.get(relId) ?? 0) + 1);
      }
    }

    const items = Zotero.Items.get(itemIds).filter(Boolean);
    return items
      .map((item) => ({
        itemId: item.id,
        title: item.getField("title") || "",
        year: item.getField("date")?.slice(0, 4) || "",
        citationCount: citationCounts.get(item.id) ?? 0,
        influenceScore: (citationCounts.get(item.id) ?? 0) / itemIds.length,
      }))
      .sort((a, b) => b.influenceScore - a.influenceScore)
      .slice(0, topN);
  }

  async analyzeResearchLineage(
    itemId: number,
    depth: number = 3,
  ): Promise<{
    lineage: Array<{ itemId: number; title: string; year: string; role: string }>;
    summary: string;
  }> {
    const item = Zotero.Items.get(itemId);
    if (!item) return { lineage: [], summary: "Item not found" };

    const graph = await this.buildCitationGraph(itemId, depth);

    try {
      const AgentEngine = (await import("../agent/AgentEngine")).default;
      const graphText = graph.nodes
        .map(
          (n) =>
            "- [" + n.itemId + "] " + n.title + " (" + n.year + ") [cited " + n.citationCount + "x]",
        )
        .join("\n");

      // 全局执行互斥（2026-08-23 讨论室审计 P1-8）：与 chat/discussion 的
      // execute 共用串行链，防止并发踩 provider 全局态
      const result = await agentExecutionGate.run(() =>
        AgentEngine.execute({
          message:
            "Analyze the research lineage of this paper based on its citation network.\n" +
            "Identify the intellectual heritage: what prior work it builds on, " +
            "what methodological traditions it follows, and what research gaps it addresses.\n\n" +
            "Paper: " + (item.getField("title") || "") + "\n\n" +
            "Citation network:\n" + graphText,
        }),
      );

      const lineage = graph.nodes.map((n) => ({
        itemId: n.itemId,
        title: n.title,
        year: n.year,
        role: "citation",
      }));

      return { lineage, summary: result.content };
    } catch (_e) {
      return { lineage: [], summary: "Analysis failed" };
    }
  }

  /**
   * Find metadata-based relations between Zotero items.
   * Uses only Zotero.Items.get (cached), no network calls.
   */
  findMetadataRelations(itemIds: number[]): MetadataRelation[] {
    if (itemIds.length < 2) return [];

    const items = itemIds.map(id => Zotero.Items.get(id)).filter(Boolean);
    const relations: MetadataRelation[] = [];

    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j];
        const score = this.computeMetadataScore(a, b);
        if (score > 0) {
          relations.push({
            itemId: a.id,
            relatedItemId: b.id,
            relationType: this.getRelationType(a, b),
            score,
          });
        }
      }
    }

    return relations.sort((a, b) => b.score - a.score);
  }

  // ==================== Private ====================

  private computeMetadataScore(a: any, b: any): number {
    let score = 0;

    // Shared authors (high signal)
    const authorsA = new Set(this.getCreators(a));
    const authorsB = new Set(this.getCreators(b));
    let sharedAuthors = 0;
    for (const c of authorsA) { if (authorsB.has(c)) sharedAuthors++; }
    if (sharedAuthors > 0) score += Math.min(0.5, sharedAuthors * 0.15);

    // Shared tags
    const tagsA = new Set((a.getTags?.() || []).map((t: any) => t.tag));
    const tagsB = new Set((b.getTags?.() || []).map((t: any) => t.tag));
    let sharedTags = 0;
    for (const t of tagsA) { if (tagsB.has(t)) sharedTags++; }
    if (sharedTags > 0) score += Math.min(0.3, sharedTags * 0.1);

    // Same journal/publication
    const pubA = (a.getField('publicationTitle') || '').toLowerCase();
    const pubB = (b.getField('publicationTitle') || '').toLowerCase();
    if (pubA && pubB && pubA === pubB) score += 0.2;

    // Same year (weak signal)
    const yearA = a.getField('year') || '';
    const yearB = b.getField('year') || '';
    if (yearA && yearB && yearA === yearB) score += 0.05;

    return Math.min(1, score);
  }

  private getRelationType(a: any, b: any): MetadataRelation['relationType'] {
    const authorsA = new Set(this.getCreators(a));
    const authorsB = new Set(this.getCreators(b));
    for (const c of authorsA) { if (authorsB.has(c)) return 'shared-author'; }

    const tagsA = new Set((a.getTags?.() || []).map((t: any) => t.tag));
    const tagsB = new Set((b.getTags?.() || []).map((t: any) => t.tag));
    for (const t of tagsA) { if (tagsB.has(t)) return 'shared-tag'; }

    const pubA = (a.getField('publicationTitle') || '').toLowerCase();
    const pubB = (b.getField('publicationTitle') || '').toLowerCase();
    if (pubA && pubB && pubA === pubB) return 'same-journal';

    return 'same-year';
  }

  /** Extract normalized creator last names */
  private getCreators(item: any): string[] {
    return (item.getCreators?.() || []).map((c: any) =>
      (c.lastName || c.name || '').toLowerCase().trim()
    ).filter(Boolean);
  }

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

          const node = nodes.get(relId)!;
          node.citationCount++;

          await this.expandGraph(relId, depth - 1, nodes, edges, visited);
        }
      }
    }
  }

  private async getRelatedItems(itemId: number): Promise<number[]> {
    const related: number[] = [];

    try {
      const item = Zotero.Items.get(itemId);
      if (!item) return related;

      // Check dc:relation via official API
      const dcRelation: string[] =
        (item as any).getRelationsByPredicate?.("dc:relation") || [];
      for (const uri of dcRelation) {
        const match = uri.match(/items\/([A-Z0-9]+)/);
        if (match) {
          const relItem = Zotero.Items.getByLibraryAndKey(item.libraryID, match[1]);
          if (relItem) related.push(relItem.id);
        }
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
    } catch (e) {
      Zotero.debug('[Leadero] CitationNetwork: tag-based related search failed: ' + e);
    }

    return [...new Set(related)];
  }
}

export default new CitationNetwork();
