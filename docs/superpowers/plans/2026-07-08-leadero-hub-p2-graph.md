# LeaDero Hub — P2 图谱合并 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Checkbox (`- [ ]`) tracking.

**Goal:** 把 Brain/PaperGraph/CrossDomain 3 个图谱合并为 Hub 图谱功能区的「统一画布 + 图层 toggle」，复用 `useForceGraphInteraction`，聚合 3 套 Bridge 方法。

**Architecture:** 新建 `UnifiedGraphCanvas`（复用现有 `useForceGraphInteraction` hook，不修改），用统一数据模型 `UnifiedGraphNode/Edge`（layer 标识）渲染 3 种节点（概念圆/论文矩形/跨域菱形）。数据通过适配器从 3 套现有类型转换。HubWindowBridge 聚合 `brain.getNetwork`/`citation.buildGraph`/`discovery.getEntityGraph`。不修改现有 ForceGraph/PaperGraph/DomainMap（它们继续在各自独立窗口服务）。

**Tech Stack:** TypeScript + React + d3-force（via useForceGraphInteraction）+ leadero design tokens。

**Spec:** `docs/superpowers/specs/2026-07-07-leadero-hub-design.md` §7.1（图谱）、§17 P2
**P1:** `docs/superpowers/plans/2026-07-07-leadero-hub-p1-skeleton.md`（已完成，Hub 骨架）
**Mockup:** `tmp/hub-mockup.html`（v7 图谱功能区）

---

## 范围说明（P2 聚焦）

spec §17 P2 含「视图 toggle（Brain Overview/Concepts/Insights/Lens）」。但 Brain 4 视图只有 Insights 含图谱（其他是统计/列表/跨域查询），接入复杂。**P2 聚焦图谱核心**（UnifiedGraphCanvas + 图层 + 数据统一 + Bridge + GraphPane），**视图 toggle 留 P2b**（单独接入 Brain 4 视图组件）。P2 的 GraphPane 先做「图层 toggle + 统一画布 + 概念详情面板」（mockup v7 的概念视图）。

---

## File Structure

### 新增
| 文件 | 职责 |
|---|---|
| `src/react/components/Hub/graph/unifiedGraphTypes.ts` | GraphLayer / UnifiedGraphNode / UnifiedGraphEdge / UnifiedGraphData 类型 |
| `src/react/components/Hub/graph/adapters.ts` | brainToUnified / paperToUnified / domainToUnified 适配器 |
| `src/react/components/Hub/graph/UnifiedGraphCanvas.tsx` | 统一画布（复用 useForceGraphInteraction，按 layer 渲染） |
| `src/react/components/Hub/graph/nodeRender.ts` | 节点/边渲染策略（按 layer 选形状/颜色/大小，从 ForceGraph/PaperGraph/DomainMap 提取） |
| `src/react/components/Hub/GraphPane.tsx` | 图谱功能区主区（图层 toggle + Canvas + 概念详情面板） |

### 修改
| 文件 | 改动 |
|---|---|
| `src/ui/hub/HubWindowBridge.ts` | 加 brain.getNetwork / citation.buildGraph / discovery.getEntityGraph handler |
| `src/react/components/Hub/HubRoot.tsx` | 图谱 tab 渲染 GraphPane（替换 HubPlaceholder） |
| `typings/i10n.d.ts` + `addon/locale/*/addon.ftl` | 图谱 i18n key（图层名等） |
| `addon/content/chat/react/leadero-hub.css` | 加图谱样式（从 mockup v7 提取 graph 相关） |

---

## Task 1: UnifiedGraph types + adapters

**Files:**
- Create: `src/react/components/Hub/graph/unifiedGraphTypes.ts`
- Create: `src/react/components/Hub/graph/adapters.ts`

- [ ] **Step 1: 创建 `unifiedGraphTypes.ts`**

