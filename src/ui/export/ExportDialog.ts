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
import { getString } from "../../utils/locale";

export interface ExportDialogConfig {
  /** Pre-selected session ID (optional) */
  sessionId?: string;
  /** Soul ID to filter sessions (optional) */
  soulId?: string;
  /** Callback when export completes */
  onExportComplete?: (filename: string) => void;
  /** Callback when dialog closes */
  onClose?: () => void;
}

class ExportDialog {
  private container: HTMLElement | null = null;
  private overlay: HTMLElement | null = null;
  private config: ExportDialogConfig = {};
  private doc: Document | null = null;

  private sessionSelect: HTMLSelectElement | null = null;
  private formatSelect: HTMLSelectElement | null = null;
  private exportButton: HTMLButtonElement | null = null;
  private cancelButton: HTMLButtonElement | null = null;
  private progressContainer: HTMLElement | null = null;
  private progressBar: HTMLElement | null = null;
  private progressText: HTMLElement | null = null;

  private sessions: ChatSession[] = [];
  private isExporting = false;

  async show(config: ExportDialogConfig = {}, doc?: Document): Promise<void> {
    this.config = config;
    this.doc = doc || document;

    try {
      this.sessions = await exportManager.getAvailableSessions(config.soulId);

      this.buildDialog();

      this.bindEvents();

    } catch (error) {
      this.showError(getString("export-load-failed"));
    }
  }

  hide(): void {
    if (this.isExporting) {
      if (!confirm(getString("export-close-confirm"))) {
        return;
      }
    }

    this.destroy();
    this.config.onClose?.();
  }

  private buildDialog(): void {
    if (!this.doc) return;
    this.overlay = this.doc.createElement("div");
    this.overlay.className = "export-dialog-overlay";
    this.overlay.innerHTML = `
      <div class="export-dialog-backdrop"></div>
      <div class="export-dialog-container">
        <div class="export-dialog">
          <div class="export-dialog-header">
            <h2 class="export-dialog-title">${getString("export-title")}</h2>
            <div class="export-dialog-close" data-action="close" title="${getString("export-close")}">
              ${Icons.get(IconName.X, { size: 20 })}
            </div>
          </div>

          <div class="export-dialog-body">
            <!-- Session Selection -->
            <div class="export-dialog-section">
              <label class="export-dialog-label">${getString("export-select-session")}</label>
              <select class="export-dialog-select" id="export-session-select">
                <option value="all">${getString("export-all-sessions", { args: { count: this.sessions.length } })}</option>
                ${this.sessions.map(session => `
                  <option value="${session.id}" ${this.config.sessionId === session.id ? 'selected' : ''}>
                    ${this.escapeHtml(session.title)} (${getString("export-messages-count", { args: { count: session.messageCount } })})
                  </option>
                `).join('')}
              </select>
              ${this.sessions.length === 0 ? `<p class="export-dialog-hint">${getString("export-no-sessions")}</p>` : ''}
            </div>

            <!-- Format Selection -->
            <div class="export-dialog-section">
              <label class="export-dialog-label">${getString("export-format")}</label>
              <select class="export-dialog-select" id="export-format-select">
                <option value="json">${getString("export-format-json")}</option>
                <option value="markdown" selected>${getString("export-format-markdown")}</option>
                <option value="txt">${getString("export-format-txt")}</option>
                <option value="html">${getString("export-format-html")}</option>
              </select>
            </div>

            <!-- Options -->
            <div class="export-dialog-section">
              <label class="export-dialog-label">${getString("export-options")}</label>
              <label class="export-dialog-checkbox">
                <input type="checkbox" id="export-include-metadata" checked />
                ${getString("export-include-metadata")}
              </label>
              <label class="export-dialog-checkbox">
                <input type="checkbox" id="export-include-timestamps" checked />
                ${getString("export-include-timestamps")}
              </label>
            </div>

            <!-- Progress (hidden by default) -->
            <div class="export-dialog-progress" id="export-progress" style="display: none;">
              <div class="progress-bar-container">
                <div class="progress-bar" id="export-progress-bar"></div>
              </div>
              <div class="progress-text" id="export-progress-text">${getString("export-preparing")}</div>
            </div>
          </div>

          <div class="export-dialog-footer">
            <div class="export-dialog-btn export-dialog-btn-secondary" id="export-cancel-btn">
              ${getString("export-cancel")}
            </div>
            <div class="export-dialog-btn export-dialog-btn-primary" id="export-export-btn">
              ${Icons.get(IconName.Settings, { size: 16 })} ${getString("export-export-btn")}
            </div>
          </div>
        </div>
      </div>
    `;

    this.doc.body.appendChild(this.overlay);
    this.container = this.overlay.querySelector(".export-dialog") as HTMLElement;

    this.sessionSelect = this.overlay.querySelector("#export-session-select") as HTMLSelectElement;
    this.formatSelect = this.overlay.querySelector("#export-format-select") as HTMLSelectElement;
    this.exportButton = this.overlay.querySelector("#export-export-btn") as HTMLButtonElement;
    this.cancelButton = this.overlay.querySelector("#export-cancel-btn") as HTMLButtonElement;
    this.progressContainer = this.overlay.querySelector("#export-progress") as HTMLElement;
    this.progressBar = this.overlay.querySelector("#export-progress-bar") as HTMLElement;
    this.progressText = this.overlay.querySelector("#export-progress-text") as HTMLElement;

    requestAnimationFrame(() => {
      this.overlay?.classList.add("show");
    });
  }

