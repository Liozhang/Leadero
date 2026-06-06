/**
 * CitationGraphBuilder — Builds paper similarity graphs.
 *
 * Imitates Connected Papers' approach:
 * - Co-citation similarity: papers cited together
 * - Bibliographic coupling: papers that cite the same references
 * - Local citation relations: direct cites/cited-by links
 *
 * Outputs PaperGraphData for visualization.
 */

import relationManager, { RelationType } from "../relations/RelationManager";

// ── Types ──────────────────────────────────────────────────────────

export interface PaperNode {
  id: number;
  title: string;
  year: number;
  citationCount: number;
  doi?: string;
}

export interface PaperEdge {
  source: number;
  target: number;
  type: "cites" | "cited-by" | "similar";
  strength: number; // 0..1
}

export interface PaperGraphData {
  nodes: PaperNode[];
  edges: PaperEdge[];
  seedId: number;
}

export interface CollectionGraphData {
  nodes: PaperNode[];
  edges: PaperEdge[];
  seedIds: number[];
}

// ── Year color interpolator (export for UI use) ────────────────────

/**
 * Map a publication year to a color on a gradient.
 * Older → blue (#2ea8e5), middle → green (#16a34a), newer → red (#dc2626).
 */
export function yearToColor(year: number, minYear: number, maxYear: number): string {
  if (maxYear <= minYear) return "#2ea8e5";
  const t = Math.max(0, Math.min(1, (year - minYear) / (maxYear - minYear)));

  // Two-segment gradient: blue → green → red
  if (t < 0.5) {
    const s = t * 2;
    return interpolateColor("#2ea8e5", "#16a34a", s);
  } else {
    const s = (t - 0.5) * 2;
    return interpolateColor("#16a34a", "#dc2626", s);
  }
}

