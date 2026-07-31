import { useEffect, useRef } from "react";
import type { HubFunc } from "./hubTypes";
import { GraphPane } from "./GraphPane";
import { SearchPane } from "./SearchPane";
import { ResearchPane } from "./research/ResearchPane";
import { UsageDashboard } from "../Usage/UsageDashboard";
import { FollowingPane } from "./FollowingPane";
import { BrainPane } from "./BrainPane";
import { HomePane } from "./HomePane";
import { SettingsPane } from "./SettingsPane";
import ErrorBoundary from "../ui/ErrorBoundary";
import { useKeepAlive } from "../../hooks/useKeepAlive";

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

  // Focus management: when func changes, move focus into the newly active pane.
  // This helps keyboard users who would otherwise be stuck on the TabBar.
  const activeSlotRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Only auto-focus if focus is currently outside the main area (e.g., on TabBar).
    // Don't steal focus if the user is already interacting within a pane.
    const slot = activeSlotRef.current;
    if (slot && !slot.contains(document.activeElement)) {
      slot.focus({ preventScroll: true });
    }
  }, [func]);

  const slot = (active: boolean, children: React.ReactNode) => (
    <div
      className={`hub-pane-slot${active ? " is-active" : ""}`}
      ref={active ? activeSlotRef : undefined}
      tabIndex={-1}
      style={{ display: active ? "flex" : "none" }}
    >
      <ErrorBoundary>{children}</ErrorBoundary>
    </div>
  );

  return (
    <main className="hub-main">
      <div className="hub-content">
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
        {mounted.has("search") && slot(func === "search", <SearchPane />)}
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
            <div className="hub-stats-pane">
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
          slot(func === "brain", <BrainPane isActive={func === "brain"} />)}
        {mounted.has("settings") &&
          slot(
            func === "settings",
            <SettingsPane isActive={func === "settings"} />,
          )}
      </div>
    </main>
  );
}
