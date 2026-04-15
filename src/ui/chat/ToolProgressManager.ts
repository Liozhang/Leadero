/**
 * ToolProgressManager — tool progress badge display in the status indicator.
 * Extracted from ChatWindow.
 *
 * Manages the lifecycle of tool execution badges:
 * - Adding badges when a tool starts
 * - Updating status (running → complete/failed)
 * - Enforcing a visible badge limit
 * - Overflow indicator ("…+3")
 * - Clearing all badges
 */

import type { ProgressEvent } from "../../core/progress/ProgressTracker";

export class ToolProgressManager {
  private activeToolBadges: Map<string, { el: HTMLElement; status: string }> = new Map();

  /**
   * Handle a progress event from ProgressTracker.
   */
  onToolProgress(event: ProgressEvent, statusElement: HTMLElement | null): void {
    const badgeContainer = statusElement?.querySelector(".tool-badges") as HTMLElement;
    if (!badgeContainer) return;

    switch (event.type) {
      case "start":
        this.addToolBadge(badgeContainer, event.data.id, event.data.name, "running");
        break;
      case "complete":
        this.updateToolBadge(badgeContainer, event.data.id, "complete");
        break;
      case "error":
        this.updateToolBadge(badgeContainer, event.data.id, "failed");
        break;
    }
    this.enforceBadgeLimit(badgeContainer);
  }

  addToolBadge(container: HTMLElement, id: string, name: string, status: string): void {
    if (this.activeToolBadges.has(id)) return;
    const badge = container.ownerDocument!.createElement("span");
    badge.className = `tool-badge tool-${status}`;
    badge.textContent = name;
    container.appendChild(badge);
    this.activeToolBadges.set(id, { el: badge, status });
  }

  private updateToolBadge(container: HTMLElement, id: string, status: string): void {
    const entry = this.activeToolBadges.get(id);
    if (!entry) return;
    entry.el.className = `tool-badge tool-${status}`;
    entry.status = status;

    if (status === "complete" || status === "failed") {
      setTimeout(() => {
        if (entry.el.parentNode) {
          entry.el.remove();
        }
        this.activeToolBadges.delete(id);
        this.updateOverflowBadge(container);
      }, status === "complete" ? 1500 : 5000);
    }
  }

  private enforceBadgeLimit(container: HTMLElement): void {
    const MAX_VISIBLE = 3;
    const badges = Array.from(this.activeToolBadges.values());
    if (badges.length <= MAX_VISIBLE) {
      badges.forEach((b) => { b.el.style.display = ""; });
      this.updateOverflowBadge(container);
      return;
    }

    badges.forEach((b, i) => {
      b.el.style.display = i < MAX_VISIBLE ? "" : "none";
    });
    this.updateOverflowBadge(container);
  }

  private updateOverflowBadge(container: HTMLElement): void {
    let overflow = container.querySelector(".tool-overflow") as HTMLElement;
    const hiddenCount = Array.from(this.activeToolBadges.values())
      .filter((b) => b.el.style.display === "none").length;

    if (hiddenCount > 0) {
      if (!overflow) {
        overflow = container.ownerDocument!.createElement("span");
        overflow.className = "tool-badge tool-overflow";
        container.appendChild(overflow);
      }
      overflow.textContent = `…+${hiddenCount}`;
    } else if (overflow) {
      overflow.remove();
    }
  }

  clearToolBadges(statusElement: HTMLElement | null): void {
    const container = statusElement?.querySelector(".tool-badges") as HTMLElement;
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);
    this.activeToolBadges.clear();
  }
}

export default ToolProgressManager;
