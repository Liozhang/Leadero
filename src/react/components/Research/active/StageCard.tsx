/**
 * StageCard — Single phase card in the stage wall.
 *
 * Shows phase number/label/description header (with status badge + duration),
 * plus an optional body containing output metric tags and/or a subtask list
 * (dimensions for deep-dive, sections for writing).
 *
 * Uses CSS classes from Task 3 (research-stage-*). No new CSS here.
 *
 * Lifecycle: created Task 6. Rendered by StageWall for each of the 5 phases.
 */

import React from "react";
import { getString } from "../../../utils/locale";
import { SubtaskList } from "../SubtaskList";
import { Progress } from "@/components/ui/progress";

export interface StageTag {
  label: string;
  value: string;
}

interface StageCardProps {
  /** Phase display name — matches PHASE_ORDER entries ('exploration'/'deep-dive'/...) */
  phaseName: string;
  /** 1-based position in PHASE_ORDER */
  index: number;
  /** FTL key for the phase label, e.g. 'research-phase-exploration' */
  labelKey: string;
  /** FTL key for the phase description, e.g. 'research-phase-exploration-desc' */
  descKey: string;
  status: "completed" | "active" | "pending";
  /** Per-phase wall-clock duration (ms) — from progress.phaseDurations[name] */
  durationMs?: number;
  /** Title for the embedded SubtaskList (dimensions / sections) */
  subtaskTitle?: string;
  /** Items for the embedded SubtaskList */
  subtaskItems?: string[];
  /** Currently active subtask 1-based index */
  subIndex?: number;
  /** Per-subtask durations parallel to subtaskItems */
  subtaskDurations?: (number | undefined)[];
  /** Output metric tags (e.g. "Evidence: 12", "Dimensions: 3/5") */
  tags?: StageTag[];
}

/** Format ms as compact duration: "45s" / "4m 15s". Empty string when undefined. */
function formatDuration(ms?: number): string {
  if (ms == null) return "";
  if (ms < 60000) return `${Math.floor(ms / 1000)}s`;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}m ${s}s`;
}

/**
 * For the writing phase: how many sections are already done.
 * subIndex is the 1-based index of the section currently being written,
 * so completed = subIndex - 1. Clamped to [0, total].
 */
function writingDoneCount(subIndex: number | undefined, total: number): number {
  if (subIndex == null) return 0;
  if (subIndex > total) return total;
  return Math.max(0, subIndex - 1);
}

export function StageCard(p: StageCardProps): React.ReactElement {
  const hasBody =
    (p.tags && p.tags.length > 0) ||
    (p.subtaskItems && p.subtaskItems.length > 0);

  // Writing-phase section progress (only meaningful when subtaskItems = sections).
  const isWriting = p.phaseName === "writing";
  const sectionTotal = p.subtaskItems?.length ?? 0;
  const writingDone = isWriting
    ? writingDoneCount(p.subIndex, sectionTotal)
    : 0;
  const writingPercent =
    sectionTotal > 0 ? Math.round((writingDone / sectionTotal) * 100) : 0;

  return (
    <div className="research-stage-card">
      <div className="research-stage-header">
        <div className="research-stage-left">
          <div className={`research-stage-number ${p.status}`}>
            {p.status === "completed" ? (
              "✓"
            ) : p.status === "active" ? (
              <span className="research-phase-spinner" />
            ) : (
              p.index
            )}
          </div>
          <div>
            <div className="research-stage-name">
              {p.index}. {getString(p.labelKey)}
            </div>
            <div className="research-stage-desc">{getString(p.descKey)}</div>
          </div>
        </div>
        <div className="research-stage-meta">
          {p.durationMs != null && (
            <span className="research-stage-duration">
              {formatDuration(p.durationMs)}
            </span>
          )}
        </div>
      </div>
      {hasBody && (
        <div className="research-stage-body">
          {p.tags && p.tags.length > 0 && (
            <div className="research-stage-tags">
              {p.tags.map((t) => (
                <span key={t.label} className="research-stage-tag">
                  {t.label}: {t.value}
                </span>
              ))}
            </div>
          )}
          {p.subtaskItems && p.subtaskItems.length > 0 && (
            <>
              {/* Writing phase: progress bar + text above the section list. */}
              {isWriting && (
                <>
                  <Progress
                    className="research-stage-progress h-[3px] rounded-[2px] bg-[var(--fill-quarternary)] [&_[data-slot=progress-indicator]]:!rounded-[2px] [&_[data-slot=progress-indicator]]:!bg-[var(--leadero-brand)]"
                    value={writingPercent}
                    aria-label={getString("research-writing-progress", {
                      done: writingDone,
                      total: sectionTotal,
                    })}
                  />
                  <div className="research-stage-progress-text">
                    {getString("research-writing-progress", {
                      done: writingDone,
                      total: sectionTotal,
                    })}
                  </div>
                </>
              )}
              <SubtaskList
                title={p.subtaskTitle!}
                items={p.subtaskItems}
                subIndex={p.subIndex}
                durations={p.subtaskDurations}
              />
              {/* Writing phase: completed-sections trail below the list. */}
              {isWriting && writingDone > 0 && (
                <div className="research-stage-trail">
                  {p.subtaskItems!.slice(0, writingDone).join(" → ")}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
