/**
 * Command Mode Type Definitions
 */

/**
 * Intent types
 */
export enum IntentType {
  QUERY = "query",
  SEARCH = "search",
  ORGANIZE = "organize",
  EXPORT = "export",
  BATCH = "batch",
  ANALYZE = "analyze",
  CREATE = "create",
  UPDATE = "update",
  UNKNOWN = "unknown",
}

/**
 * Intent analysis result
 */
export interface IntentAnalysis {
  type: IntentType;
  confidence: number;
  entities: Record<string, any>;
  suggestedSkills: string[];
  reasoning: string;
}

/**
 * Execution step
 */
export interface ExecutionStep {
  id: string;
  description: string;
  skill: string;
  params: Record<string, any>;
  dependsOn: string[];
  expectedOutput?: string;
  timeout?: number;
}

/**
 * Execution plan
 */
export interface ExecutionPlan {
  id: string;
  title: string;
  description: string;
  estimatedSteps: number;
  estimatedTime: number;
  steps: ExecutionStep[];
  requiresConfirmation: boolean;
  riskLevel: "low" | "medium" | "high";
}

/**
 * Execution status
 */
export enum ExecutionStatus {
  PENDING = "pending",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
  PAUSED = "paused",
}

/**
 * Execution progress
 */
export interface ExecutionProgress {
  planId: string;
  currentStep: number;
  totalSteps: number;
  currentStepId?: string;
  status: ExecutionStatus;
  startTime: number;
  elapsed: number;
  results: Map<string, any>;
  errors: Array<{
    stepId: string;
    error: string;
    recoverable?: boolean;
  }>;
  queueId?: string;
}

/**
 * Command mode configuration
 */
export interface CommandModeConfig {
  autoConfirm: boolean;
  showThinking: boolean;
  maxConcurrentSteps: number;
  timeout: number;
  retryOnFailure: boolean;
  maxRetries: number;
}
