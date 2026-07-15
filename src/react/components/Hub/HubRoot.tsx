import { useEffect, useState } from 'react';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubTopTabs } from './HubTopTabs';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';
import { ResearchHubProvider } from './research/ResearchHubContext';
import { getBridge } from '../../utils/bridge';

export function HubRoot(): React.ReactElement {
  const [func, setFunc] = useState<HubFunc>('graph');
  const cfg = HUB_FUNCS[func];

  // Allow external callers (e.g. preferences panel via HubWindowBridge.setActiveTab)
  // to switch the active tab by sending a 'hub.setActiveTab' notify.
  useEffect(() => {
    const br = getBridge();
    if (!br) return;
    const unsub = br.on('hub.setActiveTab', (payload: { tab?: string }) => {
      if (payload?.tab && payload.tab in HUB_FUNCS) {
        setFunc(payload.tab as HubFunc);
      }
    });
    return unsub;
  }, []);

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