```typescript
/**
 * 统一图谱数据模型——把 Brain/PaperGraph/CrossDomain 3 套节点/边统一为带 layer 标识的模型。
 * layer 用于图层 toggle 过滤 + 渲染策略选择。
 */

/** 图层类型：concept=Brain 知识图谱，paper=PaperGraph 引用图谱，cross=CrossDomain/Discovery 实体图谱 */
export type GraphLayer = 'concept' | 'paper' | 'cross';

/** 统一节点（id 统一 string，number id 转换为 string） */
export interface UnifiedGraphNode {
  id: string;
  layer: GraphLayer;
  label: string;
  confidence: number;
  // concept (Brain) 特有
  level?: string;            // L1/L2/L3/L4
  knowledgeType?: string;    // method/theory/fact/metric/problem/tool
  domain?: string;
  // paper (PaperGraph) 特有
  year?: number;
  citationCount?: number;
  doi?: string;
  // cross (DomainMap) 特有
  entityType?: string;       // researcher/institution/technology/...
}

/** 统一边 */
export interface UnifiedGraphEdge {
  source: string;
  target: string;
  layer: GraphLayer;
  type: string;              // 各层原 type（related_to/cites/works_at 等）
  strength: number;
  directed?: boolean;
}

export interface UnifiedGraphData {
  nodes: UnifiedGraphNode[];
  edges: UnifiedGraphEdge[];
}
```

- [ ] **Step 2: 创建 `adapters.ts`**

```typescript
/**
 * 3 套现有图谱数据 → UnifiedGraphData 适配器。
 * 数据来源类型参考：
 * - Brain: brain.ts BrainNetworkNode/BrainNetworkEdge（brain.getNetwork 返回）
 * - PaperGraph: CitationGraphBuilder.ts PaperNode/PaperEdge（citation.buildGraph 返回）
 * - CrossDomain: types/discovery.ts EntityGraph（discovery.getEntityGraph 返回）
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

/** 合并多层数据（图层叠加） */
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
```

- [ ] **Step 3: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 4: Commit**

```bash
git add src/react/components/Hub/graph/unifiedGraphTypes.ts src/react/components/Hub/graph/adapters.ts
git commit -m "✨ feat(hub): P2 Task 1 — UnifiedGraph 类型 + 3 适配器（brain/paper/domain→unified）"
```

---

## Task 2: HubWindowBridge 聚合图谱 handler

**Files:**
- Modify: `src/ui/hub/HubWindowBridge.ts`

- [ ] **Step 1: 在 handleRequest switch 加 3 个图谱 handler**

读现有 `HubWindowBridge.ts`（P1 Task 3 创建，仅 locale.getAll）。在 `switch (method)` 的 `default` 前加：

```typescript
        // === 图谱（P2：聚合 Brain/PaperGraph/Discovery） ===
        case 'brain.getNetwork': {
          const { default: relationBuilder } = await import('../../core/brain/RelationBuilder');
          result = await relationBuilder.expandNetwork(
            payload?.seedConcepts ?? [],
            payload?.depth ?? 2,
            payload?.maxNodes ?? 30,
          );
          break;
        }
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildGraph(payload?.itemId, payload?.depth ?? 2);
          break;
        }
        case 'discovery.getEntityGraph': {
          const { default: store } = await import('../../core/discovery/DomainEntityStore');
          result = await store.getEntityGraph(payload?.domainId, payload?.entityType);
          break;
        }
```

> **重要**：import 路径 + 方法签名 + 返回格式必须核对现有代码。读 `src/ui/brain/BrainWindowBridge.ts`（brain.getNetwork 的实际实现）、`src/ui/paperGraph/PaperGraphWindowBridge.ts`（citation.buildGraph）、`src/ui/discovery/DiscoveryWindowBridge.ts`（discovery.getEntityGraph）确认：① import 路径 ② 方法名/签名 ③ 返回格式。以现有 Bridge 为准调整（RelationBuilder.expandNetwork / CitationGraphBuilder.buildGraph / DomainEntityStore.getEntityGraph 的实际签名）。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS（若 import 路径/签名错，读现有 Bridge 修正）

