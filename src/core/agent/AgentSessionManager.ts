/**
 * AgentSessionManager - Central coordinator for multi-agent sessions
 *
 * 职责：
 * 1. 创建和管理子代理会话生命周期
 * 2. 维护依赖图并检查依赖满足状态
 * 3. 跟踪活跃的子代理实例
 * 4. 广播状态变更事件
 * 5. 清理过期会话
 */

import type {
  AgentSession,
  AgentSessionStatus,
  FollowerConfig,
  FollowerSummary,
  FollowerProgress,
} from "../../types/agentSession";
import { DependencyGraph } from "./DependencyGraph";
import AgentSessionStore from "./AgentSessionStore";
import { FollowerAgent } from "./FollowerAgent";
import { generateUUID } from "../../utils/helpers";
import { agentEvents } from "./AgentEventBus";

class AgentSessionManager {
  private static instance: AgentSessionManager;
  private initialized = false;

  // 内存中的会话缓存
  private sessions: Map<string, AgentSession> = new Map();
  private activeFollowers: Map<string, FollowerAgent> = new Map();

  // 当前执行上下文（由 AgentEngine 在工具执行前设置）
  private currentLeaderId: string | null = null;

  // 依赖图
  private dependencyGraph: DependencyGraph = new DependencyGraph();

  // 清理定时器
  private cleanupInterval: any = null;

  private constructor() {}

  static getInstance(): AgentSessionManager {
    if (!AgentSessionManager.instance) {
      AgentSessionManager.instance = new AgentSessionManager();
    }
    return AgentSessionManager.instance;
  }

  /**
   * 设置/获取当前执行上下文的 leaderId（chat session ID）
   * 由 AgentEngine 在工具执行前设置，用于事件路由
   */
  setCurrentLeaderId(id: string | null): void {
    this.currentLeaderId = id;
  }

  getCurrentLeaderId(): string | null {
    return this.currentLeaderId;
  }

  /**
   * 初始化
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // 初始化数据库
    await AgentSessionStore.initialize();

    // 清理数据库中残留的活跃 session
    await this.cancelStaleSessions();

    // 启动清理定时器（每小时清理过期权限和旧 session）
    this.cleanupInterval = setInterval(() => {
      this.cleanupOldSessions();
      AgentSessionStore.cleanupExpiredPermissions();
    }, 60 * 60 * 1000);

    this.initialized = true;
  }

  /**
   * 将数据库中残留的 queued/waiting/running 状态的 session 标记为 cancelled
   * 直接操作 AgentSessionStore，不经过内存 map（session 未加载到内存）
   */
  private async cancelStaleSessions(): Promise<void> {
    const staleStatuses: AgentSessionStatus[] = ["queued", "waiting", "running"];
    for (const status of staleStatuses) {
      const sessions = await AgentSessionStore.getSessionsByStatus(status);
      for (const session of sessions) {
        try {
          await AgentSessionStore.updateSessionStatus(session.id, "cancelled");
        } catch {
          // Schema migration may fail on first run; ignore
        }
      }
    }
  }

  /**
   * 从数据库加载活跃状态的会话
   * 用于 Zotero 重启后恢复
   */
  private async loadActiveSessions(): Promise<void> {
    const activeStatuses: AgentSessionStatus[] = ["queued", "waiting", "running"];

    for (const status of activeStatuses) {
      const sessions = await AgentSessionStore.getSessionsByStatus(status);
      for (const session of sessions) {
        this.sessions.set(session.id, session);
        this.dependencyGraph.addNode(session);
      }
    }

    // 重建依赖边
    for (const session of this.sessions.values()) {
      for (const depId of session.dependsOn) {
        const depSession = this.sessions.get(depId);
        if (depSession) {
          this.dependencyGraph.addDependency(session.id, depId);
        }
      }
    }

  }

  /**
   * Leader 创建多个子代理
   */
  async spawnFollowers(
    leaderId: string,
    soulId: string,
    configs: FollowerConfig[]
  ): Promise<AgentSession[]> {
    if (configs.length > 5) {
      throw new Error(`Maximum 5 concurrent followers allowed, got ${configs.length}`);
    }

    // 1. 批量创建会话（先使用原始 dependsOn 字段存储缩写）
    const sessions = await AgentSessionStore.createSessions(leaderId, soulId, configs);

    // 2. 构建 abbreviation -> session.id 映射
    const abbrevToId = new Map<string, string>();
    for (const session of sessions) {
      abbrevToId.set(session.abbreviation, session.id);
    }

    // 3. 解析依赖：将 config 中的缩写转换为实际 session ID，并更新数据库
    for (let i = 0; i < sessions.length; i++) {
      const session = sessions[i];
      const config = configs[i];

      if (config.dependsOn && config.dependsOn.length > 0) {
        const resolvedIds = config.dependsOn
          .map(abbrev => abbrevToId.get(abbrev))
          .filter((id): id is string => id !== undefined);

        if (resolvedIds.length !== config.dependsOn.length) {
          const missing = config.dependsOn.filter(abbrev => !abbrevToId.has(abbrev));
          // Unresolved dependencies silently skipped
        }

        session.dependsOn = resolvedIds;
        // 持久化解析后的依赖 ID
        await AgentSessionStore.updateSessionDependencies(session.id, resolvedIds);
      } else {
        session.dependsOn = [];
      }
    }

    // 4. 添加到内存缓存和依赖图
    for (const session of sessions) {
      this.sessions.set(session.id, session);
      this.dependencyGraph.addNode(session);
    }

    // 5. 建立依赖图边（使用解析后的 ID）
    for (const session of sessions) {
      for (const depId of session.dependsOn) {
        this.dependencyGraph.addDependency(session.id, depId);
      }
    }

    // 广播创建事件
    this.broadcast("agent:follower:created", { leaderId, sessions });

    return sessions;
  }

