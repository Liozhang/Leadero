/**
 * ReadingTimeTracker — Tracks user reading sessions per window/tab.
 *
 * Monitors tab selection, window focus, and user activity to determine
 * when a user is actively reading a literature item. Accumulated time
 * is flushed to ReadingTimeStore in 1-minute minimum increments.
 *
 * @module core/reading/ReadingTimeTracker
 */

import readingTimeStore from "./ReadingTimeStore";

/** Idle threshold: 3 minutes of no activity → pause session */
const IDLE_THRESHOLD_MS = 3 * 60 * 1000;
/** Idle check interval */
const IDLE_CHECK_INTERVAL_MS = 30 * 1000;
/** Minimum session duration to record (1 minute) */
const MIN_RECORD_MINUTES = 1;

interface ReadingSession {
  /** Parent item ID (not attachment ID) */
  itemId: number;
  /** Date.now() when this accumulation segment started */
  startTime: number;
  /** Date.now() of last user input (mouse/keyboard) */
  lastActivityTime: number;
}

/** Bound listener references per window, for clean removal on destroy */
interface WindowListeners {
  mouseDown: (e: Event) => void;
  mouseMove: (e: Event) => void;
  keyDown: (e: Event) => void;
  activate: (e: Event) => void;
  deactivate: (e: Event) => void;
}

class ReadingTimeTracker {
  private windowSessions = new Map<Window, ReadingSession | null>();
  private windowListeners = new Map<Window, WindowListeners>();
  private idleCheckInterval: ReturnType<typeof setInterval> | null = null;
  private observerID: string | null = null;
  private destroyed = false;

  // ─── Lifecycle ────────────────────────────────────────────────────

