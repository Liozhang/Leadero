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
 * - 事件驱动优先
 * - 轮询作为补充（每 2 秒检查一次）
 * - 先进先出（FIFO）顺序
 */

import agentSessionManager from "./AgentSessionManager";
import { agentEvents } from "./AgentEventBus";

const POLL_INTERVAL_MS = 2000;
const MAX_FOLLOWERS_PER_LEADER = 5;

class TaskScheduler {
  private static instance: TaskScheduler;
  private running = false;
  private pollTimer: number | null = null;
  private cleanupTimer: number | null = null;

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

  start(): void {
    if (this.running) return;

    this.running = true;

    agentEvents.on("agent:follower:created", this.onFollowerCreatedBound);
    agentEvents.on("task:created", this.onTaskCreatedBound);

    this.pollTimer = setInterval(() => {
      this.pollAndAssign();
    }, POLL_INTERVAL_MS) as unknown as number;

    this.cleanupTimer = setInterval(() => {
      this.performCleanup();
    }, 60 * 60 * 1000) as unknown as number;
  }

  stop(): void {
    if (!this.running) return;

    this.running = false;

    agentEvents.off("agent:follower:created", this.onFollowerCreatedBound);
    agentEvents.off("task:created", this.onTaskCreatedBound);

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  private async handleFollowerCreated(event: string, data: { leaderId: string; sessions: any[] }): Promise<void> {
    for (const sessionId of data.sessions.map((s: any) => s.id)) {
      await this.tryAssignSession(sessionId);
    }
  }

  private async handleTaskCreated(event: string, data: { taskId: string; leaderId?: string }): Promise<void> {
    if (data.leaderId) {
      // TODO: Task-Agent integration
    } else {
      await this.assignToAnyIdleLeader();
    }
  }

  private async pollAndAssign(): Promise<void> {
    try {
      const queuedSessions = agentSessionManager.getSessionsByStatus("queued");
      for (const session of queuedSessions) {
        await this.tryAssignSession(session.id);
      }

      const waitingSessions = agentSessionManager.getSessionsByStatus("waiting");
      for (const session of waitingSessions) {
        await this.tryAssignSession(session.id);
      }
    } catch {
      // Poll errors are non-fatal
    }
  }

  private async tryAssignSession(sessionId: string): Promise<boolean> {
    const session = agentSessionManager.getSession(sessionId);
    if (!session) return false;

    if (session.status !== "queued" && session.status !== "waiting") {
      return false;
    }

    const leaderRunning = agentSessionManager.getSessionsByLeader(session.leaderSessionId).filter(
      (s) => s.status === "running"
    ).length;

    if (leaderRunning >= MAX_FOLLOWERS_PER_LEADER) {
      return false;
    }

    return agentSessionManager.assignFollower(sessionId);
  }

  private async assignToAnyIdleLeader(): Promise<void> {
    const queuedSessions = agentSessionManager.getSessionsByStatus("queued");

    for (const session of queuedSessions) {
      const leaderRunning = agentSessionManager.getSessionsByLeader(session.leaderSessionId).filter(
        (s) => s.status === "running"
      ).length;

      if (leaderRunning < MAX_FOLLOWERS_PER_LEADER) {
        await agentSessionManager.assignFollower(session.id);
      }
    }
  }

  private async performCleanup(): Promise<void> {
    try {
      await agentSessionManager.cleanupOldSessions(50);
    } catch {
      // Cleanup errors are non-fatal
    }
  }

  getStatus(): {
    running: boolean;
    pollInterval: number;
  } {
    return {
      running: this.running,
      pollInterval: POLL_INTERVAL_MS,
    };
  }
}

const taskScheduler = TaskScheduler.getInstance();
export default taskScheduler;
export { TaskScheduler };
