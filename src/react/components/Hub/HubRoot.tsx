import { useState } from 'react';
import { getString } from '../../utils/locale';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubTopTabs } from './HubTopTabs';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';
import { ResearchHubProvider } from './research/ResearchHubContext';

export function HubRoot(): React.ReactElement {
  const [func, setFunc] = useState<HubFunc>('graph');
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);
  const cfg = HUB_FUNCS[func];

  // ResearchHubProvider wraps the whole window so the research store stays
  // mounted across Hub func switches (graph ↔ research ↔ …) — keep-alive
  // friendly. Consumed by Task 4 (sidebar task pane) / Task 5 (ResearchPane)
  // / Task 6 (MethodSelector) via useResearchHubContext.
  return (
    <ResearchHubProvider>
      <div className="hub-window leadero-root">
        <div className="hub-titlebar">
          <span className="hub-brand">Leadero<span className="hub-brand-sub">{getString('hub-title')}</span></span>
        </div>
        <HubTopTabs active={func} onChange={setFunc} />
        <div className={`hub-body${cfg.sidebar === null ? ' no-sidebar' : ''}`}>
          <HubSidebar
            pane={cfg.sidebar}
            selectedDomainId={selectedDomainId}
            onSelectDomain={setSelectedDomainId}
          />
          <HubMainArea func={func} selectedDomainId={selectedDomainId} onSwitchFunc={setFunc} />
        </div>
      </div>
    </ResearchHubProvider>
  );
}
