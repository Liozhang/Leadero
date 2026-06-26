/**
 * TaskCard — 单个子 agent 任务的单行卡片视图。
 * 参考 Claude Code BackgroundTask.tsx 的 local_agent 分支设计：
 * description (truncate 50) + status pill + counters，不显示完整 message。
 *
 * 可测纯函数（truncateDescription / getStatusI18nKey）已导出，
 * 供 tests/multi-agent/TaskCard.helpers.test.ts 单元测试，
 * 不依赖 @testing-library/react 渲染组件。
 */

import { getString } from '../../utils/locale';
import type { SubAgentTaskState, TaskStatus } from '../../../core/agent/TaskState';
import { isTerminalStatus } from '../../../core/agent/TaskState';

export interface TaskCardProps {
  task: SubAgentTaskState;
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

export function TaskCard({ task }: TaskCardProps) {
  const isRunning = task.status === 'running';
  const isPending = task.status === 'pending';
  const terminal = isTerminalStatus(task.status);

  // 子组件错误不污染父级：i18n 取值失败时回退到原始 status 字符串
  let statusLabel: string;
  try {
    statusLabel = getString(getStatusI18nKey(task.status));
  } catch {
    statusLabel = task.status;
  }

  return (
    <div className="task-card" role="listitem" data-task-id={task.id} data-status={task.status}>
      <div className="task-card-row">
        <span className="task-card-description" title={task.description}>
          {truncateDescription(task.description)}
        </span>

        {task.progress?.lastActivity && isRunning && (
          <span className="task-card-activity">{task.progress.lastActivity}</span>
        )}

        <span className={`task-card-status task-card-status--${task.status}`}>
          {statusLabel}
        </span>
      </div>

      <div className="task-card-meta">
        <span className="task-card-agent-name">{task.agentConfigName}</span>

        {isPending && (
          <span className="task-card-queued">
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

        {terminal && task.status === 'completed' && (
          <span className="task-card-done">{getString('multi-agent-task-done')}</span>
        )}

        {task.status === 'failed' && task.error && (
          <span className="task-card-error-inline">{task.error}</span>
        )}
      </div>
    </div>
  );
}
