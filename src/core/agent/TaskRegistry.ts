/**
 * TaskRegistry — 全局任务表 + 订阅机制。
 *
 * 模式借鉴 Claude Code AppState.tasks，简化为单实例。
 * 所有任务状态变化的唯一来源（single source of truth）。
 *
 * 不持久化到磁盘：所有状态在内存中。子 agent 的对话历史通过 ChatHistoryStore
 * 单独持久化。
 *
 * 注：subscribe/emit 为同步分发（observer pattern 标准做法）。CLAUDE.md 的
 * `setTimeout` 原则针对 Bridge postMessage 异步 handler（避免 Promise 拒绝耦合
 * Gecko 事件处理器），本模块属应用内同步通知，不适用该原则。
 */

import type { TaskState, SubAgentTaskState } from './TaskState';
import { isTerminalStatus } from './TaskState';

export type TaskEventType = 'register' | 'update' | 'delete';
export interface TaskEvent {
  type: TaskEventType;
  taskId: string;
  task: TaskState;
}

type Subscriber = (event: TaskEvent) => void;

class TaskRegistryImpl {
  private tasks = new Map<string, TaskState>();
  private subscribers = new Set<Subscriber>();

  /** 注册新任务 */
  register(task: TaskState): void {
    this.tasks.set(task.id, task);
    this.emit({ type: 'register', taskId: task.id, task });
  }

  /** 获取任务 */
  get(taskId: string): TaskState | undefined {
    return this.tasks.get(taskId);
  }

  /** 不可变更新：总是创建新对象，updatedAt 单调递增。
   *  patch 排除 type/id（这些字段创建后不可变） */
  update(taskId: string, patch: Omit<Partial<SubAgentTaskState>, 'type' | 'id'>): void {
    const current = this.tasks.get(taskId);
    if (!current) {
      throw new Error(`TaskRegistry.update: task ${taskId} not found`);
    }
    const updated: TaskState = {
      ...current,
      ...patch,
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, updated);
    this.emit({ type: 'update', taskId, task: updated });
  }

  /** 按父 session 过滤 */
  getByParentSession(parentSessionId: string): TaskState[] {
    const result: TaskState[] = [];
    for (const t of this.tasks.values()) {
      if (t.parentSessionId === parentSessionId) result.push(t);
    }
    return result;
  }

  /** 列出所有任务（快照数组，调用方不可突变 registry 内部状态） */
  listAll(): TaskState[] {
    return Array.from(this.tasks.values());
  }

  /** 列出所有 running 任务 */
  getRunning(): TaskState[] {
    return this.filterByStatus('running');
  }

  /** 列出 pending 任务（在队列中等待） */
  getPending(): TaskState[] {
    return this.filterByStatus('pending');
  }

  /** 当前 running 任务数（用于并发控制） */
  runningCount(): number {
    let count = 0;
    for (const t of this.tasks.values()) {
      if (t.status === 'running') count++;
    }
    return count;
  }

  /** 总任务数 */
  size(): number {
    return this.tasks.size;
  }

  /** 删除任务（仅终态可删，防止误删活跃任务导致状态丢失） */
  delete(taskId: string): void {
    const t = this.tasks.get(taskId);
    if (!t) return;
    if (!isTerminalStatus(t.status)) {
      throw new Error(`TaskRegistry.delete: cannot delete non-terminal task ${taskId}`);
    }
    this.tasks.delete(taskId);
    this.emit({ type: 'delete', taskId, task: t });
  }

  /** 订阅任务事件，返回取消订阅函数 */
  subscribe(sub: Subscriber): () => void {
    this.subscribers.add(sub);
    return () => {
      this.subscribers.delete(sub);
    };
  }

  /** 测试用：重置（生产代码不要调用） */
  resetForTest(): void {
    this.tasks.clear();
    this.subscribers.clear();
  }

  private filterByStatus(status: TaskState['status']): TaskState[] {
    const result: TaskState[] = [];
    for (const t of this.tasks.values()) {
      if (t.status === status) result.push(t);
    }
    return result;
  }

  private emit(event: TaskEvent): void {
    for (const sub of this.subscribers) {
      sub(event);
    }
  }
}

// 单例：全局任务表（与 AgentEngineFactory 同模式：default instance + named class）
const taskRegistry = new TaskRegistryImpl();

export default taskRegistry;
export { TaskRegistryImpl as TaskRegistry };
