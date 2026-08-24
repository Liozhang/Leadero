import React, { useRef, useState, useEffect, useMemo } from "react";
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
import type {
  PaperNode,
  PaperEdge,
} from "../../../core/citation/CitationGraphBuilder";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from "../graphConstants";
import { useForceGraphInteraction } from "../../hooks/useForceGraphInteraction";
import { safeDebug } from "../../../utils/logger";

// ── Inlined year-color utilities (moved from core/citation/CitationGraphBuilder) ──

interface YearColorScale {
  old: string;
  mid: string;
  new: string;
}

const DEFAULT_YEAR_COLORS: YearColorScale = {
  old: "var(--chart-c1)",
  mid: "var(--chart-c3)",
  new: "var(--chart-c6)",
};

function interpolateColor(a: string, b: string, t: number): string {
  // 只接受 #rrggbb：非 hex（如 DEFAULT_YEAR_COLORS 的 var(--chart-*)）直接回落 a，
  // 避免 parseInt 产出 #NaNNaNNaN（潜伏地雷，审计 K 批加固）
  if (!/^#[0-9a-fA-F]{6}$/.test(a) || !/^#[0-9a-fA-F]{6}$/.test(b)) return a;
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

function yearToColor(
  year: number,
  minYear: number,
  maxYear: number,
  colors: YearColorScale = DEFAULT_YEAR_COLORS,
): string {
  if (maxYear <= minYear) return colors.old;
  const t = Math.max(0, Math.min(1, (year - minYear) / (maxYear - minYear)));
  if (t < 0.5) {
    return interpolateColor(colors.old, colors.mid, t * 2);
  }
  return interpolateColor(colors.mid, colors.new, (t - 0.5) * 2);
}

// ── Types ──────────────────────────────────────────────────────────

interface SimPaperNode extends SimulationNodeDatum {
  id: number;
  title: string;
  year: number;
  citationCount: number;
}

interface SimPaperLink extends SimulationLinkDatum<SimPaperNode> {
  type: "cites" | "cited-by" | "similar";
  strength: number;
}

// ── Visual Config ──────────────────────────────────────────────────

const MIN_NODE_R = 8;
const MAX_NODE_R = 36;
const LINK_DIST = 140;
const CHARGE = -300;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 5;

const COMPACT_MIN_NODE_R = 6;
const COMPACT_MAX_NODE_R = 22;
const COMPACT_LINK_DIST = 80;

/** Lazy CSS variable resolver — reads from .leadero-root where design tokens are defined. */
function cssVar(varName: string): string {
  try {
    const root = document.querySelector(".leadero-root") as HTMLElement | null;
    const el = root || document.documentElement;
    return getComputedStyle(el).getPropertyValue(varName).trim();
  } catch (e) {
    safeDebug("[Leadero] PaperGraph.cssVar fallback for " + varName + ": " + e);
    return "#999";
  }
}

const accentBlue = () => cssVar("--accent-blue");
const accentRed = () => cssVar("--accent-red");
const accentGreen = () => cssVar("--accent-green");
const edgeGray = () => cssVar("--fill-quarternary");

function getEdgeStyle(type: string): {
  color: string;
  dash: string;
  directed: boolean;
} {
  switch (type) {
    case "cites":
      return { color: accentBlue(), dash: "", directed: true };
    case "cited-by":
      return { color: accentRed(), dash: "", directed: true };
    case "similar":
      return { color: edgeGray(), dash: "4,4", directed: false };
    default:
      return { color: edgeGray(), dash: "", directed: false };
  }
}

// ── Helpers ────────────────────────────────────────────────────────

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 2) + ".." : s;
}

function nodeRadius(
  citationCount: number,
  maxCitations: number,
  minR: number,
  maxR: number,
): number {
  if (maxCitations <= 0) return minR + 4;
  const t = Math.sqrt(citationCount / maxCitations); // sqrt scale for visual balance
  return minR + t * (maxR - minR);
}

