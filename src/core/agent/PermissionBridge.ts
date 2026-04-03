/**
 * PermissionBridge - Routes subagent tool permission requests to Leader UI
 *
 * 设计：
 * 1. Follower 调用 requestPermission() 创建审批请求
 * 2. 请求存入数据库，并广播 agent:permission:request 事件
 * 3. Leader UI 监听该事件，显示确认窗口
 * 4. 用户审批后，Leader 调用 submitDecision()
 * 5. PermissionBridge 通过 Promise resolve 返回结果
 *
 * 特性：
 * - 去重：相同工具+参数 5 分钟内不重复弹窗
 * - 超时：60 秒未审批自动拒绝
 * - 批量：支持 "全部批准"/"全部拒绝"
 */

import type { PermissionRequest, PermissionDecision } from "../../types/agentSession";
import { agentEvents } from "./AgentEventBus";

class PermissionBridge {
  private static instance: PermissionBridge;
  private pendingRequests: Map<string, PermissionRequest> = new Map();
  private decisionCallbacks: Map<string, (decision: PermissionDecision) => void> = new Map();
  private recentDecisions: Map<string, PermissionDecision> = new Map(); // 去重缓存

  private constructor() {}

  static getInstance(): PermissionBridge {
    if (!PermissionBridge.instance) {
      PermissionBridge.instance = new PermissionBridge();
    }
    return PermissionBridge.instance;
  }

  /**
   * Follower 请求工具执行权限
   * @returns Promise 在用户审批或超时后 resolve
   */
  async requestPermission(
    followerId: string,
    leaderSessionId: string,
    toolName: string,
    toolArgs: Record<string, any>
  ): Promise<PermissionDecision> {
    // 去重检查：相同工具+参数，5 分钟内
    const dedupKey = `${followerId}:${toolName}:${JSON.stringify(toolArgs)}`;
    const cached = this.recentDecisions.get(dedupKey);
    if (cached && cached.behavior !== "timeout") {
      return cached;
    }

    const requestId = this.generateUUID();
    const now = Date.now();
    const timeoutAt = now + 60000; // 60 秒超时

    const request: PermissionRequest = {
      id: requestId,
      followerId,
      leaderSessionId,
      toolName,
      arguments: toolArgs,
      createdAt: now,
      timeoutAt,
    };

    // 存储到数据库
    await this.persistRequest(request);

    // 注册回调
    return new Promise((resolve) => {
      this.pendingRequests.set(requestId, request);
      this.decisionCallbacks.set(requestId, resolve);

      // 广播事件给 Leader UI
      agentEvents.emit("agent:permission:request", request);

      // 设置超时
      setTimeout(() => {
        if (this.decisionCallbacks.has(requestId)) {
          const timeoutDecision: PermissionDecision = {
            behavior: "timeout",
            reason: "审批超时，自动拒绝",
            requestId,
          };
          this.decisionCallbacks.get(requestId)!(timeoutDecision);
          this.cleanup(requestId);
        }
      }, 60000);
    });
  }

  /**
   * Leader UI 提交审批结果
   */
  submitDecision(requestId: string, decision: PermissionDecision): void {
    const callback = this.decisionCallbacks.get(requestId);
    if (callback) {
      callback(decision);
      // 缓存决策结果（用于去重）
      this.recentDecisions.set(requestId, decision);
      // 5 分钟后移除缓存
      setTimeout(() => this.recentDecisions.delete(requestId), 5 * 60 * 1000);
    }
    this.cleanup(requestId);
  }

  /**
   * 批量审批
   */
  submitBatchDecisions(
    requestIds: string[],
    decision: Omit<PermissionDecision, "requestId">
  ): void {
    for (const requestId of requestIds) {
      this.submitDecision(requestId, { ...decision, requestId });
    }
  }

  /**
   * 获取 Leader 的待审批请求
   */
  async getPendingRequests(leaderSessionId: string): Promise<PermissionRequest[]> {
    const rows = (await Zotero.DB.queryAsync(
      `
        SELECT * FROM zotero_claw_agent_permissions
        WHERE leader_session_id = ? AND status = 'pending' AND timeout_at > ?
        ORDER BY created_at ASC
      `,
      [leaderSessionId, Date.now()]
    )) as any[];

    return (rows || []).map((row) => ({
      id: row.id,
      followerId: row.follower_id,
      leaderSessionId: row.leader_session_id,
      toolName: row.tool_name,
      arguments: JSON.parse(row.tool_arguments || "{}"),
      createdAt: row.created_at,
      timeoutAt: row.timeout_at,
    }));
  }

  /**
   * 持久化请求到数据库
   */
  private async persistRequest(request: PermissionRequest): Promise<void> {
    await Zotero.DB.queryAsync(
      `
        INSERT INTO zotero_claw_agent_permissions
          (id, session_id, leader_session_id, follower_id, tool_name, tool_arguments,
           status, timeout_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        request.id,
        request.followerId, // session_id = followerId
        request.leaderSessionId,
        request.followerId,
        request.toolName,
        JSON.stringify(request.arguments),
        "pending",
        request.timeoutAt,
        request.createdAt,
      ]
    );
  }

  /**
   * 清理资源
   */
  private cleanup(requestId: string): void {
    this.pendingRequests.delete(requestId);
    this.decisionCallbacks.delete(requestId);
  }

  private generateUUID(): string {
    return `perm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

const permissionBridge = PermissionBridge.getInstance();
export default permissionBridge;
export { PermissionBridge };
