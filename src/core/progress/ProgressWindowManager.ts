/**
 * Zotero Progress API Integration
 *
 * Independent progress window for long-running operations
 */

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
        progressWindow.changeHeadline(options.title);
      }
      if (options.canClose !== undefined) {
        (progressWindow as any).canClose = options.canClose;
      }

      progressWindow.show();
      this.activeWindows.set(windowID, progressWindow);

      return windowID;
    } catch (e) {
      return 0;
    }
  }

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

    // Zotero 9 ProgressWindow.addLines(labels, icons) expects two array arguments
    (win as any).addLines(linesArray, linesArray.map((): undefined => undefined));
  }

  setProgress(windowID: number, percent: number): void {
    const win = this.activeWindows.get(windowID);
    if (!win) return;

    const pct = Math.max(0, Math.min(100, Math.round(percent)));
    try {
      let ip = this.itemProgress.get(windowID);
      if (!ip) {
        ip = new (win as any).ItemProgress(undefined, 'Progress');
        this.itemProgress.set(windowID, ip);
      }
      ip.setProgress(pct);
    } catch (e) {
      Zotero.debug('[Leadero] ProgressWindowManager.setProgress failed: ' + e);
    }
  }

  startLoading(windowID: number): void {
    this.addLines(windowID, [{ type: "default", text: "Processing...", icon: "⏳" }]);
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

const progressWindowManager = new ProgressWindowManager();

export default progressWindowManager;
export { ProgressWindowManager };
