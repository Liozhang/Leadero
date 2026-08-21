/**
 * BibliometricGraphBuilder — Builds tag co-occurrence, author collaboration,
 * and (optionally) citation similarity graphs from Zotero items.
 *
 * Pure TypeScript, no external deps beyond Leadero core.
 */

import { MAX_NODES_LIMIT } from "./CitationGraphBuilder";
import relationManager from "../relations/RelationManager";

// ==============================
// Inline Kleinberg Burst Detection
// ==============================

/**
 * Inline implementation of Kleinberg's burst detection algorithm.
 * Replaces the `kleinberg-burst` npm package to avoid `assert` module
 * dependency in Zotero's XPCOM sandbox.
 */
function kleinbergBurst(
  offsets: number[],
  opts: { s?: number; gamma?: number } = {},
): number[] {
  const s = opts.s ?? 2;
  const gamma = opts.gamma ?? 1;

  if (offsets.length === 0) return [];

  // Compute gaps between consecutive offsets.
  const gaps: number[] = [];
  for (let i = 1; i < offsets.length; i++) {
    gaps.push(offsets[i] - offsets[i - 1]);
  }
  const n = gaps.length;
  const sumGaps = gaps.reduce((a, b) => a + b, 0);
  const minGap = Math.min(...gaps);

  // Number of states.
  const k = Math.ceil(1 + Math.log(sumGaps) / Math.log(s) + Math.log(1 / minGap) / Math.log(s));

  // Transition cost tau(i, j) for i < j.
  const gammaLogN = gamma * Math.log(n);
  const tau = (i: number, j: number) => (i < j ? (j - i) * gammaLogN : 0);

  // State frequency f(i, x) = alpha * exp(-alpha * x).
  const ghat = sumGaps / n;
  const alpha = (i: number) => Math.pow(s, i) / ghat;
  const f = (i: number, x: number) => alpha(i) * Math.exp(-alpha(i) * x);

  // DP: table[i] = min cost to reach state i at current time.
  let table = [0, ...Array.from({ length: k - 1 }, () => Infinity)];
  const paths: number[][] = Array.from({ length: k }, () => [0]);

  for (let t = 0; t < n; t++) {
    const gap = gaps[t];
    const newTable = new Array(k).fill(0);
    const newPaths: number[][] = Array.from({ length: k }, () => []);

    for (let j = 0; j < k; j++) {
      let minCost = Infinity;
      let minState = 0;
      for (let i = 0; i < k; i++) {
        const cost = table[i] + tau(i, j) - Math.log(f(j, gap));
        if (cost < minCost) {
          minCost = cost;
          minState = i;
        }
      }
      newTable[j] = minCost;
      newPaths[j] = [...paths[minState], j];
    }

    table = newTable;
    paths.splice(0, paths.length, ...newPaths);
  }

  // Find optimal final state.
  let finalState = 0;
  let minFinalCost = Infinity;
  for (let j = 0; j < k; j++) {
    if (table[j] < minFinalCost) {
      minFinalCost = table[j];
      finalState = j;
    }
  }

  return paths[finalState];
}

export interface BibTagNode {
  id: string;           // `tag:${normalizedName}`
  label: string;        // 原始 tag 名（保留大小写用于展示）
  count: number;        // 出现篇数
}

export interface BibAuthorNode {
  id: string;           // `author:${lastName},${firstName}`
  label: string;        // 显示名（"LastName, FirstName" 或仅 LastName）
  paperCount: number;   // 在范围内的篇数
}

export interface BibPaperNode {
  id: string;           // `paper:${itemId}`
  label: string;        // 论文标题
  year?: number;
  citationCount?: number;
}

export interface BibEdge {
  source: string;
  target: string;
  type: 'co-occurs' | 'co-authors' | 'cites' | 'cited-by';
  weight: number;       // 原始共现次数 / 合作篇数 / 引用次数
}

