/**
 * AgentStateMachine — Typed state machine for agent execution status.
 *
 * Guarantees only valid transitions occur. Invalid transitions throw,
 * making state bugs immediately visible during development.
 */
export type AgentStatus = "idle" | "thinking" | "executing" | "error";

const VALID_TRANSITIONS: Record<AgentStatus, AgentStatus[]> = {
  idle: ["thinking", "executing"],
  thinking: ["idle", "executing", "error"],
  executing: ["idle", "thinking", "error"],
  error: ["idle", "thinking", "executing"],
};

export class AgentStateMachine {
  private status: AgentStatus = "idle";
  private currentIteration = 0;
  private lastError?: string;
  private onChange?: (state: { status: AgentStatus; currentIteration: number; lastError?: string }) => void;

  constructor(onChange?: (state: { status: AgentStatus; currentIteration: number; lastError?: string }) => void) {
    this.onChange = onChange;
  }

  /** Set or replace the external state-change callback. */
  setCallback(cb: (state: { status: AgentStatus; currentIteration: number; lastError?: string }) => void): void {
    this.onChange = cb;
  }

  private toObject(): { status: AgentStatus; currentIteration: number; lastError?: string } {
    return {
      status: this.status,
      currentIteration: this.currentIteration,
      ...(this.lastError !== undefined ? { lastError: this.lastError } : {}),
    };
  }

  private emit(): void {
    this.onChange?.(this.toObject());
  }

  /**
   * Transition to a new status.
   * Throws if the transition is not in the valid transitions table.
   */
  transition(to: AgentStatus): void {
    const allowed = VALID_TRANSITIONS[this.status];
    if (!allowed.includes(to)) {
      throw new Error(
        `Invalid AgentState transition: ${this.status} -> ${to} ` +
        `(allowed: ${allowed.join(", ")})`,
      );
    }
    this.status = to;
    if (to !== "error") {
      this.lastError = undefined;
    }
    this.emit();
  }

  /** Update iteration counter and emit state change. */
  setIteration(n: number): void {
    this.currentIteration = n;
    this.emit();
  }

  /** Set error detail (only meaningful when status is "error"). */
  setError(msg: string): void {
    this.lastError = msg;
    this.emit();
  }

  getStatus(): AgentStatus {
    return this.status;
  }

  getIteration(): number {
    return this.currentIteration;
  }

  isIdle(): boolean {
    return this.status === "idle";
  }

  isExecuting(): boolean {
    return this.status === "executing";
  }

  /**
   * Update multiple fields atomically and emit a single change event.
   * Accepts partial fields — status transition validation is applied when
   * status is present.
   */
  update(partial: { status?: AgentStatus; currentIteration?: number; lastError?: string }): void {
    if (partial.status !== undefined && partial.status !== this.status) {
      const allowed = VALID_TRANSITIONS[this.status];
      if (!allowed.includes(partial.status)) {
        throw new Error(
          `Invalid AgentState transition: ${this.status} -> ${partial.status} ` +
          `(allowed: ${allowed.join(", ")})`,
        );
      }
      this.status = partial.status;
      if (partial.status !== "error") {
        this.lastError = undefined;
      }
    }
    if (partial.currentIteration !== undefined) {
      this.currentIteration = partial.currentIteration;
    }
    if (partial.lastError !== undefined) {
      this.lastError = partial.lastError;
    }
    this.emit();
  }

  /**
   * Force status to idle without transition validation.
   * Use only in finally blocks where the machine must return to idle
   * regardless of current state. Preserves iteration counter.
   */
  reset(): void {
    this.status = "idle";
    this.lastError = undefined;
    this.emit();
  }

  /**
   * Full reset including iteration counter.
   * Used when the engine is completely destroyed or reinitialized.
   */
  fullReset(): void {
    this.status = "idle";
    this.currentIteration = 0;
    this.lastError = undefined;
    this.emit();
  }

  /** Snapshot the full state for external consumers (AgentEngine.getState). */
  getState(): { status: AgentStatus; currentIteration: number; lastError?: string } {
    return this.toObject();
  }
}
