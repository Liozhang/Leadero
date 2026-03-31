/**
 * ProgressBar - Real-time Progress Display for Chat Window
 *
 * Displays progress of tool/skill execution in the chat window.
 * Automatically subscribes to ProgressTracker events.
 *
 * @module ui/chat/ProgressBar
 */

import progressTracker from "../../core/progress/ProgressTracker";
import type { ProgressData, ProgressEvent } from "../../core/progress/ProgressTracker";

/**
 * ProgressBar UI Component
 */
export class ProgressBar {
  private container: HTMLElement;
  private doc: Document;
  private progressBar: HTMLElement;
  private progressLabel: HTMLElement;
  private progressMessage: HTMLElement;
  private progressClose: HTMLElement;
  private unsubscribe?: () => void;

  // Active operations being displayed
  private activeOperations: Set<string> = new Set();

  /**
   * Create a ProgressBar instance
   *
   * @param container - The container element to render the progress bar into
   */
  constructor(container: HTMLElement) {
    this.container = container;
    // Get the correct document context from the container
    this.doc = container.ownerDocument || (typeof document !== "undefined" ? document : null as any);
    if (!this.doc) {
      throw new Error("ProgressBar: Cannot access document context");
    }
    this.render();
    this.subscribe();
  }

  /**
   * Render the progress bar UI
   */
  private render(): void {
    // Create progress container
    this.container.innerHTML = `
      <div class="progress-container" style="display: none;">
        <div class="progress-header">
          <span class="progress-label">AI 正在工作...</span>
          <button class="progress-close" title="隐藏">×</button>
        </div>
        <div class="progress-bar-wrapper">
          <div class="progress-bar"></div>
        </div>
        <div class="progress-message"></div>
      </div>
    `;

    // Cache DOM references
    const progressContainer = this.container.querySelector(".progress-container") as HTMLElement;
    this.progressBar = progressContainer.querySelector(".progress-bar") as HTMLElement;
    this.progressLabel = progressContainer.querySelector(".progress-label") as HTMLElement;
    this.progressMessage = progressContainer.querySelector(".progress-message") as HTMLElement;
    this.progressClose = progressContainer.querySelector(".progress-close") as HTMLElement;

    // Bind close button - with null check for safety
    if (this.progressClose) {
      this.progressClose.addEventListener("click", () => {
        this.hide();
      });
    }

    // Inject styles if not already present
    this.injectStyles();
  }

  /**
   * Subscribe to ProgressTracker events
   */
  private subscribe(): void {
    this.unsubscribe = progressTracker.subscribe((event) => {
      this.onProgressEvent(event);
    });
  }

  /**
   * Handle progress events
   */
  private onProgressEvent(event: ProgressEvent): void {
    const container = this.container.querySelector(".progress-container") as HTMLElement;

    switch (event.type) {
      case "start":
        this.activeOperations.add(event.data.id);
        this.show();
        this.updateDisplay(event.data);
        break;

      case "update":
        if (this.activeOperations.has(event.data.id)) {
          this.updateDisplay(event.data);
        }
        break;

      case "complete":
        if (this.activeOperations.has(event.data.id)) {
          this.updateDisplay(event.data);
          this.activeOperations.delete(event.data.id);
          // Delay hiding if no more active operations
          setTimeout(() => {
            if (this.activeOperations.size === 0) {
              this.hide();
            }
          }, 2000);
        }
        break;

      case "error":
        if (this.activeOperations.has(event.data.id)) {
          this.showError(event.data.error || "执行失败");
          this.activeOperations.delete(event.data.id);
          // Delay hiding if no more active operations
          setTimeout(() => {
            if (this.activeOperations.size === 0) {
              this.hide();
            }
          }, 10000); // Longer delay for errors so user can read
        }
        break;
    }
  }

