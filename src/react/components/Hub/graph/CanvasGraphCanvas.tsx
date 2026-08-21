/**
 * CanvasGraphCanvas — Canvas 2D 渲染的图谱画布。
 *
 * 与 UnifiedGraphCanvas（SVG）接受相同 Props（GraphCanvasProps），在节点数
 * 超过 CANVAS_SWITCH_THRESHOLD（300）时由 GraphPane 自动切换使用。
 *
 * 性能策略：
 * - 单一 <canvas> 元素替代 N 个 SVG DOM 节点 → DOM 与节点数无关
 * - 每 RAF 帧清空 + 重绘 → 无 React reconciliation 开销
 * - viewport culling：屏幕外节点不绘制 → 大库 zoom 时帧数稳定
 * - 空间哈希 hit-testing：hover/click 查找 O(1) 均摊
 * - 高 DPI 适配：devicePixelRatio 缩放，文字不模糊
 *
 * 共享层：
 * - D3 force simulation（同 SVG 渲染器）
 * - useForceGraphInteraction（pan/zoom/drag/hover/tooltip）
 * - nodeRender（形状/颜色/大小/边样式编码）
 *
 * @module react/components/Hub/graph/CanvasGraphCanvas
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
} from "d3-force";
import type {
  Simulation,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from "d3-force";
import { useForceGraphInteraction } from "../../../hooks/useForceGraphInteraction";
import { getString } from "../../../utils/locale";
import { formatCount } from "../../../utils/format";
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from "../../graphConstants";
import {
  getNodeShape,
  getNodeColorVar,
  getNodeRadius,
  getNodeCollideRadius,
  getEdgeColorVar,
  isEdgeDashed,
  getEdgeStrokeWidth,
} from "./nodeRender";
import Button from "@/components/ui/button";
import type {
  UnifiedGraphNode,
  UnifiedGraphEdge,
} from "./unifiedGraphTypes";
import type { GraphCanvasProps } from "./IGraphRenderer";

// ── Types ──────────────────────────────────────────────────────────

interface CanvasSimNode extends SimulationNodeDatum {
  id: string;
  data: UnifiedGraphNode;
}

interface CanvasSimEdge extends SimulationLinkDatum<CanvasSimNode> {
  data: UnifiedGraphEdge;
}

// ── Visual Config（与 UnifiedGraphCanvas 一致） ────────────────────

const LINK_DIST = 130;
const CHARGE = -280;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 3;
const RECT_HEIGHT_FACTOR = 1.4;

// 透明度常量（与 SVG 渲染器一致）
const EDGE_OPACITY_FILTER_DIM = 0.08;
const EDGE_OPACITY_HOVER_DIM = 0.15;
const EDGE_OPACITY_NORMAL = 0.8;
const NODE_FILL_FILTER_DIM = 0.08;
const NODE_FILL_HOVER_DIM = 0.25;

const EMPTY_STR_SET: Set<string> = new Set();
const EMPTY_NUM_SET: Set<number> = new Set();

// ── CSS 变量解析缓存 ────────────────────────────────────────────────
// Canvas 不能直接用 var()，需要解析为实际颜色值。缓存避免每帧 getComputedStyle。
const cssVarCache = new Map<string, string>();

function resolveCSSVar(varExpr: string): string {
  // varExpr 可能是 "var(--xxx)" 或 "--xxx" 或 "#hex"
  const cached = cssVarCache.get(varExpr);
  if (cached) return cached;

  let varName = varExpr;
  const match = varExpr.match(/var\((--[\w-]+)\)/);
  if (match) {
    varName = match[1];
  }
  if (!varName.startsWith("--")) {
    // 已经是 hex 或颜色值，直接返回
    cssVarCache.set(varExpr, varExpr);
    return varExpr;
  }

  try {
    const root = document.querySelector(".leadero-root") as HTMLElement | null;
    const el = root || document.documentElement;
    const value = getComputedStyle(el).getPropertyValue(varName).trim();
    const resolved = value || varExpr;
    cssVarCache.set(varExpr, resolved);
    return resolved;
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\Hub\graph\CanvasGraphCanvas: " + e);
    cssVarCache.set(varExpr, varExpr);
    return varExpr;
  }
}

/**
 * 主题切换时清空 CSS 变量缓存（暗色/亮色切换后颜色值会变）。
 * 由外部在主题变化时调用。
 */