- [ ] **Step 3: Commit**

```bash
git add src/ui/hub/HubWindowBridge.ts
git commit -m "✨ feat(hub): P2 Task 2 — HubWindowBridge 聚合图谱 handler（brain/citation/discovery）"
```

---

## Task 3: 节点/边渲染策略（nodeRender）

**Files:**
- Create: `src/react/components/Hub/graph/nodeRender.ts`

- [ ] **Step 1: 创建 `nodeRender.ts`**

从现有 ForceGraph/PaperGraph/DomainMap 提取颜色/大小/形状策略，按 layer 分派。读 `ForceGraph.tsx`（getTypeColor/getLevelColor/NODE_R）、`PaperGraph.tsx`（yearToColor/nodeRadius）、`DomainMap.tsx`（getEntityColor/nodeRadius）确认现有实现后，写统一版：

```typescript
/**
 * 统一图谱节点/边渲染策略——按 layer 选形状/颜色/大小。
 * 策略来源：ForceGraph（concept 圆+type色）、PaperGraph（paper 矩形+年份色）、DomainMap（cross 菱形+entity色）。
 * 颜色全用 leadero token（--type-*/--discovery-*），暗色自动跟随。
 */
import type { GraphLayer, UnifiedGraphNode, UnifiedGraphEdge } from './unifiedGraphTypes';

/** 节点形状（SVG 元素类型） */
export type NodeShape = 'circle' | 'rect' | 'diamond';

export function getNodeShape(layer: GraphLayer): NodeShape {
  switch (layer) {
    case 'concept': return 'circle';
    case 'paper': return 'rect';
    case 'cross': return 'diamond';
  }
}

/** 节点颜色（CSS var 字符串，渲染时 var() 引用） */
export function getNodeColorVar(node: UnifiedGraphNode): string {
  switch (node.layer) {
    case 'concept':
      // 按 knowledgeType（method/theory/fact/metric）→ --type-* token
      return knowledgeTypeColorVar(node.knowledgeType) ?? levelColorVar(node.level);
    case 'paper':
      // 年份梯度（简化：用 --type-method 作默认，年份梯度 P2b 精细化）
      return 'var(--type-method)';
    case 'cross':
      // 按 entityType → --discovery-* token
      return entityTypeColorVar(node.entityType);
  }
}

function knowledgeTypeColorVar(kt?: string): string | null {
  switch (kt) {
    case 'method': return 'var(--type-method)';
    case 'theory': return 'var(--type-theory)';
    case 'fact': return 'var(--type-fact)';
    case 'metric': return 'var(--type-metric)';
    default: return null;
  }
}

function levelColorVar(level?: string): string {
  switch (level) {
    case 'L1': return 'var(--color-level-L1, var(--accent-red))';
    case 'L2': return 'var(--color-level-L2, var(--accent-yellow))';
    case 'L3': return 'var(--color-level-L3, var(--accent-blue))';
    case 'L4': return 'var(--color-level-L4, var(--accent-purple))';
    default: return 'var(--graph-node-default)';
  }
}

function entityTypeColorVar(et?: string): string {
  // 参考 Discovery constants 的 entity type → --discovery-* token 映射
  switch (et) {
    case 'researcher': return 'var(--discovery-researcher)';
    case 'institution': return 'var(--discovery-institution)';
    case 'technology': return 'var(--discovery-technology)';
    case 'journal': return 'var(--discovery-journal)';
    case 'lab': return 'var(--discovery-lab)';
    // ... 其他 entity type 对应 token（参考 leadero-tokens.css --discovery-*）
    default: return 'var(--discovery-node-default)';
  }
}

/** 节点半径（base size） */
export function getNodeRadius(node: UnifiedGraphNode): number {
  switch (node.layer) {
    case 'concept': return 16;
    case 'paper': return 14;  // 矩形用宽高，此处作半边长
    case 'cross': return 13;
  }
}

/** 边颜色 */
export function getEdgeColorVar(edge: UnifiedGraphEdge): string {
  // 简化：concept 用 --edge-*，paper/cross 用默认
  if (edge.layer === 'concept') {
    switch (edge.type) {
      case 'extends': return 'var(--edge-extends)';
      case 'uses': return 'var(--edge-uses)';
      case 'contradicts': return 'var(--accent-red)';
      case 'prerequisite': return 'var(--edge-prerequisite)';
      default: return 'var(--edge-related)';
    }
  }
  return 'var(--edge-related)';
}

/** 边是否虚线 */
export function isEdgeDashed(edge: UnifiedGraphEdge): boolean {
  return edge.type === 'prerequisite' || edge.type === 'similar';
}
```

