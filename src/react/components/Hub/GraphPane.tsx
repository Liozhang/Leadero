/**
 * GraphPane — 图谱功能区主区。
 *
 * 职责：
 * - 视图模式单选（concept/paper/cross/relationship），每次仅激活一种视图
 * - 按 viewMode 拉取 1 套数据 → adapter 转换 → 传入 UnifiedGraphCanvas
 * - 把 UnifiedGraphData 传给 UnifiedGraphCanvas
 * - 选中节点详情面板（onNodeClick → selectedNodeId）：label/layer/confidence/year
 *   + 流转操作（复制 / 展开 concept 到 paper/cross 图层 / 切到 research 功能区）
 * - loading/empty 状态
 *
 * 数据引用稳定性：data 是 useState（fetchData 里 setData），不在 render 期间内联
 * 产生新对象——UnifiedGraphCanvas 的 simulation effect 依赖 data.nodes/edges 引用稳定。
 *
 * @module react/components/Hub/GraphPane
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getString } from "../../utils/locale";
import { copyText } from "../../utils/clipboard";
import { hubRequest } from "../../utils/hubBridge";
import { Icon } from "../../utils/icons";
import UnifiedGraphCanvas from "./graph/UnifiedGraphCanvas";
import CanvasGraphCanvas from "./graph/CanvasGraphCanvas";
import { CANVAS_SWITCH_THRESHOLD } from "./graph/IGraphRenderer";
import { GraphFilterDialog } from "./graph/GraphFilterDialog";
import {
  applyGraphFilter,
  DEFAULT_FILTER,
  isDefaultFilter,
  type GraphFilterState,
  DEFAULT_SCOPE,
  isDefaultScope,
  type GraphScope,
} from "./graph/graphFilter";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import Button from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SidebarPane } from "@/components/ui/SidebarPane";
import { DetailPanel } from "@/components/ui/DetailPanel";
import { useToast } from "@/components/ui/Toast";
import {
  MenuDropdown,
  type MenuItemConfig,
} from "@/components/ui/dropdown-menu";
import {
  brainToUnified,
  paperToUnified,
  domainToUnified,
  relationshipToUnified,
  bibliometricToUnified,
  mergeLayers,
} from "./graph/adapters";
import {
  getEdgeColorVar,
  isEdgeDashed,
  prettifyEdgeType,
} from "./graph/nodeRender";
import type {
  GraphLayer,
  UnifiedGraphData,
  UnifiedGraphNode,
  UnifiedGraphEdge,
} from "./graph/unifiedGraphTypes";
import type { HubFunc } from "./hubTypes";
import type { BibliometricGraphData } from "../../../core/citation/BibliometricGraphBuilder";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";

// ── Layer config ───────────────────────────────────────────────────

interface LayerConfig {
  key: GraphLayer;
  /** i10n key for the chip label */
  labelKey: string;
  /** CSS color variable for the chip dot — matches nodeRender palette */
  dotVar: string;
  /** Tooltip key explaining what the layer shows (native title attr on the chip). */
  titleKey: string;
}

/**
 * 四视图元信息。dotVar 取 nodeRender 中各 layer 的代表色 token：
 * - concept → --type-theory（concept 节点最鲜明的知识类型色）
 * - paper   → --graph-node-default（P2 paper 统一色）
 * - cross   → --discovery-researcher（cross 最常见实体色）
 * - relationship → --graph-node-default（relationship 默认节点色）
 */
const VIEW_MODES: LayerConfig[] = [
  {
    key: "concept",
    labelKey: "hub-graph-layer-concept",
    dotVar: "var(--type-theory)",
    titleKey: "ux3-misc-hub-graph-layer-concept-tip",
  },
  {
    key: "paper",
    labelKey: "hub-graph-layer-paper",
    dotVar: "var(--graph-node-default)",
    titleKey: "ux3-misc-hub-graph-layer-paper-tip",
  },
  {
    key: "cross",
    labelKey: "hub-graph-layer-cross",
    dotVar: "var(--discovery-researcher)",
    titleKey: "ux3-misc-hub-graph-layer-cross-tip",
  },
  {
    key: "relationship",
    labelKey: "hub-graph-layer-relationship",
    dotVar: "var(--discovery-researcher)",
    titleKey: "ux3-misc-hub-graph-layer-relationship-tip",
  },
  {
    key: "bibliometric",
    labelKey: "hub-graph-layer-bibliometric",
    dotVar: "var(--type-tool)",
    titleKey: "ux3-misc-hub-graph-layer-bibliometric-tip",
  },
];

