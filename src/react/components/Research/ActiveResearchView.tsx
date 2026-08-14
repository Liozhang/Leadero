/**
 * ActiveResearchView — Shows real-time progress for an active research session.
 * Inline simplified progress display (does not import ResearchProgressView which uses sendToBackend).
 */

import React, { useEffect, useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import type { ResearchSessionSummary } from "../../atoms/researchWindow";
import { researchRequest } from "./researchRequest";
import { FlowCard, StageWall, ConfigCard, DetailPanel } from "./active";
import Button from "@/components/ui/button";
import { ChevronDownIconSvg, ChevronRightIconSvg } from "../../utils/icons";

interface PhaseEventData {
  phase: {
    name: string;
    index?: number;
    total?: number;
    subIndex?: number;
    subTotal?: number;
  };
  detail: string;
}

interface ActiveResearchViewProps {
  session: ResearchSessionSummary;
  isPaused: boolean;
  /** Hub keep-alive: false when pane is not visible (stops elapsed timer to save CPU). */
  isActive?: boolean;
  progress: {
    version: number;
    phaseEvents: PhaseEventData[];
    latestDetail: string;
    stage: string;
    dimensions: string[];
    sections: string[];
    toolCallCount: number;
    /** Per-subtask durations (ms), parallel to dimensions/sections */
    dimensionsDurations?: (number | undefined)[];
    sectionsDurations?: (number | undefined)[];
    /** Per-phase durations (ms), keyed by phase display name (e.g. 'deep-dive') */
    phaseDurations?: Record<string, number>;
    semanticProgress?: {
      evidenceCount: number;
      dimensionsDiscovered: number;
      dimensionsInvestigated: number;
      learningsCount: number;
      warningsCount: number;
      sectionsCompleted: number;
      sectionsTotal: number;
    };
    directionHint?:
      | "on_track"
      | "exploring"
      | "narrowing"
      | "stuck"
      | "pivoting";
    directionDescription?: string;
  };
  warnings?: string[];
  onCancel: () => void | Promise<void>;
  onResume: () => void | Promise<void>;
}

export function ActiveResearchView({
  session,
  isPaused,
  isActive = true,
  progress,
  warnings,
  onCancel,
  onResume,
}: ActiveResearchViewProps): React.ReactElement {
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  // cancel/resume 进行中禁用按钮，防重复点击触发后端竞态
  const [actionLoading, setActionLoading] = useState(false);
  // 右栏（DetailPanel + ConfigCard）默认折叠：让用户聚焦主区流程。
  // 元信息概念门槛较高，默认收起；点击 toggle 展开。
  const [asideCollapsed, setAsideCollapsed] = useState(true);
  // Handlers await the (async) parent action and always reset actionLoading in
  // finally — previously it stayed true forever, permanently disabling the
  // cancel/resume button. Failures are surfaced by the parent via the Hub
  // notification Banner (see useResearchHub.notify), so no local toast here.
  const handleCancel = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    try {
      await onCancel();
    } finally {
      setActionLoading(false);
    }
  };
  const handleResume = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    try {
      await onResume();
    } finally {
      setActionLoading(false);
    }
  };

  // 执行已用时间(每秒更新)— session.createdAt 来自 ResearchSessionSummary。
  // Hub keep-alive 下切走 pane 时 isActive=false，暂停 timer 避免 CPU 空转。
  // createdAt 可能缺失（bridge 数据），防 NaN：fallback 到当前时间（elapsed=0）。
  const createdAt = session.createdAt ?? Date.now();
  const [elapsedMs, setElapsedMs] = useState(() => Date.now() - createdAt);
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - createdAt), 1000);
    return () => clearInterval(timer);
  }, [createdAt, isActive]);

  const phaseState = useMemo(() => {
    const phaseEvents = progress.phaseEvents;
    const latestPhase =
      phaseEvents.length > 0
        ? phaseEvents[phaseEvents.length - 1]!.phase
        : null;
    // A phase is completed only if a later phase has started (index > its index).
    // The latest phase is active, not completed — even though it exists in phaseEvents.
    const completedNames = new Set<string>();
    if (latestPhase && latestPhase.index != null) {
      for (const e of phaseEvents) {
        if (e.phase.index != null && e.phase.index < latestPhase.index) {
          completedNames.add(e.phase.name);
        }
      }
    }
    return { latestPhase, completedNames };
  }, [progress.phaseEvents]);

  // subIndex is forwarded to StageWall → StageCard → SubtaskList (active subtask marker).
  // activePhaseName was previously used for the inline deep-dive/writing SubtaskList blocks;
  // StageWall derives it from phaseState.latestPhase?.name internally now.
  const subIndex = phaseState.latestPhase?.subIndex;

  return (
    <div className="research-dash-active">
      <div className="research-dash-active-main">
        {/* 现有：question / subtitle / elapsed */}
        <div className="research-dash-active-question">
          {session.topicName || session.question}
        </div>
        {session.topicName && session.question !== session.topicName && (
          <div className="research-dash-active-subtitle">
            {session.question}
          </div>
        )}
        <div className="research-dash-elapsed" role="timer">
          <span aria-hidden="true">{"⏱"}</span> {formatElapsed(elapsedMs)}
        </div>

        <FlowCard
          completedNames={phaseState.completedNames}
          activeName={phaseState.latestPhase?.name}
        />

        <StageWall
          completedNames={phaseState.completedNames}
          activeName={phaseState.latestPhase?.name}
          phaseDurations={progress.phaseDurations}
          semantic={progress.semanticProgress}
          dimensions={progress.dimensions}
          sections={progress.sections}
          dimensionsDurations={progress.dimensionsDurations}
          sectionsDurations={progress.sectionsDurations}
          subIndex={subIndex}
        />

        {/* Pause banner — shown when pipeline is waiting for user confirmation.
          Explains *why* the pipeline stopped so users don't read it as "stuck". */}
        {isPaused && (
          <div className="research-dash-paused-banner" role="status">
            <span
              className="research-dash-paused-banner-icon"
              aria-hidden="true"
            >
              {"\u23F8"}
            </span>
            <span className="research-dash-paused-banner-text">
              {getString("research-paused-can-resume")}
            </span>
          </div>
        )}

        {/* Detail text */}
        {progress.latestDetail && (
          <div className="py-[var(--space-1-5)] text-[length:var(--text-base)] text-[color:var(--fill-secondary)]">
            <span className="leading-[var(--leading-tight)]">
              {progress.latestDetail}
            </span>
          </div>
        )}

        {/* Semantic progress (P2-11) — direction hint + key metrics */}
        {progress.directionHint && (
          <SemanticProgressBar
            hint={progress.directionHint}
            description={progress.directionDescription}
            semantic={progress.semanticProgress}
          />
        )}

        {/* Warnings panel */}
        {warnings && warnings.length > 0 && (
          <div className="research-dash-warnings">
            <Button
              variant="ghost"
              size="sm"
              className="research-dash-warnings-toggle"
              onClick={() => setWarningsExpanded((e) => !e)}
              aria-expanded={warningsExpanded}
            >
              <span className="research-dash-warnings-icon" aria-hidden="true">
                {"\u26A0"}
              </span>
              {getString("research-warnings-title", { count: warnings.length })}
              <span className="research-dash-warnings-chevron">
                {warningsExpanded ? "\u25B2" : "\u25BC"}
              </span>
            </Button>
            {warningsExpanded && (
              <ul className="research-dash-warnings-list">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Dimension / Section subtask lists are now rendered inside StageWall's
          StageCard for deep-dive and writing phases respectively (Task 6). */}

        {/* Actions */}
        <div className="research-dash-active-actions">
          <div className="research-dash-active-actions-left">
            {session.researchCollectionId && (
              <Button
                variant="ghost"
                size="sm"
                className="research-dash-collection-link research-dash-collection-link-inline"
                onClick={() =>
                  researchRequest("research.openCollection", {
                    collectionId: session.researchCollectionId,
                  })
                }
              >
                {getString("research-open-collection")}
              </Button>
            )}
          </div>
          <div className="research-dash-active-actions-right">
            {isPaused ? (
              <Button
                variant="default"
                size="default"
                disabled={actionLoading}
                loading={actionLoading}
                loadingText={getString("common-loading")}
                onClick={handleResume}
              >
                {getString("research-resume")}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="default"
                disabled={actionLoading}
                loading={actionLoading}
                loadingText={getString("common-loading")}
                onClick={handleCancel}
              >
                {getString("research-cancel")}
              </Button>
            )}
          </div>
        </div>

        {/* Hint about window close behavior */}
        <div className="research-dash-close-hint">
          {getString("research-close-hint")}
        </div>
      </div>

      {/* Right aside: session metadata + pipeline config.
          DetailPanel shows created/elapsed/current-phase; ConfigCard shows
          model/scope/field/collection/keywords. Both gracefully omit fields
          they have no data for (ConfigCard returns null entirely when empty). */}
      <aside
        className={`research-dash-active-aside${
          asideCollapsed ? " is-collapsed" : ""
        }`}
        style={
          asideCollapsed
            ? { flex: "0 0 auto", width: "auto" }
            : undefined
        }
      >
        <Button
          variant="ghost"
          size="icon"
          className="research-dash-aside-toggle"
          onClick={() => setAsideCollapsed((c) => !c)}
          aria-expanded={!asideCollapsed}
          ariaLabel={getString("research-detail-toggle")}
          tooltip={getString("research-detail-toggle")}
        >
          {asideCollapsed ? (
            <ChevronRightIconSvg size={16} />
          ) : (
            <ChevronDownIconSvg size={16} />
          )}
        </Button>
        {!asideCollapsed && (
          <>
            <DetailPanel
              session={session}
              elapsedLabel={formatElapsed(elapsedMs)}
            />
            <ConfigCard session={session} />
          </>
        )}
      </aside>
    </div>
  );
}

// ── SemanticProgressBar (P2-11) ──
//
// Displays a one-line directional hint plus key research metrics
// (evidence count, dimensions investigated, learnings). Styled inline
// with existing research-* tokens; uses direction-specific accent colors
// to signal research health at a glance.
//
// Direction hint → locale key map. getString() must not be called at
// module top level (locale cache is async-loaded); resolved inside the
// component body instead.

const DIRECTION_LABEL_KEYS: Record<string, string> = {
  on_track: "research-direction-on_track",
  exploring: "research-direction-exploring",
  narrowing: "research-direction-narrowing",
  stuck: "research-direction-stuck",
  pivoting: "research-direction-pivoting",
};

function SemanticProgressBar({
  hint,
  description,
  semantic,
}: {
  hint: "on_track" | "exploring" | "narrowing" | "stuck" | "pivoting";
  description?: string;
  semantic?: {
    evidenceCount: number;
    dimensionsDiscovered: number;
    dimensionsInvestigated: number;
    learningsCount: number;
    warningsCount: number;
    sectionsCompleted: number;
    sectionsTotal: number;
  };
}): React.ReactElement | null {
  // Don't render until we have at least a direction; empty metrics are fine to show.
  if (!hint) return null;

  const labelKey = DIRECTION_LABEL_KEYS[hint];
  const label = labelKey ? getString(labelKey) : hint;
  const hasMetrics =
    semantic &&
    (semantic.evidenceCount > 0 || semantic.dimensionsInvestigated > 0);

  return (
    <div className={`research-semantic research-semantic-${hint}`}>
      <div className="research-semantic-header">
        <span className="research-semantic-badge" aria-label={label}>
          {label}
        </span>
        {description && (
          <span className="research-semantic-desc">{description}</span>
        )}
      </div>
      {hasMetrics && (
        <div className="research-semantic-metrics">
          <MetricChip
            label={getString("common-evidence")}
            value={semantic!.evidenceCount}
            show={semantic!.evidenceCount > 0}
          />
          <MetricChip
            label={getString("research-metric-dimensions")}
            value={`${semantic!.dimensionsInvestigated}/${semantic!.dimensionsDiscovered}`}
            show={semantic!.dimensionsDiscovered > 0}
          />
          <MetricChip
            label={getString("research-metric-learnings")}
            value={semantic!.learningsCount}
            show={semantic!.learningsCount > 0}
          />
        </div>
      )}
    </div>
  );
}

function MetricChip({
  label,
  value,
  show,
}: {
  label: string;
  value: number | string;
  show: boolean;
}): React.ReactElement | null {
  if (!show) return null;
  return (
    <span className="research-semantic-metric">
      <span className="research-semantic-metric-label">{label}</span>
      <span className="research-semantic-metric-value">{value}</span>
    </span>
  );
}

/** Format elapsed ms as compact duration: "45s" / "4m 15s" / "1h 23m". */
function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}
