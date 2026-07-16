import { useState, useEffect } from 'react';
import type { HubFunc } from './hubTypes';
import { GraphPane } from './GraphPane';
import { SearchPane } from './SearchPane';
import { ResearchPane } from './research/ResearchPane';
import { UsageDashboard } from '../Usage/UsageDashboard';
import { FollowingPane } from './FollowingPane';
import { BrainPane } from './BrainPane';
import ErrorBoundary from '../ui/ErrorBoundary';

export function HubMainArea({ func, onSwitchFunc }: { func: HubFunc; onSwitchFunc?: (func: HubFunc) => void }): React.ReactElement {
  // keep-alive：lazy mount（首次访问才挂载，避免 5 pane 同时 init）+ display 切换
  const [mounted, setMounted] = useState<Set<HubFunc>>(() => new Set([func]));
  useEffect(() => {
    setMounted(prev => (prev.has(func) ? prev : new Set(prev).add(func)));
  }, [func]);

  const slot = (active: boolean, children: React.ReactNode) => (
    <div className="hub-pane-slot" style={{ display: active ? 'flex' : 'none' }}>
      <ErrorBoundary>{children}</ErrorBoundary>
    </div>
  );

  return (
    <main className="hub-main">
      <div className="hub-content">
        {mounted.has('graph') && slot(func === 'graph', <GraphPane onSwitchFunc={onSwitchFunc} isActive={func === 'graph'} />)}
        {mounted.has('search') && slot(func === 'search', <SearchPane />)}
        {mounted.has('research') && slot(func === 'research', <ResearchPane isActive={func === 'research'} />)}
        {mounted.has('stats') && slot(func === 'stats', <div className="hub-stats-pane"><UsageDashboard isActive={func === 'stats'} /></div>)}
        {mounted.has('following') && slot(func === 'following', <FollowingPane isActive={func === 'following'} />)}
        {mounted.has('brain') && slot(func === 'brain', <BrainPane isActive={func === 'brain'} />)}
      </div>
    </main>
  );
}