export interface BibliometricGraphData {
  tagNodes: BibTagNode[];
  authorNodes: BibAuthorNode[];
  paperNodes: BibPaperNode[];
  edges: BibEdge[];
  tagBursts: Array<{
    tagId: string;
    label: string;
    burstLevel: number;
    burstStart: string;
    burstEnd: string;
  }>;
}

/**
 * 构建选项。
 */
export interface BibliometricBuildOptions {
  /** 共现阈值：两个 tag 至少共同出现于 N 篇文献才建边。默认 2 */
  minCoOccurrence?: number;
  /** tag 节点上限（按 itemCount 降序截取）。默认 2000，防止 O(T²) 爆炸 */
  maxTagNodes?: number;
  /** author 节点上限（按 paperCount 降序截取）。默认 2000 */
  maxAuthorNodes?: number;
}

/**
 * 图谱数据范围——与 CitationGraphBuilder.GraphScope 对齐，
 * 便于 GraphPane 统一传给 buildScopedGraph / buildBibliometricGraph。
 */
export interface BibliometricGraphScope {
  sinceDays?: number | null;
  collections?: number[];
  itemTypes?: string[];
  tags?: string[];
  domains?: string[];
  searchQuery?: string;
}

// ── Helpers ────────────────────────────────────────────────────────────

function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

function authorKey(creator: { lastName?: string; firstName?: string }): string {
  const last = (creator.lastName || '').trim();
  const first = (creator.firstName || '').trim();
  return `${last},${first}`;
}

function authorLabel(creator: { lastName?: string; firstName?: string }): string {
  const last = (creator.lastName || '').trim();
  const first = (creator.firstName || '').trim();
  if (last && first) return `${last}, ${first}`;
  if (last) return last;
  return first || 'Unknown';
}

// ── Builder ────────────────────────────────────────────────────────────

export class BibliometricGraphBuilder {
  private resolveOptions(
    options?: BibliometricBuildOptions,
  ): Required<Pick<BibliometricBuildOptions, 'minCoOccurrence' | 'maxTagNodes' | 'maxAuthorNodes'>> {
    return {
      minCoOccurrence: options?.minCoOccurrence ?? 2,
      maxTagNodes: options?.maxTagNodes ?? 2000,
      maxAuthorNodes: options?.maxAuthorNodes ?? 2000,
    };
  }

  /**
   * Build a bibliometric graph from items in the given scope.
   *
   * @param scope - Data range filter (collections / tags / itemTypes / sinceDays / searchQuery).
   * @param options - Algorithm tuning (thresholds, node caps).
   * @returns BibliometricGraphData containing tag nodes, author nodes, co-occurrence / collaboration edges,
   *          and tag burst annotations (Kleinberg burst detection).
   */
  async build(
    scope: BibliometricGraphScope,
    options?: BibliometricBuildOptions,
  ): Promise<BibliometricGraphData> {
    const { minCoOccurrence, maxTagNodes, maxAuthorNodes } = this.resolveOptions(options);

    // 1. Fetch items in scope (reuse Zotero search primitives).
    const items = await this.fetchItemsInScope(scope);

    // 2. Build tag co-occurrence network (+ collect time series for burst detection).
    const tagResult = this.buildTagNetwork(items, minCoOccurrence, maxTagNodes);

    // 2.5 Detect bursty tags (Kleinberg) — runs on the top-N tag time series.
    const tagBursts = this.detectTagBursts(tagResult.tagTimeSeries);

    // 3. Build author collaboration network.
    const authorResult = this.buildAuthorNetwork(items, maxAuthorNodes);

    // 4. Build citation network (cites / cited-by) from Leadero relation store.
    const citationResult = await this.buildCitationNetwork(items);

    // 5. Merge edges (tag + author + citation).
    const edges: BibEdge[] = [
      ...tagResult.edges,
      ...authorResult.edges,
      ...citationResult.edges,
    ];

    return {
      tagNodes: tagResult.tagNodes,
      authorNodes: authorResult.authorNodes,
      paperNodes: citationResult.paperNodes,
      edges,
      tagBursts,
    };
  }

  // ── Item fetching ────────────────────────────────────────────────────

