/**
 * Shared interfaces for the AgentEngine ecosystem.
 *
 * Extracted to break circular dependencies between AgentEngine and its
 * dependents (toolExecutor, errorRecovery, etc.) without changing runtime
 * behaviour.
 */

/**
 * Minimal interface for the AgentEngine methods consumed by toolExecutor.
 * toolExecutor.ts should depend on this interface, not the concrete class,
 * to avoid a static cycle: AgentEngine -> toolExecutor -> AgentEngine.
 */
export interface IAgentEngine {
  isCancelled(): boolean;
  isSubAgent?: () => boolean;
  getApprovalUICallback(): any;
  /** Active tool allowlist (phase-restricted). When set, toolExecutor rejects
   *  any builtin tool NOT in this set at dispatch time (H8). MCP tools are
   *  exempt (separately governed). Null/undefined = no restriction. */
  getAllowedTools?: () => Set<string> | null;
}
