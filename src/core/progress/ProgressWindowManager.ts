/**
 * Zotero Progress API Integration
 *
 * Independent progress window for long-running operations
 */

import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";

/** 品牌化（补 T）：进度窗标题图标与来源标记，与工具栏/阅读器侧栏同一图标源 */
const BRAND_ICON = "chrome://leadero/content/icons/icon.svg";
const BRAND_SOURCE = "LeadeRo";

export interface ProgressLine {
  text: string;
  icon?: string;
  type?: "default" | "success" | "error" | "warning";
}

export interface ProgressWindowOptions {
  title?: string;
  headless?: boolean;
  canClose?: boolean;
  onClosed?: () => void;
}

export type EmbeddingProgressPhase = "init" | "embedding" | "done" | "error";

export interface EmbeddingProgressHandle {
  /** Update progress and refresh rate/ETA display. Returns false if cancelled. */
  updateProgress(current: number, total: number, fileName?: string): boolean;
  /** Mark the operation as completed. */
  done(): void;
  /** Mark the operation as failed. */
  error(message?: string): void;
  /** Check if the user closed the ProgressWindow via X button. */
  isCancelled(): boolean;
  /** Close the window (no status change). */
  close(): void;
}

class ProgressWindowManager {
  private activeWindows: Map<number, Zotero.ProgressWindow> = new Map();
  private itemProgress: Map<number, any> = new Map();
  private nextID = 1;

  create(options: ProgressWindowOptions = {}): number {
    try {
      const win = Zotero.getMainWindow();
      if (!win) {
        throw new Error("No active window");
      }

      const progressWindow = new win.Zotero.ProgressWindow();
      const windowID = this.nextID++;

      if (options.title) {
        // changeHeadline(text, icon, source)：标题行带品牌图标 + 来源小字
        progressWindow.changeHeadline(options.title, BRAND_ICON, BRAND_SOURCE);
      }
      if (options.canClose !== undefined) {
        (progressWindow as any).canClose = options.canClose;
      }

      progressWindow.show();
      this.activeWindows.set(windowID, progressWindow);

      return windowID;
    } catch (_e) {
      return 0;
    }
  }

  addLines(windowID: number, lines: string | ProgressLine[]): void {
    const win = this.activeWindows.get(windowID);
    if (!win) return;

    let linesArray: string[];
    if (typeof lines === "string") {
      linesArray = [lines];
    } else {
      // Convert ProgressLine[] to string[]
      linesArray = lines.map((l) => {
        if (typeof l === "string") return l;
        const progressLine = l as ProgressLine;
        if (progressLine.icon) {
          return `${progressLine.icon} ${progressLine.text}`;
        }
        return progressLine.text;
      });
    }

    // Zotero 9 ProgressWindow.addLines(labels, icons) expects two array arguments
    (win as any).addLines(
      linesArray,
      linesArray.map((): undefined => undefined),
    );
  }

  setProgress(windowID: number, percent: number): void {
    const win = this.activeWindows.get(windowID);
    if (!win) return;

    const pct = Math.max(0, Math.min(100, Math.round(percent)));
    try {
      let ip = this.itemProgress.get(windowID);
      if (!ip) {
        ip = new (win as any).ItemProgress(undefined, "Progress");
        this.itemProgress.set(windowID, ip);
      }
      ip.setProgress(pct);
    } catch (e) {
      Zotero.debug("[Leadero] ProgressWindowManager.setProgress failed: " + e);
    }
  }

  /**
   * Create a single ItemProgress row (Zotero's "update-in-place" model).
   * Use {@link setItemProgressText} to update its label without accumulating rows.
   * Returns false if the window or ItemProgress could not be created.
   */
  createItemProgress(
    windowID: number,
    text: string,
    itemType?: string,
  ): boolean {
    const win = this.activeWindows.get(windowID);
    if (!win) return false;
    try {
      const ip = new (win as any).ItemProgress(itemType, text);
      this.itemProgress.set(windowID, ip);
      return true;
    } catch (e) {
      Zotero.debug("[Leadero] createItemProgress failed: " + e);
      return false;
    }
  }

