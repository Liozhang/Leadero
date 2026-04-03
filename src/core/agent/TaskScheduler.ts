/**
 * TaskScheduler - Event-driven task/follower scheduler
 *
 * 职责：
 * 1. 监听 agent:follower:created 事件，自动分配执行
 * 2. 定期检查待执行任务（备用机制）
 * 3. 管理并发限制（每个 Leader 最多 5 个 follower）
 * 4. 将 waiting 状态的会话重新入队（依赖满足后）
 *
 * 调度策略：
 * - 事件驱动优先（Zotero.notify）
 * - 轮询作为补充（每 2 秒检查一次）
 * - 先进先出（FIFO）顺序
 */

import AgentSessionManager from "./AgentSessionManager";
import { agentEvents } from "./AgentEventBus";

const POLL_INTERVAL_MS = 2000; // 轮询间隔
const MAX_FOLLOWERS_PER_LEADER = 5;

class TaskScheduler {
  private static instance: TaskScheduler;
  private running = false;
  private pollTimer: number | null = null;
  private cleanupTimer: number | null = null;

  // 绑定的事件处理器（用于取消注册）
  private onFollowerCreatedBound: (event: string, data: any) => void;
  private onTaskCreatedBound: (event: string, data: any) => void;

  private constructor() {
    this.onFollowerCreatedBound = this.handleFollowerCreated.bind(this);
    this.onTaskCreatedBound = this.handleTaskCreated.bind(this);
  }

  static getInstance(): TaskScheduler {
    if (!TaskScheduler.instance) {
      TaskScheduler.instance = new TaskScheduler();
    }
    return TaskScheduler.instance;
  }

  /**
   * 启动调度器
   */
  start(): void {
    if (this.running) {
      console.log("[TaskScheduler] Already running");
      return;
    }

    this.running = true;

    // 注册事件监听
    agentEvents.on("agent:follower:created", this.onFollowerCreatedBound);
    agentEvents.on("task:created", this.onTaskCreatedBound);

    // 启动轮询定时器（备用）
    this.pollTimer = setInterval(() => {
      this.pollAndAssign();
    }, POLL_INTERVAL_MS) as unknown as number;

    // 启动清理定时器（每小时）
    this.cleanupTimer = setInterval(() => {
      this.performCleanup();
    }, 60 * 60 * 1000) as unknown as number;

    console.log("[TaskScheduler] Started");
  }

  /**
   * 停止调度器
   */
  stop(): void {
    if (!this.running) return;

    this.running = false;

    // 取消事件监听
    agentEvents.off("agent:follower:created", this.onFollowerCreatedBound);
    agentEvents.off("task:created", this.onTaskCreatedBound);

    // 清除定时器
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }

    console.log("[TaskScheduler] Stopped");
  }

  /**
   * 处理 follower 创建事件
   */
  private async handleFollowerCreated(event: string, data: { leaderId: string; sessions: any[] }): Promise<void> {
    console.log(`[TaskScheduler] Follower created for leader ${data.leaderId}, count: ${data.sessions.length}`);

    // 尝试立即分配
    for (const sessionId of data.sessions.map((s: any) => s.id)) {
      await this.tryAssignSession(sessionId);
    }
  }

  /**
   * 处理任务创建事件（来自 TaskManager）
   */
  private async handleTaskCreated(event: string, data: { taskId: string; leaderId?: string }): Promise<void> {
    console.log(`[TaskScheduler] Task created: ${data.taskId}`);

    // 如果指定了 leaderId，尝试分配给该 leader
    if (data.leaderId) {
      // TODO: 将 taskId 转换为 agent session（任务需要包装成 follower）
      // 暂时不处理，留待后续 Task-Agent 集成
    } else {
      // 自动分配给任意空闲 leader
      await this.assignToAnyIdleLeader();
    }
  }

  /**
   * 轮询并分配待执行会话
   */
  private async pollAndAssign(): Promise<void> {
    try {
      // 获取所有 queued 状态的会话
      const queuedSessions = await AgentSessionManager.getSessionsByStatus("queued");

      for (const session of queuedSessions) {
        await this.tryAssignSession(session.id);
      }

      // 同时检查 waiting 会话（依赖可能刚满足）
      const waitingSessions = await AgentSessionManager.getSessionsByStatus("waiting");
      for (const session of waitingSessions) {
        await this.tryAssignSession(session.id);
      }
    } catch (error: any) {
      console.error("[TaskScheduler] Poll error:", error.message);
    }
  }

  /**
   * 尝试分配单个会话
   */
  private async tryAssignSession(sessionId: string): Promise<boolean> {
    const session = AgentSessionManager.getSession(sessionId);
    if (!session) return false;

    // 检查状态
    if (session.status !== "queued" && session.status !== "waiting") {
      return false;
    }

    // 检查并发限制
    const leaderRunning = AgentSessionManager.getSessionsByLeader(session.leaderSessionId).filter(
      (s) => s.status === "running"
    ).length;

    if (leaderRunning >= MAX_FOLLOWERS_PER_LEADER) {
      console.log(`[TaskScheduler] Leader ${session.leaderSessionId} at max capacity (${leaderRunning}/${MAX_FOLLOWERS_PER_LEADER})`);
      return false;
    }

    // 尝试分配
    return AgentSessionManager.assignFollower(sessionId);
  }

  /**
   * 分配给任意空闲 Leader
   */
  private async assignToAnyIdleLeader(): Promise<void> {
    // 获取活跃 leaders
    const activeLeaders = AgentSessionManager.getActiveLeaders();

    // 获取所有 queued sessions
    const queuedSessions = await AgentSessionManager.getSessionsByStatus("queued");

    for (const session of queuedSessions) {
      const leaderRunning = AgentSessionManager.getSessionsByLeader(session.leaderSessionId).filter(
        (s) => s.status === "running"
      ).length;

      if (leaderRunning < MAX_FOLLOWERS_PER_LEADER) {
        await AgentSessionManager.assignFollower(session.id);
      }
    }
  }

  /**
   * 执行定期清理
   */
  private async performCleanup(): Promise<void> {
    try {
      const deleted = await AgentSessionManager.cleanupOldSessions(50);
      if (deleted > 0) {
        console.log(`[TaskScheduler] Cleaned up ${deleted} old sessions`);
      }
    } catch (error: any) {
      console.error("[TaskScheduler] Cleanup error:", error.message);
    }
  }

  /**
   * 获取调度器状态（调试用）
   */
  getStatus(): {
    running: boolean;
    pollInterval: number;
    activeLeaders: number;
  } {
    return {
      running: this.running,
      pollInterval: POLL_INTERVAL_MS,
      activeLeaders: AgentSessionManager.getActiveLeaders().size,
    };
  }
}

const taskScheduler = TaskScheduler.getInstance();
export default taskScheduler;
export { TaskScheduler };
