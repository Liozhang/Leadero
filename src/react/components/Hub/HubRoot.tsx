import { useState } from 'react';
import { getString } from '../../utils/locale';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubTopTabs } from './HubTopTabs';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';

export function HubRoot(): React.ReactElement {
  const [func, setFunc] = useState<HubFunc>('graph');
  const cfg = HUB_FUNCS[func];

  return (
    <div className="hub-window leadero-root">
      <div className="hub-titlebar">
        <span className="hub-brand">Leadero<span className="hub-brand-sub">{getString('hub-title')}</span></span>
      </div>
      <HubTopTabs active={func} onChange={setFunc} />
      <div className={`hub-body${cfg.sidebar === null ? ' no-sidebar' : ''}`}>
        <HubSidebar pane={cfg.sidebar} />
        <HubMainArea func={func} />
      </div>
    </div>
  );
}