  /**
   * Update the text of the window's ItemProgress row (created via
   * {@link createItemProgress}). No-op if the row doesn't exist.
   */
  setItemProgressText(windowID: number, text: string): void {
    const ip = this.itemProgress.get(windowID);
    if (!ip) return;
    try {
      ip.setText(text);
    } catch (e) {
      Zotero.debug("[Leadero] setItemProgressText failed: " + e);
    }
  }

  /**
   * Mark the window's ItemProgress row as failed (red text + cross icon).
   * No-op if the row doesn't exist.
   */
  setItemProgressError(windowID: number): void {
    const ip = this.itemProgress.get(windowID);
    if (!ip) return;
    try {
      ip.setError();
    } catch (e) {
      Zotero.debug("[Leadero] setItemProgressError failed: " + e);
    }
  }

  startLoading(windowID: number): void {
    this.addLines(windowID, [
      {
        type: "default",
        text: getString("progress-status-processing"),
        icon: "⏳",
      },
    ]);
  }

  showSuccess(windowID: number, message: string): void {
    this.addLines(windowID, [{ type: "success", text: message, icon: "✓" }]);
  }

  showError(windowID: number, message: string): void {
    this.addLines(windowID, [{ type: "error", text: message, icon: "✗" }]);
  }

  showWarning(windowID: number, message: string): void {
    this.addLines(windowID, [{ type: "warning", text: message, icon: "⚠" }]);
  }

  close(windowID: number): void {
    const win = this.activeWindows.get(windowID);
    if (win) {
      win.close();
      this.activeWindows.delete(windowID);
      this.itemProgress.delete(windowID);
    }
  }

  closeAll(): void {
    for (const [, win] of this.activeWindows) {
      win.close();
    }
    this.activeWindows.clear();
    this.itemProgress.clear();
  }

  async createForOperation(
    options: ProgressWindowOptions = {},
    operation: (windowID: number) => Promise<void>,
  ): Promise<void> {
    const windowID = this.create(options);
    if (!windowID) return;

    try {
      await operation(windowID);
      this.showSuccess(windowID, getString("status-completed"));
    } catch (e) {
      this.showError(
        windowID,
        getString("progress-error-prefix", {
          args: { message: toErrorMessage(e) },
        }),
      );
    } finally {
      // Auto-close after 3 seconds
      (globalThis as any).setTimeout(() => {
        this.close(windowID);
      }, 3000);
    }
  }

  /**
   * Check if a windowID still refers to an active ProgressWindow.
   */
  isActive(windowID: number): boolean {
    return this.activeWindows.has(windowID);
  }

  /**
   * Get the underlying Zotero.ProgressWindow for a windowID, or null.
   */
  getActiveWindow(windowID: number): Zotero.ProgressWindow | null {
    return this.activeWindows.get(windowID) ?? null;
  }

  /**
   * Poll every 500ms; invoke callback when windowID is no longer active.
   * Used to detect user-initiated close (X button).
   *
   * Returns a handle with a `cancel()` method so callers can stop the
   * polling timer when the operation completes normally — otherwise the
   * timer keeps running until the window is closed, which never happens
   * for long operations whose window is auto-closed via `close()`.
   */
  onWindowClose(
    windowID: number,
    callback: () => void,
  ): { cancel: () => void } {
    let cancelled = false;
    let callbackFired = false;
    const timer = (globalThis as any).setInterval(() => {
      if (cancelled) return;
      if (!this.isActive(windowID)) {
        (globalThis as any).clearInterval(timer);
        if (!callbackFired) {
          callbackFired = true;
          try {
            callback();
          } catch (e) {
            Zotero.debug("[Leadero] onWindowClose callback failed: " + e);
          }
        }
      }
    }, 500);
    return {
      cancel: () => {
        if (cancelled) return;
        cancelled = true;
        (globalThis as any).clearInterval(timer);
      },
    };
  }

