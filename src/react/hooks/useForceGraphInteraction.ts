/**
 * useForceGraphInteraction — Shared interaction layer for force-directed graphs.
 *
 * Encapsulates the pan / node-drag / wheel-zoom / container-measure /
 * hover-neighbor / tooltip-position logic common to ForceGraph, PaperGraph,
 * and DomainMap. Previously copy-pasted across all three (~80 lines each);
 * the force-model config, node/link types, and rendering stay in each
 * component because they differ substantially (color strategies, radius
 * scales, edge styles, legends).
 *
 * RAF strategy: skip-if-pending (≤ one onSimulationTick per animation frame).
 * Unifies the three prior strategies; only animation cadence may differ.
 *
 * @module react/hooks/useForceGraphInteraction
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type {
  Simulation,
  SimulationNodeDatum,
  SimulationLinkDatum,
  ForceCenter,
} from 'd3-force';

interface Transform {
  x: number;
  y: number;
  k: number;
}

export interface UseForceGraphOptions<
  TNode extends SimulationNodeDatum & { id: TId },
  TLink extends SimulationLinkDatum<TNode>,
  TId extends string | number,
> {
  /** Simulation instance ref (component-owned; hook updates its center force on resize). */
  simRef: MutableRefObject<Simulation<TNode, TLink> | null>;
  /** Node array ref (component-owned; hook pins fx/fy during drag). */
  nodesRef: MutableRefObject<TNode[]>;
  /** Link array ref (component-owned; hook reads it for neighbor computation). */
  linksRef: MutableRefObject<TLink[]>;
  minZoom: number;
  maxZoom: number;
  /** Initial canvas size before ResizeObserver fires. */
  defaultSize?: { w: number; h: number };
  /** RAF-throttled callback on simulation tick — component triggers re-render. */
  onSimulationTick: () => void;
  /** Synchronous callback on drag move — component triggers re-render. */
  onDragTick: () => void;
  /** Optional node click (enables drag-vs-click disambiguation + 250ms delay). */
  onNodeClick?: (id: TId) => void;
  /** Optional node double-click (cancels a pending click). */
  onNodeDoubleClick?: (id: TId) => void;
}

export interface UseForceGraphReturn<TId extends string | number, TNode> {
  containerRef: MutableRefObject<HTMLDivElement | null>;
  svgRef: MutableRefObject<SVGSVGElement | null>;
  sizeRef: MutableRefObject<{ w: number; h: number }>;
  transform: Transform;
  setTransform: React.Dispatch<React.SetStateAction<Transform>>;
  size: { w: number; h: number };
  hovered: TId | null;
  setHovered: React.Dispatch<React.SetStateAction<TId | null>>;
  dragging: TId | null;
  // Element-agnostic mouse handlers: these are bound to <svg>/<g>/<div> across
  // multiple graphs. They read only clientX/clientY/stopDefault — never
  // currentTarget/target. `any` element type lets one handler satisfy the
  // different per-element onMouseDown signatures (React.MouseEvent<T> is
  // invariant in T under strictFunctionTypes).
  handleBgDown: (e: React.MouseEvent<any>) => void;
  handleNodeDown: (e: React.MouseEvent<any>, id: TId) => void;
  handleMouseMove: (e: React.MouseEvent<any>) => void;
  handleMouseUp: () => void;
  handleNodeClick: (e: React.MouseEvent<any>, id: TId) => void;
  handleNodeDoubleClick: (id: TId) => void;
  zoomBy: (factor: number) => void;
  /** Schedule a re-render via RAF (skip-if-pending). Bind to sim.on('tick', scheduleRender). */
  scheduleRender: () => void;
  neighborIds: Set<TId>;
  hoveredNode: TNode | null;
  tooltipPos: { x: number; y: number };
}

export function useForceGraphInteraction<
  TNode extends SimulationNodeDatum & { id: TId },
  TLink extends SimulationLinkDatum<TNode>,
  TId extends string | number,
