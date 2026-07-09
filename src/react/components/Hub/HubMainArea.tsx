import { useState, useEffect } from 'react';
import { getString } from '../../utils/locale';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { GraphPane } from './GraphPane';
import { SearchPane } from './SearchPane';
import { ResearchPane } from './research/ResearchPane';
import { UsageDashboard } from '../Usage/UsageDashboard';
import { TrackingDashboard } from '../Tracking/TrackingDashboard';

export function HubMainArea({ func, selectedDomainId, onSwitchFunc }: { func: HubFunc; selectedDomainId: string | null; onSwitchFunc?: (func: HubFunc) => void }): React.ReactElement {
  const cfg = HUB_FUNCS[func];
  // keep-alive（P6）：lazy mount（首次访问才挂载，避免 5 pane 同时 init）+ display 切换
  // （挂载后不卸载，切功能区保留 pane 状态）。
  const [mounted, setMounted] = useState<Set<HubFunc>>(() => new Set([func]));
  useEffect(() => {
    setMounted(prev => (prev.has(func) ? prev : new Set(prev).add(func)));
  }, [func]);

  const slot = (active: boolean, children: React.ReactNode) => (
    <div className="hub-pane-slot" style={{ display: active ? 'flex' : 'none' }}>{children}</div>
  );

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
        {mounted.has('graph') && slot(func === 'graph', <GraphPane domainId={selectedDomainId ?? ''} onSwitchFunc={onSwitchFunc} />)}
        {mounted.has('search') && slot(func === 'search', <SearchPane />)}
        {mounted.has('research') && slot(func === 'research', <ResearchPane />)}
        {mounted.has('stats') && slot(func === 'stats', <div className="hub-stats-pane"><UsageDashboard /></div>)}
        {mounted.has('tracking') && slot(func === 'tracking', <div className="hub-tracking-pane"><TrackingDashboard /></div>)}
      </div>
    </main>
  );
}