  /**
   * 获取单个会话
   */
  getSession(id: string): AgentSession | undefined {
    return this.sessions.get(id);
  }

  /**
   * 获取 Leader 的所有子代理
   */
  getSessionsByLeader(leaderId: string): AgentSession[] {
    const result: AgentSession[] = [];
    for (const session of this.sessions.values()) {
      if (session.leaderSessionId === leaderId) {
        result.push(session);
      }
    }
    return result;
  }

  /**
   * 获取活跃的 Leader 会话（有正在运行的 follower 的 leader）
   */
  getActiveLeaders(): Set<string> {
    const leaders = new Set<string>();
    for (const session of this.sessions.values()) {
      if (session.status === "running") {
        leaders.add(session.leaderSessionId);
      }
    }
    return leaders;
  }

  /**
   * 获取就绪的子代理（依赖已满足）
   */
  getReadyFollowers(): AgentSession[] {
    const completedIds = new Set<string>();
    for (const session of this.sessions.values()) {
      if (session.status === "completed" ||
          session.status === "failed" ||
          session.status === "timeout" ||
          session.status === "cancelled") {
        completedIds.add(session.id);
      }
    }
    return this.dependencyGraph.getReadyNodes(completedIds);
  }

  /**
   * 分配 Follower 执行
   * 由 TaskScheduler 或 Leader 直接调用
   */
  async assignFollower(sessionId: string): Promise<boolean> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      // Session not found in memory
      return false;
    }

    // 检查是否已经在运行
    if (session.status === "running") {
      // Session already running
      return false;
    }

    // 检查依赖
    const completedIds = new Set<string>();
    for (const s of this.sessions.values()) {
      if (s.status === "completed") {
        completedIds.add(s.id);
      }
    }

    const dependencies = this.dependencyGraph.getDependencies(sessionId);
    const unmetDeps = dependencies.filter((dep) => !completedIds.has(dep.id));

    if (unmetDeps.length > 0) {
      // 依赖未满足，进入 waiting 状态
      await this.updateSessionStatus(sessionId, "waiting");
      return false;
    }

    // 创建并启动 FollowerAgent
    return this.startFollower(session);
  }

  /**
   * 启动子代理执行
   */
  private startFollower(session: AgentSession): boolean {
    // 检查并发限制（每个 Leader 最多 5 个）
    const leaderRunning = this.getSessionsByLeader(session.leaderSessionId).filter(
      (s) => s.status === "running"
    ).length;

    if (leaderRunning >= 5) {
      // Max followers reached
      return false;
    }

    // 创建 FollowerAgent
    const follower = new FollowerAgent(
      session,
      {
        onProgress: (progress) => this.handleProgress(session.id, progress),
        onComplete: (result) => this.handleCompletion(session.id, result),
        onError: (error) => this.handleError(session.id, error),
      }
    );

    this.activeFollowers.set(session.id, follower);
    this.updateSessionStatus(session.id, "running");

    // 异步执行
    follower.run().catch((err) => {
      // Follower crashed
      this.handleError(session.id, { error: err.message, retryCount: 0 });
    });

    return true;
  }

  /**
   * 处理进度更新
   */
  private handleProgress(sessionId: string, progress: FollowerProgress): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.currentIteration = progress.currentStep;
    this.broadcast("agent:follower:progress", {
      sessionId,
      progress,
    });

    // 通知 Leader 更新 UI
    this.broadcast("agent:leader:followerUpdate", {
      leaderId: session.leaderSessionId,
      summary: this.getFollowerSummary(session.leaderSessionId),
    });
  }

  /**
   * 处理执行完成
   */
  private async handleCompletion(sessionId: string, result: any): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    this.activeFollowers.delete(sessionId);

    await this.updateSessionStatus(sessionId, "completed", { result });

    // 检查依赖此会话的其他会话是否可以启动
    await this.checkAndUpdateDependencies();

    // 广播更新
    this.broadcast("agent:leader:followerUpdate", {
      leaderId: session.leaderSessionId,
      summary: this.getFollowerSummary(session.leaderSessionId),
    });
  }

  /**
   * 处理执行错误
   */
  private async handleError(sessionId: string, errorInfo: { error: string; retryCount: number }): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    this.activeFollowers.delete(sessionId);

    const shouldRetry = errorInfo.retryCount < 3;
    const newStatus: AgentSessionStatus = shouldRetry ? "queued" : "failed";

    await this.updateSessionStatus(sessionId, newStatus, {
      error: {
        type: "execution",
        message: errorInfo.error,
        retryCount: errorInfo.retryCount,
      },
    });

    // 重试逻辑
    if (shouldRetry) {
      // Retrying session
      setTimeout(() => {
        this.assignFollower(sessionId);
      }, this.calculateBackoff(errorInfo.retryCount));
    } else {
      this.broadcast("agent:leader:followerUpdate", {
        leaderId: session.leaderSessionId,
        summary: this.getFollowerSummary(session.leaderSessionId),
      });
    }
  }

  /**
   * 检查并更新依赖状态
   * 将依赖已满足的 waiting 会话改为 queued
   */
  private async checkAndUpdateDependencies(): Promise<void> {
    const completedIds = new Set<string>();
    for (const session of this.sessions.values()) {
      if (session.status === "completed") {
        completedIds.add(session.id);
      }
    }

    for (const session of this.sessions.values()) {
      if (session.status !== "waiting") continue;

      const dependencies = this.dependencyGraph.getDependencies(session.id);
      const allMet = dependencies.every((dep) => completedIds.has(dep.id));

      if (allMet) {
        await this.updateSessionStatus(session.id, "queued");
      }
    }
  }

  /**
   * 更新会话状态（内存 + 数据库 + 广播）
   * 由 FollowerAgent 调用
   */
  async updateSessionStatus(
    sessionId: string,
    status: AgentSessionStatus,
    updates: Partial<AgentSession> = {}
  ): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.status = status;
    Object.assign(session, updates);

    // 更新数据库
    await AgentSessionStore.updateSessionStatus(sessionId, status, updates);

    // 广播事件
    this.broadcast("agent:follower:statusChanged", {
      sessionId,
      status,
      updates,
    });

    // 通知 Leader
    this.broadcast("agent:leader:followerUpdate", {
      leaderId: session.leaderSessionId,
      summary: this.getFollowerSummary(session.leaderSessionId),
    });
  }

  /**
   * 更新会话当前迭代次数
   */
  async updateIteration(sessionId: string, iteration: number): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.currentIteration = iteration;
    await AgentSessionStore.updateIteration(sessionId, iteration);
  }

  /**
   * 获取 Leader 的子代理汇总
   */
  getFollowerSummary(leaderId: string): FollowerSummary[] {
    return this.getSessionsByLeader(leaderId).map((s) => ({
      id: s.id,
      name: s.name,
      abbreviation: s.abbreviation,
      status: s.status,
      progress: s.result
        ? undefined
        : {
            sessionId: s.id,
            currentStep: s.currentIteration,
            totalSteps: s.maxIterations,
            lastAction: s.status === "running" ? "执行中" : undefined,
          },
      result: s.result
        ? {
            success: s.result.success,
            output: s.result.output,
            iterations: s.result.iterations,
          }
        : undefined,
      error: s.error
        ? {
            type: s.error.type === "timeout" ? "timeout" : s.error.type === "cancelled" ? "cancelled" : "execution",
            message: s.error.message,
            retryCount: s.error.retryCount,
          }
        : undefined,
    }));
  }

  /**
   * 取消 Leader 的所有子代理
   */
  cancelAllFollowers(leaderId: string): void {
    const sessions = this.getSessionsByLeader(leaderId);
    for (const session of sessions) {
      if (session.status === "running" || session.status === "waiting" || session.status === "queued") {
        const follower = this.activeFollowers.get(session.id);
        follower?.cancel();
      }
    }
  }

  /**
   * 根据状态获取会话列表
   */
  getSessionsByStatus(status: AgentSessionStatus): AgentSession[] {
    const result: AgentSession[] = [];
    for (const session of this.sessions.values()) {
      if (session.status === status) {
        result.push(session);
      }
    }
    return result;
  }

  /**
   * 清理旧会话（公开给 TaskScheduler）
   * @param limit 最多删除数量（默认 50）
   */
  async cleanupOldSessions(limit: number = 50): Promise<number> {
    const deleted = await AgentSessionStore.cleanupOldSessions(limit);
    if (deleted > 0) {
      // Old sessions cleaned
    }
    return deleted;
  }

  /**
   * 计算指数退避延迟
   */
  private calculateBackoff(attempt: number): number {
    const baseDelay = 1000;
    const exp = Math.min(attempt, 10);
    const delay = baseDelay * Math.pow(2, exp);
    const jitter = Math.random() * 0.3 * delay;
    return Math.floor(delay + jitter);
  }

  /**
   * 广播事件
   */
  private broadcast(event: string, data: any): void {
    agentEvents.emit(event, data);
  }

  /**
   * 销毁
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    // Cancel all running followers
    for (const [sessionId, follower] of this.activeFollowers) {
      try {
        follower.cancel();
      } catch (e) {
        // Ignore cancellation errors during shutdown
      }
    }
    this.activeFollowers.clear();
    this.sessions.clear();
    this.dependencyGraph.clear();
  }
}

const agentSessionManager = AgentSessionManager.getInstance();
export default agentSessionManager;
export { AgentSessionManager };
