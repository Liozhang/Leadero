/**
 * Agent Session Types - Multi-agent collaboration system
 *
 * Sub-agent (Follower) session state management and data models
 */

import type { AgentAction } from "./agent";

export type { AgentAction };

export type AgentSessionStatus =
  | "queued"      // Created, waiting for assignment
  | "waiting"     // Waiting for dependencies to complete
  | "running"     // Currently executing
  | "completed"   // Executed successfully
  | "failed"      // Execution failed (max retries exceeded)
  | "timeout"     // Execution timed out
  | "cancelled";  // Cancelled by user

export interface AgentSession {
  // Identification
  id: string;                    // UUID v4
  leaderSessionId: string;       // Parent Leader session ID
  soulId: string;                // Associated Soul ID

  // Task description
  name: string;                  // Sub-agent display name (e.g. "researcher")
  abbreviation: string;          // Task abbreviation (for UI display, e.g. "lit-review")
  prompt: string;                // Original task description

  // Execution state
  status: AgentSessionStatus;
  currentIteration: number;
  maxIterations: number;

  // Dependencies
  dependsOn: string[];               // List of dependency session IDs
  dependsOnMet: Set<string>;         // Met dependencies (tracked at runtime, serialized to array)

  // Execution result
  result?: FollowerResult;

  // Error information
  error?: AgentSessionError;

  // Timestamps
  createdAt: number;
  startedAt?: number;
  completedAt?: number;

  // Configuration
  assignedModel?: string;        // Assigned model (optional)
  metadata: Record<string, any>; // Extended metadata
}

export interface AgentSessionError {
  type: "execution" | "timeout" | "cancelled" | "validation";
  message: string;
  retryCount: number;          // Number of retries (0-3)
  lastErrorAt?: number;
}

export interface FollowerResult {
  success: boolean;
  output: string;                // Final answer summary (within 200 chars)
  fullContent: string;           // Full answer content
  actions: AgentAction[];        // Tool calls executed
  iterations: number;            // Actual iteration count
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
  };
  logs: FollowerLogEntry[];      // Execution logs (for debugging)
}

export interface FollowerLogEntry {
  timestamp: number;
  iteration: number;
  type: "thought" | "tool_call" | "tool_result" | "final" | "error";
  content: string;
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

// For serializing Set
export interface SerializedDependencies {
  dependsOn: string[];
  dependsOnMet: string[];
}
