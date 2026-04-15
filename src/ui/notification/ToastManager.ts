/**
 * ToastManager — Non-blocking floating notifications.
 *
 * Uses XUL-safe DOM construction (createElement, not innerHTML).
 * Manages a stack of toasts with auto-dismiss and manual close.
 * Supports priority levels, persistent toasts, and action buttons.
 */

type ToastType = "info" | "success" | "warning" | "error";
type ToastPriority = "low" | "normal" | "high" | "critical";

interface ToastOptions {
  type?: ToastType;
  duration?: number;
  priority?: ToastPriority;
  persistent?: boolean;
  action?: { label: string; callback: () => void };
}

interface Toast {
  id: number;
  element: HTMLElement;
  timer: ReturnType<typeof setTimeout> | null;
  priority: ToastPriority;
  persistent: boolean;
}

const PRIORITY_ORDER: Record<ToastPriority, number> = {
  low: 0,
  normal: 1,
  high: 2,
  critical: 3,
};

class ToastManager {
  private container: HTMLElement | null = null;
  private toasts: Toast[] = [];
  private nextId = 0;
  private maxVisible = 3;

  /** Initialize with a container element (call once during ChatWindow setup) */
  init(container: HTMLElement): void {
    this.container = container;
  }

  /** Show a toast notification */
  show(message: string, options?: ToastOptions): void {
    if (!this.container) return;

    const type = options?.type || "info";
    const duration = options?.duration ?? 4000;
    const priority = options?.priority || "normal";
    const persistent = options?.persistent || false;

    // Dismiss lowest-priority toast if at capacity (never dismiss higher priority)
    while (this.toasts.length >= this.maxVisible) {
      const lowestIdx = this.findLowestPriorityIndex();
      if (lowestIdx !== -1 && PRIORITY_ORDER[this.toasts[lowestIdx].priority] < PRIORITY_ORDER[priority]) {
        this.dismissToast(this.toasts[lowestIdx].id);
      } else {
        break;
      }
    }

    const doc = this.container.ownerDocument;
    if (!doc) return;

    // Build toast element using createElement (XUL-safe)
    const toast = doc.createElement("div");
    toast.className = `toast toast--${type}${persistent ? " toast--persistent" : ""}${priority === "critical" ? " toast--critical" : ""}`;

    const msgSpan = doc.createElement("span");
    msgSpan.className = "toast-message";
    msgSpan.textContent = message;

    toast.appendChild(msgSpan);

    // Optional action button
    if (options?.action) {
      const actionSpan = doc.createElement("span");
      actionSpan.className = "toast-action";
      actionSpan.textContent = options.action.label;
      actionSpan.addEventListener("click", () => {
        options.action!.callback();
        this.dismissToast(id);
      });
      toast.appendChild(actionSpan);
    }

    const dismissSpan = doc.createElement("span");
    dismissSpan.className = "toast-dismiss";
    dismissSpan.textContent = "\u2715"; // ✕
    toast.appendChild(dismissSpan);

    const id = this.nextId++;

    // Dismiss on click
    dismissSpan.addEventListener("click", () => {
      this.dismissToast(id);
    });

    this.container.appendChild(toast);

    // Auto-dismiss timer (skip for persistent toasts)
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (!persistent) {
      timer = setTimeout(() => {
        this.dismissToast(id);
      }, duration);
      if (timer.unref) timer.unref();
    }

    this.toasts.push({ id, element: toast, timer, priority, persistent });
  }

  private findLowestPriorityIndex(): number {
    let lowestIdx = -1;
    let lowestVal = Infinity;
    for (let i = 0; i < this.toasts.length; i++) {
      const val = PRIORITY_ORDER[this.toasts[i].priority];
      if (val < lowestVal) {
        lowestVal = val;
        lowestIdx = i;
      }
    }
    return lowestIdx;
  }

  private dismissToast(id: number): void {
    const idx = this.toasts.findIndex((t) => t.id === id);
    if (idx === -1) return;

    const toast = this.toasts[idx];
    if (toast.timer) clearTimeout(toast.timer);

    // Animate out
    toast.element.classList.add("toast--dismissing");
    setTimeout(() => {
      toast.element.remove();
    }, 300);

    this.toasts.splice(idx, 1);
  }

  /** Quick helpers */
  info(message: string): void { this.show(message, { type: "info" }); }
  success(message: string): void { this.show(message, { type: "success" }); }
  warning(message: string): void { this.show(message, { type: "warning" }); }
  error(message: string): void { this.show(message, { type: "error", duration: 6000 }); }

  /** Critical notification — persistent, high priority, error styling */
  critical(message: string): void {
    this.show(message, { type: "error", priority: "critical", persistent: true });
  }

  /** Persistent notification — stays until manually dismissed */
  persistent(message: string, options?: Partial<ToastOptions>): void {
    this.show(message, { ...options, persistent: true });
  }
}

export default new ToastManager();
