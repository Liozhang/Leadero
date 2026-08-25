/**
 * DashboardPanel — right-side visualization panel for Workspace.
 *
 * Reads `dashboardFocusAtom` (set by useProgressEvents when AI tools
 * produce visualizable results) and dispatches to the appropriate renderer.
 *
 * Display mode is controlled by `dashboardPanelModeAtom` (from sidebar atoms):
 *   auto   = expand when AI tools produce content, collapse when empty (default)
 *   pinned = always expand regardless of content
 *   hidden = always collapse
 *
 * Reuses existing pure-display components:
 *   - UnifiedGraphCanvas for concept networks (brain-get-network)
 *   - SearchResultDisplay for search results
 * For types without a ready component, renders a simple fallback.
 */
import React, { useMemo } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { dashboardFocusAtom, type DashboardFocus } from "../../atoms/dashboardAtom";
import { dashboardPanelModeAtom } from "../../atoms/sidebar";
import { getString } from "../../utils/locale";
import { EyeIconSvg, EyeOffIconSvg, PinIconSvg } from "../../utils/icons";
import UnifiedGraphCanvas from "./graph/UnifiedGraphCanvas";
import { brainToUnified, relationshipToUnified } from "./graph/adapters";
import { SearchResultDisplay } from "../AgentRun/ToolCallDisplay/SearchResultDisplay";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import Button from "@/components/ui/button";
import EmptyState from "@/components/ui/EmptyState";
import { ICON } from "../../utils/iconSizes";

export interface DashboardPanelProps {
  /** Workspace defaults to expanded welcome state regardless of content */
  forceExpanded?: boolean;
  /** 融合 Stage 2 T2.4：讨论室作用域的 focus 覆盖。提供时（含 null）不读
   *  全局 dashboardFocusAtom——避免与 Workspace 看板跨 pane 串台（两 pane
   *  均 keep-alive 常驻）；pin/hide 控件不渲染（模式 atom 是全局的，在
   *  scoped 语境无意义）。 */
  focusOverride?: DashboardFocus | null;
}

