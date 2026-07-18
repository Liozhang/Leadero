import { useEffect, useState } from 'react';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubTopTabs } from './HubTopTabs';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';
import { ResearchHubProvider } from './research/ResearchHubContext';
import { getBridge } from '../../utils/bridge';

export function HubRoot(): React.ReactElement {
  // 默认落地 search：搜索对新老用户都有价值、不依赖前置数据（graph 需 brain 提取、
  // research 的 MethodSelector 首屏多为 disabled），落地即可用。且与 ShortcutManager
  // 快捷键打开 Hub 后切到 search 的行为一致。
  const [func, setFunc] = useState<HubFunc>('search');
  // research seed：跨 func 跳转时携带的预填数据（如 graph 节点 → research 表单）。
  // 传给 ResearchPane 后立即清空，避免下次手动进 research 仍带着旧 seed。
  const [researchSeed, setResearchSeed] = useState<string | null>(null);
  const cfg = HUB_FUNCS[func];

  /** 切换 func；可选携带 seed（目前仅 research 消费，预填 NewResearchForm）。 */
  const handleSwitchFunc = (next: HubFunc, seed?: string) => {
    if (seed !== undefined) setResearchSeed(next === 'research' ? seed : null);
    setFunc(next);
  };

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
          <HubMainArea
            func={func}
            onSwitchFunc={handleSwitchFunc}
            researchSeed={func === 'research' ? researchSeed : null}
            onConsumeSeed={() => setResearchSeed(null)}
          />
        </div>
      </div>
    </ResearchHubProvider>
  );
}