// ── Graph legend ───────────────────────────────────────────────────
//
// 图例：把各激活图层的边类型 → 颜色映射展示给用户。颜色取自 nodeRender 的
// getEdgeColorVar（与画布渲染完全一致），虚线由 isEdgeDashed 决定。label 不
// 引入 per-type locale（与 GraphFilterDialog 的 prettifyEdgeType 策略一致：
// related_to → "Related To"），保持单点维护。
interface LegendEntry {
  type: string;
  layer: GraphLayer;
  directed?: boolean;
}
const LEGEND: Record<GraphLayer, LegendEntry[]> = {
  concept: [
    { type: "extends", layer: "concept" },
    { type: "uses", layer: "concept" },
    { type: "contradicts", layer: "concept" },
    { type: "prerequisite", layer: "concept" },
    { type: "alternative_to", layer: "concept" },
    { type: "related_to", layer: "concept" },
  ],
  paper: [
    { type: "cites", layer: "paper", directed: true },
    { type: "cited-by", layer: "paper", directed: true },
    { type: "similar", layer: "paper" },
  ],
  cross: [
    { type: "works_at", layer: "cross" },
    { type: "collaborates_with", layer: "cross" },
    { type: "affiliated_with", layer: "cross" },
    { type: "publishes_in", layer: "cross" },
    { type: "presented_at", layer: "cross" },
    { type: "funded_by", layer: "cross" },
    { type: "uses_technology", layer: "cross" },
    { type: "developed_by", layer: "cross" },
    { type: "competes_with", layer: "cross" },
  ],
  relationship: [
    { type: "relation", layer: "relationship" },
    { type: "authored-by", layer: "relationship" },
    { type: "has-tag", layer: "relationship" },
    { type: "published-in", layer: "relationship" },
    { type: "published-by", layer: "relationship" },
  ],
  bibliometric: [
    { type: "co-occurs", layer: "bibliometric" },
    { type: "co-authors", layer: "bibliometric" },
    { type: "cites", layer: "bibliometric", directed: true },
    { type: "cited-by", layer: "bibliometric", directed: true },
    { type: "similar", layer: "bibliometric" },
  ],
};

// ── Raw payload types（与 adapters 输入对齐） ──────────────────────

interface BrainNetworkGraph {
  nodes: Array<{
    id: number;
    label: string;
    level?: string;
    knowledgeType?: string | null;
    domain?: string | null;
    confidence?: number;
  }>;
  edges: Array<{
    source: number;
    target: number;
    type: string;
    strength?: number;
  }>;
}

interface PaperGraph {
  nodes: Array<{
    id: number;
    title: string;
    year?: number;
    citationCount?: number;
    doi?: string;
  }>;
  edges: Array<{
    source: number;
    target: number;
    type: string;
    strength?: number;
  }>;
}

interface EntityGraph {
  nodes: Array<{
    id: string;
    name: string;
    type?: string;
    confidence?: number;
  }>;
  edges: Array<{
    source: string;
    target: string;
    relation_type?: string;
    type?: string;
    strength?: number;
  }>;
}

interface RelationshipGraphPayload {
  totalNodes: number;
  totalEdges: number;
  nodes: Array<{ id: string; title: string; type?: string }>;
  edges: Array<{
    source: string;
    target: string;
    type: string;
    weight?: number;
  }>;
}

const EMPTY_DATA: UnifiedGraphData = { nodes: [], edges: [] };

// ── Component ──────────────────────────────────────────────────────

interface Props {
  /** 切换 Hub 功能区（「在研究中打开」用）；可选携带 seed（research 消费预填表单）。 */
  onSwitchFunc?: (func: HubFunc, seed?: string) => void;
  /** Hub keep-alive 下当前功能区是否激活（切回时自动刷新数据，避免看到旧图谱）。
   *  独立窗口挂载时缺省 true。 */
  isActive?: boolean;
}

