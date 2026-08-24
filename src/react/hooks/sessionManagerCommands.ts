/**
 * sessionManagerCommands — useSessionManager.handleSend 的斜杠命令执行层。
 *
 * 元数据（菜单显示/命令清单）单源在 Input/slashCommands.ts；本模块是执行层：
 * 把 handleSend 里内联的 10 命令 switch 抽成可独立测试的 handler 表。
 * handler 通过 CommandContext 获得会话状态（close-over 依赖），模块级不持有状态。
 * 新增命令 = 在 slashCommands.ts 加元数据 + 此处加 handler（一处注册两处声明，
 * 与 handleSend 时代保持一致；菜单可见性由 slashCommands 的 showInMenu 控制）。
 */

import { getString } from "../utils/locale";
import { sendToBackend, bridgeRequest } from "../utils/bridge";
import type { ChatMessage } from "../../types/chat";
import type { LeaderoAPI } from "../../bridge/types";
import type { ResearchAlignmentHandle } from "./useResearchAlignment";
import { safeDebug } from "../../utils/logger";

export interface CommandContext {
  api: LeaderoAPI;
  activeSession: string;
  activeSoul: string;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  handleNewSession: () => void;
  handleClearMessages: () => void;
  handleSystemMessage: (content: string) => void;
  alignment: ResearchAlignmentHandle;
}

/** 返回 true = 命令已处理。arg 为命令后剩余参数（不含前导空格）。 */
export function runSlashCommand(
  cmd: string,
  arg: string,
  ctx: CommandContext,
): boolean {
  switch (cmd) {
    case "/help":
    case "/?":
      ctx.handleSystemMessage(getString("chat-help-text"));
      return true;
    case "/clear":
      ctx.handleClearMessages();
      return true;
    case "/new":
      ctx.handleNewSession();
      return true;
    case "/export":
      sendToBackend("exportChat", {
        sessionId: ctx.activeSession,
        format: "markdown",
      });
      return true;
    case "/undo":
      sendToBackend("executeUndo", { sessionId: ctx.activeSession });
      return true;
    case "/compact":
      ctx.handleSystemMessage(getString("chat-compact-starting"));
      sendToBackend("compactSession", { sessionId: ctx.activeSession });
      return true;
    case "/context":
      handleContextInfo(ctx);
      return true;
    case "/research":
      ctx.alignment.handleCommand(arg);
      return true;
    case "/grill":
    case "/grill-agent":
      sendToBackend("grillStart", {
        topic: arg,
        mode: cmd === "/grill" ? "plan" : "agent",
        sessionId: ctx.activeSession,
      });
      return true;
    case "/grill-end":
      sendToBackend("grillEnd", { sessionId: ctx.activeSession });
      return true;
    case "/discuss":
      // 融合 Stage 2 T2.2：当前聊天 → 多角色讨论（立即开局），深链跳 Hub
      void (async () => {
        try {
          const created = await bridgeRequest<{ id: string }>(
            "discussion.createFromChat",
            { chatSessionId: ctx.activeSession },
          );
          if (created?.id) {
            await bridgeRequest("hub.open", {
              tab: "discuss",
              seedSessionId: created.id,
            });
          }
        } catch (e) {
          safeDebug("[Leadero] /discuss upgrade failed: " + e);
          ctx.handleSystemMessage(getString("discussion-upgrade-failed"));
        }
      })();
      return true;
    default:
      return false;
  }
}

/** /context 上下文用量报告（原 useSessionManager.handleContextInfo） */
async function handleContextInfo(ctx: CommandContext): Promise<void> {
  try {
    const info = await (ctx.api as any).context.getInfo(ctx.activeSession);
    if (!info) return;
    const pct = info.usagePercent;
    // Textual level tag replaces the previous emoji bar (⚪🔴🟡🟢) — the emoji
    // set rendered inconsistently across fonts/themes and clashed with the
    // academic tone. Empty string when pct is unknown so the line stays clean.
    const level =
      pct == null
        ? ""
        : pct > 80
          ? getString("context-usage-critical")
          : pct > 50
            ? getString("context-usage-high")
            : getString("context-usage-low");
    const ctxLabel =
      info.contextWindow != null
        ? formatNumber(info.contextWindow)
        : getString("context-unknown");
    const lines = [
      `**${getString("context-report-title")}**`,
      `**${getString("context-model")}**: ${info.model || "?"}`,
      `**${getString("context-window")}**: ${ctxLabel}`,
      ``,
      `**${getString("context-composition")}** (${getString("context-estimated")}):`,
      ...info.sections.map(
        (s: any) =>
          `  - ${s.label}: ~${formatNumber(s.tokens)} tok (${formatNumber(s.chars)} chars)`,
      ),
      ``,
      `${level ? `${level} ` : ""}**${getString("context-usage")}**: ${pct != null ? `${pct}%` : getString("context-unknown")}`,
      `  - ${getString("context-actual-input")}: ${formatNumber(info.actualInputTokens)}`,
      `  - ${getString("context-actual-output")}: ${formatNumber(info.actualOutputTokens)}`,
      `  - ${getString("context-remaining")}: ${info.remaining != null ? `~${formatNumber(info.remaining)}` : getString("context-unknown")}`,
    ];
    ctx.handleSystemMessage(lines.join("\n"));
  } catch (e) {
    safeDebug("[Leadero] sessionManagerCommands: " + e);
    ctx.handleSystemMessage(getString("context-error"));
  }
}

function formatNumber(n: number): string {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return String(n);
}
