/**
 * AgentInterruptManager — Human-in-the-Loop interrupt coordination.
 *
 * Singleton that bridges AgentExecutionLoop (backend) ↔ Bridge (frontend).
 * When the agent is about to execute a high-risk tool call, the loop calls
 * requestInterrupt() which returns a Promise. The bridge resolves the Promise
 * when the user clicks Approve / Reject in the UI.
 *
 * Decision types:
 *   - approve: proceed with the original tool calls
 *   - reject:  block the tool calls; inject [permission_denied] results
 *   - edit:    (Phase 2.5) replace tool call arguments with user-edited ones
 *   - respond: (Phase 2.5) inject a user message instead of executing tools
 *
 * Interrupt policy (Layer 4 whitebox):
 *   - Default: write tools + sub-agent dispatch always interrupt; everything
 *     else auto-approves.
 *   - Per-phase override: PipelinePhaseRunner can call setPolicy(sessionId, policy)
 *     before agent.execute() to add `require` (force interrupt) or `allow`
 *     (force auto-approve) lists for specific tools. The override is cleared
 *     after the phase completes.
 */

import { agentEvents, STREAM_EVENTS } from "./AgentEventBus";
import { SUB_AGENT_DISALLOWED_TOOLS } from "./subAgentConstants";
import { ToolManager } from "../tool/ToolManager";
import MemoryStore from "../memory/MemoryStore";

// ── Types ──────────────────────────────────────────────────────────────────

export interface ToolCallRef {
  id: string;
  name: string;
  arguments: string;
}

export interface InterruptRequest {
  interruptId: string;
  sessionId: string;
  iteration: number;
  /** The tool calls that triggered the interrupt (already filtered to the risky ones). */
  toolCalls: ToolCallRef[];
  reason: string;
  timestamp: number;
}

export type InterruptAction = "approve" | "reject" | "respond";

export interface InterruptDecision {
  interruptId: string;
  action: InterruptAction;
  /** For future 'edit' support: toolCallId → new arguments JSON string. */
  edits?: Record<string, string>;
  /** For future 'respond' support: user message to inject. */
  response?: string;
}

/** Per-phase interrupt policy override (Layer 4 whitebox configurable HITL). */
export interface InterruptPolicy {
  /** Tool names that MUST trigger an interrupt, overriding default auto-approve. */
  require?: string[];
  /** Tool names that should NEVER trigger an interrupt, overriding default policy. */
  allow?: string[];
}

// ── Singleton ──────────────────────────────────────────────────────────────

export class AgentInterruptManager {
  private static instance: AgentInterruptManager;

  static getInstance(): AgentInterruptManager {
    if (!AgentInterruptManager.instance) {
      AgentInterruptManager.instance = new AgentInterruptManager();
    }
    return AgentInterruptManager.instance;
  }

