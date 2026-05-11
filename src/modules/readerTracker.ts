/**
 * Reader Tracker — Automatic page tracking via Zotero Reader events.
 *
 * Listens for page navigation in the PDF reader and records
 * reading sessions (time spent, pages visited) to ReadingProgress.
 */

import ReadingProgress from "../core/reading/ReadingProgress";

let currentPageAt = new Map<number, number>(); // tabID → page
let sessionStart = new Map<number, number>();  // tabID → timestamp

/**
 * Track a page navigation event.
 */
export async function trackPageView(tabID: number, itemId: number, pageNumber: number): Promise<void> {
  const now = Date.now();

  // Record time spent on previous page
  const prevPage = currentPageAt.get(tabID);
  const startTime = sessionStart.get(tabID);
  if (prevPage !== undefined && startTime !== undefined) {
    const duration = now - startTime;
    if (duration > 1000 && duration < 3600000) { // 1s–1h threshold
      await ReadingProgress.recordReadingSession(itemId, duration);
    }
  }

  currentPageAt.set(tabID, pageNumber);
  sessionStart.set(tabID, now);
}

/**
 * Record the final session when closing a tab or navigating away.
 */
export async function recordFinalSession(tabID: number, itemId: number): Promise<void> {
  const startTime = sessionStart.get(tabID);
  if (startTime) {
    const duration = Date.now() - startTime;
    if (duration > 1000) {
      await ReadingProgress.recordReadingSession(itemId, duration);
    }
  }
  currentPageAt.delete(tabID);
  sessionStart.delete(tabID);
}
