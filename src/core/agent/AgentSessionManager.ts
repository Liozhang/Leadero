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

  // Current execution context (set by AgentEngine before tool execution)
  private currentLeaderId: string | null = null;

  // Cleanup timer
  private cleanupInterval: any = null;

  private constructor() {}

  static getInstance(): AgentSessionManager {
    if (!AgentSessionManager.instance) {
      AgentSessionManager.instance = new AgentSessionManager();
    }
    return AgentSessionManager.instance;
  }

  /**
   * Set/get current execution context leaderId (chat session ID)
   * Set by AgentEngine before tool execution, used for event routing
   */
  setCurrentLeaderId(id: string | null): void {
    this.currentLeaderId = id;
  }

  getCurrentLeaderId(): string | null {
    return this.currentLeaderId;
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

    // Start cleanup timer (hourly: expired permissions + old sessions)
    this.cleanupInterval = setInterval(() => {
      this.cleanupOldSessions();
      AgentSessionStore.cleanupExpiredPermissions();
    }, 60 * 60 * 1000);

    this.initialized = true;
  }

  /**
   * Cancel stale sessions left in queued/waiting/running state from previous run
   * Operates directly on AgentSessionStore (sessions not in memory)
   */
  private async cancelStaleSessions(): Promise<void> {
    const staleStatuses: AgentSessionStatus[] = ["queued", "waiting", "running"];
    for (const status of staleStatuses) {
      const sessions = await AgentSessionStore.getSessionsByStatus(status);
      for (const session of sessions) {
        try {
          await AgentSessionStore.updateSessionStatus(session.id, "cancelled");
        } catch {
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
  }
}

const agentSessionManager = AgentSessionManager.getInstance();
export default agentSessionManager;
export { AgentSessionManager };