export function invalidateCanvasCssVarCache(): void {
  cssVarCache.clear();
}

// ── 空间哈希（hit testing） ─────────────────────────────────────────

class SpatialIndex<T extends SimulationNodeDatum & { id: string }> {
  private cells = new Map<string, T[]>();
  private cellSize: number;

  constructor(cellSize: number) {
    this.cellSize = cellSize;
  }

  rebuild(nodes: T[]): void {
    this.cells.clear();
    for (const node of nodes) {
      if (node.x == null || node.y == null) continue;
      this.insert(node);
    }
  }

  private insert(node: T): void {
    const cx = Math.floor(node.x! / this.cellSize);
    const cy = Math.floor(node.y! / this.cellSize);
    const key = `${cx},${cy}`;
    let cell = this.cells.get(key);
    if (!cell) {
      cell = [];
      this.cells.set(key, cell);
    }
    cell.push(node);
  }

  /**
   * 查询 (x,y) 附近半径 r 内的节点。返回候选列表（调用方做精确距离判断）。
   */
  query(x: number, y: number, r: number): T[] {
    const results: T[] = [];
    const minCx = Math.floor((x - r) / this.cellSize);
    const maxCx = Math.floor((x + r) / this.cellSize);
    const minCy = Math.floor((y - r) / this.cellSize);
    const maxCy = Math.floor((y + r) / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const cell = this.cells.get(`${cx},${cy}`);
        if (cell) {
          for (const n of cell) results.push(n);
        }
      }
    }
    return results;
  }
}

// ── Component ──────────────────────────────────────────────────────

/**
 * tooltip 副信息：按 layer 选有代表性的属性展示（与 SVG 一致）。
 */
function tooltipSubtitle(node: UnifiedGraphNode): string {
  switch (node.layer) {
    case "concept": {
      const parts: string[] = [];
      if (node.knowledgeType) parts.push(node.knowledgeType);
      if (node.level) parts.push(`L${node.level}`);
      if (node.confidence != null)
        parts.push(`${Math.round(node.confidence * 100)}%`);
      return parts.join(" · ");
    }
    case "paper": {
      const parts: string[] = [];
      if (node.year) parts.push(String(node.year));
      if (node.citationCount != null)
        parts.push(
          `${getString("recommend-category-citations")} ${formatCount(node.citationCount)}`,
        );
      return parts.join(" · ");
    }
    case "cross": {
      const parts: string[] = [];
      if (node.entityType) parts.push(node.entityType);
      if (node.confidence != null)
        parts.push(`${Math.round(node.confidence * 100)}%`);
      return parts.join(" · ");
    }
    default:
      return "";
  }
}

