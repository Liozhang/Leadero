import React, { useEffect, useState } from "react";
import { getString } from "../../utils/locale";
import { LoadingState } from "../ui/LoadingState";
import {
  NAV_ITEMS,
  bridge,
  type ViewType,
  type BrainStats,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStatus,
} from "../Brain/shared";
import { BrainOverview } from "../Brain/tabs/BrainOverview";
import { BrainConceptsTab } from "../Brain/tabs/BrainConceptsTab";
import { BrainInsightsTab } from "../Brain/tabs/BrainInsightsTab";
import { BrainLensTab } from "../Brain/tabs/BrainLensTab";
import { BrainGapsTab } from "../Brain/tabs/BrainGapsTab";
import { BrainAnatomyTab } from "../Brain/tabs/BrainAnatomyTab";
import { TabBar } from "@/components/ui/tabs";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { useKeepAlive } from "../../hooks/useKeepAlive";
import { KeepAliveSlot } from "./KeepAliveSlot";
import { useHubResource } from "../../hooks/useHubResource";
import { useSetAtom } from "jotai";
import { brainDomainsAtom } from "../../atoms/brain";
import type { HubFunc } from "./hubTypes";

/** Hub-specific Brain container: horizontal sub-tabs (Hub style) instead of sidebar navigation.
 *
 * Lifts the same state as BrainDashboard (stats + extraction lifecycle) and reuses the
 * same 4 tab components. Uses bridge() from ../Brain/shared for event subscription. */
export function BrainPane({
  isActive,
  onSwitchFunc,
}: {
  isActive?: boolean;
  onSwitchFunc?: (func: HubFunc, seed?: string) => void;
}): React.ReactElement {
  const [view, setView] = useState<ViewType>("overview");
  // domains 共享 atom reset：extraction 完成后失效，各 tab 下次读时重 fetch
  const setBrainDomains = useSetAtom(brainDomainsAtom);
  // useHubResource: stats fetch via bridge transport (brain.getStats is on Chat bridge).
  const {
    data: stats,
    loading,
    error: statsError,
    refresh: refreshStats,
  } = useHubResource<BrainStats>("brain.getStats", {
    isActive,
    transport: "bridge",
  });
  // keep-alive：子 tab lazy mount + display 切换，保留 concepts/insights/lens 内部 state。
  // mounted Set + effect 由 useKeepAlive hook 统一提供。
  const { mounted } = useKeepAlive<ViewType>(view);

  // Lifted extraction state — survives tab switches
  const [extractionStatus, setExtractionStatus] =
    useState<ExtractionStatus>("idle");
  const [extractionProgress, setExtractionProgress] =
    useState<ExtractionProgress>({ done: 0, total: 0 });
  const [extractionResult, setExtractionResult] =
    useState<ExtractionResult | null>(null);

  // Subscribe to extraction progress at pane level (survives tab switches)
  useEffect(() => {
    const br = bridge();
    if (!br) return;

    const unsubProgress = br.on("brain.extractionProgress", (payload: any) => {
      if (!isActive) return; // P3: ignore events when pane is hidden
      setExtractionProgress({ done: payload.done, total: payload.total });
    });
    const unsubComplete = br.on("brain.extractionComplete", (payload: any) => {
      if (!isActive) return; // P3: ignore events when pane is hidden
      setExtractionStatus("complete");
      setExtractionResult(payload);
      refreshStats();
      // 抽取后 domains 可能变化，失效共享缓存让各 tab 下次读时重 fetch
      setBrainDomains(undefined);
    });

    return () => {
      unsubProgress();
      unsubComplete();
    };
  }, [refreshStats, isActive]);

  return (
    <ErrorBoundary>
      <div className="leadero-brain-pane">
        <div className="leadero-brain-tabs-row">
          <TabBar
            activeId={view}
            onChange={(id) => setView(id as ViewType)}
            tabs={NAV_ITEMS.map((item) => ({
              id: item.id,
              label: getString(item.labelKey),
              icon: item.icon as React.ComponentType<
                React.SVGProps<SVGSVGElement>
              >,
            }))}
            className="leadero-brain-tabs"
            ariaLabel={getString("common-overview")}
          />
          {extractionStatus === "running" && (
            /* v1.45 页面批：运行态 = 色点+文字（Badge 盒退役），计数 tabular */
            <span className="hub-status" data-tone="info" aria-busy="true">
              <span className="hub-status-dot" />
              {extractionProgress.total > 0
                ? `${Math.round((extractionProgress.done / extractionProgress.total) * 100)}% · ${extractionProgress.done}/${extractionProgress.total}`
                : getString("common-loading")}
            </span>
          )}
        </div>

        {statsError && <ErrorBanner message={statsError} />}

        <div className="leadero-brain-content">
          {/* loading 覆盖层：首次加载（无数据）时全屏 spinner；后续 keep-alive
              重激活静默刷新时不遮挡已有内容。用 overlay 而非替换式 ternary，
              避免 loading 翻回 true 时卸载 concepts/insights/lens/gaps 的 keep-alive
              slot、丢失用户搜索/分页等内部 state。 */}
          {loading && (
            <LoadingState
              title={getString("common-loading")}
              className={
                mounted.size > 0
                  ? "leadero-brain-loading-overlay"
                  : "leadero-brain-loading"
              }
            />
          )}
          {/* overview 不 keep-alive（依赖 stats/extraction state，每次切回都需最新）。
              loading 时不渲染 overview（需 stats 数据），但 keep-alive slots 始终保留。 */}
          {!loading && view === "overview" && (
            <BrainOverview
              stats={stats}
              extractionStatus={extractionStatus}
              extractionProgress={extractionProgress}
              extractionResult={extractionResult}
              onSetExtractionStatus={setExtractionStatus}
              onSetExtractionProgress={setExtractionProgress}
              onSetExtractionResult={setExtractionResult}
            />
          )}
          {/* concepts/insights/lens：keep-alive（保留搜索/分页/展开等内部 state）。
              用 .hidden className 而非内联 style —— 与 SearchPane/FollowingPane 的
              keep-alive slot 约定一致，便于 CSS 接管（如窄屏适配）。 */}
          {mounted.has("concepts") && (
            <KeepAliveSlot
              active={view === "concepts"}
              className="leadero-brain-slot"
            >
              <BrainConceptsTab onSwitchFunc={onSwitchFunc} />
            </KeepAliveSlot>
          )}
          {mounted.has("insights") && (
            <KeepAliveSlot
              active={view === "insights"}
              className="leadero-brain-slot"
            >
              <BrainInsightsTab />
            </KeepAliveSlot>
          )}
          {mounted.has("lens") && (
            <KeepAliveSlot
              active={view === "lens"}
              className="leadero-brain-slot"
            >
              <BrainLensTab />
            </KeepAliveSlot>
          )}
          {mounted.has("gaps") && (
            <KeepAliveSlot
              active={view === "gaps"}
              className="leadero-brain-slot"
            >
              <BrainGapsTab isActive={view === "gaps"} />
            </KeepAliveSlot>
          )}
          {mounted.has("anatomy") && (
            <KeepAliveSlot
              active={view === "anatomy"}
              className="leadero-brain-slot"
            >
              <BrainAnatomyTab isActive={view === "anatomy"} />
            </KeepAliveSlot>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
