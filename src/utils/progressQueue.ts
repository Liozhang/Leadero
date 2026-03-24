/**
 * Zotero 8 ProgressQueue Integration
 *
 * Manages long-running task progress using Z8's ProgressQueue API
 */

import { log } from "./logger";

/**
 * Progress queue entry
 */
interface ProgressEntry {
  id: string;
  queue: any;
  totalSteps: number;
  currentStep: number;
  startTime: number;
}

/**
 * Active progress queues
 */
const activeQueues: Map<string, ProgressEntry> = new Map();

/**
 * Create a new progress queue
 * @param title Queue title
 * @param totalSteps Total number of steps
 * @param icon Optional icon path
 * @returns Queue ID
 */
export function createProgressQueue(
  title: string,
  totalSteps: number = 1,
  icon?: string
): string {
  const ProgressQueue = (Zotero as any).ProgressQueue;

  if (!ProgressQueue) {
    log("ProgressQueue not available, using fallback");
    return createFallbackQueue(title, totalSteps);
  }

  const queueId = `queue_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  try {
    const queue = ProgressQueue.add({
      title,
      totalSteps,
      icon: icon || "chrome://zotero/skin/16/universal/process.svg",
      onCancel: () => {
        log(`Queue ${queueId} cancelled`);
        cleanupQueue(queueId);
      },
    });

    activeQueues.set(queueId, {
      id: queueId,
      queue,
      totalSteps,
      currentStep: 0,
      startTime: Date.now(),
    });

    log(`Created progress queue: ${queueId}`);
    return queueId;
  } catch (e) {
    log(`Failed to create ProgressQueue: ${e}`);
    return createFallbackQueue(title, totalSteps);
  }
}

/**
 * Update progress queue
 * @param queueId Queue ID
 * @param currentStep Current step number
 * @param message Optional status message
 */
export function updateProgress(
  queueId: string,
  currentStep: number,
  message?: string
): void {
  const entry = activeQueues.get(queueId);
  if (!entry) {
    log(`Queue ${queueId} not found`);
    return;
  }

  entry.currentStep = currentStep;

  try {
    if (entry.queue && entry.queue.setProgress) {
      entry.queue.setProgress(currentStep, entry.totalSteps);

      if (message && entry.queue.setText) {
        entry.queue.setText(message);
      }
    }
  } catch (e) {
    log(`Failed to update queue ${queueId}:`, e);
  }
}

/**
 * Set queue as completed
 * @param queueId Queue ID
 * @param message Completion message
 */
export function completeQueue(queueId: string, message?: string): void {
  const entry = activeQueues.get(queueId);
  if (!entry) return;

  try {
    if (entry.queue && entry.queue.setProgress) {
      entry.queue.setProgress(entry.totalSteps, entry.totalSteps);
    }

    if (message && entry.queue && entry.queue.setText) {
      entry.queue.setText(message);
    }

    // Auto-close after delay
    setTimeout(() => {
      cleanupQueue(queueId);
    }, 3000);
  } catch (e) {
    log(`Failed to complete queue ${queueId}:`, e);
  }
}

/**
 * Set queue as failed
 * @param queueId Queue ID
 * @param errorMessage Error message
 */
export function failQueue(queueId: string, errorMessage?: string): void {
  const entry = activeQueues.get(queueId);
  if (!entry) return;

  try {
    if (entry.queue && entry.queue.setError) {
      entry.queue.setError(errorMessage || "Operation failed");
    }

    // Keep error visible longer
    setTimeout(() => {
      cleanupQueue(queueId);
    }, 5000);
  } catch (e) {
    log(`Failed to fail queue ${queueId}:`, e);
  }
}

/**
 * Clean up queue
 * @param queueId Queue ID
 */
export function cleanupQueue(queueId: string): void {
  const entry = activeQueues.get(queueId);
  if (!entry) return;

  try {
    if (entry.queue && entry.queue.remove) {
      entry.queue.remove();
    }
  } catch (e) {
    log(`Failed to remove queue ${queueId}:`, e);
  }

  activeQueues.delete(queueId);
  log(`Cleaned up queue: ${queueId}`);
}

/**
 * Get elapsed time for queue
 * @param queueId Queue ID
 * @returns Elapsed time in milliseconds
 */
export function getElapsedTime(queueId: string): number {
  const entry = activeQueues.get(queueId);
  if (!entry) return 0;
  return Date.now() - entry.startTime;
}

/**
 * Format time duration
 * @param ms Milliseconds
 * @returns Formatted string
 */
export function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  if (minutes > 0) {
    return `${minutes}分${remainingSeconds}秒`;
  }
  return `${seconds}秒`;
}

/**
 * Fallback queue for when ProgressQueue API is not available
 */
function createFallbackQueue(title: string, totalSteps: number): string {
  const queueId = `fallback_${Date.now()}`;
  log(`Using fallback queue: ${queueId}`);

  activeQueues.set(queueId, {
    id: queueId,
    queue: null, // No actual queue object
    totalSteps,
    currentStep: 0,
    startTime: Date.now(),
  });

  return queueId;
}

/**
 * Get all active queue IDs
 */
export function getActiveQueues(): string[] {
  return Array.from(activeQueues.keys());
}

/**
 * Get queue info
 */
export function getQueueInfo(queueId: string): ProgressEntry | undefined {
  return activeQueues.get(queueId);
}
