/**
 * MessageRenderer — message HTML rendering for VirtualList.
 * Extracted from ChatWindow.
 *
 * Handles:
 * - Rendering individual message items (avatar, content, actions)
 * - Markdown/LaTeX/diagram rendering
 * - Thinking & tool call collapsible sections
 * - Empty state show/hide
 */

import { markdownToHtml } from "../../utils/markdown";
import costTracker from "../../core/ai/CostTracker";
import Icons, { IconName } from "../../utils/icons";
import { getString } from "../../utils/locale";
import { escapeHtml, getRoleAvatar, getRoleName, formatTime } from "./utils";
import type { ChatMessage } from "../../types/chat";
import type { VirtualItem } from "./VirtualList";
import type { ChatWindowContext } from "./ChatWindowContext";

export class MessageRenderer {
  private ctx: ChatWindowContext;

  constructor(ctx: ChatWindowContext) {
    this.ctx = ctx;
  }

  /**
   * Render a single message item for VirtualList.
   * Returns an HTMLElement created in the iframe document.
   */
  renderMessageItem(
    item: VirtualItem<ChatMessage>,
    index: number,
    mathRenderer: any,
    researchState: any,
  ): HTMLElement {
    const message = item.data;
    const doc = this.ctx.iframeDoc;
    if (!doc) {
      const fallback = document.createElement("div");
      fallback.className = `chat-message message-${message.role}`;
      fallback.textContent = message.content;
      return fallback;
    }

    const messageEl = doc.createElement("div");
    messageEl.className = `chat-message message-${message.role}`;
    if (message.metadata?.type === "research") {
      messageEl.classList.add("research-report");
    }
    messageEl.dataset.messageId = message.id;

    // Markdown rendering for assistant/system, escape for user
    // _displayHtml is set by DiagramRenderer after mermaid → SVG conversion;
    // it preserves the original message.content for source toggle / export.
    const displayHtml = (message as any)._displayHtml;
    let contentHtml =
      message.role === "assistant" || message.role === "system"
        ? displayHtml
          ? displayHtml
          : message.isHtml
            ? message.content
            : markdownToHtml(message.content)
        : escapeHtml(message.content, doc);

    // LaTeX rendering
    if (mathRenderer) {
      contentHtml = mathRenderer.renderText(contentHtml);
    }

    const tokenFooter = message.metadata?.tokens
      ? (() => {
          const parts = [
            `${message.metadata.tokens.prompt || 0} in / ${message.metadata.tokens.completion || 0} out`,
          ];
          const costStr = costTracker.formatCost(this.ctx.sessionId);
          const costNum = costTracker.estimateCost(this.ctx.sessionId);
          if (costNum > 0) {
            parts.push(costStr);
          }
          return `
        <div class="message-footer">
          <span class="token-usage">${parts.join(" · ")}</span>
        </div>
      `;
        })()
      : "";

    const thinkingToolsHtml = this.renderThinkingAndToolsSection(message);

    const htmlString = `
      <div class="message-avatar">${getRoleAvatar(message.role)}</div>
      <div class="message-body">
        <div class="message-header">
          <span class="message-role">${getRoleName(message.role)}</span>
          <span class="message-time">${formatTime(message.timestamp)}</span>
        </div>
        <div class="message-content leadero-markdown">${contentHtml}</div>
        ${this.renderMessageActions(message)}
        ${tokenFooter}
      </div>
    `;

    // XUL-safe: DOMParser + importNode
    const parser = new doc.defaultView!.DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${htmlString}</div>`, "text/html");
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        messageEl.appendChild(imported);
      }
    }

    // Append thinking-tools section via separate DOMParser call
    if (thinkingToolsHtml) {
      const ttParser = new doc.defaultView!.DOMParser();
      const ttDoc = ttParser.parseFromString(`<div>${thinkingToolsHtml}</div>`, "text/html");
      const ttSource = ttDoc.body.firstChild as HTMLElement;
      if (ttSource) {
        const messageBody = messageEl.querySelector(".message-body");
        const actionsEl = messageEl.querySelector(".message-actions") as HTMLElement;
        if (messageBody && actionsEl) {
          const ttChildren = Array.from(ttSource.childNodes);
          for (const child of ttChildren) {
            const imported = doc.importNode(child, true);
            messageBody.insertBefore(imported, actionsEl);
          }
        } else if (messageBody) {
          const ttChildren = Array.from(ttSource.childNodes);
          for (const child of ttChildren) {
            const imported = doc.importNode(child, true);
            messageBody.appendChild(imported);
          }
        }
      }
    }

    // Pre-fill research clarification inputs
    if (researchState?.phase === "awaiting-answer" && message.id.startsWith("sys_research_")) {
      const inputs = messageEl.querySelectorAll("input[data-qid]");
      for (const input of inputs) {
        const saved = researchState.userAnswers.get(input.getAttribute("data-qid"));
        if (saved) (input as HTMLInputElement).value = saved;
      }
    }

    return messageEl;
  }

  /**
   * Render collapsible thinking & tool calls section.
   * Supports interleaved timeline (thinking/tools in chronological order)
   * and legacy separate thinkingSteps/toolCalls arrays.
   */
  private renderThinkingAndToolsSection(message: ChatMessage): string {
    const timeline = message.metadata?.timeline as Array<any> | undefined;
    const toolCalls = message.metadata?.toolCalls;
    const thinkingSteps = message.metadata?.thinkingSteps;

    // Timeline mode: interleaved thinking + tool calls
    if (timeline && timeline.length > 0) {
      const toolCount = timeline.filter((e: any) => e.type === "tool").length;
      const successCount = timeline.filter((e: any) => e.type === "tool" && e.success !== false).length;
      const failCount = toolCount - successCount;
      const summaryText = getString("chat-tool-calls-summary", {
        args: { count: String(toolCount), success: String(successCount), failed: String(failCount) },
      });

      const contentHtml = timeline.map((entry: any) => {
        if (entry.type === "thinking") {
          return `<div class="thinking-block">${escapeHtml(entry.content)}</div>`;
        }
        return this.renderToolCallCard(entry);
      }).join("");

      return `<div class="thinking-tools-section" data-action="toggleThinkingTools">
        <div class="thinking-tools-summary">${summaryText}</div>
        <div class="thinking-tools-content">${contentHtml}</div>
      </div>`;
    }

    // Legacy mode: separate thinkingSteps + toolCalls
    const hasThinking = thinkingSteps && thinkingSteps.length > 0;
    const hasTools = toolCalls && toolCalls.length > 0;

    if (!hasThinking && !hasTools) return "";

    let summaryText = "";
    if (hasThinking && hasTools) {
      summaryText = getString("chat-thinking-and-tools", {
        args: { count: String(toolCalls!.length) },
      });
    } else if (hasThinking) {
      summaryText = getString("chat-thinking-label");
    } else {
      const successCount = toolCalls!.filter((tc) => tc.success !== false).length;
      const failCount = toolCalls!.length - successCount;
      summaryText = getString("chat-tool-calls-summary", {
        args: {
          count: String(toolCalls!.length),
          success: String(successCount),
          failed: String(failCount),
        },
      });
    }

    let contentHtml = "";

    if (hasThinking) {
      const thinkingHtml = thinkingSteps!
        .map((step) => `<div class="thinking-block">${escapeHtml(step)}</div>`)
        .join("");
      contentHtml += `<div class="thinking-label">${getString("chat-thinking-label")}</div>${thinkingHtml}`;
    }

    if (hasTools) {
      const toolCardsHtml = toolCalls!
        .map((tc) => this.renderToolCallCard(tc))
        .join("");

      contentHtml += `<div class="tools-label">${getString("chat-tool-calls-label", {
        args: { count: String(toolCalls!.length) },
      })}</div>${toolCardsHtml}`;
    }

    return `<div class="thinking-tools-section" data-action="toggleThinkingTools">
      <div class="thinking-tools-summary">${summaryText}</div>
      <div class="thinking-tools-content">${contentHtml}</div>
    </div>`;
  }

  /**
   * Render a single tool call card (used by both timeline and legacy modes).
   */
  private renderToolCallCard(tc: any): string {
    const maxArgLen = 200;
    const maxResultLen = 300;
    const isSuccess = tc.success !== false;
    const statusClass = isSuccess ? "success" : "failed";
    const statusIcon = isSuccess ? "\u2713" : "\u2717";

    let argsStr = "";
    if (tc.arguments !== undefined) {
      try {
        const json =
          typeof tc.arguments === "string"
            ? tc.arguments
            : JSON.stringify(tc.arguments, null, 2);
        argsStr = json.length > maxArgLen ? json.substring(0, maxArgLen) + "..." : json;
      } catch {
        argsStr = String(tc.arguments).substring(0, maxArgLen);
      }
    }

    let resultStr = "";
    if (tc.result !== undefined) {
      const raw =
        typeof tc.result === "string"
          ? tc.result
          : JSON.stringify(tc.result, null, 2);
      resultStr = raw.length > maxResultLen ? raw.substring(0, maxResultLen) + "..." : raw;
    }

    return `<div class="tool-call-card ${statusClass}">
      <div class="tool-call-header">
        <span class="tool-call-name">${escapeHtml(tc.name)}</span>
        <span class="tool-call-status">${statusIcon}</span>
      </div>
      ${argsStr ? `<div class="tool-call-detail"><span class="tool-call-detail-label">${getString("chat-tool-args")}</span><pre class="tool-call-pre">${escapeHtml(argsStr)}</pre></div>` : ""}
      ${resultStr ? `<div class="tool-call-detail"><span class="tool-call-detail-label">${getString("chat-tool-result")}</span><pre class="tool-call-pre">${escapeHtml(resultStr)}</pre></div>` : ""}
    </div>`;
  }

  /**
   * Render message action buttons.
   */
  private renderMessageActions(message: ChatMessage): string {
    if (message.role === "system") return "";

    return `
      <div class="message-actions">
        <div class="action-btn" data-action="copy" title="${getString("chat-action-copy-markdown")}">
          ${Icons.get(IconName.Copy, { size: 12 })}
        </div>
        <div class="action-btn" data-action="quote" title="${getString("chat-action-quote")}">
          ${Icons.get(IconName.Quote, { size: 12 })}
        </div>
        ${message.role === "user" ? `
          <div class="action-btn" data-action="edit" title="${getString("chat-action-edit")}">
            ${Icons.get(IconName.Pencil, { size: 12 })}
          </div>
        ` : ""}
        ${message.role === "assistant" ? `
          <div class="action-btn" data-action="regenerate" title="${getString("chat-action-regenerate")}">
            ${Icons.get(IconName.Refresh, { size: 12 })}
          </div>
          <div class="action-btn" data-action="saveAsNote" title="${getString("chat-action-save-as-note")}">
            ${Icons.get(IconName.Note, { size: 12 })}
          </div>
          <div class="action-btn" data-action="toggleSource" title="${getString("chat-action-view-source")}">
            ${Icons.get(IconName.Code, { size: 12 })}
          </div>
        ` : ""}
      </div>
    `;
  }
}

export default MessageRenderer;