export function DashboardPanel({
  forceExpanded = false,
  focusOverride,
}: DashboardPanelProps): React.ReactElement {
  const atomFocus = useAtomValue(dashboardFocusAtom);
  const scoped = focusOverride !== undefined;
  const focus = scoped ? focusOverride : atomFocus;
  const mode = useAtomValue(dashboardPanelModeAtom);
  const setMode = useSetAtom(dashboardPanelModeAtom);

  const hasContent = focus != null && focus.type != null;
  const effectiveExpanded = scoped
    ? true
    : forceExpanded
      ? true
      : mode === "pinned"
        ? true
        : mode === "hidden"
          ? false
          : hasContent;

  const content = useMemo(() => {
    if (!focus || !focus.type) {
      return (
        <EmptyState title={getString("dashboard-empty-hint")} className="h-full" />
      );
    }

    switch (focus.type) {
      case "concept-graph": {
        // 按工具名选适配器：brain-get-network 用 brainToUnified（number id + confidence），
        // build-relationship-graph 用 relationshipToUnified（string id + weight）。
        const data =
          focus.toolName === "build-relationship-graph"
            ? relationshipToUnified(
                focus.data.nodes || [],
                focus.data.edges || [],
              )
            : brainToUnified(focus.data.nodes || [], focus.data.edges || []);
        if (data.nodes.length === 0) {
          return (
            <EmptyState title={getString("dashboard-no-data")} className="h-full" />
          );
        }
        return (
          <div className="hub-dashboard-graph">
            <UnifiedGraphCanvas data={data} />
          </div>
        );
      }

      case "search-results": {
        const articles = focus.data.articles || focus.data.items || [];
        if (articles.length === 0) {
          return (
            <EmptyState title={getString("dashboard-no-data")} className="h-full" />
          );
        }
        return (
          <div className="hub-dashboard-search">
            <SearchResultDisplay results={articles} />
          </div>
        );
      }

      case "paper-card": {
        const d = focus.data;
        return (
          <div className="hub-dashboard-paper-card">
            {d.title && (
              <h3 className="hub-dashboard-paper-title">{d.title}</h3>
            )}
            {d.summary && (
              <p className="hub-dashboard-paper-summary">{d.summary}</p>
            )}
            {d.metrics && Array.isArray(d.metrics) && d.metrics.length > 0 && (
              <div className="hub-dashboard-paper-metrics">
                {d.metrics.map((m: any, i: number) => (
                  <span
                    key={`${m.name}-${i}`}
                    className="hub-dashboard-metric-chip"
                  >
                    {m.name}: {m.value}
                    {m.unit ? ` ${m.unit}` : ""}
                  </span>
                ))}
              </div>
            )}
            {d.itemId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  (window as any).Zotero_Tabs?.select?.(d.itemId);
                }}
              >
                {getString("dashboard-open-in-library")}
              </Button>
            )}
          </div>
        );
      }

      case "gap-list": {
        const gaps = focus.data.gaps || [];
        const stats = focus.data.stats;
        return (
          <div className="hub-dashboard-gaps">
            {stats && (
              <div className="hub-dashboard-gap-stats">
                {getString("dashboard-gap-coverage", {
                  args: {
                    knowledge: stats.totalKnowledge ?? 0,
                    relations: stats.totalRelations ?? 0,
                    processed: stats.processedItems ?? 0,
                    total: stats.totalLibraryItems ?? 0,
                  },
                })}
              </div>
            )}
            <ul className="hub-dashboard-gap-list">
              {gaps.map((gap: any, i: number) => (
                <li key={`${gap.type}-${i}`} className="hub-dashboard-gap-item">
                  <span className="hub-dashboard-gap-type">{gap.type}</span>
                  <span className="hub-dashboard-gap-desc">
                    {gap.description}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      }

      case "html": {
        const html = focus.data.html || "";
        if (!html) {
          return (
            <EmptyState title={getString("dashboard-no-data")} className="h-full" />
          );
        }
        return (
          <div className="hub-dashboard-html">
            <MarkdownRenderer content={html} />
          </div>
        );
      }

      default:
        return (
          <EmptyState title={getString("dashboard-no-data")} className="h-full" />
        );
    }
  }, [focus]);

  const handlePinToggle = () => {
    setMode((prev) => (prev === "pinned" ? "auto" : "pinned"));
  };

  const handleHideToggle = () => {
    setMode((prev) => (prev === "hidden" ? "auto" : "hidden"));
  };

  const handleExpand = () => {
    setMode("auto");
  };

  const pinTooltip = getString(
    mode === "pinned" ? "dashboard-unpin-tooltip" : "dashboard-pin-tooltip",
  );
  const hideTooltip = getString("dashboard-hide-tooltip");

  // scoped（讨论室舞台）：无折叠轨道/无 pin/hide——容器自撑（320px 右栏内
  // flex-1 + min-h 兜底，图谱画布需要可测高度），保留类型标题与来源工具名
  if (scoped) {
    return (
      <div className="flex min-h-[var(--layout-graph-min-h)] flex-1 flex-col">
        <div className="hub-dashboard-header">
          <span className="hub-dashboard-title">
            {focus?.type
              ? getString(`dashboard-type-${focus.type}`)
              : getString("dashboard-title")}
          </span>
          {focus?.toolName && (
            <span className="hub-dashboard-source">{focus.toolName}</span>
          )}
        </div>
        <div className="hub-dashboard-content min-h-0 flex-1">{content}</div>
      </div>
    );
  }

  if (!effectiveExpanded) {
    return (
      <div className="hub-dashboard-panel is-collapsed">
        <Button
          variant="ghost"
          size="icon"
          className="hub-dashboard-collapsed-handle"
          onClick={handleExpand}
          tooltip={getString("dashboard-expand-tooltip")}
          aria-label={getString("dashboard-expand-tooltip")}
        >
          <EyeIconSvg size={ICON.lg} />
        </Button>
      </div>
    );
  }

  return (
    <div className="hub-dashboard-panel is-expanded">
      <div className="hub-dashboard-header">
        <span className="hub-dashboard-title">
          {focus?.type
            ? getString(`dashboard-type-${focus.type}`)
            : getString("dashboard-title")}
        </span>
        {focus?.toolName && (
          <span className="hub-dashboard-source">{focus.toolName}</span>
        )}
        <span className="hub-dashboard-header-actions">
          <Button
            variant="ghost"
            size="icon"
            className="hub-dashboard-mode-btn"
            onClick={handlePinToggle}
            tooltip={pinTooltip}
            aria-label={pinTooltip}
            data-pinned={mode === "pinned"}
          >
            <PinIconSvg size={ICON.base} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hub-dashboard-mode-btn"
            onClick={handleHideToggle}
            tooltip={hideTooltip}
            aria-label={hideTooltip}
          >
            <EyeOffIconSvg size={ICON.base} />
          </Button>
        </span>
      </div>
      <div className="hub-dashboard-content">{content}</div>
    </div>
  );
}
