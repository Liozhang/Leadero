/**
 * TaskState — Multi-agent task abstraction.
 *
 * 借鉴 Claude Code 的 TaskState union 模式，简化为单一 SubAgent 类型
 * （Leadero 暂时不需要 shell/workflow 等多种 task）。
 *
 * 任务输出通过 ChatHistoryStore 持久化到 SQLite（不使用磁盘文件）。
 */

export type TaskStatus =
  | 'pending'        // 已创建但未开始（在 ConcurrencyQueue 中等待）
  | 'running'        // 子 agent 正在执行
  | 'completed'      // 成功完成
  | 'failed'         // 失败
  | 'cancelled';     // 用户或系统取消

export type TaskType = 'sub_agent';

/** 任务进度（用于 UI 显示） */
export interface TaskProgress {
  /** 当前迭代轮次（子 agent 的内部 iteration） */
  iteration: number;
  /** 工具调用累计次数 */
  toolUseCount: number;
  /** 累计 token 消耗 */
  tokenCount: number;
  /** 最近一次工具活动（用于 UI 显示"正在做什么"） */
  lastActivity?: string;
  /** 启动时间戳 */
  startedAt?: number;
}

/** 子 Agent 任务状态 */
export interface SubAgentTaskState {
  id: string;
  type: 'sub_agent';
  status: TaskStatus;

  /** 任务简短描述（UI 显示） */
  description: string;
  /** 给子 agent 的完整 prompt */
  prompt: string;

  /** 父 agent 的 sessionId */
  parentSessionId: string;
  /** 子 agent 自己的 sessionId（在 AgentEngineFactory 中创建） */
  childSessionId: string;

  /** 子 agent 配置 ID（预设 AgentConfig.id 或 'inline-custom'） */
  agentConfigId: string;
  /** 子 agent 显示名（UI 显示） */
  agentConfigName: string;

  /** 进度（仅 status === 'running' 时有意义） */
  progress?: TaskProgress;

  /** 子 agent 完成时的最终文本输出（截断到 MAX_TASK_RESULT_CHARS） */
  result?: string;

  /** 失败时的错误消息 */
  error?: string;

  /** 创建/更新时间戳 */
  createdAt: number;
  updatedAt: number;

  /** 是否由用户手动取消（区分系统自动取消） */
  userCancelled?: boolean;

  /** 用户是否已"消费"完成通知（unread 标记，参考 Claude Code `notified` flag）。
   *  完成时由 Orchestrator 设为 false；UI hover/可见时通过 tasks.markNotified 设为 true。 */
  notified?: boolean;
}

/** 任务类型联合（当前只有 sub_agent，预留扩展） */
export type TaskState = SubAgentTaskState;

/** 类型守卫 */
export function isSubAgentTask(t: unknown): t is SubAgentTaskState {
  return (
    typeof t === 'object' &&
    t !== null &&
    'type' in t &&
    (t as { type: unknown }).type === 'sub_agent'
  );
}

/** 终态判定（用于 UI/GC） */
export function isTerminalStatus(status: TaskStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

/** 最大结果长度（写入 task.result 之前截断） */
export const MAX_TASK_RESULT_CHARS = 12_000;
