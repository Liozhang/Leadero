/**
 * Agent Session Types - Multi-agent collaboration system
 *
 * 子代理（Follower）会话状态管理与数据模型
 */

export type AgentSessionStatus =
  | "queued"      // 已创建，等待分配
  | "waiting"     // 等待依赖完成
  | "running"     // 正在执行
  | "completed"   // 执行成功
  | "failed"      // 执行失败（超过重试次数）
  | "timeout"     // 执行超时
  | "cancelled";  // 用户取消

export type AgentPermissionStatus =
  | "pending"    // 等待审批
  | "approved"   // 已批准
  | "denied"     // 已拒绝
  | "timeout";   // 审批超时

export interface AgentSession {
  // 标识
  id: string;                    // UUID v4
  leaderSessionId: string;       // 所属 Leader 会话 ID
  soulId: string;                // 关联的 Soul ID

  // 任务描述
  name: string;                  // 子代理显示名称（如 "researcher"）
  abbreviation: string;          // 任务缩写（用于 UI 显示，如 "文献调研"）
  prompt: string;                // 原始任务描述

  // 执行状态
  status: AgentSessionStatus;
  currentIteration: number;
  maxIterations: number;

  // 依赖关系
  dependsOn: string[];               // 依赖的会话 ID 列表
  dependsOnMet: Set<string>;         // 已满足的依赖（运行时跟踪，序列化时转为数组）

  // 执行结果
  result?: FollowerResult;

  // 错误信息
  error?: AgentSessionError;

  // 时间戳
  createdAt: number;
  startedAt?: number;
  completedAt?: number;

  // 配置
  assignedModel?: string;        // 指定的模型（可选）
  metadata: Record<string, any>; // 扩展元数据
}

export interface AgentSessionError {
  type: "execution" | "timeout" | "cancelled" | "validation";
  message: string;
  retryCount: number;          // 已重试次数（0-3）
  lastErrorAt?: number;
}

export interface FollowerResult {
  success: boolean;
  output: string;                // 最终回答摘要（200 字符内）
  fullContent: string;           // 完整回答内容
  actions: AgentAction[];        // 执行过的工具调用
  iterations: number;            // 实际迭代次数
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
  };
  logs: FollowerLogEntry[];      // 执行日志（用于调试）
}

export interface FollowerLogEntry {
  timestamp: number;
  iteration: number;
  type: "thought" | "tool_call" | "tool_result" | "final" | "error";
  content: string;
}

export interface AgentAction {
  toolCallId: string;
  toolName: string;
  arguments: Record<string, any>;
  result: string;
  success: boolean;
  /** Iteration number when this action was executed */
  iteration?: number;
}

export interface FollowerProgress {
  sessionId: string;
  currentStep: number;
  totalSteps?: number;
  lastAction?: string;
}

export interface FollowerSummary {
  id: string;
  name: string;
  abbreviation: string;
  status: AgentSessionStatus;
  progress?: FollowerProgress;
  result?: {
    success: boolean;
    output: string;
    iterations: number;
  };
  error?: {
    type: "execution" | "timeout" | "cancelled";
    message: string;
    retryCount: number;
  };
}

export interface FollowerConfig {
  name: string;
  abbreviation: string;
  prompt: string;
  dependsOn?: string[];
  model?: string;
}

export interface PermissionRequest {
  id: string;
  followerId: string;
  leaderSessionId: string;
  toolName: string;
  arguments: Record<string, any>;
  createdAt: number;
  timeoutAt: number;
}

export interface PermissionDecision {
  behavior: "allow" | "deny" | "timeout";
  reason?: string;
  requestId: string;
}

// 用于序列化 Set
export interface SerializedDependencies {
  dependsOn: string[];
  dependsOnMet: string[];
}
