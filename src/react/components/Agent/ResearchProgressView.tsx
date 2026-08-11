/**
 * ResearchProgressView — Real-time 5-phase research progress display.
 *
 * Consumes researchProgressAtom events to render:
 * - 5-phase progress bar (exploration → deep-dive → outline → writing → review)
 * - Dimension/section subtask lists (Phase 2 / Phase 4)
 * - Current phase detail text
 * - Cancel button
 */

import React, { useMemo } from "react";
import { useAtomValue } from "jotai";
import { researchProgressAtom } from "../../atoms/research";
import { sendToBackend } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { MicroscopeIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import type { ResearchPhaseInfo } from "../../../core/research/types";
import {
  SubtaskList,
  PHASE_ORDER,
  PHASE_LABELS,
} from "../Research/SubtaskList";
import Button from "@/components/ui/button";

export function ResearchProgressView() {
  const summary = useAtomValue(researchProgressAtom);

  // Extract phase info from compacted summary (bounded: max ~15 entries)
  const phaseState = useMemo(() => {
    const phaseEvents = summary.phaseEvents;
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
  }, [summary.phaseEvents]);

  // Latest detail text (already extracted in summary)
  const latestDetail = summary.latestDetail;

  // Build phase bar segments
  const phaseSegments = PHASE_ORDER.map((name) => {
    const isCompleted = phaseState.completedNames.has(name);
    const isActive = phaseState.latestPhase?.name === name;
    return { name, isCompleted, isActive };
  });

  const detailText = buildDetailText(phaseState.latestPhase, latestDetail);

  // Subtask state for dimension/section lists
  const subIndex = phaseState.latestPhase?.subIndex;
  const activePhaseName = phaseState.latestPhase?.name;

  return (
    <div className="my-[var(--space-2)] p-[var(--space-3)] border border-[var(--fill-quarternary)] rounded-lg bg-[var(--material-sidepane)] shadow-sm">
      <div className="flex items-center gap-[var(--space-2)] mb-[var(--space-3)]">
        <span className="text-[length:var(--text-lg)]">
          <MicroscopeIcon size={ICON.base} />
        </span>
        <span className="text-[length:var(--text-base)] font-semibold text-[color:var(--fill-primary)]">
          {getString("research-progress-title")}
        </span>
        {summary.toolCallCount > 0 && (
          <span className="text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)]">
            {getString("research-tool-calls", { count: summary.toolCallCount })}
          </span>
        )}
      </div>

      {/* 5-phase progress bar */}
      <div className="research-phase-bar">
        {phaseSegments.map((seg, i) => (
          <React.Fragment key={seg.name}>
            {i > 0 && (
              <div
                className={`research-phase-connector${seg.isCompleted ? " completed" : ""}`}
              />
            )}
            <div
              className={`research-phase-step${seg.isCompleted ? " completed" : ""}${seg.isActive ? " active" : ""}`}
              title={getString(PHASE_LABELS[seg.name] || seg.name)}
            >
              <span className="research-phase-dot">
                {seg.isCompleted ? (
                  <span className="research-phase-check">&#x2713;</span>
                ) : seg.isActive ? (
                  <span className="research-phase-spinner" />
                ) : null}
              </span>
              <span className="research-phase-label">
                {getString(PHASE_LABELS[seg.name] || seg.name)}
              </span>
            </div>
          </React.Fragment>
        ))}
      </div>

      {/* Detail text */}
      {detailText && (
        <div className="py-[var(--space-1-5)] text-[length:var(--text-base)] text-[color:var(--fill-secondary)]">
          <span className="leading-[var(--leading-tight)]">{detailText}</span>
        </div>
      )}

      {/* Dimension progress list (Phase 2) */}
      {activePhaseName === "deep-dive" && summary.dimensions.length > 0 && (
        <SubtaskList
          title={getString("research-dimensions-title")}
          items={summary.dimensions}
          subIndex={subIndex}
        />
      )}

      {/* Section progress list (Phase 4) */}
      {activePhaseName === "writing" && summary.sections.length > 0 && (
        <SubtaskList
          title={getString("research-sections-title")}
          items={summary.sections}
          subIndex={subIndex}
        />
      )}

      {/* Cancel button */}
      <div className="flex flex-wrap justify-end gap-[var(--space-2)] mt-[var(--space-3)]">
        <Button
          variant="outline"
          size="default"
          onClick={() => sendToBackend("researchCancel")}
        >
          {getString("research-cancel")}
        </Button>
      </div>
    </div>
  );
}

/** Build human-readable detail text from phase + detail */
function buildDetailText(
  phase: ResearchPhaseInfo | null,
  detail: string,
): string {
  if (!phase && !detail) return "";

  const parts: string[] = [];
  if (phase) {
    const phaseName = getString(PHASE_LABELS[phase.name] || phase.name);
    parts.push(
      getString("research-phase-label", {
        index: phase.index,
        total: phase.total,
        name: phaseName,
      }),
    );
    if (phase.subTotal && phase.subTotal > 1 && phase.subIndex !== undefined) {
      parts.push(
        getString("research-dimension-label", {
          index: phase.subIndex,
          total: phase.subTotal,
        }),
      );
    }
  }
  if (detail) {
    parts.push(parts.length > 0 ? ` — ${detail}` : detail);
  }
  return parts.join("");
}
