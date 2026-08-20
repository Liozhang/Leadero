/**
 * AgentSessionManager - Session context manager for agent execution
 *
 * Responsibilities:
 * 1. Initialize session database (AgentSessionStore)
 * 2. Provide leader ID context for event routing (used by AgentEngine)
 * 3. Clean up stale sessions on startup and periodically
 */

import type { AgentSessionStatus } from "../../types/agentSession";
import AgentSessionStore from "./AgentSessionStore";

class AgentSessionManager {
  private static instance: AgentSessionManager;
  private initialized = false;

  // Per-session leader context (set by AgentEngine before tool execution).
  // Keyed by sessionId so concurrent sessions can each carry their own leaderId
  // without overwriting each other.
  private currentLeaders = new Map<string, string>();

  // Cleanup timer
  private cleanupInterval: any = null;

  constructor() {}

  static getInstance(): AgentSessionManager {
    if (!AgentSessionManager.instance) {
      AgentSessionManager.instance = new AgentSessionManager();
    }
    return AgentSessionManager.instance;
  }

  /**
   * Set/clear leaderId for a given session. Passing null clears the entry,
   * keeping the Map free of stale keys.
   */
  setCurrentLeaderId(sessionId: string, leaderId: string | null): void {
    if (leaderId === null) {
      this.currentLeaders.delete(sessionId);
    } else {
      this.currentLeaders.set(sessionId, leaderId);
    }
  }

  getCurrentLeaderId(sessionId: string): string | null {
    return this.currentLeaders.get(sessionId) ?? null;
  }

  clearCurrentLeaderId(sessionId: string): void {
    this.currentLeaders.delete(sessionId);
  }

  listActiveLeaderSessions(): Array<{ sessionId: string; leaderId: string }> {
    return Array.from(this.currentLeaders.entries()).map(
      ([sessionId, leaderId]) => ({
        sessionId,
        leaderId,
      }),
    );
  }

  /**
   * Initialize
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Initialize database
    await AgentSessionStore.initialize();

    // Cancel stale active sessions from previous run
    await this.cancelStaleSessions();

    // Start cleanup timer (hourly: expired permissions + old sessions).
    // Both calls are async — wrapping in an async IIFE and attaching .catch()
    // prevents an unhandled rejection if either cleanup hits an error
    // (e.g. a transient DB lock). Errors are surfaced via Zotero.debug rather
    // than swallowed silently.
    this.cleanupInterval = setInterval(
      () => {
        (async () => {
          await this.cleanupOldSessions();
          await AgentSessionStore.cleanupExpiredPermissions();
        })().catch((e) => {
          Zotero?.debug?.(
            `[Leadero] AgentSession periodic cleanup failed: ${e}`,
          );
        });
      },
      60 * 60 * 1000,
    );

    this.initialized = true;
  }

  /**
   * Cancel stale sessions left in queued/waiting/running state from previous run
   * Operates directly on AgentSessionStore (sessions not in memory)
   */
  private async cancelStaleSessions(): Promise<void> {
    const staleStatuses: AgentSessionStatus[] = [
      "queued",
      "waiting",
      "running",
    ];
    for (const status of staleStatuses) {
      const sessions = await AgentSessionStore.getSessionsByStatus(status);
      for (const session of sessions) {
        try {
          await AgentSessionStore.updateSessionStatus(session.id, "cancelled");
        } catch (e) {
          Zotero.debug("[Leadero] AgentSessionManager: updateSessionStatus failed (id=" + session.id + "): " + e);
          // Schema migration may fail on first run; ignore
        }
      }
    }
  }

  /**
   * Clean up old sessions
   * @param limit Max number to delete (default: 50)
   */
  async cleanupOldSessions(limit: number = 50): Promise<number> {
    return AgentSessionStore.cleanupOldSessions(limit);
  }

  /**
   * Destroy
   */
  destroy(): void {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    this.initialized = false;
    this.currentLeaders.clear();
  }
}

const agentSessionManager = AgentSessionManager.getInstance();
export default agentSessionManager;
export { AgentSessionManager };
