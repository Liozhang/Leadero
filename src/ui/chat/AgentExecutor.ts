/**
 * AgentExecutor - Extracts agent execution logic from ChatWindow
 *
 * Contains the main agent execution method (sendMessageNonStream)
 * and related helper (buildToolCallSummary) that were previously
 * embedded in ChatWindow.
 */

import AgentEngine from "../../core/agent/AgentEngine";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import undoStore from "../../core/agent/UndoStore";
import toastManager from "../../ui/notification/ToastManager";
import { getString } from "../../utils/locale";
import { renderReviewCard } from "./ReviewCardRenderer";
import { SkillManager as _SkillManagerClass } from "../../core/skill/SkillManager";
import type { ChatMessage, SendOptions } from "../../types/chat";

export class AgentExecutor {
  constructor(private cw: any) {}  // ChatWindow instance

  /**
   * Build a compact summary of tool calls from assistant message metadata.
   * Used to preserve agent context when continuing after max iterations.
   */
  buildToolCallSummary(message: ChatMessage): string {
    const toolCalls = message.metadata?.toolCalls;
    if (!toolCalls || toolCalls.length === 0) return "";

    const maxShow = 20;
    const maxResultLen = 200;
    const maxTotalLen = 5000;

    const total = toolCalls.length;
    const recent = toolCalls.slice(-maxShow);
    const omitted = total - recent.length;

    const lines: string[] = [];
    let totalChars = 0;

    for (const tc of recent) {
      let resultStr = "";
      if (typeof tc.result === "string") {
        resultStr = tc.result.length > maxResultLen
          ? tc.result.substring(0, maxResultLen) + "..."
          : tc.result;
      } else if (tc.result !== undefined) {
        const json = JSON.stringify(tc.result);
        resultStr = json.length > maxResultLen
          ? json.substring(0, maxResultLen) + "..."
          : json;
      }
      const line = `- ${tc.name}: ${resultStr}`;
      totalChars += line.length;
      if (totalChars > maxTotalLen) break;
      lines.push(line);
    }

    let header = `[Previous round: ${total} tool calls executed`;
    if (omitted > 0) header += `, showing last ${lines.length}`;
    header += "]";

    return header + "\n" + lines.join("\n");
  }

