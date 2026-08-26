/**
 * GraphPane — 图谱功能区主区。
 *
 * 职责：
 * - 图层多选叠加（concept/paper/cross/relationship/bibliometric，2026-08-25
 *   裁决：单选改多选；至少保留一层，全部取消是 no-op）
 * - 按 activeLayers 并发拉取各层数据 → adapter 转换 → 合并传入 UnifiedGraphCanvas
 *   （层间无连线：各层节点同屏共存、各自成岛，跨层边未定义）
 * - 选中节点详情面板（onNodeClick → selectedNodeId）：label/layer/confidence/year
 *   + 流转操作（复制 / 展开 concept 到 paper/cross 图层 / 切到 research 功能区）
 * - loading/empty 状态
 *
 * 数据层在 useGraphData（拉取/守卫/滞回/keep-alive 刷新）；静态配置
 * （视图元信息/图例映射/payload 类型）在 graphPaneConfig；图例组件 GraphLegend。
 *
 * 数据引用稳定性：data 由 hook 的 useState 持有，不在 render 期间内联
 * 产生新对象——UnifiedGraphCanvas 的 simulation effect 依赖 data.nodes/edges 引用稳定。
 *
 * @module react/components/Hub/GraphPane
 */

import React, { useEffect, useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import { copyText } from "../../utils/clipboard";
import { hubRequest } from "../../utils/hubBridge";
import { Icon } from "../../utils/icons";
import UnifiedGraphCanvas from "./graph/UnifiedGraphCanvas";
import CanvasGraphCanvas from "./graph/CanvasGraphCanvas";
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
import { useToast } from "@/components/ui/toast";
import {
  MenuDropdown,
  type MenuItemConfig,
} from "@/components/ui/dropdown-menu";
import { useGraphData } from "./graph/useGraphData";
import { GraphLegend } from "./graph/GraphLegend";
import {
  getEdgeColorVar,
  isEdgeDashed,
  prettifyEdgeType,
} from "./graph/nodeRender";
import type {
  GraphLayer,
  UnifiedGraphNode,
  UnifiedGraphEdge,
} from "./graph/unifiedGraphTypes";
import { VIEW_MODES, LEGEND } from "./graph/graphPaneConfig";
import type { HubFunc } from "./hubTypes";
import { LoadingState } from "@/components/ui/LoadingState";
import { ICON } from "../../utils/iconSizes";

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
  // 图层多选叠加（2026-08-25 裁决）：activeLayers 是唯一状态源（Set 引用
  // 每次变化都新建，驱动 useGraphData 的拉取 effect）。
  const [activeLayers, setActiveLayers] = useState<Set<GraphLayer>>(
    () => new Set<GraphLayer>(["concept"]),
  );
  // 图谱数据范围（Level 1 scope filter）：替代原硬编码 RECENT_DAYS=30
  const [scope, setScope] = useState<GraphScope>(DEFAULT_SCOPE);
  // 图谱过滤（漏斗弹窗触发；切换视图时重置）
  const [filter, setFilter] = useState<GraphFilterState>(DEFAULT_FILTER);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  // 选中节点 id；切换视图/重拉数据后清空（旧 id 可能已不在新图里）。
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const { data, loading, layerErrors, setLayerErrors, fetchData, rendererType } =
    useGraphData({ activeLayers, scope, isActive });

  // 节点列表变化后清空选中：旧 id 可能不在新图里，避免详情面板悬空。
  // 以 nodes 引用为依赖（fetchData 保证新拓扑产生新数组引用）。
  useEffect(() => {
    setSelectedNodeId((prev) =>
      prev && data.nodes.some((n) => n.id === prev) ? prev : null,
    );
  }, [data.nodes]);

  // 命令面板 action：palette 选中「图谱筛选」时触发（hub:palette-action 自定义事件）。
  // 仅当前页激活时响应，避免非激活 GraphPane 被意外打开。
  React.useEffect(() => {
    if (!isActive) return;
    function handlePaletteAction(e: Event) {
      const detail = (e as CustomEvent<{ action?: string }>).detail;
      if (detail?.action === "graph-filter") {
        setFilterDialogOpen(true);
      }
    }
    window.addEventListener("hub:palette-action", handlePaletteAction);
    return () =>
      window.removeEventListener("hub:palette-action", handlePaletteAction);
  }, [isActive]);

  // 过滤结果：被 dim 的节点 id / 边索引，传给 UnifiedGraphCanvas 控制透明度
  const { dimmedNodeIds, dimmedEdgeIndices } = useMemo(
    () => applyGraphFilter(data, filter),
    [data, filter],
  );

  const selectedNode = selectedNodeId
    ? (data.nodes.find((n) => n.id === selectedNodeId) ?? null)
    : null;

  // 关联节点：选中节点的邻居（去重，排除自身）。预建 nodeMap 避免 O(edges×nodes) 扫描。
  const nodeMap = useMemo(() => {
    const m = new Map<string, UnifiedGraphNode>();
    for (const n of data.nodes) m.set(n.id, n);
    return m;
  }, [data.nodes]);

  const relatedNodes = useMemo(() => {
    if (!selectedNodeId) return [];
    const seen = new Set<string>([selectedNodeId]);
    const result: UnifiedGraphNode[] = [];
    for (const e of data.edges) {
      const neighborId =
        e.source === selectedNodeId ? e.target : e.source;
      if (seen.has(neighborId)) continue;
      const node = nodeMap.get(neighborId);
      if (node) {
        seen.add(neighborId);
        result.push(node);
      }
    }
    return result;
  }, [data.edges, nodeMap, selectedNodeId]);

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
        // 多选叠加语义下为「加层」不换层：概念层保持可见，同屏看它的跨域实体
        onClick: () =>
          setActiveLayers((prev) => new Set(prev).add("cross")),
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
      {
        label: getString("hub-flow-remove-from-graph"),
        danger: true,
        onClick: () => {
          void hubRequest("graph.removeNode", {
            id: selectedNode.id,
            layer: selectedNode.layer,
          })
            .then(() => {
              setSelectedNodeId(null);
              void fetchData();
              toast.success(getString("hub-flow-remove-from-graph-done") || getString("hub-flow-failed"));
            })
            .catch(() => toast.error(getString("hub-flow-failed")));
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
    <div className="hub-graph-pane max-w-none">
      {/* 图层切换 — ToggleGroup filter 变体（多选叠加，2026-08-25 裁决；至少保留
          一层），与 GraphFilterDialog 同一视觉语言（色点保留）。 */}
      <div className="hub-graph-layers">
        <ToggleGroup
          variant="filter"
          multiple={true}
          value={Array.from(activeLayers)}
          onValueChange={(v) => {
            // 清到最后一个 chip 的取消动作是 no-op，避免空画布
            if (v.length) setActiveLayers(new Set(v as GraphLayer[]));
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
        {/* export 全层可见（可发现性）：bibliometric 未激活时点击给 info 提示，
            避免「其他图层找不到导出」——VOSviewer 仅文献计量层有格式意义 */}
        {!loading && data.nodes.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="hub-graph-filter-btn"
            aria-label={getString("hub-graph-export-vosviewer")}
            tooltip={getString("hub-graph-export-vosviewer")}
            disabled={loading}
            onClick={() => {
              if (!activeLayers.has("bibliometric")) {
                toast.info(getString("hub-graph-export-needs-bibliometric"));
                return;
              }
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
         * 空数据时保留占位（宽度/透明度过渡），避免 EmptyState 全宽时 canvas 突缩。 */}
        <SidebarPane
          title={
            selectedNode ? (
              getString("hub-graph-info-related-nodes")
            ) : (
              // 排序语义显式化：数组顺序隐含时间近度（fetchData 按 sinceDays 拉取），
              // 悬停标题提示，避免「最近=什么维度」的猜测。
              <span title={getString("hub-graph-info-recent-nodes-hint")}>
                {getString("hub-graph-info-recent-nodes")}
              </span>
            )
          }
          className={`hub-graph-nav${isEmpty ? " hub-graph-nav-empty" : ""}`}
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
              <EmptyState
                className="usage-empty-compact"
                desc={
                  selectedNode
                    ? getString("hub-graph-info-no-related")
                    : getString("hub-graph-info-no-recent")
                }
              />
            )}
          </div>
        </SidebarPane>

        {/* 中间：Canvas 区 */}
        <div className="hub-graph-canvas-wrap">
          {/* Loading overlay: only on first fetch (data empty). Keep-alive re-activation
              silently refreshes in the background to avoid flashing the overlay over
              already-rendered graph data. */}
          {loading && data.nodes.length === 0 && (
            <div className="hub-graph-loading">
              <LoadingState inline title={getString("hub-graph-loading")} className="p-0" />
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
            <GraphLegend entries={legendEntries} />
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
                    variant="ghost"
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
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        // 同上：加层不换层，论文与概念同屏
                        setActiveLayers((prev) => new Set(prev).add("paper"))
                      }
                    >
                      <Icon name="fileText" size={ICON.base} />
                      {getString("hub-flow-related-papers")}
                    </Button>
                  )}
                  <MenuDropdown
                    trigger={
                      <Button
                        variant="ghost"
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
              <EmptyState
                className="usage-empty-compact"
                desc={getString("hub-graph-detail-pending")}
              />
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
                  {selectedNode.layer === 'paper' &&
                    selectedNode.citationCount != null && (
                      <span>
                        {getString("hub-graph-detail-citation-count")}:{" "}
                        {selectedNode.citationCount}
                      </span>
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