  /**
   * Initialize the tracker. Called once during plugin startup.
   * Registers Zotero Notifier observer for tab events, starts idle
   * check interval, and attaches listeners to existing windows.
   */
  initialize(): void {
    if (this.observerID) return;

    try {
      this.observerID = (Zotero as any).Notifier.registerObserver(
        {
          notify: (
            event: string,
            type: string,
            ids: (string | number)[],
            extraData: { [key: string]: any },
          ) => {
            try {
              this.handleTabNotify(event, type, ids, extraData);
            } catch (e) {
              Zotero.debug(`[Leadero] ReadingTimeTracker notify error: ${e}`);
            }
          },
        },
        ["tab"],
        "leadero-reading-time-tracker",
      );
    } catch (e) {
      Zotero.debug("[Leadero] src\core\reading\ReadingTimeTracker: " + e);
      // Registration failure is non-fatal
    }

    // Attach listeners to all existing main windows
    try {
      for (const win of Zotero.getMainWindows()) {
        this.attachWindowListeners(win);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] ReadingTimeTracker window attach error: ${e}`);
    }

    // Start periodic idle check
    this.idleCheckInterval = setInterval(() => {
      this.checkIdle();
    }, IDLE_CHECK_INTERVAL_MS);

    Zotero.debug("[Leadero] ReadingTimeTracker initialized");
  }

  /**
   * Initialize tracker for a single newly opened window.
   * Called from onMainWindowLoad for windows opened after plugin startup.
   */
  initializeWindow(win: Window): void {
    this.attachWindowListeners(win);
  }

  /**
   * Clean up tracker for a single closing window.
   * Called from onMainWindowUnload.
   */
  destroyWindow(win: Window): void {
    const session = this.windowSessions.get(win);
    if (session) {
      this.flushSession(session);
      this.windowSessions.delete(win);
    }
    this.removeWindowListeners(win);
  }

  /**
   * Destroy the tracker. Flushes all active sessions, removes all
   * listeners, and unregisters the Notifier observer.
   */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    // Unregister Notifier observer
    if (this.observerID) {
      try {
        (Zotero as any).Notifier.unregisterObserver(this.observerID);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\reading\ReadingTimeTracker: " + e);
        // Already unregistered or Zotero shutting down
      }
      this.observerID = null;
    }

    // Stop idle check
    if (this.idleCheckInterval) {
      clearInterval(this.idleCheckInterval);
      this.idleCheckInterval = null;
    }

    // Flush and clean up all window sessions
    for (const [win, session] of this.windowSessions.entries()) {
      if (session) {
        this.flushSession(session);
      }
      this.removeWindowListeners(win);
    }
    this.windowSessions.clear();

    Zotero.debug("[Leadero] ReadingTimeTracker destroyed");
  }

  // ─── Tab Notification Handler ─────────────────────────────────────

  private handleTabNotify(
    event: string,
    type: string,
    ids: (string | number)[],
    _extraData: { [key: string]: any },
  ): void {
    if (type !== "tab" || event !== "select") return;
    if (ids.length === 0) return;

    const tabId = String(ids[0]);

    // Determine which window this tab belongs to.
    // Tab events are dispatched per-window in Zotero 7+.
    // We check all windows and find the one whose selected tab matches.
    for (const win of Zotero.getMainWindows()) {
      const zoteroTabs = (win as any).Zotero_Tabs;
      if (!zoteroTabs) continue;

      const selectedId = zoteroTabs.selectedID;
      if (String(selectedId) !== tabId) continue;

      // Flush current session for this window (if any)
      const currentSession = this.windowSessions.get(win);
      if (currentSession) {
        this.flushSession(currentSession);
        this.windowSessions.set(win, null);
      }

      // Determine new tab type
      const tab = zoteroTabs._tabs?.find((t: any) => String(t.id) === tabId);
      if (!tab) continue;

      if (tab.type === "reader") {
        this.startSessionForReader(win, tabId);
      }
      // If tab type is 'library' or anything else, session stays null
      break;
    }
  }

  private startSessionForReader(win: Window, tabId: string): void {
    try {
      const Reader = (Zotero as any).Reader;
      if (!Reader?.getByTabID) return;

      const reader = Reader.getByTabID(tabId);
      if (!reader) return;

      const attachmentId = reader.itemID;
      if (typeof attachmentId !== "number" || !attachmentId) return;

      // Resolve to parent item ID
      const attachment = Zotero.Items.get(attachmentId);
      if (!attachment) return;

      const parentId = attachment.parentItemID;
      // Use parent if available, otherwise the attachment itself (standalone PDF)
      const itemId = typeof parentId === 'number' ? parentId : attachmentId;

      const now = Date.now();
      this.windowSessions.set(win, {
        itemId,
        startTime: now,
        lastActivityTime: now,
      });
    } catch (e) {
      Zotero.debug(`[Leadero] ReadingTimeTracker startSession error: ${e}`);
    }
  }

  // ─── Window Listeners ─────────────────────────────────────────────

  private attachWindowListeners(win: Window): void {
    if (this.windowListeners.has(win)) return;

    const mouseDown = () => { this.onActivity(win); };
    const mouseMove = () => { this.onActivity(win); };
    const keyDown = () => { this.onActivity(win); };
    const activate = () => { this.onWindowActivate(win); };
    const deactivate = () => { this.onWindowDeactivate(win); };

    win.document.addEventListener("mousedown", mouseDown, true);
    win.document.addEventListener("mousemove", mouseMove, true);
    win.document.addEventListener("keydown", keyDown, true);
    win.addEventListener("activate", activate);
    win.addEventListener("deactivate", deactivate);

    this.windowListeners.set(win, {
      mouseDown,
      mouseMove,
      keyDown,
      activate,
      deactivate,
    });
  }

  private removeWindowListeners(win: Window): void {
    const listeners = this.windowListeners.get(win);
    if (!listeners) return;

    win.document.removeEventListener("mousedown", listeners.mouseDown, true);
    win.document.removeEventListener("mousemove", listeners.mouseMove, true);
    win.document.removeEventListener("keydown", listeners.keyDown, true);
    win.removeEventListener("activate", listeners.activate);
    win.removeEventListener("deactivate", listeners.deactivate);

    this.windowListeners.delete(win);
  }

  private onActivity(win: Window): void {
    const session = this.windowSessions.get(win);
    if (!session) return;

    // If session was effectively paused (startTime is stale),
    // reset startTime to avoid counting idle time
    if (Date.now() - session.lastActivityTime > IDLE_THRESHOLD_MS) {
      session.startTime = Date.now();
    }

    session.lastActivityTime = Date.now();
  }

  private onWindowActivate(win: Window): void {
    const session = this.windowSessions.get(win);
    if (!session) return;

    // Resume: reset startTime to now so we don't count the deactivated period
    session.startTime = Date.now();
    session.lastActivityTime = Date.now();
  }

  private onWindowDeactivate(win: Window): void {
    const session = this.windowSessions.get(win);
    if (!session) return;

    // Flush accumulated time
    this.flushSession(session);
    // Reset startTime so next activation starts fresh
    session.startTime = Date.now();
    session.lastActivityTime = Date.now();
  }

  // ─── Idle Check ───────────────────────────────────────────────────

  private checkIdle(): void {
    if (this.destroyed) return;

    const now = Date.now();
    for (const [, session] of this.windowSessions.entries()) {
      if (!session) continue;

      if (now - session.lastActivityTime > IDLE_THRESHOLD_MS) {
        // Flush accumulated time before the idle period
        this.flushSession(session);
        // Reset startTime so idle time is not counted
        session.startTime = now;
        session.lastActivityTime = now;
      }
    }
  }

  // ─── Flush ────────────────────────────────────────────────────────

  private flushSession(session: ReadingSession): void {
    const elapsed = Date.now() - session.startTime;
    const minutes = Math.floor(elapsed / 60000);

    if (minutes >= MIN_RECORD_MINUTES) {
      try {
        readingTimeStore.record({
          itemId: session.itemId,
          durationMinutes: minutes,
          startedAt: session.startTime,
        });
      } catch (e) {
        Zotero.debug(`[Leadero] ReadingTimeTracker record error: ${e}`);
      }
    }

    // Reset session timing (keep itemId)
    session.startTime = Date.now();
    session.lastActivityTime = Date.now();
  }
}

export default new ReadingTimeTracker();
