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

import { useState } from 'react';
import { getString } from '../../utils/locale';
import type { SubAgentTaskState, TaskStatus } from '../../../core/agent/TaskState';
import { isTerminalStatus } from '../../../core/agent/TaskState';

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
export function truncateDescription(text: string, max: number = DESCRIPTION_MAX_CHARS): string {
  if (text.length <= max) return text;
  return text.slice(0, max) + '...';
}

/** status → i18n key 映射（与 addon.ftl 中 multi-agent-task-status-* 对应） */
export function getStatusI18nKey(status: TaskStatus): string {
  const map: Record<TaskStatus, string> = {
    pending: 'multi-agent-task-status-pending',
    running: 'multi-agent-task-status-running',
    completed: 'multi-agent-task-status-completed',
    failed: 'multi-agent-task-status-failed',
    cancelled: 'multi-agent-task-status-cancelled',
  };
  return map[status];
}

export function TaskCard({ task, onCancelTask, onMarkNotified, evicting }: TaskCardProps) {
  const isRunning = task.status === 'running';
  const isPending = task.status === 'pending';
  const terminal = isTerminalStatus(task.status);
  const unread = terminal && task.notified === false;
  const cancellable = isRunning || isPending;

  // inline cancel confirm state（两击确认模式，复用 ConfirmButton 思路）
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  // 子组件错误不污染父级：i18n 取值失败时回退到原始 status 字符串
  let statusLabel: string;
  try {
    statusLabel = getString(getStatusI18nKey(task.status));
  } catch {
    statusLabel = task.status;
  }

  const handleCancelClick = () => {
    if (confirmingCancel) {
      onCancelTask?.(task.id);
      setConfirmingCancel(false);
    } else {
      setConfirmingCancel(true);
    }
  };

  const handleDismissUnread = () => {
    if (unread) onMarkNotified?.(task.id);
  };

  return (
    <div
      className={`task-card${evicting ? ' task-card--evict' : ''}${unread ? ' task-card--unread' : ''}`}
      role="listitem"
      data-task-id={task.id}
      data-status={task.status}
      onMouseEnter={handleDismissUnread}
    >
      <div className="task-card-row">
        {unread && <span className="task-card-unread-dot" aria-label="unread" />}

        {isRunning && (
          <span className="task-card-spinner" aria-label="loading" />
        )}

        <span className="task-card-description" title={task.description}>
          {truncateDescription(task.description)}
        </span>

        <span className={`task-card-status task-card-status--${task.status}`}>
          {statusLabel}
        </span>

        {cancellable && onCancelTask && (
          <span className="task-card-cancel">
            {confirmingCancel ? (
              <>
                <span className="task-card-cancel-text">{getString('multi-agent-task-cancel-confirm')}</span>
                <button
                  className="task-card-cancel-btn task-card-cancel-btn--yes"
                  onClick={handleCancelClick}
                  title={getString('multi-agent-task-cancel-yes')}
                >
                  {getString('multi-agent-task-cancel-yes')}
                </button>
                <button
                  className="task-card-cancel-btn task-card-cancel-btn--no"
                  onClick={() => setConfirmingCancel(false)}
                  title={getString('multi-agent-task-cancel-no')}
                >
                  {getString('multi-agent-task-cancel-no')}
                </button>
              </>
            ) : (
              <button
                className="task-card-cancel-btn"
                onClick={() => setConfirmingCancel(true)}
                title={getString('multi-agent-task-cancel')}
                aria-label={getString('multi-agent-task-cancel')}
              >
                ×
              </button>
            )}
          </span>
        )}
      </div>

      <div className="task-card-meta">
        <span className="task-card-agent-name">{task.agentConfigName}</span>

        {isPending && (
          <span className="task-card-counter">
            {getString('multi-agent-task-queued')}
          </span>
        )}

        {isRunning && task.progress && (
          <>
            <span className="task-card-counter">
              {getString('multi-agent-task-progress-iteration', { current: task.progress.iteration })}
            </span>
            <span className="task-card-counter">
              {getString('multi-agent-task-progress-tools', { count: task.progress.toolUseCount })}
            </span>
            <span className="task-card-counter">
              {getString('multi-agent-task-progress-tokens', { count: task.progress.tokenCount })}
            </span>
          </>
        )}
      </div>

      {/* Error 独立第 3 行（块级 accent-red-bg），避免 meta 行信息过密 */}
      {task.status === 'failed' && task.error && (
        <div className="task-card-error" title={task.error}>{task.error}</div>
      )}
    </div>
  );
}