  private pending = new Map<
    string,
    {
      resolve: (decision: InterruptDecision) => void;
      request: InterruptRequest;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  /** Per-session interrupt policy overrides (Layer 4).
   *  Set by PipelinePhaseRunner before agent.execute(), cleared after. */
  private policyOverrides = new Map<string, InterruptPolicy>();

  private constructor() {}

  /**
   * Set a per-session interrupt policy override for the duration of a phase.
   * Call BEFORE agent.execute(), clear with clearPolicy() after.
   */
  setPolicy(sessionId: string, policy: InterruptPolicy): void {
    this.policyOverrides.set(sessionId, policy);
  }

  /** Clear the policy override for a session (called after phase completes). */
  clearPolicy(sessionId: string): void {
    this.policyOverrides.delete(sessionId);
  }

  /**
   * Core interrupt policy check (Layer 4 whitebox configurable HITL).
   *
   * Evaluation order:
   *   1. Per-session allow list → auto-approve
   *   2. Per-session require list → interrupt
   *   3. Default policy (write tools + sub-agent dispatch → interrupt)
   */
  shouldInterrupt(toolName: string, sessionId?: string): boolean {
    const override = sessionId ? this.policyOverrides.get(sessionId) : undefined;
    if (override?.allow?.length && override.allow.includes(toolName)) {
      return false; // explicit auto-approve
    }
    if (override?.require?.length && override.require.includes(toolName)) {
      return true; // explicit interrupt
    }
    // Default policy
    if (ToolManager.isWriteTool(toolName)) return true;
    if (SUB_AGENT_DISALLOWED_TOOLS.has(toolName)) return true;
    return false;
  }

  /**
   * Request a user interrupt before executing the given tool calls.
   * Emits an INTERRUPT_REQUEST event so the bridge can surface UI,
   * then returns a Promise that resolves when the user makes a decision
   * (or when the auto-timeout fires).
   */
  requestInterrupt(request: InterruptRequest): Promise<InterruptDecision> {
    agentEvents.emit(STREAM_EVENTS.INTERRUPT_REQUEST, request);

    return new Promise((resolve) => {
      // Auto-reject after 5 minutes so the pipeline doesn't hang forever.
      const timer = setTimeout(() => {
        this.pending.delete(request.interruptId);
        resolve({
          interruptId: request.interruptId,
          action: "reject",
        });
      }, 5 * 60_000);

      this.pending.set(request.interruptId, { resolve, request, timer });
    });
  }

  /**
   * Resolve a pending interrupt. Called by the bridge when the user clicks
   * Approve / Reject in the frontend.
   */
  resolve(interruptId: string, decision: InterruptDecision): void {
    const pending = this.pending.get(interruptId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(interruptId);
    pending.resolve(decision);
    agentEvents.emit(STREAM_EVENTS.INTERRUPT_RESOLVED, {
      interruptId,
      sessionId: pending.request.sessionId,
      decision,
    });
    // Phase 5: emit user intervention for audit log + frontend whitebox display
    const intervention = {
      type: `interrupt_${decision.action}`,
      sessionId: pending.request.sessionId,
      timestamp: Date.now(),
      detail: `User ${decision.action}d interrupt ${interruptId}`,
      toolCallIds: pending.request.toolCalls.map((tc) => tc.id),
      interruptId,
      decision,
    };
    agentEvents.emit(STREAM_EVENTS.USER_INTERVENTION, intervention);

    // Persist to MemoryStore for Audit Log (L4-4)
    this.persistIntervention(intervention);
  }

  /** Append a single user intervention to the per-session audit log in MemoryStore. */
  private async persistIntervention(intervention: {
    type: string;
    sessionId: string;
    timestamp: number;
    detail: string;
    toolCallIds: string[];
    interruptId: string;
    decision: any;
  }): Promise<void> {
    try {
      const key = `intervention-log:${intervention.sessionId}`;
      const existing = await MemoryStore.get(key);
      const log: any[] = existing ? JSON.parse(existing.content) : [];
      log.push(intervention);
      // Keep last 200 interventions per session to bound storage
      const trimmed = log.length > 200 ? log.slice(log.length - 200) : log;
      await MemoryStore.create({
        id: key,
        soulId: "pipeline-audit",
        tier: "facts",
        key: "intervention-log",
        content: JSON.stringify(trimmed),
        timestamp: Date.now(),
      });
    } catch (e) {
      Zotero.debug("[Leadero] saveIntervention(" + intervention.sessionId + "): persistence failed: " + e);
      // Non-blocking: audit log persistence must not interrupt the user flow
    }
  }

  /** Load persisted user interventions for a session (for Audit Log UI). */
  async loadInterventions(sessionId: string): Promise<any[]> {
    try {
      const entry = await MemoryStore.get(`intervention-log:${sessionId}`);
      if (!entry) return [];
      return JSON.parse(entry.content);
    } catch (e) {
      Zotero.debug("[Leadero] loadInterventions(" + sessionId + "): " + e);
      return [];
    }
  }

  /** Block all pending interrupts and reject them. Called on cancel / destroy. */
  clearAll(): void {
    for (const [, { resolve, timer }] of this.pending) {
      clearTimeout(timer);
      resolve({ interruptId: "", action: "reject" });
    }
    this.pending.clear();
  }

  /** Return the number of interrupts currently pending. */
  get pendingCount(): number {
    return this.pending.size;
  }
}

// ── Default interrupt policy (backward-compatible wrapper) ──────────────────

/**
 * Determine whether a tool call should trigger a user interrupt.
 *
 * Default policy (when no per-phase override is set):
 *   - Write tools (Zotero mutations) always interrupt
 *   - Sub-agent dispatch ("agent" tool) always interrupts
 *   - Everything else auto-approves
 *
 * For per-phase overrides, use AgentInterruptManager.getInstance().shouldInterrupt()
 * instead, which respects the policy set by PipelinePhaseRunner.
 */
export function shouldInterruptTool(toolName: string, sessionId?: string): boolean {
  return AgentInterruptManager.getInstance().shouldInterrupt(toolName, sessionId);
}