> **核对**：读 `leadero-tokens.css` 确认 `--type-*`/`--discovery-*`/`--edge-*`/`--color-level-*` token 存在；若某 token 名不同，调整。读 `src/react/components/Discovery/constants.ts` 确认 entity type 完整列表 + 对应 token。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/graph/nodeRender.ts
git commit -m "✨ feat(hub): P2 Task 3 — 节点/边渲染策略（按 layer 选形状/颜色，token 化）"
```

---

## Task 4: UnifiedGraphCanvas

**Files:**
- Create: `src/react/components/Hub/graph/UnifiedGraphCanvas.tsx`

- [ ] **Step 1: 创建 `UnifiedGraphCanvas.tsx`**

复用 `useForceGraphInteraction`，渲染 UnifiedGraphNode/Edge（按 layer 选形状/颜色）。参考 `ForceGraph.tsx` 的结构（容器 + svg + 节点/边 + tooltip + 图例），但渲染用 nodeRender 策略。

```tsx
import { useRef, useState, useMemo } from 'react';
import { Simulation } from 'd3-force';
import { useForceGraphInteraction } from '../../../hooks/useForceGraphInteraction';
import type { UnifiedGraphNode, UnifiedGraphEdge } from './unifiedGraphTypes';
import { getNodeShape, getNodeColorVar, getNodeRadius, getEdgeColorVar, isEdgeDashed } from './nodeRender';

interface UnifiedSimNode extends SimulationNodeDatum { id: string; data: UnifiedGraphNode; }
interface UnifiedSimEdge extends SimulationLinkDatum<UnifiedSimNode> { data: UnifiedGraphEdge; }

interface Props {
  nodes: UnifiedGraphNode[];
  edges: UnifiedGraphEdge[];
}

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 3;

