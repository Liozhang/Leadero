import { useEffect, useRef, useState } from 'react';
import type { HubFunc } from './hubTypes';
import { HUB_FUNCS } from './hubTypes';
import { HubSideNav } from './HubSideNav';
import { HubTopBar } from './HubTopBar';
import { HubSidebar } from './HubSidebar';
import { HubMainArea } from './HubMainArea';
import { ResearchHubProvider } from './research/ResearchHubContext';
import { CommandPaletteProvider, useCommandPalette } from './CommandPalette';
import { getBridge } from '../../utils/bridge';

export function HubRoot(): React.ReactElement {
  // 默认落地 home：仪表盘对新老用户都有全局概览价值，比直接进 search 更友好。
  // （重设计前落地 search；详见 plan 决策回执。）
  const [func, setFunc] = useState<HubFunc>('home');
  // research seed：跨 func 跳转时携带的预填数据（如 graph 节点 → research 表单）。
  // 传给 ResearchPane 后立即清空，避免下次手动进 research 仍带着旧 seed。
  const [researchSeed, setResearchSeed] = useState<string | null>(null);
  const cfg = HUB_FUNCS[func];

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
          cfg={cfg}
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
  cfg,
  researchSeed,
  onSwitchFunc,
  onConsumeSeed,
}: {
  func: HubFunc;
  cfg: typeof HUB_FUNCS[HubFunc];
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
  // payload.tab → 切到指定功能区；payload.openPalette=true → 唤起命令面板。
  // 例：Ctrl+Shift+Q（item.semanticSearch）现在发 openPalette:true 而非直达
  // 已从 nav 移除的 search 面板，避免"跳进一个 nav 看不到的地方"的困惑。
  useEffect(() => {
    const br = getBridge();
    if (!br) return;
    const unsub = br.on('hub.setActiveTab', (payload: { tab?: string; openPalette?: boolean }) => {
      if (payload?.openPalette) {
        palette.open();
        return;
      }
      if (payload?.tab && payload.tab in HUB_FUNCS) {
        onSwitchFuncRef.current(payload.tab as HubFunc);
      }
    });
    return unsub;
  }, [palette]);

  return (
    <div className="hub-window hub-window--sidenav leadero-root">
      <HubSideNav active={func} onChange={onSwitchFunc} />
      <main className="hub-main-wrap">
        <HubTopBar func={func} onOpenPalette={palette.open} breadcrumb={func !== 'workspace'} />
        <div className={`hub-body${cfg.sidebar === null ? ' no-sidebar' : ''}`}>
          <HubSidebar pane={cfg.sidebar} />
          <HubMainArea
            func={func}
            onSwitchFunc={onSwitchFunc}
            researchSeed={func === 'research' ? researchSeed : null}
            onConsumeSeed={onConsumeSeed}
          />
        </div>
      </main>
    </div>
  );
}
