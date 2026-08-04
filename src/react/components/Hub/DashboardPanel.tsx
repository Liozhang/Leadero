/**
 * DashboardPanel — right-side visualization panel for ChatDashboard.
 *
 * Reads `dashboardFocusAtom` (set by useProgressEvents when AI tools
 * produce visualizable results) and dispatches to the appropriate renderer.
 *
 * Reuses existing pure-display components:
 *   - UnifiedGraphCanvas for concept networks (brain-get-network)
 *   - SearchResultDisplay for search results
 * For types without a ready component, renders a simple fallback.
 */
import React, { useMemo } from 'react';
import { useAtomValue } from 'jotai';
import { dashboardFocusAtom } from '../../atoms/dashboardAtom';
import { getString } from '../../utils/locale';
import UnifiedGraphCanvas from './graph/UnifiedGraphCanvas';
import { brainToUnified } from './graph/adapters';
import { SearchResultDisplay } from '../AgentRun/ToolCallDisplay/SearchResultDisplay';

export function DashboardPanel(): React.ReactElement {
  const focus = useAtomValue(dashboardFocusAtom);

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
        // brain-get-network returns { nodes, edges } with brain-internal IDs.
        // brainToUnified converts to UnifiedGraphData for UnifiedGraphCanvas.
        const data = brainToUnified(
          focus.data.nodes || [],
          focus.data.edges || [],
        );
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

  return (
    <div className="hub-dashboard-panel">
      <div className="hub-dashboard-header">
        <span className="hub-dashboard-title">
          {focus?.type ? getString(`dashboard-type-${focus.type}`) : getString('dashboard-title')}
        </span>
        {focus?.toolName && (
          <span className="hub-dashboard-source">{focus.toolName}</span>
        )}
      </div>
      <div className="hub-dashboard-content">{content}</div>
    </div>
  );
}