export function UnifiedGraphCanvas({ nodes, edges }: Props): React.ReactElement {
  const simRef = useRef<Simulation<UnifiedSimNode, UnifiedSimEdge> | null>(null);
  const [tick, setTick] = useState(0);

  // Unified → Sim 节点/边（id 索引）
  const { simNodes, simEdges } = useMemo(() => {
    const idMap = new Map<string, UnifiedSimNode>();
    const sn: UnifiedSimNode[] = nodes.map(n => {
      const s: UnifiedSimNode = { id: n.id, data: n };
      idMap.set(n.id, s);
      return s;
    });
    const se: UnifiedSimEdge[] = edges
      .filter(e => idMap.has(e.source) && idMap.has(e.target))
      .map(e => ({ source: idMap.get(e.source)!, target: idMap.get(e.target)!, data: e }));
    return { simNodes: sn, simEdges: se };
  }, [nodes, edges]);

  const nodesRef = useRef<UnifiedSimNode[]>(simNodes);
  const linksRef = useRef<UnifiedSimEdge[]>(simEdges);
  nodesRef.current = simNodes;
  linksRef.current = simEdges;

  const {
    containerRef, svgRef, transform, size,
    hovered, handleBgDown, handleNodeDown, handleMouseMove, handleMouseUp,
    zoomBy, neighborIds, hoveredNode, tooltipPos,
  } = useForceGraphInteraction<UnifiedSimNode, UnifiedSimEdge, string>({
    simRef, nodesRef, linksRef,
    minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM,
    onSimulationTick: () => setTick(t => t + 1),
    onDragTick: () => setTick(t => t + 1),
  });

  // tick 引用（防 lint unused，实际触发重渲染）
  void tick;

  return (
    <div ref={containerRef} className="hub-graph-canvas" style={{ width: '100%', height: '100%', position: 'relative' }}>
      <svg ref={svgRef} width={size.w} height={size.h} style={{ position: 'absolute', top: 0, left: 0 }}>
        <g transform={`translate(${transform.x},${transform.y}) scale(${transform.k})`}>
          {/* 边 */}
          <g>
            {linksRef.current.map((e, i) => {
              const s = e.source as UnifiedSimNode;
              const t = e.target as UnifiedSimNode;
              if (s.x == null || s.y == null || t.x == null || t.y == null) return null;
              const isNeighbor = hovered != null && (e.source.id === hovered || e.target.id === hovered);
              return (
                <line
                  key={i}
                  x1={s.x} y1={s.y} x2={t.x} y2={t.y}
                  stroke={getEdgeColorVar(e.data)}
                  strokeWidth={isNeighbor ? 2 : 1.3}
                  strokeDasharray={isEdgeDashed(e.data) ? '4 3' : undefined}
                  opacity={hovered == null || isNeighbor ? 0.55 : 0.15}
                />
              );
            })}
          </g>
          {/* 节点 */}
          <g>
            {nodesRef.current.map(n => {
              if (n.x == null || n.y == null) return null;
              const shape = getNodeShape(n.data.layer);
              const color = getNodeColorVar(n.data);
              const r = getNodeRadius(n.data);
              const isHovered = hovered === n.id;
              const isNeighbor = hovered != null && neighborIds.has(n.id);
              const dim = hovered != null && !isHovered && !isNeighbor;
              const common = {
                fill: color,
                opacity: dim ? 0.2 : 1,
                stroke: isHovered ? 'var(--accent-blue)' : 'none',
                strokeWidth: isHovered ? 2 : 0,
                style: { cursor: 'pointer', transition: 'opacity 0.12s' },
              };
              if (shape === 'rect') {
                return <rect key={n.id} x={n.x - r} y={n.y - r * 0.7} width={r * 2} height={r * 1.4} rx={4} {...common}
                  onMouseDown={(e) => handleNodeDown(e, n.id)} />;
              }
              if (shape === 'diamond') {
                return <rect key={n.id} x={n.x - r} y={n.y - r} width={r * 2} height={r * 2} rx={2}
                  transform={`rotate(45 ${n.x} ${n.y})`} {...common}
                  onMouseDown={(e) => handleNodeDown(e, n.id)} />;
              }
              return <circle key={n.id} cx={n.x} cy={n.y} r={isHovered ? r + 3 : r} {...common}
                onMouseDown={(e) => handleNodeDown(e, n.id)} />;
            })}
          </g>
        </g>
        {/* 背景 pan */}
        <rect x={0} y={0} width={size.w} height={size.h} fill="transparent"
          onMouseDown={handleBgDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} />
      </svg>
      {/* tooltip */}
      {hoveredNode && tooltipPos && (
        <div className="hub-graph-tooltip" style={{ left: tooltipPos.x + 12, top: tooltipPos.y + 12 }}>
          <div className="hub-graph-tooltip-label">{hoveredNode.data.label}</div>
          <div className="hub-graph-tooltip-meta">{hoveredNode.data.layer} · {hoveredNode.data.knowledgeType ?? hoveredNode.data.entityType ?? hoveredNode.data.year}</div>
        </div>
      )}
      {/* 缩放按钮 */}
      <div className="hub-graph-zoom">
        <button onClick={() => zoomBy(1.2)}>+</button>
        <button onClick={() => zoomBy(0.8)}>−</button>
      </div>
    </div>
  );
}
```

> **核对**：读 `useForceGraphInteraction.ts` 确认返回字段名（transform/size/hovered/handleNodeDown/neighborIds/hoveredNode/tooltipPos/zoomBy）与上面解构一致。读 `ForceGraph.tsx` 确认 d3-force simulation 初始化（simRef 怎么建）——上面省略了 simulation 创建（forceSimulation/forceLink/forceManyBody/forceCenter），implementer 需从 ForceGraph.tsx 复制 simulation 初始化逻辑（simRef.current = forceSimulation(nodes).force(...)）。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/graph/UnifiedGraphCanvas.tsx
git commit -m "✨ feat(hub): P2 Task 4 — UnifiedGraphCanvas（复用 useForceGraphInteraction，按 layer 渲染）"
```

