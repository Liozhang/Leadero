import { useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubShellV2 } from './HubShellV2';
import { ResearchHubProvider } from './research/ResearchHubContext';
import { CommandPaletteProvider, useCommandPalette } from './CommandPalette';
import { getBridge } from '../../utils/bridge';
import { prefsGetDynamic } from '../../utils/prefsHelpers';
import { focusSettingsSection } from './settingsNavigation';
import { discussSeedAtom } from '../../atoms/discussion';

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
        Zotero.debug("[Leadero] src\react\components\Hub\HubRoot: " + e);
        /* 检测失败保持默认落地 home */
      }
    })();
  }, []);

  /** 切换 func；可选携带 seed（目前仅 research 消费，预填 NewResearchForm）。 */
  const handleSwitchFunc = (next: HubFunc, seed?: string) => {
    if (seed !== undefined) setResearchSeed(next === 'research' ? seed : null);
    setFunc(next);
  };

  return (
    <ResearchHubProvider>
      <CommandPaletteProvider onNavigate={handleSwitchFunc}>
        <HubShell
          func={func}
          researchSeed={researchSeed}
          onSwitchFunc={handleSwitchFunc}
          onConsumeSeed={() => setResearchSeed(null)}
        />
      </CommandPaletteProvider>
    </ResearchHubProvider>
  );
}

/**
 * HubShell — 实际渲染导航 + 主区的内部组件。
 * 拆出以便它能在 CommandPaletteProvider 内部调用 useCommandPalette（⌘K 监听），
 * 而 HubRoot 保持 Provider 挂载 + handleSwitchFunc 单一职责。
 */
function HubShell({
  func,
  researchSeed,
  onSwitchFunc,
  onConsumeSeed,
}: {
  func: HubFunc;
  researchSeed: string | null;
  onSwitchFunc: (next: HubFunc, seed?: string) => void;
  onConsumeSeed: () => void;
}): React.ReactElement {
  const palette = useCommandPalette();

  // onSwitchFunc 每次渲染是新引用（非 useCallback），用 ref 避免事件订阅反复重建。
  const onSwitchFuncRef = useRef(onSwitchFunc);
  onSwitchFuncRef.current = onSwitchFunc;

  // ⌘K / Ctrl+K 唤起命令面板。
  // 平台感知：Mac 用 metaKey，Win/Linux 用 ctrlKey。
  // 冲突核实：ShortcutManager 的 chat.search（control,k）只在 mainWindow 上监听，
  // 不触及 Hub iframe（chrome:// iframe 有独立 window），故无冲突。
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const isCmd = e.metaKey || e.ctrlKey;
      if (isCmd && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        palette.open();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [palette]);

  // 外部深链（如 ShortcutManager / preferences）：hub.setActiveTab notify。
  // payload.tab → 切到指定功能区；payload.openPalette=true → 唤起命令面板；
  // payload.section → 进入 settings 后聚焦到具体分区（如 ai-models 的向导）；
  // payload.seedSessionId → discuss 深链 seed（融合 Stage 2：chat→discussion
  // 升级流经 hub.open 落到指定会话，DiscussPane 激活时消费）。
  const setDiscussSeed = useSetAtom(discussSeedAtom);
  useEffect(() => {
    const br = getBridge();
    if (!br) return;
    const unsub = br.on('hub.setActiveTab', (payload: { tab?: string; openPalette?: boolean; section?: string; seedSessionId?: string }) => {
      if (payload?.openPalette) {
        palette.open();
        return;
      }
      if (payload?.tab && payload.tab in HUB_FUNCS) {
        onSwitchFuncRef.current(payload.tab as HubFunc);
        if (payload.tab === 'settings' && payload.section) {
          focusSettingsSection(payload.section);
        }
        if (payload.tab === 'discuss' && payload.seedSessionId) {
          setDiscussSeed(payload.seedSessionId);
        }
      }
    });
    return unsub;
  }, [palette, setDiscussSeed]);

  return (
    <HubShellV2
      func={func}
      researchSeed={researchSeed}
      onSwitchFunc={onSwitchFunc}
      onConsumeSeed={onConsumeSeed}
    />
  );
}
