import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { bridgeRequest } from "../../utils/bridge";
import { Badge } from "../ui/Badge";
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
import { TabBar } from "../ui/Tab";
import ErrorBoundary from "../ui/ErrorBoundary";
import ErrorBanner from "../ui/ErrorBanner";
import { useKeepAlive } from "../../hooks/useKeepAlive";

/** Hub-specific Brain container: horizontal sub-tabs (Hub style) instead of sidebar navigation.
 *
 * Lifts the same state as BrainDashboard (stats + extraction lifecycle) and reuses the
 * same 4 tab components. Uses bridge() from ../Brain/shared for event subscription. */
export function BrainPane({
  isActive,
}: {
  isActive?: boolean;
}): React.ReactElement {
  const [view, setView] = useState<ViewType>("overview");
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [loading, setLoading] = useState(true);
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
  const [statsError, setStatsError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    setStatsError(null);
    try {
      const result = await bridgeRequest<BrainStats>("brain.getStats");
      if (result) setStats(result);
    } catch (e: any) {
      setStatsError(toErrorMessage(e) || getString("brain-stats-load-failed"));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  // Refresh stats when pane becomes active again (keep-alive: data may be stale)
  const prevActiveRef = useRef(false);
  useEffect(() => {
    if (isActive && !prevActiveRef.current) {
      fetchStats();
    }
    prevActiveRef.current = isActive ?? false;
  }, [isActive, fetchStats]);

  // Subscribe to extraction progress at pane level (survives tab switches)
  useEffect(() => {
    const br = bridge();
    if (!br) return;

    const unsubProgress = br.on("brain.extractionProgress", (payload: any) => {
      setExtractionProgress({ done: payload.done, total: payload.total });
    });
    const unsubComplete = br.on("brain.extractionComplete", (payload: any) => {
      setExtractionStatus("complete");
      setExtractionResult(payload);
      fetchStats();
    });

    return () => {
      unsubProgress();
      unsubComplete();
    };
  }, [fetchStats]);

  return (
    <ErrorBoundary>
      <div className="hub-brain-pane">
        <div className="hub-brain-tabs-row">
          <TabBar
            variant="underline"
            activeId={view}
            onChange={(id) => setView(id as ViewType)}
            tabs={NAV_ITEMS.map((item) => ({
              id: item.id,
              label: getString(item.labelKey),
              icon: item.icon as React.ComponentType<
                React.SVGProps<SVGSVGElement>
              >,
            }))}
            className="hub-brain-tabs"
          />
          {extractionStatus === "running" && (
            <Badge tone="info" spinner pulse>
              {extractionProgress.total > 0
                ? `${extractionProgress.done}/${extractionProgress.total}`
                : getString("common-loading")}
            </Badge>
          )}
        </div>

        {statsError && (
          <ErrorBanner
            message={statsError}
            onDismiss={() => setStatsError(null)}
          />
        )}

        <div className="hub-brain-content">
          {loading ? (
            <div className="hub-brain-loading">
              <div className="leadero-spinner" />
              <span>{getString("common-loading")}</span>
            </div>
          ) : (
            <>
              {/* overview 不 keep-alive（依赖 stats/extraction state，每次切回都需最新） */}
              {view === "overview" && (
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
                <div
                  className={`hub-brain-slot${view === "concepts" ? "" : " hidden"}`}
                >
                  <BrainConceptsTab />
                </div>
              )}
              {mounted.has("insights") && (
                <div
                  className={`hub-brain-slot${view === "insights" ? "" : " hidden"}`}
                >
                  <BrainInsightsTab />
                </div>
              )}
              {mounted.has("lens") && (
                <div
                  className={`hub-brain-slot${view === "lens" ? "" : " hidden"}`}
                >
                  <BrainLensTab />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