---

## Task 5: GraphPane（图层 toggle + Canvas + 详情面板）

**Files:**
- Create: `src/react/components/Hub/GraphPane.tsx`

- [ ] **Step 1: 创建 `GraphPane.tsx`**

```tsx
import { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { hubRequest } from '../../utils/hubBridge';
import { UnifiedGraphCanvas } from './graph/UnifiedGraphCanvas';
import { brainToUnified, paperToUnified, domainToUnified, mergeLayers } from './graph/adapters';
import type { GraphLayer } from './graph/unifiedGraphTypes';
import type { UnifiedGraphData } from './graph/unifiedGraphTypes';

const LAYERS: { key: GraphLayer; labelKey: string; dotVar: string }[] = [
  { key: 'concept', labelKey: 'hub-graph-layer-concept', dotVar: 'var(--type-theory)' },
  { key: 'paper', labelKey: 'hub-graph-layer-paper', dotVar: 'var(--type-method)' },
  { key: 'cross', labelKey: 'hub-graph-layer-cross', dotVar: 'var(--discovery-researcher)' },
];

export function GraphPane({ domainId }: { domainId: string }): React.ReactElement {
  const [activeLayers, setActiveLayers] = useState<Set<GraphLayer>>(new Set(['concept']));
  const [data, setData] = useState<UnifiedGraphData>({ nodes: [], edges: [] });
  const [loading, setLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const parts: UnifiedGraphData[] = [];
      if (activeLayers.has('concept')) {
        const r = await hubRequest<{ nodes: any[]; edges: any[] }>('brain.getNetwork', { seedConcepts: [], depth: 2, maxNodes: 30 });
        parts.push(brainToUnified(r.nodes ?? [], r.edges ?? []));
      }
      if (activeLayers.has('paper')) {
        // paper 层需要 seedItem；P2 用 domain 内首个 item 或占位（P2b 精化）
        const r = await hubRequest<{ nodes: any[]; edges: any[] }>('citation.buildGraph', { itemId: null, depth: 2 });
        parts.push(paperToUnified(r.nodes ?? [], r.edges ?? []));
      }
      if (activeLayers.has('cross')) {
        const r = await hubRequest<{ nodes: any[]; edges: any[] }>('discovery.getEntityGraph', { domainId });
        parts.push(domainToUnified(r.nodes ?? [], r.edges ?? []));
      }
      setData(mergeLayers(...parts));
    } catch {
      setData({ nodes: [], edges: [] });
    }
    setLoading(false);
  }, [activeLayers, domainId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const toggleLayer = (layer: GraphLayer) => {
    setActiveLayers(prev => {
      const next = new Set(prev);
      if (next.has(layer)) { if (next.size > 1) next.delete(layer); }
      else next.add(layer);
      return next;
    });
  };

  const filtered = {
    nodes: data.nodes.filter(n => activeLayers.has(n.layer)),
    edges: data.edges.filter(e => activeLayers.has(e.layer)),
  };

  return (
    <div className="hub-graph-pane">
      <div className="hub-graph-canvas-wrap">
        {loading ? (
          <div className="hub-graph-loading">{getString('hub-graph-loading')}</div>
        ) : filtered.nodes.length === 0 ? (
          <div className="hub-graph-empty">{getString('hub-graph-empty')}</div>
        ) : (
          <UnifiedGraphCanvas nodes={filtered.nodes} edges={filtered.edges} />
        )}
      </div>
      <aside className="hub-graph-detail">
        <div className="hub-graph-layers">
          {LAYERS.map(L => (
            <button
              key={L.key}
              className={`hub-graph-layer-chip${activeLayers.has(L.key) ? ' active' : ''}`}
              onClick={() => toggleLayer(L.key)}
            >
              <span className="hub-graph-layer-dot" style={{ background: L.dotVar }} />
              {getString(L.labelKey)}
            </button>
          ))}
        </div>
        <div className="hub-graph-detail-content">
          {/* P2b：选中节点详情面板（概念/论文/实体）。P2 占位 */}
          <p className="hub-graph-detail-placeholder">{getString('hub-graph-detail-pending')}</p>
        </div>
      </aside>
    </div>
  );
}
```

