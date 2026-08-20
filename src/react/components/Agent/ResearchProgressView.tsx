/**
 * ResearchProgressView — Real-time 5-phase research progress display.
 *
 * Consumes researchProgressAtom events to render:
 * - 5-phase progress bar (exploration → deep-dive → outline → writing → review)
 * - Dimension/section subtask lists (Phase 2 / Phase 4)
 * - Current phase detail text
 * - Cancel button
 */

import React, { useEffect, useMemo, useState } from "react";
import { useAtomValue } from "jotai";
import { researchProgressAtom, researchUsageAtom } from "../../atoms/research";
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
import { Card } from "@/components/ui/card";
import Button from "@/components/ui/button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { TokenUsageDisplay } from "../AgentRun/TokenUsageDisplay";

export function ResearchProgressView() {
  const summary = useAtomValue(researchProgressAtom);
  const usage = useAtomValue(researchUsageAtom);
  // UX-M22: 取消数分钟的研究是破坏性操作，复用全局 useConfirm 二次确认
  // （本组件在 chat 树内，index.tsx mountDashboard 已包 ConfirmProvider）。
  const confirm = useConfirm();
  // UX-M31: 已耗时计时器。researchProgressAtom 不携带 session createdAt，
  // 无法从研究真正起点计时——从本组件挂载起算，显示的是保守下界（组件通常
  // 在研究开始时随首条进度事件挂载，误差有限）。
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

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
    <Card className="my-[var(--space-2)] p-[var(--space-3)] border-[var(--fill-quarternary)] bg-[var(--material-sidepane)]">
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
        {/* UX-M31: 阶段 x/5 + 已耗时 一行总览 */}
        <span className="text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)]">
          {getString("ux3-research-phase-progress", {
            index: Math.min(
              phaseState.latestPhase?.index ?? 1,
              PHASE_ORDER.length,
            ),
            total: PHASE_ORDER.length,
            elapsed: formatMMSS(elapsedSec),
          })}
        </span>
        {/* whitebox 成本：全 session 累计 token 用量（§16.6 惯用法） */}
        <TokenUsageDisplay
          tokens={{
            prompt: usage.promptTokens,
            completion: usage.completionTokens,
            total: usage.totalTokens,
          }}
        />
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

      {/* Cancel button — UX-M22: destructive, confirm first */}
      <div className="flex flex-wrap justify-end gap-[var(--space-2)] mt-[var(--space-3)]">
        <Button
          variant="outline"
          size="default"
          onClick={async () => {
            const ok = await confirm({
              message: getString("ux3-research-cancel-confirm"),
              confirmLabel: getString("research-cancel"),
              cancelLabel: getString("btn-cancel"),
              danger: true,
            });
            if (ok) sendToBackend("researchCancel");
          }}
        >
          {getString("research-cancel")}
        </Button>
      </div>
    </Card>
  );
}

/** UX-M31: mm:ss 格式（"04:15"；超 1h 显示 "1:02:33"）。 */
function formatMMSS(totalSec: number): string {
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const h = Math.floor(totalSec / 3600);
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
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
