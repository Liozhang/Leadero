/**
 * TaskCard — 单个子 agent 任务的单行卡片视图。
 * 参考 leadero 对话窗行列表惯例：连续 border-bottom 分隔、fill-senary 最浅分隔线、
 * 状态 pill 用"状态色 dot + 中性 bg + 中性文字"模式（学术文雅、克制用色）。
 *
 * MVP 三件套：
 * - Cancel：running/pending 时 hover 显示 × 按钮（两击确认）
 * - Unread：终态且 !notified 时左侧显示蓝点
 * - Evict：终态且 notified 后由 TaskListPanel 触发 fade-out（通过 --evict class）
 *
 * 可测纯函数（truncateDescription / getStatusI18nKey）已导出，
 * 供 tests/multi-agent/TaskCard.helpers.test.ts 单元测试，
 * 不依赖 @testing-library/react 渲染组件。
 */

import { useState } from "react";
import { useSetAtom } from "jotai";
import { addToastAtom } from "../../atoms/chat";
import { getString } from "../../utils/locale";
import type {
  SubAgentTaskState,
  TaskStatus,
} from "../../../core/agent/TaskState";
import { isTerminalStatus } from "../../../core/agent/TaskState";
import ConfirmButton from "@/components/ui/ConfirmButton";
import Button from "@/components/ui/button";

export interface TaskCardProps {
  task: SubAgentTaskState;
  /** 取消任务回调（仅 running/pending 时调用） */
  onCancelTask?: (taskId: string) => void;
  /** 标记 unread 已读（仅终态且 !notified 时调用） */
  onMarkNotified?: (taskId: string) => void;
  /** 强制 evict 标记（来自 TaskListPanel 定时器） */
  evicting?: boolean;
}

/** description 截断阈值（单行展示，避免长描述撑爆卡片） */
export const DESCRIPTION_MAX_CHARS = 50;

/** 截断长文本，超出 max 时尾部加 "..." */
export function truncateDescription(
  text: string,
  max: number = DESCRIPTION_MAX_CHARS,
): string {
  if (text.length <= max) return text;
  return text.slice(0, max) + "...";
}

/** status → i18n key 映射（与 addon.ftl 中 multi-agent-task-status-* 对应） */
export function getStatusI18nKey(status: TaskStatus): string {
  const map: Record<TaskStatus, string> = {
    pending: "multi-agent-task-status-pending",
    running: "multi-agent-task-status-running",
    completed: "status-completed",
    failed: "multi-agent-task-status-failed",
    cancelled: "status-cancelled",
  };
  return map[status];
}

