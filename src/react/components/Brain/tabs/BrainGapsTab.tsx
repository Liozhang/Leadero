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

import React from "react";
import { getString } from "../../../utils/locale";
import ErrorBanner from "@/components/ui/ErrorBanner";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import { LightbulbIcon } from "../../../utils/icons";
import { SourcePills } from "../SourcePills";
import { useHubResource } from "../../../hooks/useHubResource";
import { ICON } from "../../../utils/iconSizes";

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
  // useHubResource 统一 fetch/loading/error + 激活刷新（顺带修掉 mount 双请求
  // 隐性 bug）。timeoutMs 对齐 brainTimeoutFor 的 MEDIUM 档（30s）。
  const { data: result, loading, error, refresh } = useHubResource<GapsResult>(
    "brain.findGaps",
    { transport: "bridge", isActive, timeoutMs: 30000 },
  );

  const disabled = result?.disabled;
  const gaps = result?.gaps ?? [];

  return (
    <div className="leadero-brain-gaps flex flex-col flex-1 min-h-0">
      <div className="leadero-brain-section">
        <div className="hub-overline">Research Gaps</div>
      </div>
      <div className="leadero-brain-gaps-toolbar">
        {!loading && !disabled && gaps.length > 0 && (
          /* v1.63 批1-B3：裸数字计数形似渲染残留——改为「N 个研究空白」
             带名词计数（原型 overline count 制式：tabular 数字挂语义标签）。 */
          <span className="hub-section-count">
            {getString("brain-gaps-count", { n: gaps.length })}
          </span>
        )}
        <span className="leadero-brain-flex-1" />
        <Button variant="ghost" size="sm" onClick={refresh} loading={loading}>
          {getString("btn-refresh")}
        </Button>
      </div>

      {disabled && (
        <EmptyState
          icon={<LightbulbIcon size={ICON.xl} />}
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
            icon={<LightbulbIcon size={ICON.xl} />}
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
                  <span className="hub-status" data-tone={tone === "danger" ? "danger" : tone === "info" ? "info" : tone === "warning" ? "warn" : "inactive"}>
                    <span className="hub-status-dot" />
                    {getString(labelKey)}
                  </span>
                </div>
                <p className="leadero-brain-gap-desc-text">{gap.description}</p>
                <p className="leadero-brain-gap-action">{gap.suggestedAction}</p>
                {gap.relevantItemIds && gap.relevantItemIds.length > 0 && (
                  <div className="leadero-brain-gap-sources">
                    <span className="leadero-brain-gap-sources-label">
                      {getString("brain-gap-sources")}
                    </span>
                    <SourcePills ids={gap.relevantItemIds} titleKey="brain-gap-open-source" max={8} />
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