  /**
   * Show an embedding-specific progress window.
   *
   * Returns a handle whose methods track phase, rate (items/s) and ETA.
   * The handle uses `progressWindowManager` (singleton) instead of `this`
   * because inside the returned object, `this` refers to the handle.
   *
   * Returns null if the window could not be created.
   */
  showEmbeddingProgress(
    options: { title?: string } = {},
  ): EmbeddingProgressHandle | null {
    const windowID = progressWindowManager.create({
      title: options.title,
      canClose: true,
    });
    if (!windowID) return null;

    let phase: EmbeddingProgressPhase = "init";
    let startTime = 0;
    let lastCurrent = 0;
    let lastTotal = 0;
    let cancelled = false;

    // Single ItemProgress row that gets updated in place (Zotero's
    // ItemProgress model) — avoids the previous bug where every updateProgress
    // call addLines'd a new row, producing N stacked rows for N items.
    progressWindowManager.createItemProgress(
      windowID,
      getString("embedding-progress-init"),
    );
    progressWindowManager.setProgress(windowID, 0);

    // Detect user-initiated close (X button). Hold the cancel handle so
    // done/error/close can stop the polling timer once the operation ends.
    const closePollCancel = progressWindowManager.onWindowClose(
      windowID,
      () => {
        cancelled = true;
      },
    );

    const handle: EmbeddingProgressHandle = {
      updateProgress(
        current: number,
        total: number,
        fileName?: string,
      ): boolean {
        if (cancelled) return false;
        if (!progressWindowManager.isActive(windowID)) {
          cancelled = true;
          return false;
        }

        if (phase === "init") {
          phase = "embedding";
          startTime = Date.now();
        }
        if (phase !== "embedding") return true;

        lastCurrent = current;
        lastTotal = total;

        const pct =
          total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;
        progressWindowManager.setProgress(windowID, pct);

        // Calculate rate and ETA.
        const now = Date.now();
        const elapsedSec = startTime > 0 ? (now - startTime) / 1000 : 0;
        const rate = elapsedSec > 0 ? current / elapsedSec : 0;
        const remaining = total > current ? total - current : 0;
        const etaSec = rate > 0 ? Math.round(remaining / rate) : 0;

        const parts: string[] = [`[${current}/${total}]`];
        if (fileName) {
          parts.push(fileName);
        }
        if (rate > 0) {
          parts.push(`${rate.toFixed(1)} items/s`);
        }
        if (remaining > 0 && etaSec > 0) {
          parts.push(
            getString("embedding-progress-eta", {
              args: { eta: String(etaSec) },
            }),
          );
        }
        // Update the single ItemProgress row in place — no row accumulation.
        progressWindowManager.setItemProgressText(windowID, parts.join(" "));

        return true;
      },

      done(): void {
        if (cancelled || !progressWindowManager.isActive(windowID)) return;
        phase = "done";
        closePollCancel.cancel();
        const elapsed =
          startTime > 0 ? ((Date.now() - startTime) / 1000).toFixed(1) : "0";
        const countForMsg = lastCurrent > 0 ? lastCurrent : lastTotal;
        const msg = getString("embedding-progress-done", {
          args: { count: String(countForMsg), elapsed },
        });
        progressWindowManager.setProgress(windowID, 100);
        progressWindowManager.showSuccess(windowID, msg);
        (globalThis as any).setTimeout(() => {
          progressWindowManager.close(windowID);
        }, 3000);
      },

      error(message?: string): void {
        if (cancelled || !progressWindowManager.isActive(windowID)) return;
        phase = "error";
        closePollCancel.cancel();
        progressWindowManager.showError(
          windowID,
          message ?? "Embedding failed",
        );
        (globalThis as any).setTimeout(() => {
          progressWindowManager.close(windowID);
        }, 5000);
      },

      isCancelled(): boolean {
        if (cancelled) return true;
        if (!progressWindowManager.isActive(windowID)) {
          cancelled = true;
        }
        return cancelled;
      },

      close(): void {
        closePollCancel.cancel();
        progressWindowManager.close(windowID);
      },
    };

    return handle;
  }
}

const progressWindowManager = new ProgressWindowManager();

export default progressWindowManager;
export { ProgressWindowManager };