export function TaskCard({
  task,
  onCancelTask,
  onMarkNotified,
  evicting,
}: TaskCardProps) {
  const isRunning = task.status === "running";
  const isPending = task.status === "pending";
  const terminal = isTerminalStatus(task.status);
  const unread = terminal && task.notified === false;
  const cancellable = isRunning || isPending;
  const addToast = useSetAtom(addToastAtom);
  // UX-M28: 失败详情展开态（完整 error + 复制按钮）
  const [errorExpanded, setErrorExpanded] = useState(false);

  // 子组件错误不污染父级：i18n 取值失败时回退到原始 status 字符串
  let statusLabel: string;
  try {
    statusLabel = getString(getStatusI18nKey(task.status));
  } catch {
    statusLabel = task.status;
  }

  const handleDismissUnread = () => {
    if (unread) onMarkNotified?.(task.id);
  };

  // UX-M28: 复制完整错误信息（详情展开态里提供）
  const handleCopyError = async () => {
    if (!task.error) return;
    try {
      await navigator.clipboard?.writeText(task.error);
      addToast({
        message: getString("ux3-task-error-copied"),
        severity: "success",
      });
    } catch {
      addToast({
        message: getString("ux3-task-error-copy-failed"),
        severity: "error",
      });
    }
  };

  return (
    <div
      className={`task-card${evicting ? " task-card--evict" : ""}${unread ? " task-card--unread" : ""}`}
      role="listitem"
      data-task-id={task.id}
      data-status={task.status}
      onMouseEnter={handleDismissUnread}
    >
      <div className="task-card-row">
        {unread && (
          <span
            className="task-card-unread-dot"
            aria-label={getString("ux3-task-unread")}
          />
        )}

        {isRunning && (
          <span
            className="task-card-spinner"
            aria-label={getString("common-loading")}
          />
        )}

        <span className="task-card-description" title={task.description}>
          {truncateDescription(task.description)}
        </span>

        <span className={`task-card-status task-card-status--${task.status}`}>
          {statusLabel}
        </span>

        {cancellable && onCancelTask && (
          <span className="task-card-cancel">
            <ConfirmButton
              variant="ghost"
              size="compact"
              className="task-card-cancel-btn"
              title={getString("multi-agent-task-cancel")}
              confirmMessage={getString("multi-agent-task-cancel-confirm")}
              confirmLabel={getString("multi-agent-task-cancel-yes")}
              cancelLabel={getString("multi-agent-task-cancel-no")}
              onConfirm={() => onCancelTask?.(task.id)}
            >
              {"×"}
            </ConfirmButton>
          </span>
        )}
      </div>

      <div className="task-card-meta">
        <span className="task-card-agent-name">{task.agentConfigName}</span>

        {isPending && (
          <span className="task-card-counter">
            {getString("multi-agent-task-queued")}
          </span>
        )}

        {isRunning && task.progress && (
          <>
            <span className="task-card-counter">
              {getString("multi-agent-task-progress-iteration", {
                current: task.progress.iteration,
              })}
            </span>
            <span className="task-card-counter">
              {getString("multi-agent-task-progress-tools", {
                count: task.progress.toolUseCount,
              })}
            </span>
            <span className="task-card-counter">
              {getString("multi-agent-task-progress-tokens", {
                count: task.progress.tokenCount,
              })}
            </span>
          </>
        )}
      </div>

      {/* Error 独立第 3 行（块级 accent-red-bg），避免 meta 行信息过密。
          UX-M28: 失败任务无后端 retry RPC（tasks.* 仅有 list/cancel/markNotified，
          Orchestrator.dispatch 未暴露到前端），降级为"查看错误详情"展开：
          完整 error 文本 + 复制按钮。 */}
      {task.status === "failed" && task.error && (
        <div className="task-card-error">
          <span className="overflow-hidden text-ellipsis" title={task.error}>
            {task.error}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="ml-[var(--space-1)] h-auto flex-shrink-0 bg-transparent border-none px-[var(--space-0-5)] py-0 text-[length:var(--text-2xs)] underline underline-offset-2"
            aria-expanded={errorExpanded}
            onClick={() => setErrorExpanded((prev) => !prev)}
          >
            {errorExpanded
              ? getString("ux3-task-error-show-less")
              : getString("ux3-task-error-show-more")}
          </Button>
          {errorExpanded && (
            <Button
              variant="ghost"
              size="sm"
              className="ml-[var(--space-1)] h-auto flex-shrink-0 bg-transparent border-none px-[var(--space-0-5)] py-0 text-[length:var(--text-2xs)] underline underline-offset-2"
              onClick={() => void handleCopyError()}
            >
              {getString("ux3-task-error-copy")}
            </Button>
          )}
        </div>
      )}
      {task.status === "failed" && task.error && errorExpanded && (
        <div className="mt-[var(--space-0-5)] px-[var(--space-1-5)] pb-[var(--space-1)] text-[color:var(--accent-red)]">
          <pre className="m-0 max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] bg-[var(--accent-red-bg)] p-[var(--space-1)] font-[var(--font-mono)] text-[length:var(--text-2xs)] leading-[var(--leading-tight)]">
            {task.error}
          </pre>
        </div>
      )}
    </div>
  );
}
