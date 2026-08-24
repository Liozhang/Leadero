/**
 * useGraphData — GraphPane 数据层 hook（仿 useResearchHub 范式）。
 *
 * 承载：按 activeLayers + scope 的三层并发拉取（单层失败不拖垮其他层）、
 * Request ID 守卫（快速切换时旧请求不覆盖新数据）、Renderer 滞回
 * （canvas/svg 切换阈值 ±20 防抖）、Hub keep-alive 切回刷新。
 * 从 GraphPane.tsx 拆出（2026-08-22 组件复杂度整理批），逻辑逐字保留。
 *
 * @module react/components/Hub/graph/useGraphData
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { hubRequest } from "../../../utils/hubBridge";
import { CANVAS_SWITCH_THRESHOLD } from "./IGraphRenderer";
import {
  brainToUnified,
  paperToUnified,
  domainToUnified,
  relationshipToUnified,
  bibliometricToUnified,
  mergeLayers,
} from "./adapters";
import type {
  GraphLayer,
  UnifiedGraphData,
} from "./unifiedGraphTypes";
import type { GraphScope } from "./graphFilter";
import type { BibliometricGraphData } from "../../../../core/citation/BibliometricGraphBuilder";
import {
  BrainNetworkGraph,
  PaperGraph,
  EntityGraph,
  RelationshipGraphPayload,
  EMPTY_DATA,
} from "./graphPaneConfig";
import { safeDebug } from "../../../../utils/logger";

export function useGraphData({
  activeLayers,
  scope,
  isActive,
}: {
  activeLayers: Set<GraphLayer>;
  scope: GraphScope;
  isActive: boolean;
}) {
  const [data, setData] = useState<UnifiedGraphData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [layerErrors, setLayerErrors] = useState<string[]>([]);

  // Renderer 滞回（hysteresis）：避免节点数在阈值（300）附近波动时
  // Canvas/SVG renderer 反复 mount/unmount（每次切换丢失 pan/zoom + 选中节点）。
  // 上限 320 切 canvas，下限 280 切 svg，中间区间保持当前 renderer。
  const [rendererType, setRendererType] = useState<"canvas" | "svg">("svg");
  useEffect(() => {
    const count = data.nodes.length;
    setRendererType((prev) => {
      if (prev === "svg" && count > CANVAS_SWITCH_THRESHOLD + 20)
        return "canvas";
      if (prev === "canvas" && count < CANVAS_SWITCH_THRESHOLD - 20)
        return "svg";
      return prev;
    });
  }, [data.nodes.length]);

  // Request ID guard：快速 toggle 图层时，旧请求返回不覆盖新数据、
  // 旧请求的 finally 不清掉新请求的 loading。
  const reqIdRef = useRef(0);

  const fetchData = useCallback(async () => {
    const myId = ++reqIdRef.current;
    setLayerErrors([]);
    setLoading(true);
    try {
      // 三层并发拉取；单层失败返回 null 不拖垮其他层（per-call catch）。
      // scope.sinceDays / scope.maxNodes 替代原硬编码 RECENT_DAYS=30 / maxNodes=30/50/50
      const sinceDays = scope.sinceDays;
      const maxNodes = scope.maxNodes;
      const tasks: Promise<UnifiedGraphData | null>[] = [];

      if (activeLayers.has("concept")) {
        tasks.push(
          hubRequest<BrainNetworkGraph>("brain.getNetwork", {
            sinceDays: sinceDays ?? undefined,
            maxNodes,
          })
            .then((r) =>
              r ? brainToUnified(r.nodes ?? [], r.edges ?? []) : null,
            )
            .catch((_e: any) => {
              setLayerErrors((prev) => [...prev, "concept"]);
              return null;
            }),
        );
      }

      if (activeLayers.has("paper")) {
        // paper 层走 scope 模式：如果有集合/标签/类型过滤，走 buildScopedGraph
        const hasAdvancedScope =
          scope.collections.length > 0 ||
          scope.itemTypes.length > 0 ||
          scope.tags.length > 0 ||
          scope.domains.length > 0;
        if (hasAdvancedScope) {
          tasks.push(
            hubRequest<PaperGraph>("citation.buildScopedGraph", {
              scope: {
                sinceDays,
                collections: scope.collections,
                itemTypes: scope.itemTypes,
                tags: scope.tags,
                domains: scope.domains,
              },
              options: { maxNodes },
            })
              .then((r) =>
                r ? paperToUnified(r.nodes ?? [], r.edges ?? []) : null,
              )
              .catch((_e: any) => {
                setLayerErrors((prev) => [...prev, "paper"]);
                return null;
              }),
          );
        } else {
          tasks.push(
            hubRequest<PaperGraph>("citation.buildGraph", {
              sinceDays: sinceDays ?? undefined,
              maxNodes,
            })
              .then((r) =>
                r ? paperToUnified(r.nodes ?? [], r.edges ?? []) : null,
              )
              .catch((_e: any) => {
                setLayerErrors((prev) => [...prev, "paper"]);
                return null;
              }),
          );
        }
      }

      if (activeLayers.has("cross")) {
        tasks.push(
          hubRequest<EntityGraph>("discovery.getEntityGraph", {
            sinceDays: sinceDays ?? undefined,
            maxNodes,
          })
            .then((r) =>
              r ? domainToUnified(r.nodes ?? [], r.edges ?? []) : null,
            )
            .catch((_e: any) => {
              setLayerErrors((prev) => [...prev, "cross"]);
              return null;
            }),
        );
      }

      if (activeLayers.has("relationship")) {
        tasks.push(
          hubRequest<RelationshipGraphPayload>("tool.buildRelationshipGraph", {
            seedItemIds: scope.seedItemIds ?? [],
            depth: scope.depth ?? 1,
            types: scope.relationTypes ?? [
              "relation",
              "authored-by",
              "has-tag",
              "published-in",
              "published-by",
            ],
            maxNodes,
          })
            .then((r) =>
              r ? relationshipToUnified(r.nodes ?? [], r.edges ?? []) : null,
            )
            .catch((_e: any) => {
              setLayerErrors((prev) => [...prev, "relationship"]);
              return null;
            }),
        );
      }

      if (activeLayers.has("bibliometric")) {
        tasks.push(
          hubRequest<BibliometricGraphData>("zotero.buildBibliometricGraph", {
            sinceDays: sinceDays ?? undefined,
            collections: scope.collections,
            itemTypes: scope.itemTypes,
            tags: scope.tags,
            domains: scope.domains,
            searchQuery: scope.searchQuery,
            options: {
              minCoOccurrence: 2,
              maxTagNodes: 2000,
              maxAuthorNodes: 2000,
            },
          })
            .then((r) => {
              if (!r || (!r.tagNodes.length && !r.authorNodes.length && !r.paperNodes.length)) {
                return null;
              }
              const burstMap = new Map(
                (r.tagBursts ?? []).map((b) => [b.tagId, b.burstLevel]),
              );
              const maxWeight =
                r.edges.length > 0
                  ? Math.max(...r.edges.map((e) => e.weight))
                  : 1;
              const nodes = [
                ...r.tagNodes.map((t) => ({
                  id: t.id,
                  label: t.label,
                  nodeType: 'tag' as const,
                  weight: t.count,
                  burstLevel: (burstMap.get(t.id) ?? 0) as number,
                })),
                ...r.authorNodes.map((a) => ({
                  id: a.id,
                  label: a.label,
                  nodeType: 'author' as const,
                  weight: a.paperCount,
                  burstLevel: 0 as number,
                })),
                ...r.paperNodes.map((p) => ({
                  id: p.id,
                  label: p.label,
                  nodeType: 'paper' as const,
                  weight: p.citationCount ?? 0,
                  year: p.year,
                  burstLevel: 0 as number,
                })),
              ];
              const edges = r.edges.map((e) => ({
                source: e.source,
                target: e.target,
                type: e.type,
                strength: maxWeight > 0 ? e.weight / maxWeight : 0,
                rawWeight: e.weight,
              }));
              return bibliometricToUnified(nodes, edges);
            })
            .catch((_e: any) => {
              setLayerErrors((prev) => [...prev, "bibliometric"]);
              return null;
            }),
        );
      }

      const results = await Promise.all(tasks);
      if (myId !== reqIdRef.current) return; // 我已过期，不 setData
      const parts = results.filter((r): r is UnifiedGraphData => r !== null);
      setData(parts.length ? mergeLayers(...parts) : EMPTY_DATA);
    } catch (e) {
      safeDebug("[Leadero] GraphPane fetchData: " + e);
      // 外层 catch 兜底同步异常（如 mergeLayers 抛错）；降级为空数据，
      // 由 empty 状态文案给用户可见反馈。
      if (myId !== reqIdRef.current) return;
      setData(EMPTY_DATA);
    } finally {
      // 只最新的请求清 loading，避免旧请求 finally 清掉新请求的 loading。
      if (myId === reqIdRef.current) setLoading(false);
    }
  }, [activeLayers, scope]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Hub keep-alive：切回图谱功能区时刷新数据（keep-alive 不卸载组件，
  // activeLayers 不变则上面的 effect 不会重新触发，需独立信号）。
  // reqIdRef 守卫保证若用户切走期间数据没变化也不会重复覆盖。
  // mountedRef 跳过首次：挂载时上面的 mount effect 已触发一次 fetchData，
  // 否则首次渲染 isActive=true 会让两个 effect 都发请求（3 层 × 2 = 6 个查询）。
  // 模式参照 UsageDashboard.tsx:272-291。
  const keepAliveMountedRef = useRef(false);
  useEffect(() => {
    if (!keepAliveMountedRef.current) {
      keepAliveMountedRef.current = true;
      return;
    }
    if (isActive) void fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  return { data, loading, layerErrors, setLayerErrors, fetchData, rendererType };
}
