/**
 * TaskCard — A single task card in the Deep Research left nav list.
 * Shows question text in the body, with status + time in the footer meta row.
 */

import { Card } from "@/components/ui/card";
import React from "react";
import { getString } from "../../utils/locale";
import { formatTimeAgo } from "../../utils/formatTime";
import type { ResearchSessionSummary } from "../../atoms/researchWindow";
import { PHASE_ORDER } from "./SubtaskList";
import { XIconSvg, CheckIconSvg, Icon, PauseIconSvg } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { TintedIcon } from "@/components/ui/TintedIcon";
import ConfirmButton from "@/components/ui/ConfirmButton";
import {
  methodBadgeTone,
  methodLabelKey,
  methodShortLabel,
} from "../Hub/research/methodBadge";
import { Badge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";

interface TaskCardProps {
  session: ResearchSessionSummary;
  isSelected: boolean;
  onClick: () => void;
  onDelete: () => void;
}

/** Map session status to display label key */
function statusLabel(status: string): string {
  switch (status) {
    case "executing":
      return "research-status-running";
    case "paused":
      return "status-paused";
    case "completed":
      return "status-completed";
    case "failed":
      return "research-status-failed";
    case "cancelled":
      return "status-cancelled";
    default:
      return "research-status-" + status;
  }
}

/** Map session status to the CSS color-modifier suffix for the status container. */
function statusVariant(status: string): string {
  switch (status) {
    case "executing":
      return "running";
    case "paused":
      return "paused";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
      return "cancelled";
    default:
      return "pending";
  }
}

export function TaskCard({
  session,
  isSelected,
  onClick,
  onDelete,
}: TaskCardProps): React.ReactElement {
  const status = session.status;
  const isRunning = status === "executing";
  const isPaused = status === "paused";
  const isCompleted = status === "completed";
  const isFailed = status === "failed";
  const isCancelled = status === "cancelled";

  return (
    <Card
      className={`research-dash-task${isSelected ? " selected" : ""}`}
      role="button"
      tabIndex={0}
      onClick={(e) => {
        // 内层 ConfirmButton（删除）动作不同且已自行 stopPropagation；
        // 再按选择器忽略内层交互控件冒泡的点击，防误触选中。
        if (
          (e.target as HTMLElement).closest(
            "button,input,[role='menuitem'],a,select,textarea",
          )
        )
          return;
        onClick();
      }}
      onKeyDown={(e) => {
        // 焦点在内层控件（如删除按钮）时，Enter/Space 归内层处理
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <ConfirmButton
        variant="ghost"
        size="compact"
        className="research-dash-task-delete"
        title={getString("research-delete-session")}
        confirmMessage={getString(
          isRunning
            ? "research-delete-running-confirm"
            : "research-delete-confirm",
        )}
        confirmLabel={getString("research-delete-session")}
        cancelLabel={getString("btn-cancel")}
        onConfirm={onDelete}
      >
        <XIconSvg size={ICON.xs} />
      </ConfirmButton>
      <div className="research-dash-task-question">
        {session.topicName || session.question}
      </div>
      <div className="research-dash-task-meta">
        <span
          className={`research-dash-task-status research-dash-task-status-${statusVariant(status)}`}
        >
          {isRunning && (
            <TintedIcon variant="running" size={ICON.md}>
              <Spinner size={12} />
            </TintedIcon>
          )}
          {isCompleted && (
            <TintedIcon variant="completed" size={ICON.md}>
              <CheckIconSvg size={ICON.xs} />
            </TintedIcon>
          )}
          {isFailed && (
            <TintedIcon variant="failed" size={ICON.md}>
              <XIconSvg size={ICON.xs} />
            </TintedIcon>
          )}
          {isPaused && (
            <TintedIcon variant="paused" size={ICON.md}>
              <PauseIconSvg size={ICON.xs} />
            </TintedIcon>
          )}
          {isCancelled && (
            <TintedIcon variant="cancelled" size={ICON.md}>
              <XIconSvg size={ICON.xs} />
            </TintedIcon>
          )}
          {!isRunning &&
            !isPaused &&
            !isCompleted &&
            !isFailed &&
            !isCancelled && (
              <TintedIcon variant="pending" size={ICON.md}>
                <Icon name="clock" size={ICON.xs} />
              </TintedIcon>
            )}
          <span className="research-dash-task-status-text">
            {getString(statusLabel(status))}
          </span>
        </span>
        {session.pipelineType && (
          <Badge
            tone={methodBadgeTone(session.pipelineType)}
            size="sm"
            title={getString(methodLabelKey(session.pipelineType))}
          >
            {methodShortLabel(session.pipelineType)}
          </Badge>
        )}
        {isRunning &&
          session.currentPhaseIndex != null &&
          (() => {
            // currentPhaseIndex 是 0-based（后端 PipelinePhaseRunner 契约；详见
            // active/DetailPanel）。直接索引 PHASE_ORDER；旧代码误用 -1 致阶段错位
            // （deep-dive 显示成 exploration）。
            const phaseIdx = Math.min(
              session.currentPhaseIndex!,
              PHASE_ORDER.length - 1,
            );
            const phaseName = getString(
              `research-phase-${PHASE_ORDER[phaseIdx]}`,
            );
            return (
              <span>
                {getString("research-phase-label", {
                  index: session.currentPhaseIndex! + 1,
                  total: PHASE_ORDER.length,
                  name: phaseName,
                })}
              </span>
            );
          })()}
        <span className="research-dash-task-time">
          {formatTimeAgo(session.updatedAt || session.createdAt)}
        </span>
      </div>
    </Card>
  );
}
