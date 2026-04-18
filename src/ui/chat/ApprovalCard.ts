/**
 * ApprovalCard — shows an in-chat approval card for tool call permission
 * Extracted from ChatWindow.showApprovalCard().
 */

import { getString } from "../../utils/locale";

export class ApprovalCard {
  constructor(private cw: any) {}

  show(skillId: string, argsSummary: string): Promise<"block" | "allow_once" | "allow_session"> {
    const cw = this.cw;

    return new Promise((resolve) => {
      cw.approvalResolver = resolve;

      const doc = cw.iframeDoc;
      if (!doc || !cw.messagesContainer) {
        resolve("block");
        return;
      }

      // Auto-resolve as "block" after 5 minutes if user doesn't respond
      const timeout = (globalThis as any).setTimeout(() => {
        if (cw.approvalResolver === resolve) {
          cw.approvalResolver = null;
          const expiredCard = doc?.getElementById("approval-card-active");
          if (expiredCard) expiredCard.remove();
          resolve("block");
        }
      }, 300000);
      if ((timeout as any).unref) (timeout as any).unref();

      // Remove any existing approval card
      const existing = doc.getElementById("approval-card-active");
      if (existing) existing.remove();

      const card = doc.createElement("div");
      card.className = "approval-card";
      card.id = "approval-card-active";

      const header = doc.createElement("div");
      header.className = "approval-card-header";
      header.textContent = `${skillId}`;

      const desc = doc.createElement("div");
      desc.className = "approval-card-desc";
      desc.textContent = argsSummary;

      const actions = doc.createElement("div");
      actions.className = "approval-card-actions";

      const buttons: Array<{ label: string; value: "block" | "allow_once" | "allow_session"; cls: string }> = [
        { label: getString("approval-card-block"), value: "block", cls: "approval-btn-block" },
        { label: getString("approval-card-allow-once"), value: "allow_once", cls: "approval-btn-once" },
        { label: getString("approval-card-allow-session"), value: "allow_session", cls: "approval-btn-session" },
      ];

      for (const btn of buttons) {
        const el = doc.createElement("div");
        el.setAttribute("role", "button");
        el.setAttribute("tabindex", "0");
        el.className = `approval-btn ${btn.cls}`;
        el.textContent = btn.label;
        el.addEventListener("click", () => {
          (globalThis as any).clearTimeout(timeout);
          card.remove();
          cw.approvalResolver = null;
          resolve(btn.value);
        });
        el.addEventListener("keydown", (e: Event) => {
          if ((e as KeyboardEvent).key === "Enter") el.click();
        });
        actions.appendChild(el);
      }

      card.appendChild(header);
      card.appendChild(desc);
      card.appendChild(actions);
      cw.messagesContainer.appendChild(card);
      cw.scrollToBottom();
    });
  }
}
