/**
 * Export Dialog - Modal dialog for export functionality
 *
 * Provides a user-friendly interface for:
 * - Selecting sessions to export (single or all)
 * - Choosing export format
 * - Initiating export with progress indicator
 */

import type { ChatSession, ExportFormat } from "../../types/chat";
import exportManager, { ExportProgressCallback } from "./ExportManager";
import Icons, { IconName } from "../../utils/icons";
import { log, logError } from "../../utils/logger";

/**
 * Export dialog configuration
 */
interface ExportDialogConfig {
  /** Pre-selected session ID (optional) */
  sessionId?: string;
  /** Soul ID to filter sessions (optional) */
  soulId?: string;
  /** Callback when export completes */
  onExportComplete?: (filename: string) => void;
  /** Callback when dialog closes */
  onClose?: () => void;
}

/**
 * Export Dialog class
 */
class ExportDialog {
  private container: HTMLElement | null = null;
  private overlay: HTMLElement | null = null;
  private config: ExportDialogConfig = {};

  // UI Elements
  private sessionSelect: HTMLSelectElement | null = null;
  private formatSelect: HTMLSelectElement | null = null;
  private exportButton: HTMLButtonElement | null = null;
  private cancelButton: HTMLButtonElement | null = null;
  private progressContainer: HTMLElement | null = null;
  private progressBar: HTMLElement | null = null;
  private progressText: HTMLElement | null = null;

  // State
  private sessions: ChatSession[] = [];
  private isExporting = false;

  /**
   * Show the export dialog
   */
  async show(config: ExportDialogConfig = {}): Promise<void> {
    this.config = config;

    try {
      // Load available sessions
      this.sessions = await exportManager.getAvailableSessions(config.soulId);

      // Build and inject dialog
      this.buildDialog();

      // Bind events
      this.bindEvents();

      log("Export dialog shown");
    } catch (error) {
      logError("Failed to show export dialog:", error);
      this.showError("Failed to load sessions. Please try again.");
    }
  }

  /**
   * Hide the dialog
   */
  hide(): void {
    if (this.isExporting) {
      if (!confirm("Export is in progress. Close anyway?")) {
        return;
      }
    }

    this.destroy();
    this.config.onClose?.();
    log("Export dialog hidden");
  }

  /**
   * Build dialog HTML
   */
  private buildDialog(): void {
    // Create overlay
    this.overlay = document.createElement("div");
    this.overlay.className = "export-dialog-overlay";
    this.overlay.innerHTML = `
      <div class="export-dialog-backdrop"></div>
      <div class="export-dialog-container">
        <div class="export-dialog">
          <div class="export-dialog-header">
            <h2 class="export-dialog-title">Export Chat</h2>
            <button class="export-dialog-close" data-action="close" title="Close">
              ${Icons.get(IconName.X, { size: 20 })}
            </button>
          </div>

          <div class="export-dialog-body">
            <!-- Session Selection -->
            <div class="export-dialog-section">
              <label class="export-dialog-label">Select Session</label>
              <select class="export-dialog-select" id="export-session-select">
                <option value="all">All Sessions (${this.sessions.length})</option>
                ${this.sessions.map(session => `
                  <option value="${session.id}" ${this.config.sessionId === session.id ? 'selected' : ''}>
                    ${this.escapeHtml(session.title)} (${session.messageCount} messages)
                  </option>
                `).join('')}
              </select>
              ${this.sessions.length === 0 ? '<p class="export-dialog-hint">No sessions available</p>' : ''}
            </div>

            <!-- Format Selection -->
            <div class="export-dialog-section">
              <label class="export-dialog-label">Export Format</label>
              <select class="export-dialog-select" id="export-format-select">
                <option value="json">JSON (Full data with metadata)</option>
                <option value="markdown" selected>Markdown (Formatted text)</option>
                <option value="txt">Plain Text</option>
                <option value="html">HTML (Styled document)</option>
              </select>
            </div>

            <!-- Options -->
            <div class="export-dialog-section">
              <label class="export-dialog-label">Options</label>
              <label class="export-dialog-checkbox">
                <input type="checkbox" id="export-include-metadata" checked />
                Include session metadata
              </label>
              <label class="export-dialog-checkbox">
                <input type="checkbox" id="export-include-timestamps" checked />
                Include timestamps
              </label>
            </div>

            <!-- Progress (hidden by default) -->
            <div class="export-dialog-progress" id="export-progress" style="display: none;">
              <div class="progress-bar-container">
                <div class="progress-bar" id="export-progress-bar"></div>
              </div>
              <div class="progress-text" id="export-progress-text">Preparing export...</div>
            </div>
          </div>

          <div class="export-dialog-footer">
            <button class="export-dialog-btn export-dialog-btn-secondary" id="export-cancel-btn">
              Cancel
            </button>
            <button class="export-dialog-btn export-dialog-btn-primary" id="export-export-btn">
              ${Icons.get(IconName.Settings, { size: 16 })} Export
            </button>
          </div>
        </div>
      </div>
    `;

    // Add to document
    document.body.appendChild(this.overlay);
    this.container = this.overlay.querySelector(".export-dialog") as HTMLElement;

    // Cache DOM references
    this.sessionSelect = this.overlay.querySelector("#export-session-select") as HTMLSelectElement;
    this.formatSelect = this.overlay.querySelector("#export-format-select") as HTMLSelectElement;
    this.exportButton = this.overlay.querySelector("#export-export-btn") as HTMLButtonElement;
    this.cancelButton = this.overlay.querySelector("#export-cancel-btn") as HTMLButtonElement;
    this.progressContainer = this.overlay.querySelector("#export-progress") as HTMLElement;
    this.progressBar = this.overlay.querySelector("#export-progress-bar") as HTMLElement;
    this.progressText = this.overlay.querySelector("#export-progress-text") as HTMLElement;

    // Animate in
    requestAnimationFrame(() => {
      this.overlay?.classList.add("show");
    });
  }