  /**
   * Execute agent (formerly sendMessageNonStream in ChatWindow).
   * Runs AgentEngine, renders live progress, and adds the assistant message.
   */
  async execute(content: string, options: SendOptions): Promise<void> {
    const cw = this.cw;

    // Set thinking state
    cw.updateState("thinking");
    cw.userCancelled = false;

    // Create live progress element for real-time tool call display
    const doc = cw.iframeDoc;
    let liveEl: HTMLElement | null = null;
    const liveSteps: Array<{ type: "thinking" | "tool" | "system"; content: string; name?: string; success?: boolean; args?: string; result?: string }> = [];

    const createLiveElement = () => {
      if (!doc || !cw.messagesContainer) return;
      liveEl = doc.createElement("div");
      liveEl.className = "chat-message message-assistant live-progress";
      liveEl.id = "live-tool-progress";
      // Cap height so pinned element never fills the entire viewport,
      // which would push all message items above the visible area.
      liveEl.style.maxHeight = "50vh";
      liveEl.style.overflowY = "auto";
      liveEl.innerHTML = `
        <div class="message-avatar">🤖</div>
        <div class="message-body">
          <div class="message-header">
            <span class="message-role">${cw.getRoleName("assistant")}</span>
            <span class="live-progress-indicator" style="font-size:11px;color:var(--chat-fg-muted,#999)">...</span>
          </div>
          <div class="live-progress-content"></div>
        </div>
      `;
      // Register as pinned element so VirtualList tracks its height
      // for correct spacer calculations during tool execution
      if (cw.virtualList) {
        cw.virtualList.appendRawElement(liveEl);
      } else {
        cw.messagesContainer.appendChild(liveEl);
      }
      cw.scrollToBottom();
    };

    const updateLiveElement = () => {
      if (!liveEl || !doc) return;
      const contentDiv = liveEl.querySelector(".live-progress-content") as HTMLElement;
      if (!contentDiv) return;

      let html = "";
      for (const step of liveSteps) {
        if (step.type === "thinking" && step.content) {
          html += `<div class="live-thinking-step">${cw.escapeHtml(step.content)}</div>`;
        } else if (step.type === "system" && step.content) {
          html += `<div class="live-system-step">${cw.escapeHtml(step.content)}</div>`;
        } else if (step.type === "tool") {
          const statusIcon = step.success === false ? "✗" : "✓";
          const statusClass = step.success === false ? "failed" : "success";

          // Show args (truncated)
          let argsHtml = "";
          if (step.args) {
            try {
              const parsed = JSON.parse(step.args);
              const summary = Object.entries(parsed)
                .map(([k, v]) => `${k}: ${typeof v === "string" ? (v.length > 40 ? v.slice(0, 40) + "…" : v) : JSON.stringify(v)}`)
                .join(", ");
              argsHtml = `<div class="live-tool-args">${cw.escapeHtml(summary)}</div>`;
            } catch {
              argsHtml = step.args.length > 80
                ? `<div class="live-tool-args">${cw.escapeHtml(step.args.slice(0, 80))}…</div>`
                : `<div class="live-tool-args">${cw.escapeHtml(step.args)}</div>`;
            }
          }

          // Show error detail on failure
          let errorHtml = "";
          if (step.success === false && step.result) {
            const errMsg = typeof step.result === "string" ? step.result : JSON.stringify(step.result);
            errorHtml = `<div class="live-tool-error">${cw.escapeHtml(errMsg.length > 120 ? errMsg.slice(0, 120) + "…" : errMsg)}</div>`;
          }

          html += `<div class="live-tool-step ${statusClass}">
            <span class="live-tool-name">🔧 ${cw.escapeHtml(step.name || "")} ${statusIcon}</span>
            ${argsHtml}${errorHtml}
          </div>`;
        }
      }
      contentDiv.innerHTML = html;
      cw.scrollToBottom();
    };

    const removeLiveElement = () => {
      if (liveEl) {
        // Unregister from VirtualList so spacer heights stay correct
        if (cw.virtualList) {
          cw.virtualList.removeRawElement(liveEl);
        }
        if (liveEl.parentNode) {
          liveEl.parentNode.removeChild(liveEl);
        }
        liveEl = null;
      }
    };

    try {
      // Execute via AgentEngine
      // Convert image attachments to AIMessage images format
      const images = (options.attachments || [])
        .filter(a => a.type === "image")
        .map(a => ({ type: "image_url" as const, dataUrl: a.content }));

      const result = await AgentEngine.execute({
        message: content,
        soulId: cw.soulId,
        mode: cw.chatMode,
        ...(images.length > 0 ? { images } : {}),
        customInstructions: cw.customInstructions || undefined,
        conversationHistory: cw.messages
          .filter((m: ChatMessage) => m.role === "user" || m.role === "assistant")
          .map((m: ChatMessage) => {
            const base = { role: m.role as "user" | "assistant", content: m.content };
            // Agent mode: inject tool call summary for context continuity
            if (cw.chatMode === "agent" && m.role === "assistant" && m.metadata?.toolCalls?.length) {
              const summary = this.buildToolCallSummary(m);
              if (summary) {
                base.content = summary + "\n\n" + m.content;
              }
            }
            return base;
          }),
        context: {
          sessionId: cw.sessionId,
          ...(cw.activeItemIds.length > 0 ? { selectedItems: cw.activeItemIds } : {}),
        },
        onToolApproval: (skillId: string, argsSummary: string) => cw.showApprovalCard(skillId, argsSummary),
        onIteration: (iteration: number, info: any) => {
          // Create live element on first iteration with activity
          if (!liveEl) {
            createLiveElement();
          }
          if (info.thinking) {
            liveSteps.push({ type: "thinking", content: info.thinking });
          }
          if (info.tools) {
            for (const tool of info.tools) {
              liveSteps.push({
                type: "tool",
                content: tool.name,
                name: tool.name,
                success: tool.success,
                args: typeof tool.arguments === "string" ? tool.arguments : JSON.stringify(tool.arguments),
                result: tool.result,
              });
              // Show review card for literature search results
              if (tool.success && tool.name === "search-academic-literature" && tool.result && cw.messagesContainer) {
                try {
                  const data = typeof tool.result === "string" ? JSON.parse(tool.result) : tool.result;
                  if (data?.articles?.length > 0) {
                    const articles = data.articles.slice(0, 20);
                    renderReviewCard(
                      articles,
                      async (selected: any[]) => {
                        for (const article of selected) {
                          try {
                            const id = article.doi || article.url || article.title;
                            if (id) {
                              const { default: SkillManager } = await import("../../core/skill/SkillManager");
                              await SkillManager.executeToolCall({
                                id: `import-${Date.now()}`,
                                type: "function",
                                function: { name: "import-article", arguments: JSON.stringify({ identifier: id }) },
                              });
                            }
                          } catch { /* skip */ }
                        }
                      },
                      (selected: any[]) => {
                        const text = selected.map((a: any) => `- ${a.title || "Untitled"} (${a.year || ""}) ${a.doi ? `DOI: ${a.doi}` : ""}`).join("\n");
                        cw.sendMessage(text);
                      },
                      () => {},
                      cw.messagesContainer,
                    );
                  }
                } catch { /* not JSON, skip */ }
              }
              // Show undo toast for successful write operations
              if (tool.success && tool.name && cw.sessionId && _SkillManagerClass.isWriteSkill(tool.name)) {
                const depth = undoStore.getDepth(cw.sessionId);
                if (depth > 0) {
                  toastManager.show(getString("undo-toast-message"), {
                    type: "info",
                    duration: 10000,
                    action: {
                      label: getString("undo-action-label"),
                      callback: () => {
                        const entry = undoStore.pop(cw.sessionId);
                        if (entry) {
                          entry.undoAction().then(() => {
                            toastManager.success(getString("undo-success"));
                          }).catch(() => {
                            toastManager.error(getString("undo-failed"));
                          });
                        }
                      },
                    },
                  });
                }
              }
            }
          }
          if (info.compaction) {
            liveSteps.push({
              type: "system",
              content: `Context compacted: ${info.compaction.truncatedCount} results truncated (saved ${(info.compaction.savedChars / 1000).toFixed(1)}K chars)`,
            });
          }
          updateLiveElement();
        },
      });

      // User cancelled — save last message for potential resume
      if (cw.userCancelled) {
        removeLiveElement();
        // Save the last user message so user can resume later
        try {
          await chatHistoryStore.updateSessionContext(cw.sessionId, { lastUserMessage: content });
        } catch { /* ignore */ }
        cw.userCancelled = false;
        cw.updateState("idle");
        return;
      }

      // Remove live progress element — tool call details will be rendered
      // inline within the assistant message (collapsible thinking-tools-section)
      removeLiveElement();

      // Build interleaved timeline: thinking[i] → tools from iteration i+1
      // Each action carries an `iteration` field set by AgentEngine.
      const actions = result.actions ?? [];
      const thinking = result.thinkingSteps ?? [];
      const timeline: Array<{ type: "thinking"; content: string } | { type: "tool"; id: string; name: string; arguments: any; result?: any; success?: boolean }> = [];

      // Group actions by iteration
      const actionsByIter = new Map<number, any[]>();
      for (const a of actions) {
        const iter = (a as any).iteration ?? 1;
        if (!actionsByIter.has(iter)) actionsByIter.set(iter, []);
        actionsByIter.get(iter)!.push(a);
      }

      const sortedIters = [...actionsByIter.keys()].sort((a, b) => a - b);
      for (let i = 0; i < sortedIters.length; i++) {
        const iter = sortedIters[i];
        // Thinking from this iteration (thinkingSteps[i] corresponds to iteration i+1
        // since thinking is collected before tool calls in each iteration)
        if (i < thinking.length) {
          timeline.push({ type: "thinking", content: thinking[i] });
        }
        // Tool calls from this iteration
        for (const a of actionsByIter.get(iter)!) {
          timeline.push({
            type: "tool",
            id: a.toolCallId,
            name: a.toolName,
            arguments: a.arguments,
            result: a.result,
            success: a.success,
          });
        }
      }
      // Trailing thinking (if more thinking steps than tool iterations)
      for (let i = sortedIters.length; i < thinking.length; i++) {
        timeline.push({ type: "thinking", content: thinking[i] });
      }

      // Add assistant message with interleaved timeline
      const assistantMessage = await chatHistoryStore.addMessage(
        cw.sessionId,
        cw.soulId,
        "assistant",
        result.content || "",
        {
          model: result.usage ? "unknown" : undefined,
          tokens: result.usage,
          timeline,
        }
      );

      await cw.addMessage(assistantMessage);
      cw.activeItemIds = [];

      // Agent reached iteration limit — prompt user to continue
      if (result.needsMore) {
        await cw.addSystemMessage(getString("chat-agent-max-iterations"));
      }

      // Clear saved lastUserMessage on successful completion
      try {
        await chatHistoryStore.updateSessionContext(cw.sessionId, { lastUserMessage: null });
      } catch { /* ignore */ }

      cw.updateState("idle");

    } catch (e: any) {
      removeLiveElement();
      if (cw.userCancelled) {
        cw.userCancelled = false;
        cw.updateState("idle");
        return;
      }
      const errorMessage = await chatHistoryStore.addMessage(
        cw.sessionId,
        cw.soulId,
        "error",
        `Error: ${e.message || "Failed to get response"}`
      );

      await cw.addMessage(errorMessage);
      cw.updateState("error");
    }
  }
}
