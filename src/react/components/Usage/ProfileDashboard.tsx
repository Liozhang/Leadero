import React, { useState, useEffect, useCallback, useRef } from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { formatDateTime } from "../../utils/format";
import { toErrorMessage } from "../../utils/error";
import { DIMENSION_LABELS } from "../../../types/memory";
import type {
  DimensionData,
  UserModelResult,
  ProfileExtractResult,
} from "../../../types/memory";
import Button from "@/components/ui/button";
import EmptyState from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { UserIcon } from "../../utils/icons";
import { usageRequest } from "./usageRequest";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";

/* ── Constants ── */

const RADAR_CX = 150;
const RADAR_CY = 150;
const RADAR_MAX_R = 110;

/* ── Default empty dimensions for radar grid skeleton ── */

const EMPTY_DIMS: Record<string, DimensionData> = Object.fromEntries(
  Object.keys(DIMENSION_LABELS).map((k) => [
    k,
    { score: 0, summary: "", observations: [] },
  ]),
);

/* ── Main Component ── */

type ProfilePhase = "loading" | "idle" | "extracting" | "error";

export function ProfileDashboard({
  isActive,
}: {
  isActive: boolean;
}): React.ReactElement {
  const [phase, setPhase] = useState<ProfilePhase>("loading");
  const [model, setModel] = useState<UserModelResult | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [phaseLabel, setPhaseLabel] = useState("");
  const confirm = useConfirm();
  const toast = useToast();
  const extractingRef = useRef(false);
  const prevActiveRef = useRef(isActive);

  const fetchModel = useCallback(() => {
    setPhase("loading");
    setErrorMsg("");
    usageRequest<UserModelResult>("profile.getModel")
      .then((m) => {
        if (m) {
          setModel(m);
          setPhase("idle");
        } else {
          setPhase("idle");
        }
      })
      .catch((e: unknown) => {
        setErrorMsg(friendlyErrorMessage(toErrorMessage(e)));
        setPhase("error");
      });
  }, []);

  useEffect(() => {
    fetchModel();
  }, [fetchModel]);

  useEffect(() => {
    if (isActive && !prevActiveRef.current) {
      fetchModel();
    }
    prevActiveRef.current = isActive;
  }, [isActive, fetchModel]);

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data?.type === "leadero-profile-progress" && e.data.phase) {
        const phaseMap: Record<string, string> = {
          scanning: "profile-phase-scanning",
          analyzing: "profile-phase-analyzing",
          generating: "profile-phase-generating",
        };
        const key = phaseMap[e.data.phase];
        if (key) setPhaseLabel(getString(key));
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  const handleExtract = useCallback(async () => {
    if (extractingRef.current) return;
    extractingRef.current = true;
    setPhase("extracting");
    setErrorMsg("");
    setPhaseLabel(getString("profile-phase-scanning"));
    try {
      const result = await usageRequest<ProfileExtractResult>(
        "profile.extract",
        undefined,
        60000,
      );
      if (result && !("aborted" in result)) {
        setModel(result);
        toast.success(getString("profile-extracted"));
      }
      setPhase("idle");
    } catch (e: unknown) {
      setErrorMsg(friendlyErrorMessage(toErrorMessage(e)));
      setPhase("error");
    } finally {
      extractingRef.current = false;
    }
  }, []);

  const handleCancel = useCallback(async () => {
    await usageRequest("profile.abort").catch(() => {});
    setPhase("idle");
  }, []);

  const handleClear = useCallback(async () => {
    const ok = await confirm({
      title: getString("profile-title"),
      message: getString("profile-clear-confirm"),
      danger: true,
      confirmLabel: getString("profile-btn-clear"),
    });
    if (!ok) return;
    try {
      await usageRequest("profile.clear");
      setModel(null);
      toast.success(getString("profile-cleared"));
    } catch (e: unknown) {
      setErrorMsg(
        getString("profile-clear-failed", {
          args: { error: toErrorMessage(e) },
        }),
      );
      setPhase("error");
    }
  }, [confirm, toast]);

  if (phase === "loading") {
    return <LoadingState />;
  }

  const dimensions = model?.dimensions || EMPTY_DIMS;
  const hasData = model != null;
  const isExtracting = phase === "extracting";

  return (
    <div className="profile-loaded">
      {/* Header */}
      <div className="profile-loaded-header">
        /* v1.52：页级门面 h2 退役（§22.2）——profile tab 身份由顶部分段器承担 */
        <div className="profile-loaded-actions">
          {isExtracting ? (
            <>
              <span className="profile-phase-label-inline">{phaseLabel}</span>
              <Button size="default" variant="outline" onClick={handleCancel}>
                {getString("btn-cancel")}
              </Button>
            </>
          ) : (
            <>
              <Button size="default" variant="default" onClick={handleExtract}>
                {getString(hasData ? "btn-refresh" : "profile-btn-extract")}
              </Button>
              {hasData && (
                <Button size="default" variant="outline" onClick={handleClear}>
                  {getString("profile-btn-clear")}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Error banner — 用 ErrorBanner（自带 onRetry 按钮，替代手写 error-card） */}
      {phase === "error" && errorMsg && (
        <ErrorBanner
          message={getString("profile-extraction-failed", {
            args: { error: errorMsg },
          })}
          onRetry={handleExtract}
        />
      )}

      {/* Row 1: summary | radar | facts */}
      <div className="profile-loaded-content">
        <div className="profile-side-left">
          {hasData && model.overall_summary && (
            <ProfileSection title={getString("profile-section-summary")}>
              <div className="profile-overall-text">
                {model.overall_summary}
              </div>
            </ProfileSection>
          )}
          <div className="profile-status-block">
            {hasData
              ? getString("profile-status-bar", {
                  args: {
                    sessions: String(model.sessionCount),
                    chunks: String(model.chunkCount),
                    date: model.extractedAt
                      ? formatDateTime(model.extractedAt)
                      : "",
                  },
                })
              : getString("profile-empty")}
          </div>
        </div>
        <div className="profile-radar-column">
          <RadarChart dimensions={dimensions} hasData={hasData} />
        </div>
        <div className="profile-side-right">
          {hasData && model.facts.length > 0 && (
            <ProfileSection title={getString("profile-section-facts")}>
              <div className="profile-facts-list">
                {model.facts.map((fact, i) => (
                  <div key={i} className="profile-fact-item">
                    <span className="profile-fact-key">{fact.key}: </span>
                    {fact.value}
                  </div>
                ))}
              </div>
            </ProfileSection>
          )}
        </div>
      </div>

      {/* Row 2: dimensions detail (full width, 2-col grid) */}
      <div className="profile-details-fullwidth">
        <ProfileSection title={getString("profile-section-dimensions")}>
          {hasData ? (
            <div className="profile-dimensions-grid">
              {Object.entries(dimensions).map(([dimId, dimData]) => (
                <DimensionItem key={dimId} dimId={dimId} data={dimData} />
              ))}
            </div>
          ) : (
            <EmptyState
              className="usage-empty-compact"
              icon={<UserIcon size={ICON.xl} />}
              desc={getString("profile-empty-hint")}
            />
          )}
        </ProfileSection>
      </div>

      {/* Row 3: quantified features (code-computed, full width) */}
      {hasData && <FeaturesPanel model={model} />}
    </div>
  );
}

/* ── Quantified Features Panel ── */

const FEATURE_GROUP_ORDER = [
  "readingBehavior",
  "conversationPatterns",
  "libraryOrganization",
  "toolUsage",
  "researchFocus",
  "languagePreference",
] as const;

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

const FeaturesPanel = React.memo(function FeaturesPanel({
  model,
}: {
  model: UserModelResult;
}) {
  const groups = FEATURE_GROUP_ORDER.map((key) => ({
    key,
    data: (model.features as Record<string, unknown> | undefined)?.[key],
  })).filter(
    (g): g is { key: (typeof FEATURE_GROUP_ORDER)[number]; data: unknown } =>
      g.data != null,
  );
  if (groups.length === 0) return null;

  return (
    <div className="profile-details-fullwidth">
      <ProfileSection title={getString("profile-section-features")}>
        <div className="profile-features-grid">
          {groups.map(({ key, data }) => (
            <div key={key} className="profile-feature">
              <div className="profile-feature-name">
                {getString(`profile-feature-${key}`)}
              </div>
              <div className="profile-feature-value">
                {renderFeatureValue(key, data)}
              </div>
            </div>
          ))}
        </div>
        <div className="profile-features-note">
          {getString("profile-features-note")}
        </div>
      </ProfileSection>
    </div>
  );
});

function renderFeatureValue(
  key: (typeof FEATURE_GROUP_ORDER)[number],
  data: unknown,
): string {
  switch (key) {
    case "readingBehavior": {
      const f = data as import("../../../types/memory").ReadingBehaviorFeatures;
      if (f.sampleSize === 0 && f.totalReadingMinutes === 0)
        return getString("profile-features-no-data");
      return getString("profile-features-reading", {
        args: {
          tracked: String(f.sampleSize),
          completed: String(Math.round(f.completionRate * 100)),
          hours: String(Math.round(f.totalReadingMinutes / 60)),
          streak: String(f.currentStreak),
        },
      });
    }
    case "conversationPatterns": {
      const f =
        data as import("../../../types/memory").ConversationPatternFeatures;
      if (f.sampleSize === 0) return getString("profile-features-no-data");
      return getString("profile-features-conversation", {
        args: {
          sessions: String(f.sampleSize),
          perWeek: String(f.sessionsPerWeek),
          avgMsgs: String(f.avgMessagesPerSession),
        },
      });
    }
    case "libraryOrganization": {
      const f =
        data as import("../../../types/memory").LibraryOrganizationFeatures;
      if (f.sampleSize === 0) return getString("profile-features-no-data");
      return getString("profile-features-library", {
        args: {
          items: String(f.sampleSize),
          collections: String(f.collectionCount),
          depth: String(f.maxCollectionDepth),
          tags: String(f.distinctTags),
        },
      });
    }
    case "toolUsage": {
      const f = data as import("../../../types/memory").ToolUsageFeatures;
      if (f.totalToolCalls === 0 && f.aiCallCount === 0)
        return getString("profile-features-no-data");
      const topTool = f.topTools[0]?.name ?? "—";
      return getString("profile-features-tools", {
        args: {
          calls: String(f.totalToolCalls),
          topTool,
          aiCalls: String(f.aiCallCount),
        },
      });
    }
    case "researchFocus": {
      const f = data as import("../../../types/memory").ResearchFocusFeatures;
      if (f.sampleSize === 0) return getString("profile-features-no-data");
      const topCollection = f.topCollections[0]
        ? `${f.topCollections[0].name} (${f.topCollections[0].items})`
        : "—";
      const topTag = f.topTags[0]
        ? `${f.topTags[0].name} (${f.topTags[0].count})`
        : "—";
      return getString("profile-features-focus", {
        args: { topCollection, topTag },
      });
    }
    case "languagePreference": {
      const f =
        data as import("../../../types/memory").LanguagePreferenceFeatures;
      if (f.sampleSize === 0) return getString("profile-features-no-data");
      const scriptLabel = f.primaryScript
        ? getString(`profile-feature-script-${f.primaryScript}`)
        : getString("profile-feature-script-mixed");
      const share = f.primaryScript
        ? formatPercent(f.scriptShares[f.primaryScript])
        : "";
      return getString("profile-features-language", {
        args: { messages: String(f.sampleSize), script: scriptLabel, share },
      });
    }
  }
}

/* ── Radar Chart (React SVG) ── */

const RadarChart = React.memo(function RadarChart({
  dimensions,
  hasData,
}: {
  dimensions: Record<string, DimensionData>;
  hasData: boolean;
}) {
  const dims = Object.keys(dimensions);
  const n = dims.length;
  const step = (2 * Math.PI) / n;

  const gridPoints = (level: number) => {
    const pts: string[] = [];
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      pts.push(
        `${RADAR_CX + RADAR_MAX_R * level * Math.cos(a)},${RADAR_CY + RADAR_MAX_R * level * Math.sin(a)}`,
      );
    }
    return pts.join(" ");
  };

  const dataPoints = dims.map((dimId, i) => {
    const a = i * step - Math.PI / 2;
    const score = Math.max(0, Math.min(5, dimensions[dimId].score ?? 0));
    const r = (score / 5) * RADAR_MAX_R;
    return { cx: RADAR_CX + r * Math.cos(a), cy: RADAR_CY + r * Math.sin(a) };
  });
  const dataPointsStr = dataPoints.map((d) => `${d.cx},${d.cy}`).join(" ");

  const axisEnds = dims.map((_, i) => {
    const a = i * step - Math.PI / 2;
    return {
      x2: RADAR_CX + RADAR_MAX_R * Math.cos(a),
      y2: RADAR_CY + RADAR_MAX_R * Math.sin(a),
    };
  });

  const labels = dims.map((dimId, i) => {
    const a = i * step - Math.PI / 2;
    const labelR = RADAR_MAX_R + 22;
    return {
      x: RADAR_CX + labelR * Math.cos(a),
      y: RADAR_CY + labelR * Math.sin(a),
      text: getString(DIMENSION_LABELS[dimId] || dimId),
    };
  });

  const radarAriaLabel = hasData
    ? dims
        .map(
          (dimId) =>
            `${getString(DIMENSION_LABELS[dimId] || dimId)}: ${Math.max(0, Math.min(5, dimensions[dimId].score ?? 0))}/5`,
        )
        .join(", ")
    : getString("profile-section-dimensions");

  return (
    <svg
      width="100%"
      viewBox="0 0 340 340"
      className="profile-radar-svg"
      style={{ overflow: "visible" }}
      role="img"
      aria-label={radarAriaLabel}
    >
      {/* Grid layers */}
      {[0.33, 0.66, 1.0].map((level, i) => (
        <polygon
          key={`g${i}`}
          points={gridPoints(level)}
          fill="none"
          style={{ stroke: "var(--profile-radar-grid)" }}
        />
      ))}
      {/* Axis lines */}
      {axisEnds.map((ax, i) => (
        <line
          key={`a${i}`}
          x1={RADAR_CX}
          y1={RADAR_CY}
          x2={ax.x2}
          y2={ax.y2}
          style={{ stroke: "var(--profile-radar-grid)" }}
        />
      ))}
      {/* Data polygon */}
      {hasData && (
        <polygon
          points={dataPointsStr}
          strokeWidth="2"
          style={{
            fill: "var(--profile-radar-data-fill)",
            stroke: "var(--profile-radar-data-stroke)",
          }}
        />
      )}
      {/* Data dots */}
      {hasData &&
        dataPoints.map((d, i) => (
          <circle
            key={`d${i}`}
            cx={d.cx}
            cy={d.cy}
            r="3"
            style={{ fill: "var(--profile-radar-data-stroke)" }}
          />
        ))}
      {/* Labels */}
      {labels.map((lp, i) => (
        <text
          key={`l${i}`}
          x={lp.x}
          y={lp.y}
          textAnchor="middle"
          dominantBaseline="middle"
          /* presentation attribute 不支持 var()（IACVT：fill 回落黑、
             stroke 回落 none），全部 paint 值走 style 解析令牌 */
          style={{
            fontSize: "var(--text-2xs)",
            fill: "var(--profile-radar-label)",
          }}
        >
          {lp.text}
        </text>
      ))}
    </svg>
  );
});

/* ── Section Wrapper ── */

function ProfileSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="profile-section">
      <div className="profile-section-title">{title}</div>
      {children}
    </div>
  );
}

/* ── Dimension Item ── */

const DimensionItem = React.memo(function DimensionItem({
  dimId,
  data,
}: {
  dimId: string;
  data: DimensionData;
}) {
  const score = Math.max(0, Math.min(5, data.score ?? 0));
  return (
    <div className="profile-dimension">
      <div className="profile-dim-header">
        <span className="profile-dim-name">
          {getString(DIMENSION_LABELS[dimId] || dimId)}
        </span>
        <span className="profile-dim-score-wrap">
          <span className="profile-dim-score">{score}/5</span>
          <span className="profile-score-bar">
            <span
              className="profile-score-fill"
              style={{ width: `${score * 20}%` }}
            />
          </span>
        </span>
      </div>
      {data.summary && (
        <div className="profile-dim-summary">{data.summary}</div>
      )}
    </div>
  );
});