export function GraphPane({
  onSwitchFunc,
  isActive = true,
}: Props): React.ReactElement {
  const toast = useToast();
  const [viewMode, setViewMode] = useState<GraphLayer>(() => "concept");
  const [data, setData] = useState<UnifiedGraphData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  // 图谱数据范围（Level 1 scope filter）：替代原硬编码 RECENT_DAYS=30
  const [scope, setScope] = useState<GraphScope>(DEFAULT_SCOPE);
  // 图谱过滤（漏斗弹窗触发；切换视图时重置）
  const [filter, setFilter] = useState<GraphFilterState>(DEFAULT_FILTER);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  // 选中节点 id；切换视图/重拉数据后清空（旧 id 可能已不在新图里）。
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [layerErrors, setLayerErrors] = useState<string[]>([]);

  // 从 viewMode 派生 activeLayers（兼容现有 API）
  const activeLayers = useMemo(
    () => new Set<GraphLayer>([viewMode]),
    [viewMode],
  );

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
      Zotero.debug("[Leadero] src\react\components\Hub\GraphPane: " + e);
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

  // 节点列表变化后清空选中：旧 id 可能不在新图里，避免详情面板悬空。
  // 以 nodes 引用为依赖（fetchData 保证新拓扑产生新数组引用）。
  useEffect(() => {
    setSelectedNodeId((prev) =>
      prev && data.nodes.some((n) => n.id === prev) ? prev : null,
    );
  }, [data.nodes]);

  // 过滤结果：被 dim 的节点 id / 边索引，传给 UnifiedGraphCanvas 控制透明度
  const { dimmedNodeIds, dimmedEdgeIndices } = useMemo(
    () => applyGraphFilter(data, filter),
    [data, filter],
  );

  const selectedNode = selectedNodeId
    ? (data.nodes.find((n) => n.id === selectedNodeId) ?? null)
    : null;

  // 关联节点：选中节点的邻居（去重，排除自身）
  const relatedNodes = useMemo(
    () =>
      selectedNodeId
        ? [
            ...new Set(
              data.edges
                .filter(
                  (e) =>
                    e.source === selectedNodeId || e.target === selectedNodeId,
                )
                .flatMap((e) =>
                  e.source === selectedNodeId ? [e.target] : [e.source],
                ),
            ),
          ]
            .map((id) => data.nodes.find((n) => n.id === id))
            .filter((n): n is UnifiedGraphNode => !!n)
        : [],
    [data.edges, data.nodes, selectedNodeId],
  );

  // 最近节点：图内全部节点（未选中时左栏展示）。fetchData 按 sinceDays 拉取，
  // 数组顺序已隐含时间近度，取 top-30 即可（左栏导航密度上限）。
  const recentNodes = useMemo(() => data.nodes.slice(0, 30), [data.nodes]);

  // 图例条目：按激活图层展开 LEGEND 配置。颜色/虚线取自 nodeRender，与画布一致。
  // 构造最小 UnifiedGraphEdge（仅 layer/type/strength/directed 影响颜色），source/
  // target 用占位值——getEdgeColorVar/isEdgeDashed 不读取它们。
  const legendEntries = useMemo(
    () =>
      VIEW_MODES.filter((cfg) => activeLayers.has(cfg.key)).flatMap((cfg) =>
        LEGEND[cfg.key].map((entry) => {
          const edge: UnifiedGraphEdge = {
            source: "",
            target: "",
            layer: entry.layer,
            type: entry.type,
            strength: 0.5,
            directed: entry.directed,
          };
          return {
            type: entry.type,
            label: prettifyEdgeType(entry.type),
            color: getEdgeColorVar(edge),
            dashed: isEdgeDashed(edge),
            layer: cfg.key,
          };
        }),
      ),
    [activeLayers],
  );

  // Menu items (4 secondary actions) —— 声明式 MenuDropdown 驱动，无需手写 open/pos state。
  const menuItems = useMemo<MenuItemConfig[]>(() => {
    if (!selectedNode) return [];
    const items: MenuItemConfig[] = [];
    if (selectedNode.layer === "concept") {
      items.push({
        label: getString("hub-flow-cross-entities"),
        onClick: () => setViewMode("cross"),
      });
    }
    items.push(
      {
        label: getString("hub-flow-open-in-research"),
        // 携带选中节点的 label 作为 seed，research 的 NewResearchForm 预填到「研究问题」字段。
        onClick: () => onSwitchFunc?.("research", selectedNode.label),
      },
      {
        label: getString("hub-flow-add-tracking"),
        onClick: () => {
          void hubRequest("discovery.createDomain", {
            name: selectedNode.label,
            seedKeywords: [selectedNode.label],
            scope: selectedNode.layer,
          })
            .then(() => toast.success(getString("hub-flow-add-tracking-done")))
            .catch(() => toast.error(getString("hub-flow-failed")));
        },
      },
      {
        label: getString("hub-flow-start-chat"),
        onClick: () => {
          void hubRequest("chat.open", {
            initialPrompt: selectedNode?.label
              ? getString("hub-flow-start-chat-prompt", {
                  args: { topic: selectedNode.label },
                })
              : undefined,
          }).catch(() => toast.error(getString("hub-flow-failed")));
        },
      },
    );
    return items;
  }, [selectedNode, onSwitchFunc, toast]);

  // 空状态：无数据且非全部图层加载失败（全失败时显示 ErrorBanner 而非空状态 CTA，
  // 避免"加载失败"banner 与"前往 Brain 提取"CTA 语义冲突）。
  const isEmpty =
    !loading &&
    data.nodes.length === 0 &&
    layerErrors.length < activeLayers.size;

  return (
    <div className="hub-graph-pane">
      {/* 图层切换 — ToggleGroup filter 变体（单选），与 GraphFilterDialog
          同一视觉语言（色点保留）；原散排 Chip 是全 Hub 视图单选的唯一例外。 */}
      <div className="hub-graph-layers">
        <ToggleGroup
          variant="filter"
          multiple={false}
          value={[viewMode]}
          onValueChange={(v) => {
            if (v.length) setViewMode(v[0] as typeof viewMode);
          }}
          aria-label={getString("hub-graph-layers")}
        >
          {VIEW_MODES.map((cfg) => (
            <ToggleGroupItem
              key={cfg.key}
              value={cfg.key}
              dotColor={cfg.dotVar}
              title={getString(cfg.titleKey)}
            >
              {getString(cfg.labelKey)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          variant="ghost"
          size="icon"
          className={`hub-graph-filter-btn${!isDefaultFilter(filter) || !isDefaultScope(scope) ? " has-filter" : ""}`}
          aria-label={getString("hub-graph-filter-title")}
          tooltip={getString("hub-graph-filter-title")}
          aria-expanded={filterDialogOpen}
          onClick={() => setFilterDialogOpen(true)}
        >
          <Icon name="funnel" size={ICON.md} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="hub-graph-filter-btn"
          aria-label={getString("btn-refresh")}
          tooltip={getString("btn-refresh")}
          disabled={loading}
          onClick={() => void fetchData()}
        >
          <Icon name="refresh" size={ICON.md} />
        </Button>
        {activeLayers.has("bibliometric") && !loading && data.nodes.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="hub-graph-filter-btn"
            aria-label={getString("hub-graph-export-vosviewer")}
            tooltip={getString("hub-graph-export-vosviewer")}
            disabled={loading}
            onClick={() => {
              void hubRequest<string>("zotero.exportBibliometricGraphVOSviewer", {
                sinceDays: scope.sinceDays ?? undefined,
                collections: scope.collections,
                itemTypes: scope.itemTypes,
                tags: scope.tags,
                domains: scope.domains,
                searchQuery: scope.searchQuery,
                options: {
                  minCoOccurrence: filter.minCoOccurrence ?? 2,
                  maxTagNodes: 2000,
                  maxAuthorNodes: 2000,
                },
              }).then((json) => {
                if (!json) return;
                const blob = new Blob([json], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `bibliometric-${Date.now()}.json`;
                a.click();
                URL.revokeObjectURL(url);
                toast.success(getString("hub-graph-export-success"));
              });
            }}
          >
            <Icon name="download" size={ICON.md} />
          </Button>
        )}
      </div>

      {layerErrors.length > 0 && (
        <div className="hub-graph-layer-errors">
          {layerErrors.map((layer) => (
            <ErrorBanner
              key={layer}
              message={getString("hub-graph-layer-load-failed", {
                args: { layer: getString("hub-graph-layer-" + layer) },
              })}
              onDismiss={() =>
                setLayerErrors((prev) => prev.filter((l) => l !== layer))
              }
            />
          ))}
          <Button
            type="button"
            variant="outline"
            size="default"
            disabled={loading}
            loading={loading}
            loadingText={getString("common-loading")}
            className="self-start"
            onClick={() => void fetchData()}
          >
            {getString("btn-retry")}
          </Button>
        </div>
      )}

      {/* 三栏：左（SidebarPane 导航）| 中（Canvas）| 右（DetailPanel 详情+操作） */}
      <div className="hub-graph-body">
        {/* Loading overlay: only on first fetch (data empty). Keep-alive re-activation
            silently refreshes in the background to avoid flashing the overlay over
            already-rendered graph data. */}
        {/* 左侧：稳定左栏 — 上下文替换（未选中=最近节点 / 选中=关联节点），纯导航。
         * 空数据时隐藏整栏（让 EmptyState 居中全宽，避免 220px 纯浪费）。 */}
        {!isEmpty && (
          <SidebarPane
            title={
              selectedNode
                ? getString("hub-graph-info-related-nodes")
                : getString("hub-graph-info-recent-nodes")
            }
            className="hub-graph-nav"
          >
            <div className="hub-graph-nav-list">
              {(selectedNode ? relatedNodes : recentNodes).map((n) => (
                <Button
                  key={n.id}
                  variant="ghost"
                  size="sm"
                  className={`hub-graph-nav-item${n.id === selectedNodeId ? " is-active" : ""}`}
                  aria-current={n.id === selectedNodeId ? "true" : undefined}
                  onClick={() => setSelectedNodeId(n.id)}
                  tooltip={n.label}
                >
                  <span className="hub-graph-nav-item-name">{n.label}</span>
                  {n.layer && (
                    <span className="hub-graph-nav-item-type">
                      {getString(
                        VIEW_MODES.find((l) => l.key === n.layer)?.labelKey ??
                          "hub-graph-layer-concept",
                      )}
                    </span>
                  )}
                </Button>
              ))}
              {(selectedNode ? relatedNodes : recentNodes).length === 0 && (
                <p className="hub-graph-nav-empty">
                  {selectedNode
                    ? getString("hub-graph-info-no-related")
                    : getString("hub-graph-info-no-recent")}
                </p>
              )}
            </div>
          </SidebarPane>
        )}

        {/* 中间：Canvas 区 */}
        <div className="hub-graph-canvas-wrap">
          {/* Loading overlay: only on first fetch (data empty). Keep-alive re-activation
              silently refreshes in the background to avoid flashing the overlay over
              already-rendered graph data. */}
          {loading && data.nodes.length === 0 && (
            <div className="hub-graph-loading">
              <Spinner size={16} />
              {getString("hub-graph-loading")}
            </div>
          )}
          {!loading &&
            !isEmpty &&
            (rendererType === "canvas" ? (
              <CanvasGraphCanvas
                data={data}
                selectedId={selectedNodeId}
                onNodeClick={(n) => setSelectedNodeId(n.id)}
                dimmedNodeIds={dimmedNodeIds}
                dimmedEdgeIndices={dimmedEdgeIndices}
              />
            ) : (
              <UnifiedGraphCanvas
                data={data}
                selectedId={selectedNodeId}
                onNodeClick={(n) => setSelectedNodeId(n.id)}
                dimmedNodeIds={dimmedNodeIds}
                dimmedEdgeIndices={dimmedEdgeIndices}
              />
            ))}
          {isEmpty && (
            <div className="hub-graph-empty">
              <EmptyState
                icon={<Icon name="network" size={ICON.xl} />}
                title={getString("hub-graph-empty")}
                desc={getString("hub-graph-empty-desc")}
              >
                <Button
                  type="button"
                  variant="default"
                  size="default"
                  onClick={() => onSwitchFunc?.("brain")}
                >
                  {getString("hub-graph-empty-cta")}
                </Button>
              </EmptyState>
            </div>
          )}
          {/* 图例：当前激活图层的边颜色 → 关系类型映射。仅在有数据时显示。 */}
          {!loading && !isEmpty && legendEntries.length > 0 && (
            <div
              className="hub-graph-legend"
              aria-label={getString("hub-graph-legend-title")}
            >
              <span className="hub-graph-legend-title">
                {getString("hub-graph-legend-title")}
              </span>
              <div className="hub-graph-legend-items">
                {legendEntries.map((e, i) => (
                  <span
                    className="hub-graph-legend-item"
                    key={`${e.layer}-${e.type}-${i}`}
                  >
                    <span
                      className="hub-graph-legend-swatch"
                      style={{
                        borderTopColor: e.color,
                        borderTopStyle: e.dashed ? "dashed" : "solid",
                      }}
                    />
                    {e.label}
                  </span>
                ))}
              </div>
            </div>
          )}
          {/* DetailPanel 作为 canvas 浮层（右侧 overlay），而非占列。
              canvas-wrap 已 position:relative，open 时 absolute 锚定画布右缘，
              避免中宽屏（1025–1400px）三栏挤压画布。 */}
          <DetailPanel
            open={!!selectedNode}
            onClose={() => setSelectedNodeId(null)}
            className="hub-graph-detail"
            actions={
              selectedNode && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void copyText(selectedNode.label).then((ok) => {
                        if (ok)
                          toast.success(getString("research-copy-success"));
                        else toast.error(getString("hub-flow-failed"));
                      });
                    }}
                  >
                    <Icon name="copy" size={ICON.base} />
                    {getString("hub-flow-copy")}
                  </Button>
                  {selectedNode.layer === "concept" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setViewMode("paper")}
                    >
                      <Icon name="fileText" size={ICON.base} />
                      {getString("hub-flow-related-papers")}
                    </Button>
                  )}
                  <MenuDropdown
                    trigger={
                      <Button
                        variant="secondary"
                        size="icon"
                        aria-label={getString("hub-flow-more")}
                        tooltip={getString("hub-flow-more")}
                      >
                        <Icon name="moreHorizontal" size={ICON.base} />
                      </Button>
                    }
                    items={menuItems}
                  />
                </>
              )
            }
            empty={
              <p className="hub-graph-detail-pending">
                {getString("hub-graph-detail-pending")}
              </p>
            }
          >
            {selectedNode && (
              <>
                <div className="hub-graph-detail-header">
                  <span className="hub-graph-detail-label">
                    {selectedNode.label}
                  </span>
                  <span className="hub-graph-detail-layer">
                    {getString(
                      "hub-graph-layer-" + (selectedNode.layer || "concept"),
                    )}
                  </span>
                </div>
                <div className="hub-graph-detail-meta">
                  {selectedNode.confidence != null && (
                    <span>
                      {getString("hub-graph-detail-confidence")}:{" "}
                      {Math.round(selectedNode.confidence * 100)}%
                    </span>
                  )}
                  {selectedNode.year != null && (
                    <span>{selectedNode.year}</span>
                  )}
                  {selectedNode.layer === 'bibliometric' &&
                    selectedNode.weight != null && (
                      <span>
                        {selectedNode.nodeType === 'tag'
                          ? getString("hub-graph-detail-tag-count")
                          : getString("hub-graph-detail-author-count")}
                        : {selectedNode.weight}
                      </span>
                    )}
                  {selectedNode.layer === 'bibliometric' &&
                    selectedNode.nodeType === 'tag' &&
                    (selectedNode.burstLevel ?? 0) > 0 && (
                      <span>
                        {getString("hub-graph-detail-burst")}: L{selectedNode.burstLevel}
                      </span>
                    )}
                </div>
              </>
            )}
          </DetailPanel>
        </div>
      </div>

      <GraphFilterDialog
        open={filterDialogOpen}
        data={data}
        activeLayers={activeLayers}
        filter={filter}
        onFilterChange={setFilter}
        scope={scope}
        onScopeChange={setScope}
        loading={loading}
        onClose={() => setFilterDialogOpen(false)}
      />
    </div>
  );
}
