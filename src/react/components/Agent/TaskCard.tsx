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
import { copyText } from "../../utils/clipboard";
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

/** 状态色（原 .task-card-status--* 五态；cancelled 纯中性） */
const STATUS_COLOR: Record<TaskStatus, string> = {
  running: "text-[color:var(--accent-caramel)]",
  completed: "text-[color:var(--accent-green)]",
  failed: "text-[color:var(--accent-red)]",
  pending: "text-[color:var(--accent-yellow-text)]",
  cancelled: "text-[color:var(--fill-tertiary)]",
};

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
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\Agent\TaskCard: " + e);
    statusLabel = task.status;
  }

  const handleDismissUnread = () => {
    if (unread) onMarkNotified?.(task.id);
  };

  // UX-M28: 复制完整错误信息（详情展开态里提供）
  const handleCopyError = async () => {
    if (!task.error) return;
    const ok = await copyText(task.error);
    addToast({
      message: getString(
        ok ? "ux3-task-error-copied" : "ux3-task-error-copy-failed",
      ),
      severity: ok ? "success" : "error",
    });
  };

  // 原 leadero-task-card.css 全量迁移 utility（文件已删除）：
  // 行列表项 padding + fade-in 入场 + evict 退场（reduced-motion 由
  // shared.css 全局毛毯 + motion-reduce 变体覆盖）。
  return (
    <div
      className={`py-[var(--space-2)] px-[var(--space-3)] animate-[leadero-fade-in_0.2s_var(--ease-decelerate)]${
        evicting
          ? " opacity-0 translate-x-[8px] transition-[opacity,transform] duration-[0.2s] ease-[var(--ease-decelerate)] motion-reduce:transform-none"
          : ""
      }`}
      role="listitem"
      data-task-id={task.id}
      data-status={task.status}
      onMouseEnter={handleDismissUnread}
    >
      <div className="flex items-center gap-[var(--space-2)]">
        {unread && (
          <span
            className="inline-block w-[var(--space-1)] h-[var(--space-1)] rounded-full bg-[var(--accent-caramel)] shrink-0 animate-[le-task-pulse_1.6s_ease-in-out_infinite]"
            aria-label={getString("ux3-task-unread")}
          />
        )}

        {isRunning && (
          <span
            className="inline-block w-[var(--icon-sm)] h-[var(--icon-sm)] rounded-full border-2 border-[var(--fill-quinary)] border-t-[color:var(--accent-caramel)] shrink-0 animate-[le-spin_0.8s_linear_infinite]"
            aria-label={getString("common-loading")}
          />
        )}

        <span
          className="flex-1 text-[length:var(--text-base)] text-[color:var(--fill-primary)] overflow-hidden text-ellipsis whitespace-nowrap"
          title={task.description}
        >
          {truncateDescription(task.description)}
        </span>

        <span
          className={`inline-flex items-center gap-[var(--space-1)] text-[length:var(--text-xs)] py-[var(--space-0-5)] px-[var(--space-1-5)] rounded-[var(--radius-sm)] bg-[var(--fill-quinary)] whitespace-nowrap ${STATUS_COLOR[task.status]}`}
        >
          {/* 原 ::before dot 转实体元素：颜色随 STATUS_COLOR 的 currentColor */}
          <span
            className={`inline-block w-[var(--space-1)] h-[var(--space-1)] rounded-full shrink-0 ${
              task.status === "cancelled"
                ? "bg-[var(--fill-tertiary)]"
                : "bg-current"
            }`}
          />
          {statusLabel}
        </span>

        {cancellable && onCancelTask && (
          <span className="inline-flex items-center gap-[var(--space-1)] ml-auto">
            <ConfirmButton
              variant="ghost"
              size="compact"
              className="h-auto py-0 px-[var(--space-0-5)] text-[length:var(--text-base)] leading-none"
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

      <div className="flex gap-[var(--space-3)] mt-[var(--space-0-5)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
        <span className="font-semibold text-[color:var(--fill-primary)]">
          {task.agentConfigName}
        </span>

        {isPending && (
          <span className="opacity-85">
            {getString("multi-agent-task-queued")}
          </span>
        )}

        {isRunning && task.progress && (
          <>
            <span className="opacity-85">
              {getString("multi-agent-task-progress-iteration", {
                current: task.progress.iteration,
              })}
            </span>
            <span className="opacity-85">
              {getString("multi-agent-task-progress-tools", {
                count: task.progress.toolUseCount,
              })}
            </span>
            <span className="opacity-85">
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
        <div className="mt-[var(--space-1)] py-[var(--space-1)] px-[var(--space-1-5)] text-[length:var(--text-xs)] text-[color:var(--accent-red)] bg-[var(--accent-red-bg)] rounded-[var(--radius-sm)] overflow-hidden text-ellipsis whitespace-nowrap">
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