>(opts: UseForceGraphOptions<TNode, TLink, TId>): UseForceGraphReturn<TId, TNode> {
  const {
    simRef, nodesRef, linksRef,
    minZoom, maxZoom,
    onSimulationTick, onDragTick,
    onNodeClick, onNodeDoubleClick,
  } = opts;
  const defaultSize = opts.defaultSize ?? { w: 800, h: 480 };

  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const sizeRef = useRef<{ w: number; h: number }>({ ...defaultSize });

  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [hovered, setHovered] = useState<TId | null>(null);
  const [dragging, setDragging] = useState<TId | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ ...defaultSize });

  // Interaction refs (mutations here must NOT trigger re-render)
  const isDragging = useRef(false);
  const isPanning = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const dragId = useRef<TId | null>(null);

  // RAF throttle (skip-if-pending: drop ticks while a frame is already queued)
  const rafPending = useRef(false);
  const rafRef = useRef<number | null>(null);

  // Pan RAF: accumulate mousemove deltas, apply once per frame.
  // Without this, panning fires setTransform per mousemove (60-120/s), each
  // triggering a full SVG reconcile. Coalescing to one setTransform per RAF
  // frame cuts reconcile count to ≤60/s with zero perceptible lag.
  const panDelta = useRef({ x: 0, y: 0 });
  const panRafPending = useRef(false);

  // Click disambiguation (used only when onNodeClick is provided)
  const mouseDownPos = useRef({ x: 0, y: 0 });
  const clickTimer = useRef<number | null>(null);

  // Mirror callbacks in refs so handlers/effects stay stable (no identity churn)
  const onSimulationTickRef = useRef(onSimulationTick);
  onSimulationTickRef.current = onSimulationTick;
  const onDragTickRef = useRef(onDragTick);
  onDragTickRef.current = onDragTick;
  const onNodeClickRef = useRef(onNodeClick);
  onNodeClickRef.current = onNodeClick;
  const onNodeDoubleClickRef = useRef(onNodeDoubleClick);
  onNodeDoubleClickRef.current = onNodeDoubleClick;

  const scheduleRender = useCallback(() => {
    if (rafPending.current) return;
    rafPending.current = true;
    rafRef.current = requestAnimationFrame(() => {
      rafPending.current = false;
      rafRef.current = null;
      onSimulationTickRef.current();
    });
  }, []);

  // ── Measure container + keep center force anchored to its midpoint ──
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const s = { w: entry.contentRect.width, h: entry.contentRect.height };
      sizeRef.current = s;
      setSize(s);
      const sim = simRef.current;
      // Skip when container is hidden (display:none → size 0): otherwise the
      // center force anchors to (0,0), nodes cluster top-left, and the sim
      // re-layouts when shown again (the P6 keep-alive "flicker on switch").
      if (sim && s.w > 0 && s.h > 0) {
        // d3-force center force exposes x()/y() as setter functions (not number
        // fields). Use the generic force<F> cast + method call form.
        const cf = sim.force<ForceCenter<SimulationNodeDatum>>('center');
        if (cf) { cf.x(s.w / 2); cf.y(s.h / 2); }
        sim.alpha(0.3).restart();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [simRef]);

  // ── Wheel zoom (non-passive, cursor-anchored) ──
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.92 : 1.08;
      const rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setTransform(t => {
        const nk = Math.max(minZoom, Math.min(maxZoom, t.k * factor));
        return { x: mx - (mx - t.x) * (nk / t.k), y: my - (my - t.y) * (nk / t.k), k: nk };
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [minZoom, maxZoom]);

  // ── Mouse: background pan + node drag (pin fx/fy) ──
  const handleBgDown = useCallback((e: React.MouseEvent<any>) => {
    isPanning.current = true;
    lastPos.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleNodeDown = useCallback((e: React.MouseEvent<any>, id: TId) => {
    e.stopPropagation();
    isDragging.current = true;
    dragId.current = id;
    lastPos.current = { x: e.clientX, y: e.clientY };
    mouseDownPos.current = { x: e.clientX, y: e.clientY };
    const node = nodesRef.current.find(n => n.id === id);
    if (node) { node.fx = node.x; node.fy = node.y; }
    simRef.current?.alphaTarget(0).alpha(0.3).restart();
    setDragging(id);
  }, [nodesRef, simRef]);

  const handleMouseMove = useCallback((e: React.MouseEvent<any>) => {
    const dx = e.clientX - lastPos.current.x;
    const dy = e.clientY - lastPos.current.y;
    lastPos.current = { x: e.clientX, y: e.clientY };

    if (isDragging.current && dragId.current !== null) {
      const node = nodesRef.current.find(n => n.id === dragId.current);
      if (node && node.fx != null && node.fy != null) {
        node.fx += dx / transform.k;
        node.fy += dy / transform.k;
      }
      simRef.current?.alpha(0.3).restart();
      onDragTickRef.current();
    } else if (isPanning.current) {
      // Accumulate deltas; apply once per RAF frame (see panDelta/panRafPending).
      panDelta.current.x += dx;
      panDelta.current.y += dy;
      if (!panRafPending.current) {
        panRafPending.current = true;
        requestAnimationFrame(() => {
          panRafPending.current = false;
          const d = panDelta.current;
          panDelta.current = { x: 0, y: 0 };
          setTransform(t => ({ ...t, x: t.x + d.x, y: t.y + d.y }));
        });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transform.k, nodesRef]);

  const handleMouseUp = useCallback(() => {
    if (isDragging.current && dragId.current !== null) {
      const node = nodesRef.current.find(n => n.id === dragId.current);
      if (node) { node.fx = null; node.fy = null; }
      simRef.current?.alphaTarget(0);
    }
    isDragging.current = false;
    isPanning.current = false;
    dragId.current = null;
    setDragging(null);
  }, [nodesRef, simRef]);

  // ── Click / double-click (drag-suppression + delayed click) ──
  const handleNodeClick = useCallback((e: React.MouseEvent<any>, id: TId) => {
    if (!onNodeClickRef.current) return;
    // Ignore if the cursor moved > 5px — that was a drag, not a click.
    const dx = e.clientX - mouseDownPos.current.x;
    const dy = e.clientY - mouseDownPos.current.y;
    if (Math.hypot(dx, dy) > 5) return;
    // Delay the click so a pending dblclick can cancel it.
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = null;
      onNodeClickRef.current?.(id);
    }, 250);
  }, []);

  const handleNodeDoubleClick = useCallback((id: TId) => {
    if (clickTimer.current !== null) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    onNodeDoubleClickRef.current?.(id);
  }, []);

  // ── Zoom buttons (anchor at canvas center) ──
  const zoomBy = useCallback((factor: number) => setTransform(t => {
    const nk = Math.max(minZoom, Math.min(maxZoom, t.k * factor));
    const cx = sizeRef.current.w / 2;
    const cy = sizeRef.current.h / 2;
    return { x: cx - (cx - t.x) * (nk / t.k), y: cy - (cy - t.y) * (nk / t.k), k: nk };
  }), [minZoom, maxZoom]);

  // ── Release pending timers/frames on unmount ──
  useEffect(() => {
    return () => {
      if (clickTimer.current !== null) {
        clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        rafPending.current = false;
      }
    };
  }, []);

  // ── Derived per render: hovered neighbors + tooltip anchor ──
  // useMemo 稳定 neighborIds 引用：只在 hovered 变化时重新计算，
  // 不再每 tick 重建 Set。这让 GraphNode 的 React.memo comparator
  // 能正确跳过未变化的节点。
  const neighborIds = useMemo(() => {
    const ids = new Set<TId>();
    if (hovered !== null) {
      for (const l of linksRef.current) {
        const s = (typeof l.source === 'object' ? (l.source as TNode).id : l.source) as TId;
        const t = (typeof l.target === 'object' ? (l.target as TNode).id : l.target) as TId;
        if (s === hovered) ids.add(t);
        if (t === hovered) ids.add(s);
      }
    }
    return ids;
    // linksRef.current 引用在拓扑变化时由组件更新，不纳入依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hovered]);

  const hoveredNode = hovered !== null
    ? (nodesRef.current.find(n => n.id === hovered) ?? null)
    : null;

  let tooltipPos = { x: 0, y: 0 };
  if (hoveredNode && hoveredNode.x != null && hoveredNode.y != null) {
    tooltipPos = {
      x: hoveredNode.x * transform.k + transform.x,
      y: hoveredNode.y * transform.k + transform.y,
    };
  }

  return {
    containerRef, svgRef, sizeRef,
    transform, setTransform, size,
    hovered, setHovered, dragging,
    handleBgDown, handleNodeDown, handleMouseMove, handleMouseUp,
    handleNodeClick, handleNodeDoubleClick,
    zoomBy, scheduleRender,
    neighborIds, hoveredNode, tooltipPos,
  };
}
