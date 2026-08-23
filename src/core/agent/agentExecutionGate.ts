/**
 * agentExecutionGate — 并发 agent 执行调度器（信号量模式）。
 *
 * 背景（2026-08-23 讨论室全链条审计 P1-8 + 用户 2026-08-23 裁决）：
 * - 旧实现为单链 Promise 队列：任何 engine.execute() hang 住，整条链永久阻塞，
 *   导致讨论室 / 聊天 / research 全部卡死。
 * - 根因不是模型不支持并发（OpenAI/Claude API 均支持多请求并行），而是
 *   LeadeRo 自己把所有 agent 执行收敛成单链。
 * - 并发时会踩坏共享态（AIProviderRegistry.activeProviderId、
 *   permissionManager 的 agent 权限栈 / setActiveSession），因此不能简单去锁，
 *   而是要做"带资源隔离的并发调度器"。
 *
 * 设计：
 * - 信号量（semaphore）控制最大并发槽位，默认 3（对齐 RequestQueue 默认
 *   getSubAgentMaxConcurrent）；不同功能（chat / research / discussion）以及
 *   不同讨论室之间共享同一组槽位。
 * - 每个槽位执行前/后由 AgentEngine.execute() 自身负责 snapshot/restore
 *   AIProviderRegistry.activeProviderId 与 permissionManager 栈态（见
 *   AgentEngine.execute() outer try/finally）。
 * - 失败的任务只释放自身槽位，不阻塞其他槽位（失败不断链）。
 * - 同一 discussion room 内的 turn 仍由 room.running 守卫串行化（对话流
 *   逻辑顺序）；不同 room 之间通过信号量自然并发。
 */

class AgentExecutionGate {
  /** 等待队列 */
  private queue: Array<{
    task: () => Promise<unknown>;
    resolve: (value: unknown) => void;
    reject: (reason: any) => void;
  }> = [];

  /** 当前正在执行的槽位数 */
  private running = 0;

  /** 最大并发槽位 */
  private maxConcurrent: number;

  constructor(maxConcurrent = 3) {
    this.maxConcurrent = maxConcurrent;
  }

  /**
   * 入队执行一个 agent 任务。返回该任务的 Promise，结果与 task 完全一致。
   * 队列 FIFO；槽位可用时立即执行，否则排队等待。
   */
  run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        task,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  /** 当前队列深度（调试/遥测用） */
  get queueLength(): number {
    return this.queue.length;
  }

  /** 当前占用槽位数（调试/遥测用） */
  get runningCount(): number {
    return this.running;
  }

  /** 调整最大并发数（热更新，不影响已排队的任务） */
  setMaxConcurrent(n: number): void {
    this.maxConcurrent = Math.max(1, n);
    this.drain();
  }

  /** 尝试从队列头部取出任务填入空闲槽位 */
  private drain(): void {
    while (this.running < this.maxConcurrent && this.queue.length > 0) {
      const item = this.queue.shift()!;
      this.running++;
      (async () => {
        try {
          const result = await item.task();
          item.resolve(result);
        } catch (e) {
          item.reject(e);
        } finally {
          this.running--;
          // 用 queueMicrotask 而非 setTimeout，避免不必要的宏任务延迟；
          // 同时避免在 finally 同步阶段重入 drain 导致的栈溢出风险。
          queueMicrotask(() => this.drain());
        }
      })();
    }
  }
}

/** 全局单例：chat / research / discussion 共用同一组并发槽。 */
const agentExecutionGate = new AgentExecutionGate(3);
export default agentExecutionGate;
export { agentExecutionGate, AgentExecutionGate };
