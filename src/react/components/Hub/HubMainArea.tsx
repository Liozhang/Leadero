import type { HubFunc } from "./hubTypes";
import { GraphPane } from "./GraphPane";
import { SearchPane } from "./SearchPane";
import { ResearchPane } from "./research/ResearchPane";
import { UsageDashboard } from "../Usage/UsageDashboard";
import { FollowingPane } from "./FollowingPane";
import { BrainPane } from "./BrainPane";
import { HomePane } from "./HomePane";
import { SettingsPane } from "./SettingsPane";
import { Workspace } from "./Workspace";
import { DiscussPane } from "./discussion/DiscussPane";
import { TokenExplorer } from "../Dev/TokenExplorer";
import { HubGalleryPane } from "./HubGalleryPane";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import { KeepAliveSlot } from "./KeepAliveSlot";

export function HubMainArea({
  func,
  onSwitchFunc,
  researchSeed,
  onConsumeSeed,
}: {
  func: HubFunc;
  /** 切到 research 时携带的预填 seed（来自 graph 等跨 func 跳转） */
  onSwitchFunc?: (func: HubFunc, seed?: string) => void;
  researchSeed?: string | null;
  onConsumeSeed?: () => void;
}): React.ReactElement {
  // keep-alive：lazy mount（首次访问才挂载，避免 5 pane 同时 init）+ display 切换。
  // mounted Set + effect 由 useKeepAlive hook 统一提供。
  const { mounted } = useKeepAlive<HubFunc>(func);

  const slot = (active: boolean, children: React.ReactNode) => (
    <KeepAliveSlot
      active={active}
      className="hub-pane-slot flex flex-1 min-w-0 min-h-0 flex-col overflow-hidden"
    >
      <ErrorBoundary>{children}</ErrorBoundary>
    </KeepAliveSlot>
  );

  return (
    <main className="hub-main flex flex-1 flex-col min-w-0 min-h-0">
      <div className="hub-content flex flex-1 min-h-0 overflow-hidden">
        {mounted.has("home") &&
          slot(
            func === "home",
            <HomePane isActive={func === "home"} onSwitchFunc={onSwitchFunc} />,
          )}
        {mounted.has("graph") &&
          slot(
            func === "graph",
            <GraphPane
              onSwitchFunc={onSwitchFunc}
              isActive={func === "graph"}
            />,
          )}
        {mounted.has("search") &&
          slot(func === "search", <SearchPane isActive={func === "search"} />)}
        {mounted.has("research") &&
          slot(
            func === "research",
            <ResearchPane
              isActive={func === "research"}
              seed={researchSeed}
              onConsumeSeed={onConsumeSeed}
            />,
          )}
        {mounted.has("stats") &&
          slot(
            func === "stats",
            <div className="hub-stats-pane flex flex-1 min-w-0 min-h-0 overflow-hidden bg-transparent">
              <UsageDashboard isActive={func === "stats"} />
            </div>,
          )}
        {mounted.has("following") &&
          slot(
            func === "following",
            <FollowingPane
              isActive={func === "following"}
              onSwitchFunc={onSwitchFunc}
            />,
          )}
        {mounted.has("brain") &&
          slot(
            func === "brain",
            <BrainPane
              isActive={func === "brain"}
              onSwitchFunc={onSwitchFunc}
            />,
          )}
        {mounted.has("workspace") && slot(func === "workspace", <Workspace />)}
        {mounted.has("discuss") &&
          slot(
            func === "discuss",
            <DiscussPane
              isActive={func === "discuss"}
              onSwitchFunc={onSwitchFunc}
            />,
          )}
        {mounted.has("tokens") && slot(func === "tokens", <TokenExplorer />)}
        {mounted.has("gallery") &&
          slot(func === "gallery", <HubGalleryPane />)}
        {mounted.has("settings") &&
          slot(
            func === "settings",
            <SettingsPane isActive={func === "settings"} />,
          )}
      </div>
    </main>
  );
}
