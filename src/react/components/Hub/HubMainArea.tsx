import { getString } from '../../utils/locale';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubPlaceholder } from './HubPlaceholder';
import { GraphPane } from './GraphPane';
import { SearchPane } from './SearchPane';
import { ResearchPane } from './research/ResearchPane';
import { UsageDashboard } from '../Usage/UsageDashboard';
import { TrackingDashboard } from '../Tracking/TrackingDashboard';

export function HubMainArea({ func, selectedDomainId }: { func: HubFunc; selectedDomainId: string | null }): React.ReactElement {
  const cfg = HUB_FUNCS[func];
  return (
    <main className="hub-main">
      <div className="hub-breadcrumb">
        <span className="crumb current">{getString(cfg.crumbKey)}</span>
        <span className="crumb-spacer" />
        {cfg.ctxPill && (
          <span className="hub-ctx-pill">{getString('hub-ctx-pill')}</span>
        )}
      </div>
      <div className="hub-toolbar hub-toolbar-placeholder" />
      <div className="hub-content">
        {func === 'graph' ? (
          <GraphPane domainId={selectedDomainId ?? ''} />
        ) : func === 'search' ? (
          <SearchPane />
        ) : func === 'research' ? (
          <ResearchPane />
        ) : func === 'stats' ? (
          <div className="hub-stats-pane">
            <UsageDashboard />
          </div>
        ) : func === 'tracking' ? (
          <div className="hub-tracking-pane">
            <TrackingDashboard />
          </div>
        ) : (
          <HubPlaceholder func={func} />
        )}
      </div>
    </main>
  );
}
