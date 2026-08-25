import { useEffect, useRef, useState, useCallback } from 'react';
import type { HubFunc } from './hubTypes';
import { HubShellV2 } from './HubShellV2';
import { ResearchHubProvider } from './research/ResearchHubContext';
import { CommandPaletteProvider } from './CommandPalette';
import { prefsGetDynamic } from '../../utils/prefsHelpers';
import { focusSettingsSection } from './settingsNavigation';
import { safeDebug } from "../../../utils/logger";

export function HubRoot(): React.ReactElement {
  // 默认落地 home：仪表盘对新老用户都有全局概览价值，比直接进 search 更友好。
  // （重设计前落地 search；详见 plan 决策回执。）
  const [func, setFunc] = useState<HubFunc>('home');
  // research seed：跨 func 跳转时携带的预填数据（如 graph 节点 → research 表单）。
  // 传给 ResearchPane 后立即清空，避免下次手动进 research 仍带着旧 seed。
  const [researchSeed, setResearchSeed] = useState<string | null>(null);

  // 首运行直达向导：providers/models 均未配置时，AiModelsSection 顶部会渲染
  // QuickStartWizard——把落地页从 home 换成 settings，新用户打开 Hub 即见向导，
  // 不需要先读懂 home 清单再点一次。只做一次（ref 防抖），配好后不再打扰。
  const firstRunChecked = useRef(false);
  useEffect(() => {
    if (firstRunChecked.current) return;
    firstRunChecked.current = true;
    (async () => {
      try {
        const [providers, models] = await Promise.all([
          prefsGetDynamic('ai.providers'),
          prefsGetDynamic('ai.models'),
        ]);
        const empty = (v: unknown) =>
          !v || v === '{}' || v === '[]' || v === '';
        if (empty(providers) && empty(models)) {
          setFunc((cur) => (cur === 'home' ? 'settings' : cur));
          // 向导位于 ai-models 分区；pending 槽位保证首挂载也能消费。
          focusSettingsSection('ai-models');
        }
      } catch (e) {
        safeDebug("[Leadero] HubRoot firstRun check: " + e);
        /* 检测失败保持默认落地 home */
      }
    })();
  }, []);

  /** 切换 func；可选携带 seed（目前仅 research 消费，预填 NewResearchForm）。 */
  const handleSwitchFunc = (next: HubFunc, seed?: string) => {
    if (seed !== undefined) setResearchSeed(next === 'research' ? seed : null);
    setFunc(next);
  };

  // ⌘K 监听与 hub.setActiveTab 深链订阅原先住在 HubRoot 与 Provider 之间的
  // 内嵌 HubShell（只为拿到 useCommandPalette context 而存在的一层）；
  // v1.53 扁平化：逻辑迁入 HubShellV2，壳层 4 → 3（HubRoot → HubShellV2 → panes）。
  /** palette action：当前仅 graph-filter（打开图谱筛选弹窗）。 */
  const handlePaletteAction = useCallback((action: string) => {
    if (action === "graph-filter") {
      window.dispatchEvent(new CustomEvent("hub:palette-action", {
        detail: { action },
      }));
    }
  }, []);

  return (
    <ResearchHubProvider>
      <CommandPaletteProvider
        onNavigate={handleSwitchFunc}
        onAction={handlePaletteAction}
      >
        <HubShellV2
          func={func}
          researchSeed={researchSeed}
          onSwitchFunc={handleSwitchFunc}
          onConsumeSeed={() => setResearchSeed(null)}
        />
      </CommandPaletteProvider>
    </ResearchHubProvider>
  );
}
