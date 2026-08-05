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
import React, { useMemo } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { dashboardFocusAtom } from '../../atoms/dashboardAtom';
import { dashboardPanelModeAtom } from '../../atoms/sidebar';
import { getString } from '../../utils/locale';
import { EyeIconSvg, EyeOffIconSvg, PinIconSvg } from '../../utils/icons';
import UnifiedGraphCanvas from './graph/UnifiedGraphCanvas';
import { brainToUnified, relationshipToUnified } from './graph/adapters';
import { SearchResultDisplay } from '../AgentRun/ToolCallDisplay/SearchResultDisplay';

export interface DashboardPanelProps {
  /** Workspace defaults to expanded welcome state regardless of content */
  forceExpanded?: boolean;
}

export function DashboardPanel({ forceExpanded = false }: DashboardPanelProps): React.ReactElement {
  const focus = useAtomValue(dashboardFocusAtom);
  const mode = useAtomValue(dashboardPanelModeAtom);
  const setMode = useSetAtom(dashboardPanelModeAtom);

  const hasContent = focus != null && focus.type != null;
  const effectiveExpanded =
    forceExpanded
      ? true
      : mode === 'pinned'
        ? true
        : mode === 'hidden'
          ? false
          : hasContent;

  const content = useMemo(() => {
    if (!focus || !focus.type) {
      return (
        <div className="hub-dashboard-empty">
          <p>{getString('dashboard-empty-hint')}</p>
        </div>
      );
    }

    switch (focus.type) {
      case 'concept-graph': {
        // 按工具名选适配器：brain-get-network 用 brainToUnified（number id + confidence），
        // build-relationship-graph 用 relationshipToUnified（string id + weight）。
        const data = focus.toolName === 'build-relationship-graph'
          ? relationshipToUnified(focus.data.nodes || [], focus.data.edges || [])
          : brainToUnified(focus.data.nodes || [], focus.data.edges || []);
        if (data.nodes.length === 0) {
          return <div className="hub-dashboard-empty">{getString('dashboard-no-data')}</div>;
        }
        return (
          <div className="hub-dashboard-graph">
            <UnifiedGraphCanvas data={data} />
          </div>
        );
      }

      case 'search-results': {
        const articles = focus.data.articles || focus.data.items || [];
        if (articles.length === 0) {
          return <div className="hub-dashboard-empty">{getString('dashboard-no-data')}</div>;
        }
        return (
          <div className="hub-dashboard-search">
            <SearchResultDisplay results={articles} />
          </div>
        );
      }

      case 'paper-card': {
        const d = focus.data;
        return (
          <div className="hub-dashboard-paper-card">
            {d.title && <h3 className="hub-dashboard-paper-title">{d.title}</h3>}
            {d.summary && <p className="hub-dashboard-paper-summary">{d.summary}</p>}
            {d.metrics && Array.isArray(d.metrics) && d.metrics.length > 0 && (
              <div className="hub-dashboard-paper-metrics">
                {d.metrics.map((m: any, i: number) => (
                  <span key={i} className="hub-dashboard-metric-chip">
                    {m.name}: {m.value}{m.unit ? ` ${m.unit}` : ''}
                  </span>
                ))}
              </div>
            )}
            {d.itemId && (
              <button
                className="hub-dashboard-open-item"
                onClick={() => {
                  (window as any).Zotero_Tabs?.select?.(d.itemId);
                }}
              >
                {getString('dashboard-open-in-library')}
              </button>
            )}
          </div>
        );
      }

      case 'gap-list': {
        const gaps = focus.data.gaps || [];
        const stats = focus.data.stats;
        return (
          <div className="hub-dashboard-gaps">
            {stats && (
              <div className="hub-dashboard-gap-stats">
                {getString('dashboard-gap-coverage', {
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
                <li key={i} className="hub-dashboard-gap-item">
                  <span className="hub-dashboard-gap-type">{gap.type}</span>
                  <span className="hub-dashboard-gap-desc">{gap.description}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      }

      default:
        return <div className="hub-dashboard-empty">{getString('dashboard-no-data')}</div>;
    }
  }, [focus]);

  const handlePinToggle = () => {
    setMode((prev) => (prev === 'pinned' ? 'auto' : 'pinned'));
  };

  const handleHideToggle = () => {
    setMode((prev) => (prev === 'hidden' ? 'auto' : 'hidden'));
  };

  const handleExpand = () => {
    setMode('auto');
  };

  const pinTooltip = getString(
    mode === 'pinned' ? 'dashboard-unpin-tooltip' : 'dashboard-pin-tooltip',
  );
  const hideTooltip = getString('dashboard-hide-tooltip');

  if (!effectiveExpanded) {
    return (
      <div className="hub-dashboard-panel is-collapsed">
        <button
          className="hub-dashboard-collapsed-handle"
          onClick={handleExpand}
          title={getString('dashboard-expand-tooltip')}
          aria-label={getString('dashboard-expand-tooltip')}
          type="button"
        >
          <EyeIconSvg size={18} />
        </button>
      </div>
    );
  }

  return (
    <div className="hub-dashboard-panel is-expanded">
      <div className="hub-dashboard-header">
        <span className="hub-dashboard-title">
          {focus?.type ? getString(`dashboard-type-${focus.type}`) : getString('dashboard-title')}
        </span>
        {focus?.toolName && (
          <span className="hub-dashboard-source">{focus.toolName}</span>
        )}
        <span className="hub-dashboard-header-actions">
          <button
            className="hub-dashboard-mode-btn"
            onClick={handlePinToggle}
            title={pinTooltip}
            aria-label={pinTooltip}
            type="button"
            data-pinned={mode === 'pinned'}
          >
            <PinIconSvg size={14} />
          </button>
          <button
            className="hub-dashboard-mode-btn"
            onClick={handleHideToggle}
            title={hideTooltip}
            aria-label={hideTooltip}
            type="button"
          >
            <EyeOffIconSvg size={14} />
          </button>
        </span>
      </div>
      <div className="hub-dashboard-content">{content}</div>
    </div>
  );
}
