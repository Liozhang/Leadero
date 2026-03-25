/**
 * Zotero Progress API Integration
 *
 * Independent progress window for long-running operations
 */

import { log } from "../../utils/logger";

/**
 * Progress line
 */
export interface ProgressLine {
  text: string;
  icon?: string;
  type?: "default" | "success" | "error" | "warning";
}

/**
 * Progress window options
 */
export interface ProgressWindowOptions {
  title?: string;
  headless?: boolean;
  canClose?: boolean;
  onClosed?: () => void;
}

/**
 * Progress window manager
 */
class ProgressWindowManager {
  private activeWindows: Map<number, Zotero.ProgressWindow> = new Map();
  private nextID = 1;

  /**
   * Create new progress window
   */
  create(options: ProgressWindowOptions = {}): number {
    try {
      const win = Zotero.getMainWindow();
      if (!win) {
        throw new Error("No active window");
      }

      const progressWindow = new win.Zotero.ProgressWindow();
      const windowID = this.nextID++;

      if (options.title) {
        progressWindow.changeHeadline(options.title);
      }
      if (options.canClose !== undefined) {
        (progressWindow as any).canClose = options.canClose;
      }

      // Note: addCallback might not be available in Zotero 8
      // if (options.onClosed) {
      //   (progressWindow as any).addCallback("closed", options.onClosed);
      // }

      progressWindow.show();
      this.activeWindows.set(windowID, progressWindow);

      log(`Created progress window ${windowID}`);
      return windowID;
    } catch (e) {
      log("Failed to create progress window:", e);
      return 0;
    }
  }

  /**
   * Add lines to progress window
   */
  addLines(windowID: number, lines: string | ProgressLine[]): void {
    const win = this.activeWindows.get(windowID);
    if (!win) return;

    let linesArray: string[];
    if (typeof lines === "string") {
      linesArray = [lines];
    } else if (!Array.isArray(lines)) {
      linesArray = [String(lines)];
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

    // Use addLines with string array
    (win as any).addLines(linesArray);
  }

  /**
   * Update progress
   */
  setProgress(windowID: number, percent: number): void {
    const win = this.activeWindows.get(windowID);
    if (!win) return;

    // Zotero ProgressWindow uses 0-100 scale
    // Note: setProgress might not be available, use alternative approach
    try {
      (win as any).setProgress(percent);
    } catch (e) {
      // Ignore if setProgress not available
    }
  }

  /**
   * Show loading spinner
   */
  startLoading(windowID: number): void {
    this.addLines(windowID, [{ type: "default", text: "Processing...", icon: "⏳" }]);
  }

  /**
   * Show success message
   */
  showSuccess(windowID: number, message: string): void {
    this.addLines(windowID, [{ type: "success", text: message, icon: "✓" }]);
  }

  /**
   * Show error message
   */
  showError(windowID: number, message: string): void {
    this.addLines(windowID, [{ type: "error", text: message, icon: "✗" }]);
  }

  /**
   * Show warning message
   */
  showWarning(windowID: number, message: string): void {
    this.addLines(windowID, [{ type: "warning", text: message, icon: "⚠" }]);
  }

  /**
   * Close progress window
   */
  close(windowID: number): void {
    const win = this.activeWindows.get(windowID);
    if (win) {
      win.close();
      this.activeWindows.delete(windowID);
      log(`Closed progress window ${windowID}`);
    }
  }

  /**
   * Close all progress windows
   */
  closeAll(): void {
    for (const [id, win] of this.activeWindows) {
      win.close();
    }
    this.activeWindows.clear();
    log("Closed all progress windows");
  }

  /**
   * Create progress window for operation
   */
  async createForOperation(
    options: ProgressWindowOptions = {},
    operation: (windowID: number) => Promise<void>
  ): Promise<void> {
    const windowID = this.create(options);
    if (!windowID) return;

    try {
      await operation(windowID);
      this.showSuccess(windowID, "Completed");
    } catch (e) {
      this.showError(windowID, `Error: ${(e as Error).message}`);
    } finally {
      // Auto-close after 3 seconds
      (globalThis as any).setTimeout(() => {
        this.close(windowID);
      }, 3000);
    }
  }

  /**
   * Show progress for batch operations
   */
  async showBatchProgress<T>(
    items: T[],
    operation: (item: T, index: number) => Promise<void>,
    options: ProgressWindowOptions = {}
  ): Promise<void> {
    const windowID = this.create(options);
    if (!windowID) return;

    this.setProgress(windowID, 0);
    this.addLines(windowID, `Processing ${items.length} items...`);

    let completed = 0;
    const errors: string[] = [];

    for (let i = 0; i < items.length; i++) {
      try {
        this.addLines(windowID, `[${i + 1}/${items.length}] Processing...`);
        await operation(items[i], i);

        completed++;
        this.setProgress(windowID, (completed / items.length) * 100);
      } catch (e) {
        errors.push(`Item ${i + 1}: ${(e as Error).message}`);
      }
    }

    if (errors.length === 0) {
      this.showSuccess(windowID, `Completed ${items.length} items`);
    } else {
      this.showError(windowID, `Completed with ${errors.length} errors`);
      for (const error of errors.slice(0, 5)) {
        this.addLines(windowID, `• ${error}`);
      }
    }
  }
}

// Singleton instance
const progressWindowManager = new ProgressWindowManager();

// Export
export default progressWindowManager;
export { ProgressWindowManager };
