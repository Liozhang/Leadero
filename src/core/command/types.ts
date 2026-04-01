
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

export interface IntentAnalysis {
  type: IntentType;
  confidence: number;
  entities: Record<string, any>;
  suggestedSkills: string[];
  reasoning: string;
}

export interface ExecutionStep {
  id: string;
  description: string;
  skill: string;
  params: Record<string, any>;
  dependsOn: string[];
  expectedOutput?: string;
  timeout?: number;
}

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

export enum ExecutionStatus {
  PENDING = "pending",
  RUNNING = "running",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
  PAUSED = "paused",
}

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

export interface CommandModeConfig {
  autoConfirm: boolean;
  showThinking: boolean;
  maxConcurrentSteps: number;
  timeout: number;
  retryOnFailure: boolean;
  maxRetries: number;
}