  private async fetchItemsInScope(scope: BibliometricGraphScope): Promise<any[]> {
    const search = new (Zotero as any).Search();

    search.addCondition("itemType", "isNot", "attachment");
    search.addCondition("itemType", "isNot", "note");

    if (scope.itemTypes && scope.itemTypes.length > 0) {
      for (const it of scope.itemTypes) {
        search.addCondition("itemType", "is", it);
      }
    }

    if (scope.sinceDays && scope.sinceDays > 0) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - scope.sinceDays);
      const dateStr = cutoff.toISOString().slice(0, 10);
      search.addCondition("date", "isAfter", dateStr);
    }

    if (scope.searchQuery) {
      search.addCondition("quicksearch-titleCreatorYear", "contains", scope.searchQuery);
    }

    let ids: number[];
    try {
      ids = await search.search();
    } catch (e) {
      Zotero.debug("[Leadero] BibliometricGraphBuilder: " + e);
      return [];
    }

    const items = ids.map((id: number) => (Zotero.Items.get(id) || null)).filter((item: any) => item);
    let filtered = items;

    if (scope.collections && scope.collections.length > 0) {
      const colSet = new Set(scope.collections);
      filtered = filtered.filter((item: any) => {
        const itemCols = item.getCollections?.() || [];
        return itemCols.some((cid: number) => colSet.has(cid));
      });
    }

    if (scope.tags && scope.tags.length > 0) {
      const tagSet = new Set(scope.tags.map(normalizeTag));
      filtered = filtered.filter((item: any) => {
        const itemTags = item.getTags?.() || [];
        return itemTags.some((t: any) => tagSet.has(normalizeTag(t.name || t)));
      });
    }

    return filtered;
  }

  // ── Tag network ──────────────────────────────────────────────────────

  private collectTagTimeSeries(
    items: any[],
  ): Map<string, { label: string; dates: number[] }> {
    const tagTimeMap = new Map<string, { label: string; dates: number[] }>();
    for (const item of items) {
      const rawTags = item.getTags?.() || [];
      const seen = new Set<string>();
      const raw = Zotero.Date.sqlToDate(item.dateAdded, true);
      const ts = raw ? raw.getTime() : 0;
      if (!ts) continue;
      for (const t of rawTags) {
        const name = (t.name || t || '').trim();
        if (!name) continue;
        const norm = normalizeTag(name);
        if (seen.has(norm)) continue;
        seen.add(norm);
        const entry = tagTimeMap.get(norm);
        if (entry) {
          entry.dates.push(ts);
        } else {
          tagTimeMap.set(norm, { label: name, dates: [ts] });
        }
      }
    }
    // Deduplicate + sort per tag (kleinberg-burst requires strictly increasing offsets).
    for (const [, entry] of tagTimeMap) {
      entry.dates = Array.from(new Set(entry.dates)).sort((a, b) => a - b);
    }
    return tagTimeMap;
  }

  private buildTagNetwork(
    items: any[],
    minCoOccurrence: number,
    maxTagNodes: number,
  ): { tagNodes: BibTagNode[]; edges: BibEdge[]; tagTimeSeries: Map<string, { label: string; dates: number[] }> } {
    // Map<normalizedTag, { label: string, itemIds: Set<number>, dates: number[] }>
    const tagMap = new Map<string, { label: string; itemIds: Set<number>; dates: number[] }>();

    for (const item of items) {
      const rawTags = item.getTags?.() || [];
      const seen = new Set<string>();
      const raw = Zotero.Date.sqlToDate(item.dateAdded, true);
      const ts = raw ? raw.getTime() : 0;
      for (const t of rawTags) {
        const name = (t.name || t || '').trim();
        if (!name) continue;
        const norm = normalizeTag(name);
        if (seen.has(norm)) continue; // 同一 item 内去重
        seen.add(norm);

        const entry = tagMap.get(norm);
        if (entry) {
          entry.itemIds.add(item.id);
          if (ts) entry.dates.push(ts);
        } else {
          tagMap.set(norm, {
            label: name,
            itemIds: new Set([item.id]),
            dates: ts ? [ts] : [],
          });
        }
      }
    }

    // Sort by itemCount desc, take top maxTagNodes.
    const sorted = [...tagMap.entries()].sort((a, b) => b[1].itemIds.size - a[1].itemIds.size);
    const top = sorted.slice(0, maxTagNodes);
    const tagNodes: BibTagNode[] = top.map(([norm, entry]) => ({
      id: `bib:tag:${norm}`,
      label: entry.label,
      count: entry.itemIds.size,
    }));

    const tagItemMap = new Map(top.map(([norm, entry]) => [norm, entry.itemIds]));
    const tagTimeSeries = new Map(top.map(([norm, entry]) => [norm, { label: entry.label, dates: entry.dates }]));

    // Build co-occurrence edges using an item-centric algorithm.
    // Instead of O(T²) pair-wise set intersection, we iterate items once
    // and emit tag pairs per item. This reduces complexity from
    //   O(T² × avgSetSize)  →  O(N × avgTags²)
    // where N = items, T = top tags (≤ maxTagNodes), avgTags = tags per item.
    // For typical libraries (N≈10⁴, avgTags≈5, T≤2000) this is 2–3 orders
    // of magnitude faster than the pair-wise approach.
    const itemTagMap = new Map<number, Set<string>>();
    for (const [norm, itemIds] of tagItemMap) {
      for (const itemId of itemIds) {
        const tags = itemTagMap.get(itemId) ?? new Set<string>();
        tags.add(norm);
        itemTagMap.set(itemId, tags);
      }
    }

    const pairCounts = new Map<string, number>();
    for (const [, tags] of itemTagMap) {
      const arr = Array.from(tags);
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          const a = arr[i];
          const b = arr[j];
          const key = a < b ? `${a}|${b}` : `${b}|${a}`;
          pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
        }
      }
    }

    const edges: BibEdge[] = [];
    for (const [key, count] of pairCounts) {
      if (count >= minCoOccurrence) {
        const [a, b] = key.split("|");
        edges.push({
          source: `bib:tag:${a}`,
          target: `bib:tag:${b}`,
          type: 'co-occurs',
          weight: count,
        });
      }
    }

    return { tagNodes, edges, tagTimeSeries };
  }

  // ── Burst detection (Kleinberg) ───────────────────────────────────────

  /**
   * Detect bursty tags using Kleinberg's burst detection algorithm (kleinberg-burst npm package).
   *
   * 对每个 tag 收集其 papers 的 dateAdded 时间序列，转为 day-offset，
   * 输入 kleinberg-burst 得到 burst state 序列，取最大 state 作为 burstLevel。
   *
   * @param tagTimeSeries - Map<normalizedTag, { label, dates: number[] }>
   * @param minBurstLevel - 最低 burst 阈值（>=1 才算 burst）。默认 2
   * @param maxResults - 最多返回多少个 bursty tag。默认 50
   * @returns 按 burstLevel 降序排列的 burst 列表
   */
  private detectTagBursts(
    tagTimeSeries: Map<string, { label: string; dates: number[] }>,
    minBurstLevel: number = 2,
    maxResults: number = 50,
  ): Array<{
    tagId: string;
    label: string;
    burstLevel: number;
    burstStart: string;
    burstEnd: string;
  }> {
    const results: Array<{
      tagId: string;
      label: string;
      burstLevel: number;
      burstStart: string;
      burstEnd: string;
    }> = [];

    for (const [norm, { label, dates }] of tagTimeSeries) {
      // Need >= 2 unique time points for kleinberg-burst.
      const uniqueOffsets = Array.from(new Set(dates));
      if (uniqueOffsets.length < 2) continue;

      let levels: number[];
      try {
        levels = kleinbergBurst(uniqueOffsets, { s: 2, gamma: 1 });
      } catch (e) {
        Zotero.debug("[Leadero] BibliometricGraphBuilder: " + e);
        continue; // algorithm asserts (e.g. non-unique); skip gracefully
      }
      const maxLevel = Math.max(...levels);
      if (maxLevel < minBurstLevel) continue;

      // Extract burst periods (state transitions: s0 → s1+).
      const burstPoints: number[] = [];
      for (let i = 1; i < levels.length; i++) {
        if (levels[i] > 0 && levels[i - 1] === 0) {
          burstPoints.push(uniqueOffsets[i]);
        }
      }
      const firstBurst = burstPoints[0] ?? uniqueOffsets[0];
      const lastBurst = burstPoints[burstPoints.length - 1] ?? uniqueOffsets[uniqueOffsets.length - 1];

      results.push({
        tagId: `bib:tag:${norm}`,
        label,
        burstLevel: maxLevel,
        burstStart: new Date(firstBurst).toISOString().slice(0, 10),
        burstEnd: new Date(lastBurst).toISOString().slice(0, 10),
      });
    }

    // Sort by burstLevel desc, take top N.
    results.sort((a, b) => b.burstLevel - a.burstLevel);
    return results.slice(0, maxResults);
  }

  // ── Author network ───────────────────────────────────────────────────

  private buildAuthorNetwork(
    items: any[],
    maxAuthorNodes: number,
  ): { authorNodes: BibAuthorNode[]; edges: BibEdge[] } {
    // Map<authorKey, { label: string, itemIds: Set<number> }>
    const authorMap = new Map<string, { label: string; itemIds: Set<number> }>();

    for (const item of items) {
      const creators = item.getCreators?.() || [];
      if (!creators.length) continue;
      const seen = new Set<string>();
      for (const c of creators) {
        const key = authorKey(c);
        if (seen.has(key)) continue; // 同一 item 内去重
        seen.add(key);

        const entry = authorMap.get(key);
        if (entry) {
          entry.itemIds.add(item.id);
        } else {
          authorMap.set(key, { label: authorLabel(c), itemIds: new Set([item.id]) });
        }
      }
    }

    // Sort by paperCount desc, take top maxAuthorNodes.
    const sorted = [...authorMap.entries()].sort((a, b) => b[1].itemIds.size - a[1].itemIds.size);
    const top = sorted.slice(0, maxAuthorNodes);
    const authorNodes: BibAuthorNode[] = top.map(([key, entry]) => ({
      id: `bib:author:${key}`,
      label: entry.label,
      paperCount: entry.itemIds.size,
    }));

    const authorItemMap = new Map(top.map(([key, entry]) => [key, entry.itemIds]));

    // Build co-authorship edges using an item-centric algorithm (same complexity
    // argument as the tag network above): O(N × avgAuthors²) instead of O(A²).
    const itemAuthorMap = new Map<number, Set<string>>();
    for (const [key, itemIds] of authorItemMap) {
      for (const itemId of itemIds) {
        const authors = itemAuthorMap.get(itemId) ?? new Set<string>();
        authors.add(key);
        itemAuthorMap.set(itemId, authors);
      }
    }

    const authorPairCounts = new Map<string, number>();
    for (const [, authors] of itemAuthorMap) {
      const arr = Array.from(authors);
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          const a = arr[i];
          const b = arr[j];
          const key = a < b ? `${a}|${b}` : `${b}|${a}`;
          authorPairCounts.set(key, (authorPairCounts.get(key) ?? 0) + 1);
        }
      }
    }

    const edges: BibEdge[] = [];
    for (const [key, count] of authorPairCounts) {
      const [a, b] = key.split("|");
      edges.push({
        source: `bib:author:${a}`,
        target: `bib:author:${b}`,
        type: 'co-authors',
        weight: count,
      });
    }

    return { authorNodes, edges };
  }

  // ── Citation network ─────────────────────────────────────────────────

  /**
   * Build citation edges (cites / cited-by) from Leadero relation store.
   *
   * Only includes edges where BOTH source and target are inside the current
   * scope, keeping the graph self-contained.
   *
   * @param items - Items in the current scope.
   * @returns { paperNodes, edges }
   */
  private async buildCitationNetwork(
    items: any[],
  ): Promise<{ paperNodes: BibPaperNode[]; edges: BibEdge[] }> {
    const scopeIds = new Set(items.map((it) => it.id));
    const paperNodes: BibPaperNode[] = items.map((it) => ({
      id: `paper:${it.id}`,
      label: it.getField?.("title") || `Item ${it.id}`,
      year: it.getField?.("date") ? parseInt(it.getField("date"), 10) : undefined,
      citationCount: it.getField?.("citationCount") ?? 0,
    }));

    const edgeMap = new Map<string, BibEdge>();

    // Process items in parallel batches to avoid blocking on sequential I/O.
    const BATCH = 50;
    for (let i = 0; i < items.length; i += BATCH) {
      const batch = items.slice(i, i + BATCH);
      const results = await Promise.allSettled(
        batch.map((item) => relationManager.getCitationRelations(item.id)),
      );
      for (let k = 0; k < results.length; k++) {
        const item = batch[k];
        const result = results[k];
        if (result.status !== "fulfilled") continue;
        const { cites, citedBy } = result.value;

        for (const [citedId] of cites) {
          if (!scopeIds.has(citedId)) continue;
          const src = `paper:${item.id}`;
          const tgt = `paper:${citedId}`;
          const key = `${src}|${tgt}|cites`;
          if (!edgeMap.has(key)) {
            edgeMap.set(key, { source: src, target: tgt, type: "cites", weight: 1 });
          }
        }
        for (const [citingId] of citedBy) {
          if (!scopeIds.has(citingId)) continue;
          const src = `paper:${item.id}`;
          const tgt = `paper:${citingId}`;
          const key = `${src}|${tgt}|cited-by`;
          if (!edgeMap.has(key)) {
            edgeMap.set(key, { source: src, target: tgt, type: "cited-by", weight: 1 });
          }
        }
      }
    }

    return { paperNodes, edges: Array.from(edgeMap.values()) };
  }

  /**
   * Export the bibliometric graph as a VOSviewer-compatible JSON string.
   *
   * Format: { network: { items: [...], links: [...] } }
   *   - tag nodes:   cluster=1, weight=count
   *   - author nodes: cluster=2, weight=paperCount
   *   - links:       source_id/target_id + strength (normalized to [0,1])
   *
   * The output can be imported into VOSviewer Desktop for clustering,
   * layout, and visualization.
   */
  async exportToVOSviewerJSON(
    scope: BibliometricGraphScope,
    options?: BibliometricBuildOptions,
  ): Promise<string> {
    const data = await this.build(scope, options);
    const maxWeight =
      data.edges.length > 0
        ? Math.max(...data.edges.map((e) => e.weight))
        : 1;

    const items = [
      ...data.tagNodes.map((t) => ({
        id: t.id,
        label: t.label,
        x: 0,
        y: 0,
        cluster: 1,
        weight: t.count,
      })),
      ...data.authorNodes.map((a) => ({
        id: a.id,
        label: a.label,
        x: 0,
        y: 0,
        cluster: 2,
        weight: a.paperCount,
      })),
      ...data.paperNodes.map((p) => ({
        id: p.id,
        label: p.label,
        x: 0,
        y: 0,
        cluster: 3,
        weight: p.citationCount ?? 0,
      })),
    ];

    // Encode burst info as a custom property (VOSviewer ignores unknown fields).
    const burstMap = new Map(data.tagBursts.map((b) => [b.tagId, b.burstLevel]));
    for (const item of items) {
      const bl = burstMap.get(item.id);
      if (bl != null && bl > 0) {
        (item as any).burstLevel = bl;
      }
    }

    const links = data.edges.map((e) => ({
      source_id: e.source,
      target_id: e.target,
      strength: maxWeight > 0 ? e.weight / maxWeight : 0,
    }));

    return JSON.stringify({ network: { items, links } }, null, 2);
  }
}

export default new BibliometricGraphBuilder();
