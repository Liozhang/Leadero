import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { formatDate } from "../../../utils/format";
import { toErrorMessage } from "../../../utils/error";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { BrainIcon } from "../../../utils/icons";
import {
  brainRequest,
  DEFAULT_LEVEL,
  type BrainStats,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStatus,
} from "../shared";
import { ExtractionPanel } from "../panels/ExtractionPanel";
import EmptyState from "@/components/ui/EmptyState";
import { Progress } from "@/components/ui/progress";
import { ICON } from "../../../utils/iconSizes";

/** Overview tab: aggregate statistics, recent activity, and extraction entry point. */
export function BrainOverview({
  stats,
  extractionStatus,
  extractionProgress,
  extractionResult,
  onSetExtractionStatus,
  onSetExtractionProgress,
  onSetExtractionResult,
}: {
  stats: BrainStats | null;
  extractionStatus: ExtractionStatus;
  extractionProgress: ExtractionProgress;
  extractionResult: ExtractionResult | null;
  onSetExtractionStatus: (s: ExtractionStatus) => void;
  onSetExtractionProgress: (p: ExtractionProgress) => void;
  onSetExtractionResult: (r: ExtractionResult | null) => void;
}): React.ReactElement {
  const s = stats ?? {
    totalKnowledge: 0,
    totalRelations: 0,
    processedItems: 0,
    totalLibraryItems: 0,
    recentNew: 0,
    relationsNew: 0,
    processedThisWeek: 0,
    byDomain: {},
    byLevel: {},
  };
  const l3plus =
    (s.byLevel?.L3 || 0) + (s.byLevel?.L4 || 0) + (s.byLevel?.L5 || 0);
  const pct =
    s.totalKnowledge > 0 ? Math.round((l3plus / s.totalKnowledge) * 100) : 0;
  const domainCount = Object.keys(s.byDomain || {}).length;
  // 首次使用（无知识）时只保留 header + ExtractionPanel，隐藏全 0 的卡片 / 进度 / 活动。
  const hasKnowledge = s.totalKnowledge > 0;

  return (
    <>
      <div className="leadero-brain-content-header">
        <h2>{getString("brain-overview-title")}</h2>
        <p>{getString("brain-overview-desc")}</p>
      </div>

      {hasKnowledge && (
        <div className="leadero-brain-stats-grid">
          <div className="leadero-stat-card primary">
            <span className="stat-label">{getString("brain-stat-total")}</span>
            <span className="stat-value">
              {s.totalKnowledge}
              {s.recentNew > 0 && (
                <span className="stat-weekly">+{s.recentNew}</span>
              )}
            </span>
            <span className="stat-sub">
              {getString("brain-stat-recent-new", { count: s.recentNew })}
            </span>
          </div>
          <div className="leadero-stat-card">
            <span className="stat-label">
              {getString("brain-stat-relations")}
            </span>
            <span className="stat-value">
              {s.totalRelations}
              {(s.relationsNew ?? 0) > 0 && (
                <span className="stat-weekly">+{s.relationsNew}</span>
              )}
            </span>
            <span className="stat-sub">
              {getString("brain-stat-domains-count", { count: domainCount })}
            </span>
          </div>
          <div className="leadero-stat-card">
            <span className="stat-label">
              {getString("brain-stat-processed")}
            </span>
            <span className="stat-value">
              {s.processedItems}
              {(s.processedThisWeek ?? 0) > 0 && (
                <span className="stat-weekly">+{s.processedThisWeek}</span>
              )}
            </span>
            <span className="stat-sub">
              {getString("brain-stat-total-items", {
                count: s.totalLibraryItems,
              })}
            </span>
          </div>
          <div className="leadero-stat-card">
            <span className="stat-label">
              {getString("brain-stat-abstract")}
            </span>
            <span className="stat-value">{l3plus}</span>
          </div>
        </div>
      )}

      {hasKnowledge && (
        <div className="leadero-brain-progress-section">
          <div className="leadero-brain-progress-label">
            <span>{getString("brain-progress-label")}</span>
            <span>L3+ {pct}%</span>
          </div>
          <Progress
            className="leadero-brain-progress-bar h-[8px] rounded-[var(--radius-sm)] bg-[var(--fill-quinary)] [&_[data-slot=progress-indicator]]:!rounded-[var(--radius-sm)] [&_[data-slot=progress-indicator]]:!bg-[var(--leadero-brand)]"
            value={pct}
            aria-label={getString("brain-progress-label")}
          />
        </div>
      )}

      {hasKnowledge && (
        <div className="leadero-brain-activity-section">
          <h3>{getString("brain-recent-extractions")}</h3>
          <BrainRecentActivity />
        </div>
      )}

      <ExtractionPanel
        stats={s}
        status={extractionStatus}
        progress={extractionProgress}
        result={extractionResult}
        onSetStatus={onSetExtractionStatus}
        onSetProgress={onSetExtractionProgress}
        onSetResult={onSetExtractionResult}
      />
    </>
  );
}

/** Inline list of the most recently extracted concepts. */
function BrainRecentActivity(): React.ReactElement {
  const [concepts, setConcepts] = useState<any[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadRecent = useCallback(async () => {
    setLoadError(null);
    try {
      const result = await brainRequest<{ items: any[]; total: number }>(
        "brain.searchKnowledge",
        {
          query: "",
          filters: {},
          page: 1,
          pageSize: 8,
        },
      );
      if (result?.items) setConcepts(result.items);
    } catch (e: any) {
      // 失败时显示错误而非伪装"暂无提取"，让用户知道是加载失败而非知识库为空
      setLoadError(toErrorMessage(e) || getString("brain-stats-load-failed"));
    }
  }, []);
  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  if (loadError) {
    return <ErrorBanner message={loadError} onRetry={loadRecent} />;
  }
  if (concepts.length === 0) {
    return (
      <EmptyState
        desc={getString("brain-no-extractions")}
        icon={<BrainIcon size={ICON.xl} />}
      />
    );
  }

  return (
    <div className="leadero-brain-activity-list">
      {concepts.map((c) => (
        <div key={c.id} className="leadero-brain-activity-item">
          <div
            className={`leadero-brain-activity-dot level-${c.level || DEFAULT_LEVEL}`}
          />
          <span className="leadero-brain-activity-concept">{c.concept}</span>
          <span className="leadero-brain-activity-domain">
            {c.domain || "—"}
          </span>
          <span className="leadero-brain-activity-time">
            {c.createdAt ? formatDate(c.createdAt) : ""}
          </span>
        </div>
      ))}
    </div>
  );
}