function lineEndpoints(
  s: SimPaperNode,
  t: SimPaperNode,
  r1: number,
  r2: number,
  arrow: boolean,
): { x1: number; y1: number; x2: number; y2: number } {
  const sx = s.x ?? 0,
    sy = s.y ?? 0;
  const tx = t.x ?? 0,
    ty = t.y ?? 0;
  const dx = tx - sx,
    dy = ty - sy;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return { x1: sx, y1: sy, x2: tx, y2: ty };
  const ux = dx / d,
    uy = dy / d;
  const gap = arrow ? r2 + 6 : r2;
  return {
    x1: sx + ux * r1,
    y1: sy + uy * r1,
    x2: tx - ux * gap,
    y2: ty - uy * gap,
  };
}

// ── Component ──────────────────────────────────────────────────────

interface Props {
  nodes: PaperNode[];
  edges: PaperEdge[];
  onNodeClick?: (itemId: number) => void;
  onNodeDoubleClick?: (itemId: number) => void;
  compact?: boolean;
}

export default function PaperGraph({
  nodes,
  edges,
  onNodeClick,
  onNodeDoubleClick,
  compact = false,
}: Props): React.ReactElement {
  const simRef = useRef<Simulation<SimPaperNode, SimPaperLink> | null>(null);
  const nodesRef = useRef<SimPaperNode[]>([]);
  const linksRef = useRef<SimPaperLink[]>([]);

  // tick drives re-render; bumped by the interaction hook on simulation/drag.
  const [tick, setTick] = useState(0);
  // UX-L24: force tick 降频 —— hook 已做 RAF skip-if-pending（每帧最多一次），
  // 这里再合并相邻帧（每 2 次调度才 setTick 一次，≈30fps），把全量 SVG
  // reconcile 开销减半；拖拽（onDragTick）保持逐帧，手感不受影响。
  const simTickGate = useRef(0);

  // Compact config
  const nodeR = compact ? COMPACT_MIN_NODE_R : MIN_NODE_R;
  const nodeRMax = compact ? COMPACT_MAX_NODE_R : MAX_NODE_R;
  const linkDist = compact ? COMPACT_LINK_DIST : LINK_DIST;

  // Compute year range + max citation count for scaling (memoized)
  const { minYear, maxYear, maxCitations } = useMemo(() => {
    const years = nodes.map((n) => n.year).filter((y) => y > 0);
    return {
      minYear: years.length > 0 ? Math.min(...years) : 2000,
      maxYear: years.length > 0 ? Math.max(...years) : 2025,
      maxCitations: Math.max(1, ...nodes.map((n) => n.citationCount)),
    };
  }, [nodes]);

  const {
    containerRef,
    svgRef,
    sizeRef,
    transform,
    setTransform,
    size,
    hovered,
    setHovered,
    dragging,
    handleBgDown,
    handleNodeDown,
    handleMouseMove,
    handleMouseUp,
    handleNodeClick,
    handleNodeDoubleClick,
    zoomBy,
    scheduleRender,
    neighborIds,
    hoveredNode,
    tooltipPos,
  } = useForceGraphInteraction<SimPaperNode, SimPaperLink, number>({
    simRef,
    nodesRef,
    linksRef,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    onSimulationTick: () => {
      simTickGate.current = (simTickGate.current + 1) % 2;
      if (simTickGate.current === 0) setTick((t) => t + 1);
    },
    onDragTick: () => setTick((t) => t + 1),
    onNodeClick,
    onNodeDoubleClick,
  });

  // ── Simulation ──
  useEffect(() => {
    simRef.current?.stop();

    const sn: SimPaperNode[] = nodes.map((n) => ({ ...n }));
    const sl: SimPaperLink[] = edges.map((e) => ({
      source: e.source,
      target: e.target,
      type: e.type,
      strength: e.strength,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    const sim = forceSimulation<SimPaperNode>(sn)
      .force(
        "link",
        forceLink<SimPaperNode, SimPaperLink>(sl)
          .id((d) => d.id)
          .distance(linkDist),
      )
      .force("charge", forceManyBody().strength(CHARGE))
      .force(
        "center",
        forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2),
      )
      .force(
        "collide",
        forceCollide<SimPaperNode>().radius(
          (d) => nodeRadius(d.citationCount, maxCitations, nodeR, nodeRMax) + 6,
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
  }, [
    nodes,
    edges,
    linkDist,
    maxCitations,
    nodeR,
    nodeRMax,
    sizeRef,
    setTransform,
    scheduleRender,
  ]);

  // ── Render ──
  void tick;
  const sn = nodesRef.current;
  const sl = linksRef.current;
  const { x: tx, y: ty, k } = transform;

  // 年份渐变色阶：读 CSS 变量，暗色 override 自动跟随（render 时读最新值；
  // core 层 yearToColor 保持纯净不依赖 DOM，由调用方注入主题色）。
  const yearColors: YearColorScale = {
    old: accentBlue(),
    mid: accentGreen(),
    new: accentRed(),
  };

  // Year gradient legend stops (skip in compact)
  const yearStops = compact
    ? []
    : (() => {
        const stops: Array<{ year: number; color: string }> = [];
        const range = maxYear - minYear || 1;
        for (let i = 0; i <= 10; i++) {
          const y = minYear + Math.round((range * i) / 10);
          stops.push({
            year: y,
            color: yearToColor(y, minYear, maxYear, yearColors),
          });
        }
        return stops;
      })();

  const citesEdges = edges.filter((e) => e.type === "cites").length;
  const citedByEdges = edges.filter((e) => e.type === "cited-by").length;
  const similarEdges = edges.filter((e) => e.type === "similar").length;

  const labelTruncLen = compact ? 10 : 16;

  return (
    <div
      ref={containerRef}
      className={`leadero-brain-force-container${compact ? " compact" : ""}`}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Toolbar (hidden in compact) */}
      {!compact && (
        <div className="leadero-brain-force-toolbar leadero-brain-force-toolbar-wrap">
          <Button
            variant="ghost"
            size="sm"
            className="leadero-brain-force-btn"
            onClick={() => zoomBy(1.3)}
          >
            +
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="leadero-brain-force-btn"
            onClick={() => zoomBy(1 / 1.3)}
          >
            {"−"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="leadero-brain-force-btn"
            onClick={() => setTransform({ x: 0, y: 0, k: 1 })}
          >
            1:1
          </Button>
          <span className="leadero-brain-force-info">
            {getString("ux3-misc-paper-graph-stats", {
              args: { papers: nodes.length, edges: edges.length },
            })}
          </span>
          {/* Year legend */}
          <div className="leadero-brain-force-year-legend">
            <span className="leadero-brain-force-year-label">{minYear}</span>
            <div
              className="leadero-brain-force-year-bar"
              style={{
                background: `linear-gradient(to right, ${yearStops.map((s) => s.color).join(", ")})`,
              }}
            />
            <span className="leadero-brain-force-year-label">{maxYear}</span>
          </div>
          {/* Edge legend */}
          <div className="leadero-brain-force-edge-legend">
            <span style={{ color: accentBlue() }}>
              {getString("ux3-misc-graph-legend-cites", {
                args: { count: citesEdges },
              })}
            </span>
            <span style={{ color: accentRed() }}>
              {getString("ux3-misc-graph-legend-cited-by", {
                args: { count: citedByEdges },
              })}
            </span>
            <span style={{ color: edgeGray() }}>
              {getString("ux3-misc-graph-legend-similar", {
                args: { count: similarEdges },
              })}
            </span>
          </div>
        </div>
      )}

      {/* UX-L24: compact 模式不再完全无工具 —— 常驻 mini zoom 按钮 + 操作提示 */}
      {compact && (
        <div className="leadero-brain-force-compact-bar">
          <Button
            variant="ghost"
            size="sm"
            className="leadero-brain-force-btn"
            aria-label={getString("mermaid-tooltip-zoom-in")}
            onClick={() => zoomBy(1.3)}
          >
            +
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="leadero-brain-force-btn"
            aria-label={getString("mermaid-tooltip-zoom-out")}
            onClick={() => zoomBy(1 / 1.3)}
          >
            {"−"}
          </Button>
          <span className="leadero-brain-force-compact-hint">
            {getString("ux3-misc-graph-pan-zoom-hint")}
          </span>
        </div>
      )}

      <svg
        ref={svgRef}
        className="leadero-brain-force-svg"
        width={size.w}
        height={size.h}
        onMouseDown={handleBgDown}
      >
        <defs>
          <marker
            id="arrow-cites"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={accentBlue()} />
          </marker>
          <marker
            id="arrow-cited-by"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={accentRed()} />
          </marker>
        </defs>

        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {/* Edges */}
          {sl.map((link, i) => {
            const s = link.source as SimPaperNode;
            const t = link.target as SimPaperNode;
            if (s.x == null || t.x == null) return null;
            const cfg = getEdgeStyle(link.type);
            const lit =
              hovered !== null && (s.id === hovered || t.id === hovered);
            const dim = hovered !== null && !lit;
            const r1 = nodeRadius(
              s.citationCount,
              maxCitations,
              nodeR,
              nodeRMax,
            );
            const r2 = nodeRadius(
              t.citationCount,
              maxCitations,
              nodeR,
              nodeRMax,
            );
            const ep = lineEndpoints(s, t, r1, r2, cfg.directed);
            const markerEnd = cfg.directed
              ? `url(#arrow-${link.type})`
              : undefined;
            return (
              <line
                key={`e${i}`}
                x1={ep.x1}
                y1={ep.y1}
                x2={ep.x2}
                y2={ep.y2}
                stroke={cfg.color}
                strokeWidth={lit ? 2.5 : Math.max(0.8, link.strength * 2)}
                strokeDasharray={cfg.dash || undefined}
                strokeOpacity={dim ? 0.08 : Math.max(0.15, link.strength)}
                markerEnd={markerEnd}
              />
            );
          })}

          {/* Nodes */}
          {sn.map((node) => {
            if (node.x == null) return null;
            const color = yearToColor(
              node.year || minYear,
              minYear,
              maxYear,
              yearColors,
            );
            const r = nodeRadius(
              node.citationCount,
              maxCitations,
              nodeR,
              nodeRMax,
            );
            const isHov = hovered === node.id;
            const isNb = neighborIds.has(node.id);
            const dim = hovered !== null && !isHov && !isNb;
            return (
              <g
                key={`n${node.id}`}
                transform={`translate(${node.x},${node.y})`}
                onMouseDown={(e) => handleNodeDown(e, node.id)}
                onClick={(e) => handleNodeClick(e, node.id)}
                onDoubleClick={() => handleNodeDoubleClick(node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                style={{
                  cursor: dragging === node.id ? "grabbing" : "pointer",
                }}
              >
                {isHov && (
                  <circle
                    r={r + 4}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeOpacity={0.35}
                  />
                )}
                <circle
                  r={r}
                  fill={color}
                  fillOpacity={dim ? 0.2 : 0.9}
                  stroke={color}
                  strokeWidth={isHov ? 2 : 0.5}
                  strokeOpacity={dim ? 0.3 : 1}
                />
                <text
                  textAnchor="middle"
                  dy={r + 12}
                  fontSize="var(--text-xs)"
                  fontWeight={isHov ? 600 : 400}
                  className="leadero-brain-force-node-label"
                  style={{
                    fill: dim ? "var(--fill-tertiary)" : "var(--fill-primary)",
                  }}
                >
                  {trunc(node.title, labelTruncLen)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {hoveredNode && (
        <div
          className="leadero-brain-force-tooltip"
          style={{
            left: Math.min(tooltipPos.x + TOOLTIP_OFFSET_X, size.w - 270),
            top: Math.max(tooltipPos.y + TOOLTIP_OFFSET_Y, 4),
          }}
        >
          <div className="leadero-brain-force-tooltip-title">
            {hoveredNode.title}
          </div>
          <div className="leadero-brain-force-tooltip-meta">
            {hoveredNode.year || "?"} &middot;{" "}
            {getString("paper-graph-citations", {
              count: hoveredNode.citationCount,
            })}
          </div>
        </div>
      )}
    </div>
  );
}
