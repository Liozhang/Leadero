import { useState } from 'react';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubTopTabs } from './HubTopTabs';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';
import { ResearchHubProvider } from './research/ResearchHubContext';

export function HubRoot(): React.ReactElement {
  const [func, setFunc] = useState<HubFunc>('graph');
  const cfg = HUB_FUNCS[func];

  return (
    <ResearchHubProvider>
      <div className="hub-window leadero-root">
        <HubTopTabs active={func} onChange={setFunc} />
        <div className={`hub-body${cfg.sidebar === null ? ' no-sidebar' : ''}`}>
          <HubSidebar pane={cfg.sidebar} />
          <HubMainArea func={func} onSwitchFunc={setFunc} />
        </div>
      </div>
    </ResearchHubProvider>
  );
}