  private bindEvents(): void {
    if (!this.overlay) return;

    const closeBtn = this.overlay.querySelector("[data-action='close']");
    closeBtn?.addEventListener("click", () => this.hide());

    this.cancelButton?.addEventListener("click", () => this.hide());

    this.exportButton?.addEventListener("click", () => this.handleExport());

    const backdrop = this.overlay.querySelector(".export-dialog-backdrop");
    backdrop?.addEventListener("click", () => this.hide());

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        this.hide();
        this.doc?.removeEventListener("keydown", handleEscape);
      }
    };
    this.doc.addEventListener("keydown", handleEscape);
  }

  private async handleExport(): Promise<void> {
    if (!this.sessionSelect || !this.formatSelect || this.isExporting) {
      return;
    }

    const sessionId = this.sessionSelect.value;
    const format = this.formatSelect.value as ExportFormat;
    const includeMetadata = (this.overlay?.querySelector("#export-include-metadata") as HTMLInputElement)?.checked ?? true;
    const includeTimestamps = (this.overlay?.querySelector("#export-include-timestamps") as HTMLInputElement)?.checked ?? true;

    if (this.sessions.length === 0 && sessionId === "all") {
      this.showError(getString("export-no-sessions-error"));
      return;
    }

    this.setExporting(true);

    try {
      const onProgress: ExportProgressCallback = (progress) => {
        this.updateProgress(progress.current, progress.total, progress.message);
      };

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

      const mimeType = exportManager.getMimeType(format);
      exportManager.downloadFile(content, filename, mimeType);

      this.updateProgress(100, 100, getString("export-complete"));

      this.config.onExportComplete?.(filename);

      setTimeout(() => {
        this.hide();
      }, 1500);

    } catch (error) {
      this.showError(error instanceof Error ? error.message : getString("export-failed"));
      this.setExporting(false);
    }
  }

  private setExporting(isExporting: boolean): void {
    this.isExporting = isExporting;

    if (this.exportButton) {
      this.exportButton.disabled = isExporting;
      this.exportButton.textContent = isExporting ? getString("export-exporting") : `${Icons.get(IconName.Settings, { size: 16 })} ${getString("export-export-btn")}`;
    }

    if (this.cancelButton) {
      this.cancelButton.textContent = isExporting ? getString("export-close") : getString("export-cancel");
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

  private updateProgress(current: number, total: number, message: string): void {
    if (this.progressBar) {
      const percentage = Math.floor((current / total) * 100);
      this.progressBar.style.width = `${percentage}%`;
    }

    if (this.progressText) {
      this.progressText.textContent = message;
    }
  }

  private showError(message: string): void {
    if (!this.container) return;

    const existingError = this.container.querySelector(".export-dialog-error");
    if (existingError) {
      existingError.remove();
    }

    const errorEl = (this.doc || document).createElement("div");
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

  private escapeHtml(text: string): string {
    const div = (this.doc || document).createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  private destroy(): void {
    if (this.overlay) {
      this.overlay.classList.remove("show");

      setTimeout(() => {
        this.overlay?.remove();
      }, 200);
    }

    this.container = null;
    this.overlay = null;
    this.doc = null;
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

const exportDialog = new ExportDialog();

export default exportDialog;
export { ExportDialog };
