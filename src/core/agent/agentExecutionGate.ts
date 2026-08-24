/**
 * agentExecutionGate — 全局 agent 执行队列（FIFO 串行；失败不断队）。
 *
 * 为什么是串行而不是并发（2026-08-24 复审裁决，推翻此前的并发 3 设计）：
 * AgentEngine.execute() 对共享全局态是「快照 → 改写 → finally 恢复」模式
 * （registry.setActive / permissionManager.setActiveSession），该模式只在
 * 严格串行下正确——两个 execute 交错时后者快照到前者改过的值，恢复链走完
 * 全局态停在错误值；执行循环中途还会经 AIProviderRegistry.getActive() 读
 * 全局选模型。曾试过放宽为信号量并发 3，前提是「execute 自身负责隔离」，
 * 复审证实该前提不成立（AgentEngine.ts outer try/finally 只是快照恢复，
 * 不是并发隔离），已回退。hang 风险由三层超时兜底：讨论轮 idleTimeoutMs、
 * 主持人一次性调用超时+cancelExecution、聊天引擎 idle 计时器。
 *
 * 若未来要做真并发，前置条件是资源隔离改造：provider 局部解析贯穿执行链、
 * 权限栈按调用传 session、reader sidebar 状态移出共享 finally——在那之前
 * maxConcurrent 必须保持 1（setMaxConcurrent 仅留给隔离改造完成后使用）。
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
          // 直接近位补位而非 queueMicrotask：Zotero 引导作用域没有该全局
          // （2026-08-24 实机 ReferenceError ×3）。重入安全：每个任务的同步
          // 段到首个 await 即挂起，drain 的重入深度有界，不会栈溢出
          this.drain();
        }
      })();
    }
  }
}

/** 全局单例：chat / research / discussion 共用同一条执行队列（见头注释）。 */
const agentExecutionGate = new AgentExecutionGate(1);
export default agentExecutionGate;
export { agentExecutionGate, AgentExecutionGate };
