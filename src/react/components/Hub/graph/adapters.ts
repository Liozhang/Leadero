/**
 * 3 套现有图谱数据 → UnifiedGraphData 适配器。
 */
import type { GraphLayer, UnifiedGraphNode, UnifiedGraphEdge, UnifiedGraphData } from './unifiedGraphTypes';

/**
 * Brain 网络图谱 → Unified（layer=concept）。
 * id 加 'concept:' 前缀——多层叠加时与 paper/cross 的同名 id 唯一区分，
 * 避免 mergeLayers 误判同节点、edges 跨层错连。
 */
export function brainToUnified(
  nodes: Array<{ id: number; label: string; level?: string; knowledgeType?: string | null; domain?: string | null; confidence?: number }>,
  edges: Array<{ source: number; target: number; type: string; strength?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: `concept:${n.id}`,
      layer: 'concept' as GraphLayer,
      label: n.label,
      confidence: n.confidence ?? 0,
      level: n.level,
      knowledgeType: n.knowledgeType ?? undefined,
      domain: n.domain ?? undefined,
    })),
    edges: edges.map(e => ({
      source: `concept:${e.source}`,
      target: `concept:${e.target}`,
      layer: 'concept' as GraphLayer,
      type: e.type,
      strength: e.strength ?? 0.5,
    })),
  };
}

/**
 * PaperGraph 引用图谱 → Unified（layer=paper）。
 * id 加 'paper:' 前缀——同上，跨层唯一。
 */
export function paperToUnified(
  nodes: Array<{
    id: number;
    title: string;
    year?: number;
    citationCount?: number;
    doi?: string;
    itemType?: string;
    tags?: string[];
    readStatus?: string;
    hasAnnotations?: boolean;
    collections?: number[];
  }>,
  edges: Array<{ source: number; target: number; type: string; strength?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: `paper:${n.id}`,
      layer: 'paper' as GraphLayer,
      label: n.title,
      confidence: 1,
      year: n.year,
      citationCount: n.citationCount,
      doi: n.doi,
      itemType: n.itemType,
      tags: n.tags,
      readStatus: n.readStatus,
      hasAnnotations: n.hasAnnotations,
      collections: n.collections,
    })),
    edges: edges.map(e => ({
      source: `paper:${e.source}`,
      target: `paper:${e.target}`,
      layer: 'paper' as GraphLayer,
      type: e.type,
      strength: e.strength ?? 0.5,
      directed: e.type === 'cites' || e.type === 'cited-by',
    })),
  };
}

/**
 * CrossDomain/Discovery 实体图谱 → Unified（layer=cross）。
 * 源 id 已带 'entity_' 前缀（DomainEntityStore.getEntityGraph）；此处再加 'cross:'
 * 包一层，与其他 layer 命名空间隔离（源前缀只是 store 内部约定，不保证未来稳定）。
 */
export function domainToUnified(
  nodes: Array<{ id: string; name: string; type?: string; confidence?: number }>,
  edges: Array<{ source: string; target: string; relation_type?: string; strength?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: `cross:${n.id}`,
      layer: 'cross' as GraphLayer,
      label: n.name,
      confidence: n.confidence ?? 0,
      entityType: n.type,
    })),
    edges: edges.map(e => ({
      source: `cross:${e.source}`,
      target: `cross:${e.target}`,
      layer: 'cross' as GraphLayer,
      // 后端 EntityGraph 只有 relation_type（RelationType 枚举），无 type 字段
      type: e.relation_type ?? 'related_to',
      strength: e.strength ?? 0.5,
    })),
  };
}

/**
 * RelationshipGraph（build-relationship-graph 工具）→ Unified（layer=cross）。
 *
 * 与前 3 个适配器的差异：
 *   - 源 id 已是 string（"item-123" / "author-Doe,John" / "tag-foo"），无需 number→string 转换
 *   - node 只有 title + type（无 year/citationCount/doi）
 *   - edge 用 weight（非 strength），type 为 "authored-by"/"has-tag"/"published-in" 等
 *
 * layer=cross：relationship 图含 author/tag/journal/publisher 等混合实体，
 * 与 domainToUnified（CrossDomain 实体）语义最接近。id 加 'cross:' 前缀
 * 与 domainToUnified 共享命名空间，但源 id 前缀不同（entity_ vs item-/author-），不会冲突。
 */
export function relationshipToUnified(
  nodes: Array<{ id: string; title: string; type?: string }>,
  edges: Array<{ source: string; target: string; type: string; weight?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: `cross:${n.id}`,
      layer: 'cross' as GraphLayer,
      label: n.title,
      confidence: 0.5,
      entityType: n.type,
    })),
    edges: edges.map(e => ({
      source: `cross:${e.source}`,
      target: `cross:${e.target}`,
      layer: 'cross' as GraphLayer,
      type: e.type,
      strength: e.weight ?? 0.5,
    })),
  };
}

/** 合并多层数据（图层叠加，节点按 id 去重，过滤悬空边和自环） */
export function mergeLayers(...layers: UnifiedGraphData[]): UnifiedGraphData {
  const nodes: UnifiedGraphNode[] = [];
  const edges: UnifiedGraphEdge[] = [];
  const nodeIds = new Set<string>();
  for (const l of layers) {
    for (const n of l.nodes) {
      if (!nodeIds.has(n.id)) { nodes.push(n); nodeIds.add(n.id); }
    }
  }
  // 先收集所有节点 id，再过滤边——确保悬空边（source/target 引用不存在节点）
  // 和自环边（source === target）不会进入最终数据，避免 d3-force 解析失败。
  const seenEdges = new Set<string>();
  for (const l of layers) {
    for (const e of l.edges) {
      if (e.source === e.target) continue;             // 自环
      if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) continue; // 悬空
      const key = `${e.source}|${e.target}|${e.type}`;
      if (seenEdges.has(key)) continue;                // 去重
      seenEdges.add(key);
      edges.push(e);
    }
  }
  return { nodes, edges };
}