> **核对**：`hubRequest` 返回 `Promise<T | null>`（P1 Task 2 concern），`r.nodes ?? []` 处理 null。`citation.buildGraph` 需 itemId——P2 用 null 占位（paper 层 P2b 精化，从 domain 取 seedItem）。读 `hubBridge.ts` 确认 hubRequest 签名。

- [ ] **Step 2: 验证 tsc**

Run: `npx tsc --noEmit` → PASS

- [ ] **Step 3: Commit**

```bash
git add src/react/components/Hub/GraphPane.tsx
git commit -m "✨ feat(hub): P2 Task 5 — GraphPane（图层 toggle + Canvas + 详情面板占位）"
```

---

## Task 6: HubRoot 接入 + i18n + CSS

**Files:**
- Modify: `src/react/components/Hub/HubRoot.tsx`
- Modify: `typings/i10n.d.ts` + `addon/locale/{en-US,zh-CN,zh-TW}/addon.ftl`
- Modify: `addon/content/chat/react/leadero-hub.css`

- [ ] **Step 1: HubRoot 图谱 tab 渲染 GraphPane**

读 `HubRoot.tsx`，把图谱 tab（`func === 'graph'`）的主窗从 `HubPlaceholder` 改为 `GraphPane`：

```tsx
import { GraphPane } from './GraphPane';
// ...
// HubMainArea 或 HubRoot 内，func === 'graph' 时渲染 <GraphPane domainId={currentDomainId} />
```

> GraphPane 需要 domainId（当前主题）。P2 用默认 domain 或从左栏选中（P1 左栏 topic pane 占位，P2 暂用空 domainId 或第一个 domain）。读 HubRoot 确认怎么传（可能 HubRoot 加 state currentDomainId，或 GraphPane 内部拉 domains）。

- [ ] **Step 2: i18n key**

i10n.d.ts 加：
```typescript
  | 'hub-graph-layer-concept'
  | 'hub-graph-layer-paper'
  | 'hub-graph-layer-cross'
  | 'hub-graph-loading'
  | 'hub-graph-empty'
  | 'hub-graph-detail-pending'
```

en-US/zh-CN/zh-TW FTL 各加（3 语言一致对应）：
```ftl
hub-graph-layer-concept = Concept
hub-graph-layer-paper = Citation
hub-graph-layer-cross = Cross-domain
hub-graph-loading = Loading graph...
hub-graph-empty = No graph data
hub-graph-detail-pending = Select a node to view details
```
（zh-CN：概念层/引用层/跨域层/加载中.../暂无图谱数据/选中节点查看详情；zh-TW 繁体对应）

