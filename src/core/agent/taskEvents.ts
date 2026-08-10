/**
 * taskEvents — 任务生命周期事件，复用 AgentEventBus。
 *
 * 这些事件让父 agent 的主循环能感知子 agent 完成/失败，
 * 并把子 agent 的结果注入父 agent 对话流（参考 Claude Code 的 <task-notification>）。
 *
 * 事件类型：
 * - task:progress  — 子 agent 迭代进度
 * - task:completed — 子 agent 成功完成
 * - task:failed    — 子 agent 失败
 * - task:cancelled — 子 agent 被取消
 *
 * 注意：AgentEventBus.emit 会以 (event, data) 调用 handler，
 * 所以监听方需从第二个参数取 payload。
 */

import { agentEvents } from './AgentEventBus';
import type { TaskProgress } from './TaskState';

export interface TaskCompletedEvent {
  taskId: string;
  parentSessionId: string;
  result: string;
}

export interface TaskProgressEvent {
  taskId: string;
  parentSessionId: string;
  progress: TaskProgress;
}

export interface TaskFailedEvent {
  taskId: string;
  parentSessionId: string;
  error: string;
}

export interface TaskCancelledEvent {
  taskId: string;
  parentSessionId: string;
}

/** 子 agent 成功完成时发出，result 为最终文本输出（已截断） */
export function emitTaskCompleted(
  taskId: string,
  parentSessionId: string,
  result: string,
): void {
  agentEvents.emit('task:completed', {
    taskId,
    parentSessionId,
    result,
  } satisfies TaskCompletedEvent);
}

/** 子 agent 迭代过程中发出，用于 UI 显示进度 */
export function emitTaskProgress(
  taskId: string,
  parentSessionId: string,
  progress: TaskProgress,
): void {
  agentEvents.emit('task:progress', {
    taskId,
    parentSessionId,
    progress,
  } satisfies TaskProgressEvent);
}

/** 子 agent 失败时发出，error 为人类可读的错误消息 */
export function emitTaskFailed(
  taskId: string,
  parentSessionId: string,
  error: string,
): void {
  agentEvents.emit('task:failed', {
    taskId,
    parentSessionId,
    error,
  } satisfies TaskFailedEvent);
}

/** 子 agent 被取消时发出（用户手动或系统自动） */
export function emitTaskCancelled(
  taskId: string,
  parentSessionId: string,
): void {
  agentEvents.emit('task:cancelled', {
    taskId,
    parentSessionId,
  } satisfies TaskCancelledEvent);
}
