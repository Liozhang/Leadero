/**
 * ProgressTracker - Real-time Progress Tracking for Tool/Skill Execution
 *
 * Provides a centralized system for tracking the progress of long-running operations:
 * - Tool/Skill execution
 * - AI thinking iterations
 * - File operations
 * - Network requests
 *
 * Features:
 * - Lightweight in-memory storage
 * - Subscription-based notifications
 * - Automatic cleanup of completed/failed operations
 *
 * @module core/progress/ProgressTracker
 */

// ============================================================================
// ============================================================================

import { getString } from "../../utils/locale";

export type ProgressStatus = "pending" | "running" | "completed" | "failed";

export type ProgressType = "tool" | "skill" | "agent" | "custom" | "task";

export interface ProgressData {
  id: string;  // Unique progress identifier
  type: ProgressType;
  name: string;  // Human-readable operation name
  status: ProgressStatus;
  /** Current progress value (optional) */
  current?: number;
  /** Total value (for progress bars) */
  total?: number;
  message?: string;  // Status message
  startedAt: number;
  /** When the operation was last updated */
  updatedAt: number;
  /** When the operation completed/failed */
  completedAt?: number;
  /** Error message (if failed) */
  error?: string;
  /** Additional metadata */
  metadata?: Record<string, any>;
}

export type ProgressEvent =
  | { type: "start"; data: ProgressData }
  | { type: "update"; data: ProgressData }
  | { type: "complete"; data: ProgressData }
  | { type: "error"; data: ProgressData & { error: string } };

export type ProgressListener = (event: ProgressEvent) => void;

// ============================================================================
// ============================================================================

class ProgressTracker {
  private static instance: ProgressTracker | null = null;

  /** Active progress operations */
  private progress: Map<string, ProgressData> = new Map();

  /** Event listeners */
  private listeners: Set<ProgressListener> = new Set();

  /** Cleanup timers */
  private cleanupTimers: Map<string, ReturnType<typeof setTimeout>> = new Map();

  private constructor() {
    // Private constructor for singleton
  }

  /**
   * Get the singleton instance
   */
  static getInstance(): ProgressTracker {
    if (!this.instance) {
      this.instance = new ProgressTracker();
    }
    return this.instance;
  }

  // ========================================================================
  // ========================================================================

  /**
   * Start tracking a new operation
   *
   * @param params - Progress parameters
   * @returns Progress ID
   */
  start(params: {
    type: ProgressType;
    name: string;
    total?: number;
    message?: string;
    metadata?: Record<string, any>;
  }): string {
    const id = this.generateId();

    const data: ProgressData = {
      id,
      type: params.type,
      name: params.name,
      status: "running",
      current: 0,
      total: params.total,
      message: params.message || getString("progress-executing", { args: { name: params.name } }),
      startedAt: Date.now(),
      updatedAt: Date.now(),
      metadata: params.metadata,
    };

    this.progress.set(id, data);
    this.emit({ type: "start", data });

    return id;
  }

  /**
   * Update progress of an existing operation
   *
   * @param id - Progress ID
   * @param updates - Fields to update
   */
  update(
    id: string,
    updates: {
      current?: number;
      total?: number;
      message?: string;
      metadata?: Record<string, any>;
    }
  ): void {
    const data = this.progress.get(id);
    if (!data) {
      return;
    }

    if (updates.current !== undefined) {
      data.current = updates.current;
    }
    if (updates.total !== undefined) {
      data.total = updates.total;
    }
    if (updates.message !== undefined) {
      data.message = updates.message;
    }
    if (updates.metadata) {
      data.metadata = { ...data.metadata, ...updates.metadata };
    }

    data.updatedAt = Date.now();

    this.emit({ type: "update", data });
  }

  /**
   * Mark an operation as completed
   *
   * @param id - Progress ID
   * @param result - Optional result message
   */
  complete(id: string, result?: string): void {
    const data = this.progress.get(id);
    if (!data) return;

    data.status = "completed";
    data.current = data.total || data.current;
    data.message = result || getString("progress-complete", { args: { name: data.name } });
    data.completedAt = Date.now();

    this.emit({ type: "complete", data });

    // Auto-cleanup after 5 seconds
    this.scheduleCleanup(id, 5000);
  }

  /**
   * Mark an operation as failed
   *
   * @param id - Progress ID
   * @param error - Error message
   */
  fail(id: string, error: string): void {
    const data = this.progress.get(id);
    if (!data) return;

    data.status = "failed";
    data.error = error;
    data.message = getString("progress-failed-with-name", { args: { name: data.name, error: String(error) } });
    data.completedAt = Date.now();

    this.emit({ type: "error", data: { ...data, error } });

    // Auto-cleanup after 10 seconds (longer so user can read error)
    this.scheduleCleanup(id, 10000);
  }

  /**
   * Get progress data by ID
   *
   * @param id - Progress ID
   * @returns Progress data or undefined
   */
  get(id: string): ProgressData | undefined {
    return this.progress.get(id);
  }

  /**
   * Get all progress operations
   *
   * @returns All progress data
   */
  getAll(): ProgressData[] {
    return Array.from(this.progress.values());
  }

  /**
   * Get only active (running) operations
   *
   * @returns Active progress data
   */
  getActive(): ProgressData[] {
    return this.getAll().filter((p) => p.status === "running");
  }

  /**
   * Check if any operations are active
   *
   * @returns True if at least one operation is running
   */
  hasActive(): boolean {
    return this.getActive().length > 0;
  }

  /**
   * Subscribe to progress events
   *
   * @param listener - Event listener
   * @returns Unsubscribe function
   */
  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  clear(): void {
    this.progress.clear();
    for (const timer of this.cleanupTimers.values()) {
      clearTimeout(timer);
    }
    this.cleanupTimers.clear();
  }

  // ========================================================================
  // ========================================================================

  private emit(event: ProgressEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (e) {
        Zotero.debug("[Leadero] Progress listener error: " + e);
      }
    }
  }

  private scheduleCleanup(id: string, delayMs: number): void {
    const existingTimer = this.cleanupTimers.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const timer = setTimeout(() => {
      this.progress.delete(id);
      this.cleanupTimers.delete(id);
    }, delayMs);

    this.cleanupTimers.set(id, timer);
  }

  private generateId(): string {
    return `progress-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }
}

// ============================================================================
// ============================================================================

export default ProgressTracker.getInstance();
