
import type { AIMessage } from "./ai";

export type AgentMode = "chat" | "agent";

export interface AgentInput {
  message: string;
  soulId?: string;
  mode?: AgentMode;
  thinking?: boolean;
  conversationHistory?: AIMessage[];
  customInstructions?: string;
  context?: {
    itemId?: number;
    selectedText?: string;
    collectionId?: number;
    /** Research collection ID — agent must pass this to import/write tools */
    researchCollectionId?: number;
    sessionId?: string;
    selectedItems?: number[];
    /**
     * Correlation id for structured logging. Defaults to sessionId when set by
     * the caller; flows through ai.request / tool.invoke / pdf.translate events
     * so a full agent run can be traced in Zotero's Debug Output.
     */
    traceId?: string;
  };
  /** Anchor-Probe 判决器 profile id。声明审计意图；由锚定流程调
   *  anchorProbeJudge.primeSession(sessionId, profile, anchors) 启用判决。
   *  判决器据此 profile 的阈值 / 凭证类型 / 证据分类做偏离 / 孤儿 / 增益三判决。
   *  内置值：'generic'（通用兜底，任意领域）、'academic'（学术审计）。 */
  probeProfile?: string;
  /** Restrict available tools to this allowlist. undefined = all tools based on mode. MCP tools always included. */
  allowedTools?: string[];
  /** Tool IDs the resolved agent auto-approves (from AgentConfig.permissions.autoApprove) */
  agentAutoApprove?: string[];
  /** Tool IDs the resolved agent always requires confirmation (from AgentConfig.permissions.alwaysConfirm) */
  agentAlwaysConfirm?: string[];
  /** Temperature override from resolved agent config. Falls back to ai.temperature pref. */
  agentTemperature?: number;
  /** Override default idle timeout (ms). Research mode uses 600000 (10 min). */
  idleTimeoutMs?: number;
  /** Research mode: disable force synthesis at 95% context, let AI decide when to stop */
  disableForceSynthesis?: boolean;
  /** Skip post-hoc citation/claim verification annotations (research mode).
   *
   * Aggregate kill-switch: when true, ALL three verification layers are skipped.
   * For per-layer control, use the granular flags below (they take precedence
   * over this aggregate when explicitly set). When a granular flag is undefined,
   * it falls back to this aggregate's value. */
  disableVerification?: boolean;
  /** Per-layer overrides. When defined (true/false), takes precedence over
   *  disableVerification for that layer. When undefined, falls back to
   *  disableVerification. Useful for pipelines that want to keep metadata
   *  fabrication detection ON while disabling the (more expensive or
   *  pipeline-redundant) citation/claim layers. */
  disableCitationVerification?: boolean;
  disableClaimVerification?: boolean;
  disableMetadataVerification?: boolean;
  /** Images for vision requests (base64 data URLs) */
  images?: Array<{ type: "image_url"; dataUrl: string }>;
  /** Manually trigger context compression regardless of threshold */
  forceCompress?: boolean;
  /** Preserve abort state across consecutive execute() calls (research multi-phase) */
  preserveCancel?: boolean;
  /** Feature tag forwarded to AIRequest for token usage tracking */
  feature?: string;
  /** Optional callback for in-chat tool approval UI (replaces native dialog).
   *  Called with approvalId — the caller creates a Promise internally and resolves
   *  it via AgentEngine.resolveApproval(). This allows multi-window resolution. */
  onToolApproval?: (skillId: string, argsSummary: string, approvalId: string) => void;
  /** Optional callback for iteration limit continuation prompt.
   *  Called with continuationId — resolved via AgentEngine.resolveContinuation(). */
  onContinuation?: (iterations: number, continuationId: string) => void;
  /** Optional callback to poll for steering messages during execution.
   *  Returns the steering text, or null if none pending. Must be non-blocking. */
  onSteering?: () => string | null;
  /** Callback invoked for each streaming event (content_delta, thinking_delta, tool_call_delta, stream_end) */
  onStream?: (event: {
    type: 'content_delta' | 'thinking_delta' | 'tool_call_delta' | 'stream_end';
    token?: string;
    toolCall?: { id: string; name: string; arguments: string };
  }) => void;
  /** Callback invoked after each agent iteration */
  onIteration?: (iteration: number, info: {
    status: string;
    /** AI thinking/reasoning text from this iteration */
    thinking?: string;
    /** All tool calls executed in this iteration (when status is "executing") */
    tools?: Array<{
      name: string;
      arguments: Record<string, any> | string;
      success?: boolean;
      result?: string;
    }>;
    /** Context compaction occurred */
    compaction?: {
      truncatedCount: number;
      savedChars: number;
    };
    /** Context usage warning (e.g. "context 78%") */
    contextWarning?: string;
  }) => void;
}

export interface AgentOutput {
  content: string;
  actions: AgentAction[];
  /** Intermediate AI thinking texts from each iteration (before tool calls) */
  thinkingSteps?: string[];
  /** Completion timestamps aligned with `thinkingSteps` (ms since epoch). */
  thinkingStepTimestamps?: number[];
  iterations: number;
  soulId: string;
  modelId?: string;
  error?: string;  // Optional error message
  needsMore?: boolean;  // Agent reached iteration limit, awaiting user prompt to continue
  cancelled?: boolean;  // User cancelled the execution
  /** Metadata mismatches detected by MetadataVerifier (titles/years that look
   *  fabricated vs. Zotero records). Populated only when metadata verification
   *  is enabled (the default unless disableMetadataVerification=true or
   *  disableVerification=true). Empty array when nothing flagged or when the
   *  layer was skipped. Callers (e.g. PipelineEngine.buildResult) surface these
   *  as user-visible warnings. */
  metadataMismatches?: Array<{
    itemId: number;
    field: "title" | "year";
    aiSaid: string;
    zoteroSays: string;
    similarity?: number;
  }>;
  /** Verification execution report — surfaces WHICH layers actually ran and
   *  their counts, so users can distinguish "verified" from "not checked".
   *  Absent (undefined) for code paths that don't go through verifyContent
   *  (e.g. pre-existing messages, Deep Research which has its own pipeline). */
  verificationReport?: {
    ran: boolean;  // false when short-circuited (no actions / empty / all skipped)
    citation?: { ran: boolean; total: number; valid: number; flagged: number };
    claim?: { ran: boolean; total: number; verified: number; flagged: number; embeddingUsed: boolean };
    metadata?: { ran: boolean; mismatches: number };
    degraded?: string[];  // human-readable degradation reasons (e.g. "embedding unavailable")
  };
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
  };
}

export interface AgentAction {
  toolCallId: string;
  toolName: string;
  arguments: string;
  result: string;
  success: boolean;
  /** Iteration number when this action was executed */
  iteration?: number;
  /** Pre-execution state for diff display (metadata channel, not sent to AI) */
  _preState?: any;
  /** Sub-agent tool call timeline (metadata channel, not sent to AI) */
  _subTimeline?: any;
  /** When the tool actually completed (ms since epoch). Used for chronological ordering. */
  completedAt?: number;
}

export interface AgentState {
  status: "idle" | "thinking" | "executing" | "error";
  currentIteration: number;
  lastError?: string;
}
