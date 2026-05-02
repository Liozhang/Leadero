/**
 * Experience system types for Leadero's cognitive architecture upgrade.
 *
 * Three-layer cognitive loop:
 *   Experience (tool call tracking) -> Metrics (aggregated stats) -> Reflection (self-evaluation)
 */

// ── Error taxonomy ────────────────────────────────────

export type ErrorType =
  | "validation"    // Invalid/missing arguments
  | "timeout"       // Operation exceeded time limit
  | "api_error"     // Upstream AI/search API failure
  | "empty_result"  // Query returned no data (not a hard failure)
  | "rate_limit"    // Rate limited by external service
  | "auth_error"    // Authentication/permission denied
  | "unknown";      // Uncategorized

// ── Experience Log ────────────────────────────────────

export interface ExperienceEntry {
  id: string;
  sessionId: string;
  soulId: string;
  toolId: string;
  inputSummary?: string;
  success: boolean;
  errorType?: ErrorType;
  errorDetail?: string;
  durationMs: number;
  tokensUsed: number;
  resultSize: number;
  sessionContext?: Record<string, unknown>;
  createdAt: number;
}

export interface ExperienceQuery {
  toolId?: string;
  sessionId?: string;
  soulId?: string;
  success?: boolean;
  errorType?: ErrorType;
  limit?: number;
  offset?: number;
  since?: number;
}

// ── Skill Metrics (materialized aggregation) ──────────

export interface SkillMetric {
  toolId: string;
  totalCalls: number;
  successCount: number;
  failCount: number;
  avgDurationMs: number;
  avgResultSize: number;
  totalTokens: number;
  lastCalledAt?: number;
  lastErrorAt?: number;
  dominantError?: string;
  errorPatterns: Array<{ errorType: string; count: number }>;
  contextProfile?: Record<string, { calls: number; successRate: number }>;
  updatedAt: number;
}

// ── Reflection ────────────────────────────────────────

export type ReflectionTrigger = "tool_failure" | "session_end" | "user_correction";

export interface ReflectionEntry {
  id: string;
  sessionId: string;
  soulId: string;
  triggerType: ReflectionTrigger;
  confidence?: number;       // 0.0-1.0 self-assessed confidence
  satisfaction?: number;     // 0.0-1.0 estimated user satisfaction
  issues?: Array<{
    type: string;
    severity: "low" | "medium" | "high";
    detail: string;
  }>;
  improvements?: string[];
  outcomeSummary?: string;
  createdAt: number;
}

// ── Session Strategy ──────────────────────────────────

export interface SessionStrategy {
  id: string;
  soulId: string;
  strategyKey: string;
  patternDesc: string;
  successRate: number;
  sampleCount: number;
  recommendedTools: string[];
  avoidedTools: string[];
  contextHints?: Record<string, unknown>;
  lastUsedAt?: number;
  createdAt: number;
  updatedAt: number;
}

// ── Failure Pattern ───────────────────────────────────

export interface FailurePattern {
  errorType: ErrorType;
  toolIds: string[];
  frequency: number;
  sampleInputs: string[];
  conditions?: Record<string, string>;
  suggestedFix?: string;
  lastObserved: number;
}