  /**
   * Bind event listeners
   */
  private bindEvents(): void {
    if (!this.overlay) return;

    // Close button
    const closeBtn = this.overlay.querySelector("[data-action='close']");
    closeBtn?.addEventListener("click", () => this.hide());

    // Cancel button
    this.cancelButton?.addEventListener("click", () => this.hide());

    // Export button
    this.exportButton?.addEventListener("click", () => this.handleExport());

    // Close on backdrop click
    const backdrop = this.overlay.querySelector(".export-dialog-backdrop");
    backdrop?.addEventListener("click", () => this.hide());

    // Close on Escape key
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        this.hide();
        document.removeEventListener("keydown", handleEscape);
      }
    };
    document.addEventListener("keydown", handleEscape);
  }

  /**
   * Handle export action
   */
  private async handleExport(): Promise<void> {
    if (!this.sessionSelect || !this.formatSelect || this.isExporting) {
      return;
    }

    const sessionId = this.sessionSelect.value;
    const format = this.formatSelect.value as ExportFormat;
    const includeMetadata = (this.overlay?.querySelector("#export-include-metadata") as HTMLInputElement)?.checked ?? true;
    const includeTimestamps = (this.overlay?.querySelector("#export-include-timestamps") as HTMLInputElement)?.checked ?? true;

    // Validate
    if (this.sessions.length === 0 && sessionId === "all") {
      this.showError("No sessions to export");
      return;
    }

    // Start export
    this.setExporting(true);

    try {
      // Progress callback
      const onProgress: ExportProgressCallback = (progress) => {
        this.updateProgress(progress.current, progress.total, progress.message);
      };

      // Perform export
      let content: string;
      let filename: string;

      if (sessionId === "all") {
        content = await exportManager.exportAllSessions(
          this.config.soulId,
          format,
          { includeMetadata, includeTimestamps },
          onProgress
        );
        filename = exportManager.getSuggestedFilenameAllSessions(format);
      } else {
        content = await exportManager.exportSession(
          sessionId,
          format,
          { includeMetadata, includeTimestamps },
          onProgress
        );
        filename = exportManager.getSuggestedFilename(sessionId, format);
      }

      // Trigger download
      const mimeType = exportManager.getMimeType(format);
      exportManager.downloadFile(content, filename, mimeType);

      // Success
      this.updateProgress(100, 100, "Export complete!");

      // Notify callback
      this.config.onExportComplete?.(filename);

      // Close after a short delay
      setTimeout(() => {
        this.hide();
      }, 1500);

    } catch (error) {
      logError("Export failed:", error);
      this.showError(error instanceof Error ? error.message : "Export failed. Please try again.");
      this.setExporting(false);
    }
  }

  /**
   * Set exporting state
   */
  private setExporting(isExporting: boolean): void {
    this.isExporting = isExporting;

    if (this.exportButton) {
      this.exportButton.disabled = isExporting;
      this.exportButton.textContent = isExporting ? "Exporting..." : `${Icons.get(IconName.Settings, { size: 16 })} Export`;
    }

    if (this.cancelButton) {
      this.cancelButton.textContent = isExporting ? "Close" : "Cancel";
    }

    if (this.sessionSelect) {
      this.sessionSelect.disabled = isExporting;
    }

    if (this.formatSelect) {
      this.formatSelect.disabled = isExporting;
    }

    // Show/hide progress
    if (this.progressContainer) {
      this.progressContainer.style.display = isExporting ? "block" : "none";
    }

    if (isExporting && this.progressBar) {
      this.progressBar.style.width = "0%";
    }
  }

  /**
   * Update progress indicator
   */
  private updateProgress(current: number, total: number, message: string): void {
    if (this.progressBar) {
      const percentage = Math.floor((current / total) * 100);
      this.progressBar.style.width = `${percentage}%`;
    }

    if (this.progressText) {
      this.progressText.textContent = message;
    }
  }

  /**
   * Show error message
   */
  private showError(message: string): void {
    // Create error alert
    if (!this.container) return;

    const existingError = this.container.querySelector(".export-dialog-error");
    if (existingError) {
      existingError.remove();
    }

    const errorEl = document.createElement("div");
    errorEl.className = "export-dialog-error";
    errorEl.innerHTML = `
      ${Icons.get(IconName.AlertCircle, { size: 16 })} ${this.escapeHtml(message)}
    `;

    const body = this.container.querySelector(".export-dialog-body");
    body?.insertBefore(errorEl, body.firstChild);

    // Auto-remove after 5 seconds
    setTimeout(() => {
      errorEl.remove();
    }, 5000);
  }

  /**
   * Escape HTML to prevent XSS
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Destroy the dialog and cleanup
   */
  private destroy(): void {
    if (this.overlay) {
      this.overlay.classList.remove("show");

      // Remove after animation
      setTimeout(() => {
        this.overlay?.remove();
      }, 200);
    }

    // Clear references
    this.container = null;
    this.overlay = null;
    this.sessionSelect = null;
    this.formatSelect = null;
    this.exportButton = null;
    this.cancelButton = null;
    this.progressContainer = null;
    this.progressBar = null;
    this.progressText = null;

    this.isExporting = false;
  }
}

// Export singleton instance
const exportDialog = new ExportDialog();

export default exportDialog;
export { ExportDialog };