export default function CanvasGraphCanvas({
  data,
  selectedId,
  onNodeClick,
  dimmedNodeIds,
  dimmedEdgeIndices,
}: GraphCanvasProps): React.ReactElement {
  const { nodes, edges } = data;
  const nodeDimIds = dimmedNodeIds ?? EMPTY_STR_SET;
  const edgeDimIdx = dimmedEdgeIndices ?? EMPTY_NUM_SET;

  const simRef = useRef<Simulation<CanvasSimNode, CanvasSimEdge> | null>(null);
  const nodesRef = useRef<CanvasSimNode[]>([]);
  const linksRef = useRef<CanvasSimEdge[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const spatialRef = useRef<SpatialIndex<CanvasSimNode> | null>(null);

  // tick drives re-render; bumped by the interaction hook on simulation/drag.
  const [tick, setTick] = useState(0);

  const {
    containerRef,
    svgRef,
    sizeRef,
    transform,
    setTransform,
    size,
    hovered,
    setHovered,
    handleBgDown,
    handleNodeDown,
    handleMouseMove,
    handleMouseUp,
    handleNodeClick: handleHookNodeClick,
    zoomBy,
    scheduleRender,
    neighborIds,
    hoveredNode,
    tooltipPos,
  } = useForceGraphInteraction<CanvasSimNode, CanvasSimEdge, string>({
    simRef,
    nodesRef,
    linksRef,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    onSimulationTick: () => setTick((t) => t + 1),
    onDragTick: () => setTick((t) => t + 1),
    onNodeClick: onNodeClick
      ? (id) => {
          const sn = nodesRef.current.find((n) => n.id === id);
          if (sn) onNodeClick(sn.data);
        }
      : undefined,
  });

  // ── Simulation ──
  useEffect(() => {
    simRef.current?.stop();

    const sn: CanvasSimNode[] = nodes.map((n) => ({ id: n.id, data: n }));
    const sl: CanvasSimEdge[] = edges.map((e) => ({
      source: e.source,
      target: e.target,
      data: e,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    const sim = forceSimulation<CanvasSimNode>(sn)
      .force(
        "link",
        forceLink<CanvasSimNode, CanvasSimEdge>(sl)
          .id((d) => d.id)
          .distance(LINK_DIST),
      )
      .force("charge", forceManyBody().strength(CHARGE))
      .force(
        "center",
        forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2),
      )
      .force(
        "collide",
        forceCollide<CanvasSimNode>().radius((d) =>
          getNodeCollideRadius(d.data),
        ),
      )
      .alphaDecay(0.02)
      .on("tick", scheduleRender);

    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => {
      sim.stop();
    };
    // deps: nodes/edges — force simulation restart triggers on topology change
  }, [nodes, edges, sizeRef, setTransform, scheduleRender]);

  // ── 主题切换感知 ──
  // Canvas 不能像 SVG 那样实时解析 var()，颜色值经 resolveCSSVar 缓存在模块级
  // cssVarCache 里。宿主 injectThemeVars（hubWindow.js）主题切换时向 iframe
  // document.head 追加新 <style> 重注入 CSS 变量值——这是 iframe 内唯一可感知
  // 的信号。监听 head 的 childList，检测到 <style> 追加就清缓存 + 触发重绘，
  // 让 Canvas 颜色跟随主题（与 SVG 渲染器的实时 var() 解析行为对齐）。
  useEffect(() => {
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node && node.nodeName === "STYLE") {
            invalidateCanvasCssVarCache();
            setTick((t) => t + 1);
            return;
          }
        }
      }
    });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, []);

  // ── Canvas 渲染（每 tick/transform/hover 变化时重绘） ──
  void tick; // tick drives re-render
  const { x: tx, y: ty, k } = transform;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | null;
    if (!ctx) return;
    ctxRef.current = ctx;

    // 高 DPI 适配
    const dpr = window.devicePixelRatio || 1;
    const w = size.w;
    const h = size.h;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 清空
    ctx.clearRect(0, 0, w, h);

    const sn = nodesRef.current;
    const sl = linksRef.current;

    // 重建空间索引（每帧重建，开销 O(N)，对 2048 节点仍很快）
    const maxRadius = 20; // getNodeRadius 最大值
    if (!spatialRef.current) {
      spatialRef.current = new SpatialIndex<CanvasSimNode>(maxRadius * 2);
    }
    spatialRef.current.rebuild(sn);

    // ── 绘制边 ──
    ctx.lineCap = "round";
    for (let i = 0; i < sl.length; i++) {
      const link = sl[i];
      const s = link.source as CanvasSimNode;
      const t = link.target as CanvasSimNode;
      if (s.x == null || s.y == null || t.x == null || t.y == null) continue;

      // viewport culling：两端都在视口外时跳过
      const sx = s.x * k + tx;
      const sy = s.y * k + ty;
      const tex = t.x * k + tx;
      const tey = t.y * k + ty;
      if (
        (sx < 0 && tex < 0) ||
        (sx > w && tex > w) ||
        (sy < 0 && tey < 0) ||
        (sy > h && tey > h)
      ) {
        continue;
      }

      const lit = hovered !== null && (s.id === hovered || t.id === hovered);
      const hoverDim = hovered !== null && !lit;
      const filterDim = edgeDimIdx.has(i);
      const edgeWidth = getEdgeStrokeWidth(link.data);
      const directed = link.data.directed === true;

      // directed 边端点缩短到节点边缘
      let x1 = s.x,
        y1 = s.y,
        x2 = t.x,
        y2 = t.y;
      if (directed) {
        const r1 = getNodeRadius(s.data);
        const r2 = getNodeRadius(t.data);
        const dx = t.x - s.x,
          dy = t.y - s.y;
        const dist = Math.hypot(dx, dy) || 1;
        x1 = s.x + (dx / dist) * r1;
        y1 = s.y + (dy / dist) * r1;
        x2 = t.x - (dx / dist) * r2;
        y2 = t.y - (dy / dist) * r2;
      }

      ctx.strokeStyle = resolveCSSVar(getEdgeColorVar(link.data));
      ctx.lineWidth = (lit ? edgeWidth * 1.7 : edgeWidth) * k;
      ctx.globalAlpha = filterDim
        ? EDGE_OPACITY_FILTER_DIM
        : hoverDim
          ? EDGE_OPACITY_HOVER_DIM
          : EDGE_OPACITY_NORMAL;

      const dashed = isEdgeDashed(link.data);
      if (dashed) {
        ctx.setLineDash([6 * k, 3 * k]);
      } else {
        ctx.setLineDash([]);
      }

      ctx.beginPath();
      ctx.moveTo(x1 * k + tx, y1 * k + ty);
      ctx.lineTo(x2 * k + tx, y2 * k + ty);
      ctx.stroke();

      // 有向边箭头
      if (directed) {
        const ax = x2 * k + tx;
        const ay = y2 * k + ty;
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const arrowSize = 7 * k;
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(
          ax - arrowSize * Math.cos(angle - Math.PI / 6),
          ay - arrowSize * Math.sin(angle - Math.PI / 6),
        );
        ctx.lineTo(
          ax - arrowSize * Math.cos(angle + Math.PI / 6),
          ay - arrowSize * Math.sin(angle + Math.PI / 6),
        );
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // ── 绘制节点 ──
    const lowDensity = sn.length <= 15;
    for (const node of sn) {
      if (node.x == null || node.y == null) continue;

      const screenX = node.x * k + tx;
      const screenY = node.y * k + ty;
      const r = getNodeRadius(node.data) * k;

      // viewport culling
      if (
        screenX + r < 0 ||
        screenX - r > w ||
        screenY + r < 0 ||
        screenY - r > h
      ) {
        continue;
      }

      const isHov = hovered === node.id;
      const isSel = selectedId != null && selectedId === node.id;
      const showLabel = isHov || isSel || lowDensity;
      const isNb = neighborIds.has(node.id);
      const hoverDim = hovered !== null && !isHov && !isNb;
      const filterDim = nodeDimIds.has(node.id);
      const fillOpacity = filterDim
        ? NODE_FILL_FILTER_DIM
        : hoverDim
          ? NODE_FILL_HOVER_DIM
          : 1;

      const color = resolveCSSVar(getNodeColorVar(node.data));
      const shape = getNodeShape(node.data.layer, node.data.nodeType);

      ctx.save();
      ctx.translate(screenX, screenY);
      ctx.globalAlpha = fillOpacity;
      ctx.fillStyle = color;

      // hover/selected 描边
      if (isSel) {
        ctx.strokeStyle = resolveCSSVar("var(--leadero-brand)");
        ctx.lineWidth = 2.5 * k;
      } else if (isHov) {
        ctx.strokeStyle = resolveCSSVar("var(--accent-blue)");
        ctx.lineWidth = 2.5 * k;
      }

      switch (shape) {
        case "circle":
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          if (isHov || isSel) ctx.stroke();
          break;
        case "rect": {
          const rh = r * RECT_HEIGHT_FACTOR;
          ctx.beginPath();
          ctx.roundRect(-r, -rh / 2, r * 2, rh, 4 * k);
          ctx.fill();
          if (isHov || isSel) ctx.stroke();
          break;
        }
        case "diamond":
          ctx.save();
          ctx.rotate(Math.PI / 4);
          ctx.beginPath();
          ctx.rect(-r * 0.707, -r * 0.707, r * 1.414, r * 1.414);
          ctx.fill();
          if (isHov || isSel) ctx.stroke();
          ctx.restore();
          break;
      }

      // hover ring
      if (isHov) {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 * k;
        ctx.beginPath();
        ctx.arc(0, 0, r + 5 * k, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = fillOpacity;
      }

      // 标签
      if (showLabel) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = resolveCSSVar("var(--text-primary)");
        ctx.font = `${12 * k}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(node.data.label, 0, r + 4 * k);
      }

      ctx.restore();
    }
    ctx.globalAlpha = 1;
  });

  // ── Canvas 事件绑定（坐标映射到世界空间） ──
  // Canvas 没有逐元素事件，需要手动做 hit-testing。
  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      // 先检查是否点中节点
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      // 屏幕坐标 → 世界坐标
      const wx = (mx - transform.x) / transform.k;
      const wy = (my - transform.y) / transform.k;
      const hit = hitTestNode(wx, wy);
      if (hit) {
        handleNodeDown(e, hit.id);
      } else {
        handleBgDown(e);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [transform.x, transform.y, transform.k],
  );

  /**
   * 在世界坐标 (wx, wy) 处查找最近的节点。
   * 使用空间哈希缩小搜索范围，再做精确距离判断。
   */
  const hitTestNode = (wx: number, wy: number): CanvasSimNode | null => {
    const si = spatialRef.current;
    if (!si) return null;
    // 搜索半径 = 最大节点半径（20px 世界空间）
    const candidates = si.query(wx, wy, 20);
    let nearest: CanvasSimNode | null = null;
    let nearestDist = Infinity;
    for (const node of candidates) {
      if (node.x == null || node.y == null) continue;
      const r = getNodeRadius(node.data);
      const dx = node.x - wx;
      const dy = node.y - wy;
      const dist = Math.hypot(dx, dy);
      if (dist <= r && dist < nearestDist) {
        nearest = node;
        nearestDist = dist;
      }
    }
    return nearest;
  };

  return (
    <div
      ref={containerRef}
      className="hub-graph-canvas"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <div className="hub-graph-zoom">
        <Button
          variant="ghost"
          size="icon"
          aria-label={getString("hub-graph-zoom-in")}
          tooltip={getString("hub-graph-zoom-in")}
          disabled={transform.k >= MAX_ZOOM - 0.01}
          onClick={() => zoomBy(1.2)}
        >
          +
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={getString("hub-graph-zoom-out")}
          tooltip={getString("hub-graph-zoom-out")}
          disabled={transform.k <= MIN_ZOOM + 0.01}
          onClick={() => zoomBy(1 / 1.2)}
        >
          {"−"}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={getString("hub-graph-zoom-reset")}
          tooltip={getString("hub-graph-zoom-reset")}
          disabled={
            Math.abs(transform.k - 1) < 0.01 &&
            transform.x === 0 &&
            transform.y === 0
          }
          onClick={() => setTransform({ x: 0, y: 0, k: 1 })}
        >
          1:1
        </Button>
      </div>

      <canvas
        ref={(el) => {
          canvasRef.current = el;
          // svgRef 也指向 canvas 元素：hook 用它做 wheel zoom 事件绑定
          // + ResizeObserver（不依赖元素是 <svg>，只需 getBoundingClientRect）
          (svgRef as React.MutableRefObject<HTMLCanvasElement | null>).current =
            el;
        }}
        className="hub-graph-canvas-el"
        width={size.w}
        height={size.h}
        onMouseDown={handleCanvasMouseDown}
        onClick={(e) => {
          // drag-vs-click 消歧由 hook 处理
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const wx = (mx - transform.x) / transform.k;
          const wy = (my - transform.y) / transform.k;
          const hit = hitTestNode(wx, wy);
          if (hit) {
            handleHookNodeClick(e, hit.id);
          }
        }}
        onMouseMove={(e) => {
          // hover 检测
          const rect = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const wx = (mx - transform.x) / transform.k;
          const wy = (my - transform.y) / transform.k;
          const hit = hitTestNode(wx, wy);
          setHovered(hit ? hit.id : null);
        }}
        role="img"
        aria-label={getString("hub-graph-layers")}
      />

      {/* Tooltip */}
      {hoveredNode && (
        <div
          className="hub-graph-tooltip"
          style={{
            left: Math.min(tooltipPos.x + TOOLTIP_OFFSET_X, size.w - 270),
            top: Math.min(
              Math.max(tooltipPos.y + TOOLTIP_OFFSET_Y, 4),
              size.h - 60,
            ),
          }}
        >
          <div className="hub-graph-tooltip-title">
            {hoveredNode.data.label}
          </div>
          <div className="hub-graph-tooltip-meta">
            {getString(`hub-graph-layer-${hoveredNode.data.layer}`)}
            {tooltipSubtitle(hoveredNode.data) && (
              <> &middot; {tooltipSubtitle(hoveredNode.data)}</>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
