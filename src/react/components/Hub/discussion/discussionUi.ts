/**
 * discussionTypes — 讨论室 UI 侧共享类型与工具（React 层）。
 */

import type { SoulConfig } from "../../../../types/soul";
import type {
  DiscussionSession,
  DiscussionMessage,
  DiscussionPhase,
} from "../../../../types/discussion";

export interface DiscussionUiState {
  session: DiscussionSession | null;
  messages: DiscussionMessage[];
  /** 当前发言中的 soulId（speaker_start → set，speaker_end → clear） */
  speakingSoulId: string | null;
  /** 待审批的工具请求（discussion:approval_request 事件） */
  pendingApproval: {
    approvalId: string;
    toolId: string;
    argsSummary: string;
  } | null;
}

/** soulId → 显示名（facilitator/user 特判） */
export function speakerLabel(
  soulId: string,
  souls: SoulConfig[],
  getString: (k: any) => string,
): string {
  if (soulId === "user") return getString("discussion-you");
  if (soulId === "discussion-facilitator")
    return getString("discussion-facilitator-name");
  return souls.find((s) => s.id === soulId)?.name ?? soulId;
}

/** soulId → Avatar 字形（名字首字符） */
export function speakerInitial(label: string): string {
  const trimmed = label.trim();
  return trimmed ? Array.from(trimmed)[0]!.toUpperCase() : "?";
}

/** 阶段 → TabBar pill id */
export const PHASE_TAB_IDS: Record<DiscussionPhase, string> = {
  discussion: "open",
  ideation: "clash",
  summary: "close",
};

export function phaseFromTabId(tabId: string): DiscussionPhase {
  switch (tabId) {
    case "clash":
      return "ideation";
    case "close":
      return "summary";
    default:
      return "discussion";
  }
}

/** 各 soul 发言计数（从消息流推导，右栏参与者行显示） */
export function countBySoul(messages: DiscussionMessage[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of messages) {
    if (m.role === "assistant") out[m.soulId] = (out[m.soulId] ?? 0) + 1;
  }
  return out;
}
