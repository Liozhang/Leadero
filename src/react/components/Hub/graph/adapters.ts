/**
 * 3 套现有图谱数据 → UnifiedGraphData 适配器。
 */
import type { GraphLayer, UnifiedGraphNode, UnifiedGraphEdge, UnifiedGraphData } from './unifiedGraphTypes';

/** Brain 网络图谱 → Unified（layer=concept） */
export function brainToUnified(
  nodes: Array<{ id: number; label: string; level?: string; knowledgeType?: string | null; domain?: string | null; confidence?: number }>,
  edges: Array<{ source: number; target: number; type: string; strength?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: String(n.id),
      layer: 'concept' as GraphLayer,
      label: n.label,
      confidence: n.confidence ?? 0,
      level: n.level,
      knowledgeType: n.knowledgeType ?? undefined,
      domain: n.domain ?? undefined,
    })),
    edges: edges.map(e => ({
      source: String(e.source),
      target: String(e.target),
      layer: 'concept' as GraphLayer,
      type: e.type,
      strength: e.strength ?? 0.5,
    })),
  };
}

/** PaperGraph 引用图谱 → Unified（layer=paper） */
export function paperToUnified(
  nodes: Array<{ id: number; title: string; year?: number; citationCount?: number; doi?: string }>,
  edges: Array<{ source: number; target: number; type: string; strength?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: String(n.id),
      layer: 'paper' as GraphLayer,
      label: n.title,
      confidence: 1,
      year: n.year,
      citationCount: n.citationCount,
      doi: n.doi,
    })),
    edges: edges.map(e => ({
      source: String(e.source),
      target: String(e.target),
      layer: 'paper' as GraphLayer,
      type: e.type,
      strength: e.strength ?? 0.5,
      directed: e.type === 'cites' || e.type === 'cited-by',
    })),
  };
}

/** CrossDomain/Discovery 实体图谱 → Unified（layer=cross） */
export function domainToUnified(
  nodes: Array<{ id: string; name: string; type?: string; confidence?: number }>,
  edges: Array<{ source: string; target: string; relation_type?: string; type?: string; strength?: number }>,
): UnifiedGraphData {
  return {
    nodes: nodes.map(n => ({
      id: String(n.id),
      layer: 'cross' as GraphLayer,
      label: n.name,
      confidence: n.confidence ?? 0,
      entityType: n.type,
    })),
    edges: edges.map(e => ({
      source: String(e.source),
      target: String(e.target),
      layer: 'cross' as GraphLayer,
      type: e.relation_type ?? e.type ?? 'related',
      strength: e.strength ?? 0.5,
    })),
  };
}

/** 合并多层数据（图层叠加，节点按 id 去重） */
export function mergeLayers(...layers: UnifiedGraphData[]): UnifiedGraphData {
  const nodes: UnifiedGraphNode[] = [];
  const edges: UnifiedGraphEdge[] = [];
  const nodeIds = new Set<string>();
  for (const l of layers) {
    for (const n of l.nodes) {
      if (!nodeIds.has(n.id)) { nodes.push(n); nodeIds.add(n.id); }
    }
    edges.push(...l.edges);
  }
  return { nodes, edges };
}
