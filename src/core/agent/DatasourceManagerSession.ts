/**
 * Per-session approval state for datasource-manager agent.
 *
 * Session = childSessionId from AgentOrchestrator.dispatch.
 * Tracks which (domain, op) pairs the user has session-scoped approval for.
 *
 * NEVER approves: clear / clear-all / older-overwrite (always ask).
 */

export type Domain = 'jcr' | 'cass' | 'bealls' | 'warning';
export type WritableOp = 'insert' | 'update' | 'delete';

const NEVER_APPROVED_OPS = new Set<string>(['clear', 'clear-all']);

export class DatasourceManagerSession {
  private approved = new Set<string>(); // 'domain:op'

  constructor(public readonly sessionId: string) {}

  /**
   * Mark (domain, op) as approved for this session.
   * scope='once' = no-op (caller handles single-shot by checking isApproved)
   * scope='session' = add to Set
   */
  approve(domain: Domain, op: WritableOp, scope: 'once' | 'session'): void {
    if (scope === 'session') {
      this.approved.add(`${domain}:${op}`);
    }
  }

  isApproved(domain: Domain, op: WritableOp): boolean {
    return this.approved.has(`${domain}:${op}`);
  }

  /** Always-ask check: clear / clear-all / older-overwrite */
  isAlwaysAsk(domain: Domain, op: string, plan?: { olderOverwrites?: unknown[] }): boolean {
    if (NEVER_APPROVED_OPS.has(op)) return true;
    if (plan?.olderOverwrites && plan.olderOverwrites.length > 0) return true;
    return false;
  }

  clear(): void {
    this.approved.clear();
  }
}

// Per-session registry (keyed by childSessionId)
const sessions = new Map<string, DatasourceManagerSession>();

export function getSession(sessionId: string): DatasourceManagerSession {
  let s = sessions.get(sessionId);
  if (!s) {
    s = new DatasourceManagerSession(sessionId);
    sessions.set(sessionId, s);
  }
  return s;
}

export function clearSession(sessionId: string): void {
  sessions.delete(sessionId);
}
