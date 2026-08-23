/**
 * ActiveResearchView — Shows real-time progress for an active research session.
 * Inline simplified progress display (does not import ResearchProgressView which uses sendToBackend).
 */

import React, { useEffect, useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import type { ResearchSessionSummary } from "../../atoms/researchWindow";
import { researchRequest } from "./researchRequest";
import { FlowCard, StageWall, ConfigCard, ResearchDetailPanel } from "./active";
import { PHASE_ORDER } from "./SubtaskList";
import Button from "@/components/ui/button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { ChevronDownIconSvg, ChevronRightIconSvg, ChevronUpIconSvg } from "../../utils/icons";
import { ShuffleIcon, TimerIcon } from "lucide-react";
import { ICON } from "../../utils/iconSizes";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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
    /** Latest alternative path evaluation (from PATH_EVALUATED events) */
    latestAlternativePath?: {
      iteration: number;
      chosen: Array<{ id: string; name: string; arguments: string }>;
      rejected: Array<{ id: string; name: string; arguments: string; reason: string }>;
      reason: string;
    };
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
  const [actionLoading, setActionLoading] = useState(false);
  const [asideCollapsed, setAsideCollapsed] = useState(true);
  // Whitebox L4-2: Time-Travel UI — read-only checkpoint viewer
  const [showTimeTravel, setShowTimeTravel] = useState(false);
  const [checkpoints, setCheckpoints] = useState<Array<{
    phaseIndex: number;
    subIndex: number;
    savedAt: number;
    phaseOutputsKeys: string[];
  }>>([]);
  // Handlers await the (async) parent action and always reset actionLoading in
  // finally — previously it stayed true forever, permanently disabling the
  // cancel/resume button. Failures are surfaced by the parent via the Hub
  // notification Banner (see useResearchHub.notify), so no local toast here.
  // UX-M22: 取消数分钟的研究是破坏性操作（不可恢复），单击立即生效太危险 —
  // 复用全局 useConfirm 弹确认框（ActiveResearchView 在 Hub 树内，已被
  // ConfirmProvider 包裹）。Resume 无破坏性，不需要确认。
  const confirm = useConfirm();
  const handleCancel = async () => {
    if (actionLoading) return;
    const ok = await confirm({
      message: getString("ux3-research-cancel-confirm"),
      confirmLabel: getString("research-cancel"),
      cancelLabel: getString("btn-cancel"),
      danger: true,
    });
    if (!ok) return;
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

  // Whitebox L4-2: Time-Travel — open checkpoint list dialog
  const handleOpenTimeTravel = async () => {
    setShowTimeTravel(true);
    try {
      const result = await researchRequest("listSessionCheckpoints", {
        sessionId: session.sessionId,
      });
      if (Array.isArray(result)) {
        setCheckpoints(result);
      }
    } catch (e) {
      Zotero.debug("[Leadero] ActiveResearchView: " + e);
      // leave empty — dialog shows empty state
    }
  };

  // 执行已用时间(每秒更新)— session.createdAt 来自 ResearchSessionSummary。
  // Hub keep-alive 下切走 pane 时 isActive=false，暂停 timer 避免 CPU 空转。
  // UX-L21: createdAt 类型虽为 number，但 bridge 数据可能缺失。原实现 fallback
  // Date.now() 会让每次重挂载计时归零、显示错误的递增计时；改为 null 并在
  // 展示层显示 "—"（未知），不再伪造起点。
  const createdAt = session.createdAt ?? null;
  const [elapsedMs, setElapsedMs] = useState(() =>
    createdAt != null ? Date.now() - createdAt : 0,
  );
  useEffect(() => {
    if (!isActive || createdAt == null) return;
    const timer = setInterval(() => setElapsedMs(Date.now() - createdAt), 1000);
    return () => clearInterval(timer);
  }, [createdAt, isActive]);
  const elapsedLabel = createdAt != null ? formatElapsed(elapsedMs) : "—";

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
        {/* 现有：question / subtitle / 总览条 */}
        <div className="research-dash-active-question">
          {session.topicName || session.question}
        </div>
        {session.topicName && session.question !== session.topicName && (
          <div className="research-dash-active-subtitle">
            {session.question}
          </div>
        )}
        {/* UX-M31: 总览条 — 已完成阶段数/总阶段数 + 总已耗时（mm:ss，createdAt
            起算，复用上方 elapsed 逻辑）。FlowCard 的百分比只覆盖阶段完成度，
            此行给出"进行到哪 + 跑了多久"的一眼总览。 */}
        <div className="research-dash-elapsed" role="timer">
          <TimerIcon aria-hidden="true" size={ICON.xs} className="align-middle" />{" "}
          {getString("ux3-research-overall-progress", {
            completed: phaseState.completedNames.size,
            total: PHASE_ORDER.length,
            elapsed: createdAt != null ? formatMMSS(elapsedMs) : "—",
          })}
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

        {/* Detail text（控制面 UI 用 sans——§20.2 衬线仅限 prose/研究报告/Brain digest 三栖身地） */}
        {progress.latestDetail && (
          <div className="py-[var(--space-1-5)] [font:var(--ui-font-meta)] text-[color:var(--fill-secondary)]">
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

        {/* Whitebox L2-2: Alternative Path Banner */}
        {progress.latestAlternativePath && (
          <AlternativePathBanner path={progress.latestAlternativePath} />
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
            {/* Whitebox L4-2: Time-Travel entry point */}
            <Button
              variant="ghost"
              size="default"
              disabled={actionLoading}
              onClick={handleOpenTimeTravel}
              tooltip={getString("research-time-travel")}
            >
              {getString("research-time-travel")}
            </Button>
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
            <ChevronRightIconSvg size={ICON.md} />
          ) : (
            <ChevronDownIconSvg size={ICON.md} />
          )}
        </Button>
        {!asideCollapsed && (
          <>
            <ResearchDetailPanel
              session={session}
              elapsedLabel={elapsedLabel}
            />
            <ConfigCard session={session} />
          </>
        )}
      </aside>

      {/* Whitebox L4-2: Time-Travel Dialog */}
      <CheckpointListDialog
        open={showTimeTravel}
        onOpenChange={setShowTimeTravel}
        checkpoints={checkpoints}
      />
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
        {/* §23.4 状态手法：6px 色点 + 纯文字（徽章盒/整面 tint 退役） */}
        <span className="inline-flex items-center gap-[var(--space-1-5)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
          <span className="research-semantic-dot" aria-hidden="true" />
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

/** UX-M31: 总览条用的 mm:ss 格式（"04:15"；超 1h 显示 "1:02:33"）。 */
function formatMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * AlternativePathBanner — Whitebox L2-2 display.
 *
 * Shows the user how their intervention (reject/respond) changed the agent's
 * planned tool batch: chosen tools vs rejected tools with reasons.
 *
 * Collapsed by default to avoid interrupting the main progress flow;
 * users expand when they want to audit the decision.
 */
function AlternativePathBanner({
  path,
}: {
  path: {
    iteration: number;
    chosen: Array<{ id: string; name: string; arguments: string }>;
    rejected: Array<{ id: string; name: string; arguments: string; reason: string }>;
    reason: string;
  };
}): React.ReactElement {
  const [expanded, setExpanded] = useState(false);

  const chosenCount = path.chosen.length;
  const rejectedCount = path.rejected.length;

  return (
    <div className="research-alt-path" role="status">
      <Button
        variant="ghost"
        className="research-alt-path-toggle"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <span className="research-alt-path-icon" aria-hidden="true">
          <ShuffleIcon size={ICON.base} />
        </span>
        <span className="research-alt-path-title">
          {getString("research-alt-path-title", {
            chosen: chosenCount,
            rejected: rejectedCount,
          })}
        </span>
        <span className="research-alt-path-chevron" aria-hidden="true">
          {expanded ? <ChevronUpIconSvg size={ICON.xs} /> : <ChevronDownIconSvg size={ICON.xs} />}
        </span>
      </Button>

      {expanded && (
        <div className="research-alt-path-body">
          {path.reason && (
            <div className="research-alt-path-reason">
              {path.reason}
            </div>
          )}

          <div className="research-alt-path-columns">
            <div className="research-alt-path-col">
              <div className="research-alt-path-col-header">
                {getString("research-alt-path-chosen", { count: chosenCount })}
              </div>
              <ul className="research-alt-path-list">
                {path.chosen.map((tc) => (
                  <li key={tc.id} className="research-alt-path-item-chosen">
                    <span className="research-alt-path-tool-name">{tc.name}</span>
                    {tc.arguments && (
                      <code className="research-alt-path-args">{tc.arguments}</code>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="research-alt-path-col">
              <div className="research-alt-path-col-header">
                {getString("research-alt-path-rejected", { count: rejectedCount })}
              </div>
              <ul className="research-alt-path-list">
                {path.rejected.map((tc) => (
                  <li key={tc.id} className="research-alt-path-item-rejected">
                    <span className="research-alt-path-tool-name">{tc.name}</span>
                    {tc.arguments && (
                      <code className="research-alt-path-args">{tc.arguments}</code>
                    )}
                    {tc.reason && (
                      <span className="research-alt-path-reason-tag">{tc.reason}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * CheckpointListDialog — Whitebox L4-2 Time-Travel UI.
 *
 * Read-only viewer for session checkpoints saved by PipelinePersistence.
 * Shows phase/subtask progression over time; does NOT allow resume/branching
 * * (that requires backend support not yet implemented).
 */
function CheckpointListDialog({
  open,
  onOpenChange,
  checkpoints,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  checkpoints: Array<{
    phaseIndex: number;
    subIndex: number;
    savedAt: number;
    phaseOutputsKeys: string[];
  }>;
}): React.ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="research-checkpoint-dialog">
        <DialogHeader>
          <DialogTitle>{getString("research-time-travel-title")}</DialogTitle>
        </DialogHeader>
        <div className="research-checkpoint-body">
          {checkpoints.length === 0 ? (
            <EmptyState
              className="usage-empty-compact"
              desc={getString("research-time-travel-empty")}
            />
          ) : (
            <ul className="research-checkpoint-list">
              {checkpoints.map((cp, i) => {
                const date = new Date(cp.savedAt);
                const timeStr = date.toLocaleTimeString();
                const phaseLabel = `Phase ${cp.phaseIndex + 1}`;
                const subLabel = cp.subIndex > 0 ? `· Subtask ${cp.subIndex}` : "";
                return (
                  <li key={i} className="research-checkpoint-item">
                    <div className="research-checkpoint-header">
                      <span className="research-checkpoint-phase">
                        {getString("research-time-travel-phase", {
                          phase: phaseLabel,
                          sub: subLabel,
                        })}
                      </span>
                      <span className="research-checkpoint-time">
                        {getString("research-time-travel-time", {
                          time: timeStr,
                        })}
                      </span>
                    </div>
                    {cp.phaseOutputsKeys.length > 0 && (
                      <div className="research-checkpoint-outputs">
                        {getString("research-time-travel-outputs", {
                          outputs: cp.phaseOutputsKeys.join(", "),
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
