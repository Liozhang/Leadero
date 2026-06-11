/**
 * AgentApprovalManager — Centralized approval/continuation Promise resolution.
 *
 * These Maps are the single source of truth for pending Promise resolvers.
 * Bridges no longer store their own Maps — they call resolveApproval /
 * resolveContinuation, so approval can be resolved from any window
 * (sidebar or chat window).
 */
export class AgentApprovalManager {
  private pendingApprovals = new Map<string, { resolve: (decision: string) => void }>();
  private pendingContinuations = new Map<string, { resolve: (shouldContinue: boolean) => void }>();
  private pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /** Clear the timer associated with an approval/continuation ID, if any. */
  private clearTimer(id: string): void {
    const timer = this.pendingTimers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.pendingTimers.delete(id);
    }
  }

  /** Store a pending approval resolver. Called by the wrapped callback inside execute(). */
  requestApproval(id: string, resolve: (decision: string) => void, timer?: ReturnType<typeof setTimeout>): void {
    if (timer !== undefined) this.pendingTimers.set(id, timer);
    this.pendingApprovals.set(id, { resolve });
  }

  /** Resolve a pending approval by ID. Called by any bridge's handleApproval handler. */
  resolveApproval(id: string, decision: string): void {
    const pending = this.pendingApprovals.get(id);
    if (pending) {
      this.clearTimer(id);
      this.pendingApprovals.delete(id);
      pending.resolve(decision);
    }
  }

  /** Store a pending continuation resolver. */
  requestContinuation(id: string, resolve: (shouldContinue: boolean) => void, timer?: ReturnType<typeof setTimeout>): void {
    if (timer !== undefined) this.pendingTimers.set(id, timer);
    this.pendingContinuations.set(id, { resolve });
  }

  /** Resolve a pending continuation by ID. */
  resolveContinuation(id: string, shouldContinue: boolean): void {
    const pending = this.pendingContinuations.get(id);
    if (pending) {
      this.clearTimer(id);
      this.pendingContinuations.delete(id);
      pending.resolve(shouldContinue);
    }
  }

  /** Block all pending approvals and reject all continuations. Called on cancel/destroy. */
  clearAll(): void {
    for (const [id] of this.pendingApprovals) this.clearTimer(id);
    for (const [, { resolve }] of this.pendingApprovals) resolve('block');
    this.pendingApprovals.clear();
    for (const [id] of this.pendingContinuations) this.clearTimer(id);
    for (const [, { resolve }] of this.pendingContinuations) resolve(false);
    this.pendingContinuations.clear();
  }
}