  /**
   * Update the progress display
   */
  private updateDisplay(data: ProgressData): void {
    // Update message
    if (data.message) {
      this.progressMessage.textContent = data.message;
    }

    // Update progress bar
    if (data.total !== undefined && data.current !== undefined) {
      const percent = Math.min(100, Math.max(0, (data.current / data.total) * 100));
      this.progressBar.style.width = `${percent}%`;

      // Update label
      this.progressLabel.textContent = `${data.name} (${Math.round(percent)}%)`;

      // Remove indeterminate class if present
      this.progressBar.classList.remove("indeterminate");
    } else {
      // No specific progress - show indeterminate animation
      this.progressBar.style.width = "100%";
      this.progressBar.classList.add("indeterminate");
      this.progressLabel.textContent = data.name;
    }

    // Update based on status
    if (data.status === "failed") {
      this.progressBar.classList.add("error");
      this.progressBar.style.backgroundColor = "#F44336";
    } else {
      this.progressBar.classList.remove("error");
    }
  }

  /**
   * Show an error message
   */
  private showError(error: string): void {
    this.progressMessage.textContent = `错误: ${error}`;
    this.progressMessage.style.color = "#F44336";
    this.progressBar.classList.add("error");
    this.progressBar.style.backgroundColor = "#F44336";
  }

  /**
   * Show the progress container
   */
  private show(): void {
    const container = this.container.querySelector(".progress-container") as HTMLElement;
    container.style.display = "block";
  }

  /**
   * Hide the progress container
   */
  private hide(): void {
    const container = this.container.querySelector(".progress-container") as HTMLElement;
    container.style.display = "none";

    // Reset state
    this.activeOperations.clear();
    this.progressBar.classList.remove("indeterminate");
    this.progressBar.classList.remove("error");
    this.progressMessage.style.color = "";
  }

  /**
   * Inject CSS styles into the document
   */
  private injectStyles(): void {
    const styleId = "zoteroclaw-progressbar-styles";

    // Check if styles already exist
    if (this.doc.getElementById(styleId)) {
      return;
    }

    const style = this.doc.createElement("style");
    style.id = styleId;
    style.textContent = `
      .progress-container {
        background: #f5f5f5;
        border: 1px solid #ddd;
        border-radius: 4px;
        padding: 12px;
        margin: 8px 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }

      .progress-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
      }

      .progress-label {
        font-weight: 600;
        font-size: 13px;
        color: #333;
      }

      .progress-close {
        background: none;
        border: none;
        font-size: 20px;
        cursor: pointer;
        color: #999;
        padding: 0;
        width: 24px;
        height: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 4px;
        transition: background 0.2s;
      }

      .progress-close:hover {
        background: #e0e0e0;
        color: #333;
      }

      .progress-bar-wrapper {
        background: #e0e0e0;
        border-radius: 2px;
        height: 8px;
        overflow: hidden;
      }

      .progress-bar {
        background: #2196F3;
        height: 100%;
        width: 0%;
        transition: width 0.3s ease, background-color 0.3s ease;
      }

      .progress-bar.indeterminate {
        animation: progress-indeterminate 1.5s infinite linear;
        background: linear-gradient(
          90deg,
          #2196F3 0%,
          #64B5F6 50%,
          #2196F3 100%
        );
        background-size: 200% 100%;
      }

      .progress-bar.error {
        background: #F44336 !important;
      }

      @keyframes progress-indeterminate {
        0% { background-position: 100% 0; }
        100% { background-position: -100% 0; }
      }

      .progress-message {
        font-size: 12px;
        color: #666;
        margin-top: 6px;
        word-break: break-word;
      }
    `;

    this.doc.head.appendChild(style);
  }

  /**
   * Destroy the progress bar and clean up
   */
  destroy(): void {
    this.hide();
    if (this.unsubscribe) {
      this.unsubscribe();
    }
  }
}

/**
 * Helper function to initialize ProgressBar in a chat window
 *
 * @param containerSelector - CSS selector for the container element
 * @returns ProgressBar instance or null
 */
export function initProgressBar(containerSelector: string): ProgressBar | null {
  const container = document.querySelector(containerSelector);
  if (!container) {
    console.error(`ProgressBar: Container not found: ${containerSelector}`);
    return null;
  }

  try {
    return new ProgressBar(container as HTMLElement);
  } catch (e) {
    console.error("ProgressBar: Failed to initialize:", e);
    return null;
  }
}