function interpolateColor(a: string, b: string, t: number): string {
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${bl.toString(16).padStart(2, "0")}`;
}

// ── Builder ────────────────────────────────────────────────────────

class CitationGraphBuilder {
  /**
   * Build a paper similarity graph centered on a seed paper.
   *
   * @param seedItemId - The Zotero item ID of the seed paper
   * @param depth - BFS depth (1 = direct, 2 = 2-hop)
   */
  async buildGraph(seedItemId: number, depth = 2): Promise<PaperGraphData> {
    const visited = new Set<number>();
    const nodeMap = new Map<number, PaperNode>();
    const edgeMap = new Map<string, PaperEdge>();

    // BFS from seed
    const queue: Array<{ itemId: number; d: number }> = [{ itemId: seedItemId, d: 0 }];
    visited.add(seedItemId);
    let qi = 0;

    while (qi < queue.length) {
      const { itemId, d } = queue[qi++];

      // Create node
      if (!nodeMap.has(itemId)) {
        nodeMap.set(itemId, this.buildNode(itemId));
      }

      if (d >= depth) continue;

      // Get citation relations
      const { cites, citedBy } = await relationManager.getCitationRelations(itemId);

      // Add edges + enqueue citing items
      for (const [citedId] of cites) {
        this.addEdge(itemId, citedId, "cites", 0.8, edgeMap);
        if (!visited.has(citedId)) {
          visited.add(citedId);
          queue.push({ itemId: citedId, d: d + 1 });
        }
      }

      // Add reverse edges + enqueue cited-by items
      for (const [citingId] of citedBy) {
        this.addEdge(citingId, itemId, "cited-by", 0.8, edgeMap);
        if (!visited.has(citingId)) {
          visited.add(citingId);
          queue.push({ itemId: citingId, d: d + 1 });
        }
      }
    }

    // Compute co-citation similarities for all pairs in the graph
    const nodeIds = Array.from(nodeMap.keys());
    await this.addCoCitationEdges(nodeMap, nodeIds, edgeMap);

    // Populate citationCount: count cited-by edges targeting each node
    this.populateCitationCounts(nodeMap, edgeMap);

    const nodes = Array.from(nodeMap.values());
    const edges = Array.from(edgeMap.values());

    return { nodes, edges, seedId: seedItemId };
  }

  /**
   * Build a paper graph for a collection of papers.
   * Runs BFS from each seed, merges nodes and edges.
   */
  async buildCollectionGraph(seedItemIds: number[], depth = 2): Promise<CollectionGraphData> {
    const nodeMap = new Map<number, PaperNode>();
    const edgeMap = new Map<string, PaperEdge>();

    for (const seedId of seedItemIds) {
      if (!nodeMap.has(seedId)) {
        nodeMap.set(seedId, this.buildNode(seedId));
      }

      const queue: Array<{ itemId: number; d: number }> = [{ itemId: seedId, d: 0 }];
      const visited = new Set<number>([seedId]);
      let qi = 0;

      while (qi < queue.length) {
        const { itemId, d } = queue[qi++];

        if (!nodeMap.has(itemId)) {
          nodeMap.set(itemId, this.buildNode(itemId));
        }

        if (d >= depth) continue;

        const { cites, citedBy } = await relationManager.getCitationRelations(itemId);

        for (const [citedId] of cites) {
          this.addEdge(itemId, citedId, 'cites', 0.8, edgeMap);
          if (!visited.has(citedId)) {
            visited.add(citedId);
            queue.push({ itemId: citedId, d: d + 1 });
          }
        }

        for (const [citingId] of citedBy) {
          this.addEdge(citingId, itemId, 'cited-by', 0.8, edgeMap);
          if (!visited.has(citingId)) {
            visited.add(citingId);
            queue.push({ itemId: citingId, d: d + 1 });
          }
        }
      }
    }

    // Co-citation similarity for all pairs
    const nodeIds = Array.from(nodeMap.keys());
    await this.addCoCitationEdges(nodeMap, nodeIds, edgeMap);

    // Populate citationCount: count cited-by edges targeting each node
    this.populateCitationCounts(nodeMap, edgeMap);

    const nodes = Array.from(nodeMap.values());
    const edges = Array.from(edgeMap.values());

    return { nodes, edges, seedIds: seedItemIds };
  }

  /**
   * Compute co-citation similarity: two papers A and B are similar
   * if they are cited by the same papers.
   */
  private async addCoCitationEdges(
    nodeMap: Map<number, PaperNode>,
    nodeIds: number[],
    edgeMap: Map<string, PaperEdge>,
  ): Promise<void> {
    // For each node, get who cites it
    const citedByMap = new Map<number, Set<number>>();
    for (const id of nodeIds) {
      const { citedBy } = await relationManager.getCitationRelations(id);
      citedByMap.set(id, new Set(citedBy.keys()));
    }

    // Compute pairwise overlap
    const ids = Array.from(nodeMap.keys());
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i];
        const b = ids[j];
        const citersA = citedByMap.get(a);
        const citersB = citedByMap.get(b);
        if (!citersA || !citersB) continue;

        // Jaccard: |A ∩ B| / |A ∪ B|
        let intersect = 0;
        for (const c of citersA) {
          if (citersB.has(c)) intersect++;
        }
        const union = citersA.size + citersB.size - intersect;
        const similarity = union > 0 ? intersect / union : 0;

        if (similarity > 0.05) {
          this.addEdge(a, b, "similar", similarity, edgeMap);
        }
      }
    }
  }

  private buildNode(itemId: number): PaperNode {
    const item = Zotero.Items.get(itemId);
    if (!item) {
      return { id: itemId, title: `Item ${itemId}`, year: 0, citationCount: 0 };
    }
    return {
      id: itemId,
      title: item.getField("title") || `Item ${itemId}`,
      year: parseInt((item.getField("date") || "").slice(0, 4)) || 0,
      citationCount: 0, // Will be populated by caller or from S2
      doi: (item.getField("DOI") || "").trim() || undefined,
    };
  }

  private addEdge(
    source: number,
    target: number,
    type: PaperEdge["type"],
    strength: number,
    edgeMap: Map<string, PaperEdge>,
  ): void {
    const key = `${source}:${target}:${type}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.strength = Math.max(existing.strength, strength);
    } else {
      edgeMap.set(key, { source, target, type, strength });
    }
  }

  private populateCitationCounts(
    nodeMap: Map<number, PaperNode>,
    edgeMap: Map<string, PaperEdge>,
  ): void {
    const countMap = new Map<number, number>();
    for (const edge of edgeMap.values()) {
      if (edge.type === "cited-by") {
        countMap.set(edge.target, (countMap.get(edge.target) || 0) + 1);
      }
    }
    for (const [id, count] of countMap) {
      const node = nodeMap.get(id);
      if (node) node.citationCount = count;
    }
  }
}

export default new CitationGraphBuilder();