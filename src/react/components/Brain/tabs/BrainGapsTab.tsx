/**
 * BrainGapsTab — 研究空白分析（A4）。
 *
 * 展示 brainFindGaps 启发式检测出的知识库覆盖盲区：未处理论文、稀疏关系、
 * 缺失领域概念、低置信度条目。每个 gap 附建议行动。
 *
 * 此前 brainFindGaps 仅作为 Chat tool（brain-find-gaps）可达；本 tab 通过
 * brain.findGaps RPC 把它暴露到 Hub，让用户无需进 Chat 即可看到分析结果。
 *
 * @module react/components/Brain/tabs/BrainGapsTab
 */

import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { brainRequest } from "../shared";
import { toErrorMessage } from "../../../utils/error";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import { Badge } from "@/components/ui/Badge";
import Button from "@/components/ui/button";
import { LightbulbIcon } from "../../../utils/icons";

interface Gap {
  type: string;
  description: string;
  suggestedAction: string;
  /** Zotero item IDs evidencing this gap（来源论文，点击可在 Zotero 中定位）。 */
  relevantItemIds?: number[];
}

interface GapsResult {
  success: boolean;
  gaps: Gap[];
  stats?: {
    totalKnowledge: number;
    totalRelations: number;
    processedItems: number;
    totalLibraryItems: number;
  };
  error?: string;
  disabled?: boolean;
}

/** gap type → 语气 + 图标（语义化呈现）。 */
const GAP_TONE: Record<string, "warning" | "info" | "danger" | "neutral"> = {
  unprocessed_paper: "warning",
  weak_relation: "info",
  missing_concept: "warning",
  low_confidence: "neutral",
};

const GAP_LABEL_KEY: Record<string, string> = {
  unprocessed_paper: "brain-gap-type-unprocessed",
  weak_relation: "brain-gap-type-sparse",
  missing_concept: "brain-gap-type-missing",
  low_confidence: "brain-gap-type-confidence",
};

export const BrainGapsTab: React.FC<{ isActive?: boolean }> = ({
  isActive = true,
}) => {
  const [result, setResult] = useState<GapsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await brainRequest<GapsResult>("brain.findGaps", undefined);
      setResult(res);
    } catch (e: any) {
      setError(toErrorMessage(e, getString("brain-gaps-load-failed")));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (isActive) refresh();
  }, [isActive, refresh]);

  const disabled = result?.disabled;
  const gaps = result?.gaps ?? [];

  return (
    <div className="leadero-brain-gaps">
      <div className="leadero-brain-gaps-header">
        <span className="leadero-brain-gaps-title">
          {getString("brain-gaps-title")}
        </span>
        {!loading && !disabled && gaps.length > 0 && (
          <Badge tone="warning" size="sm">
            {gaps.length}
          </Badge>
        )}
        <Button variant="ghost" size="sm" onClick={refresh} loading={loading}>
          {getString("btn-refresh")}
        </Button>
      </div>
      <p className="leadero-brain-gaps-desc">{getString("brain-gaps-desc")}</p>

      {disabled && (
        <EmptyState
          icon={<LightbulbIcon size={24} />}
          title={getString("brain-gaps-disabled-title")}
          desc={getString("brain-gaps-disabled-desc")}
        />
      )}

      {error && <ErrorBanner message={error} onRetry={refresh} />}

      {!disabled &&
        !loading &&
        !error &&
        gaps.length === 0 &&
        result?.success && (
          <EmptyState
            icon={<LightbulbIcon size={24} />}
            title={getString("brain-gaps-empty-title")}
            desc={getString("brain-gaps-empty-desc")}
          />
        )}

      {!disabled && !loading && !error && gaps.length > 0 && (
        <ul className="leadero-brain-gaps-list">
          {gaps.map((gap, i) => {
            const tone = GAP_TONE[gap.type] ?? "neutral";
            const labelKey = GAP_LABEL_KEY[gap.type] ?? "brain-gap-type-other";
            return (
              <li className="leadero-brain-gap-item" key={`${gap.type}-${i}`}>
                <div className="leadero-brain-gap-head">
                  <Badge tone={tone} size="sm">
                    {getString(labelKey)}
                  </Badge>
                </div>
                <p className="leadero-brain-gap-desc-text">{gap.description}</p>
                <p className="leadero-brain-gap-action">{gap.suggestedAction}</p>
                {gap.relevantItemIds && gap.relevantItemIds.length > 0 && (
                  <div className="leadero-brain-gap-sources">
                    <span className="leadero-brain-gap-sources-label">
                      {getString("brain-gap-sources")}
                    </span>
                    {gap.relevantItemIds.slice(0, 8).map((pid) => (
                      <button
                        key={pid}
                        type="button"
                        className="leadero-brain-gap-source"
                        title={getString("brain-gap-open-source")}
                        onClick={() => {
                          const z = (window as any).Zotero;
                          z?.getActiveZoteroPane?.()?.selectItem?.(pid);
                        }}
                      >
                        #{pid}
                      </button>
                    ))}
                    {gap.relevantItemIds.length > 8 && (
                      <span className="leadero-brain-gap-source-more">
                        +{gap.relevantItemIds.length - 8}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* 统计上下文：让用户理解 gap 的基数 */}
      {result?.stats && (
        <div className="leadero-brain-gaps-stats">
          <span>
            {getString("brain-gaps-stat-knowledge", {
              args: { n: result.stats.totalKnowledge },
            })}
          </span>
          <span>
            {getString("brain-gaps-stat-relations", {
              args: { n: result.stats.totalRelations },
            })}
          </span>
          <span>
            {getString("brain-gaps-stat-processed", {
              args: {
                processed: result.stats.processedItems,
                total: result.stats.totalLibraryItems,
              },
            })}
          </span>
        </div>
      )}
    </div>
  );
};