- [ ] **Step 3: CSS**

从 mockup v7（`tmp/hub-mockup.html` 的 `<style>`）提取图谱相关类：`.hub-graph-pane` `.hub-graph-canvas-wrap` `.hub-graph-canvas` `.hub-graph-tooltip`(+label/meta) `.hub-graph-zoom` `.hub-graph-detail` `.hub-graph-layers` `.hub-graph-layer-chip`(+active/dot) `.hub-graph-loading` `.hub-graph-empty` `.hub-graph-detail-placeholder`。加到 `addon/content/chat/react/leadero-hub.css`（用 token）。

- [ ] **Step 4: 验证**

Run: `npx tsc --noEmit` → PASS
Run: `npm run build` → 成功（check-css-scope 通过）

- [ ] **Step 5: Commit**

```bash
git add src/react/components/Hub/HubRoot.tsx typings/i10n.d.ts addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl addon/content/chat/react/leadero-hub.css src/locale-keys.generated.ts
git commit -m "✨ feat(hub): P2 Task 6 — HubRoot 图谱接入 GraphPane + i18n + CSS"
```

---

## Task 7: Zotero 实测

**Files:** 无（验证）

- [ ] **Step 1: 构建 + 部署**

`npm run build` + `zotero-plugin test`（或手动部署）

- [ ] **Step 2: 实测场景**

1. Tools → 打开 Hub → 图谱 tab → **GraphPane 渲染**（图层 toggle + 画布 + 详情面板）
2. 图层 toggle：默认 concept → 切换/叠加 paper/cross → **画布节点形状/颜色随 layer**（圆/矩形/菱形）
3. concept 层：拉 brain.getNetwork → 概念节点（圆，type 色）+ 边
4. cross 层：拉 discovery.getEntityGraph → 实体节点（菱形，discovery 色）
5. 画布交互：拖拽节点/平移/缩放/悬停高亮邻居 + tooltip（复用 useForceGraphInteraction）
6. 暗色模式：节点/边颜色 token 化，暗色自动跟随
7. 无报错（Uncaught 计数不递增）

- [ ] **Step 3: 修复（如有）+ commit**

---

## Self-Review

**1. Spec 覆盖**
- UnifiedGraphCanvas + 图层 toggle → Task 3/4/5 ✓
- 复用 useForceGraphInteraction → Task 4（不修改 hook）✓
- PaperGraph/CrossDomain 作为图层 → Task 1/5（adapters + toggle）✓
- HubWindowBridge 聚合 → Task 2 ✓
- 视图 toggle（Brain 4 视图）→ **范围细化**：留 P2b（P2 聚焦图谱核心）
- 数据模型统一 → Task 1 ✓

**2. Placeholder 扫描**
- GraphPane 的 paper 层 `itemId: null` 是 P2 占位（P2b 从 domain 取 seedItem）——标注
- GraphPane 详情面板占位（P2b 接入选中节点详情）——标注
- Task 4 simulation 初始化（forceSimulation）implementer 从 ForceGraph.tsx 复制——标"参考现有"

**3. 类型一致**
- UnifiedGraphNode/Edge（Task 1）→ adapters（Task 1）→ nodeRender（Task 3）→ UnifiedGraphCanvas（Task 4）→ GraphPane（Task 5）全链一致 ✓
- GraphLayer = 'concept'|'paper'|'cross' 全程一致 ✓

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-08-leadero-hub-p2-graph.md`. 

**执行方式**：subagent-driven（每 task implementer + spec/code quality review），同 P1。

> **关键提醒**：Task 2（Bridge handler）+ Task 4（simulation 初始化）需 implementer 读现有代码（BrainWindowBridge/PaperGraphWindowBridge/DiscoveryWindowBridge + ForceGraph.tsx）核对实际 API/签名/路径，plan 给的是基于 agent 分析的骨架，可能与实际有出入。
