/**
 * ConcurrencyQueue — 全局子 agent 并发控制器。
 *
 * - 上限从 pref 动态读取（与 RequestQueue 共享同一 pref）
 * - 超出时 FIFO 排队
 * - running/pending 计数供 TaskRegistry 状态查询
 *
 * 不持久化：进程重启后所有 pending 任务丢失（acceptable，用户可重试）。
 */

import { getSubAgentMaxConcurrent } from './constants';

interface QueueEntry<T> {
  taskId: string;
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

class ConcurrencyQueueImpl {
  private running = new Set<string>();
  private pending: QueueEntry<unknown>[] = [];

  /**
   * 排队执行任务。
   * - 当前 running 数 < pref 上限：立即执行
   * - 否则进入 FIFO 队列
   */
  enqueue<T>(taskId: string, run: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const entry: QueueEntry<T> = { taskId, run, resolve, reject };
      if (this.running.size < getSubAgentMaxConcurrent()) {
        this.start(entry);
      } else {
        this.pending.push(entry as QueueEntry<unknown>);
      }
    });
  }

  /** 当前 running 任务数 */
  runningCount(): number {
    return this.running.size;
  }

  /** 当前 pending（排队中）任务数 */
  pendingCount(): number {
    return this.pending.length;
  }

  /**
   * 查询任务的排队位置。
   * 返回 -1 表示任务正在 running 或不在队列中。
   * 返回 ≥0 表示在 pending 队列中的索引位置。
   */
  getQueuePosition(taskId: string): number {
    if (this.running.has(taskId)) return -1;
    return this.pending.findIndex(e => e.taskId === taskId);
  }

  private start<T>(entry: QueueEntry<T>): void {
    this.running.add(entry.taskId);
    void Promise.resolve()
      .then(() => entry.run())
      .then(
        (result) => {
          this.running.delete(entry.taskId);
          entry.resolve(result);
          this.drainNext();
        },
        (error) => {
          this.running.delete(entry.taskId);
          entry.reject(error);
          this.drainNext();
        },
      );
  }

  private drainNext(): void {
    if (this.pending.length === 0) return;
    // 每次重新读 pref（用户可能调了设置）
    if (this.running.size >= getSubAgentMaxConcurrent()) return;
    const next = this.pending.shift();
    if (!next) return;
    this.start(next as QueueEntry<unknown>);
    // L-5: keep draining — after the user RAISES the concurrency limit there
    // are free slots and previously-queued tasks should start immediately,
    // not wait for a running task to finish (drainNext used to be called only
    // from completion callbacks).
    this.drainNext();
  }
}

export { ConcurrencyQueueImpl as ConcurrencyQueue };
