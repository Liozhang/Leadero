/**
 * ApprovalCard — 讨论室工具调用审批卡（§16.7 语义）。
 *
 * 从 DiscussionPanel.tsx 原样抽出（2026-08-24 画廊批：组件复杂度整理 +
 * 组件画廊复用），JSX 与倒计时行为零改动：
 * - 300s mm:ss 倒计时（approvalId 变化即重置），超时禁用——引擎侧同值
 *   超时自动 Block
 * - 三决策钮：Block（destructive）/ Allow once（outline）/ Allow session
 *   （ghost）
 * - 审批为**队列**（一次 turn 批量审批请求不互相覆盖），队列渲染仍由
 *   DiscussionPanel 承担，本组件只负责单张卡。
 *
 * @module react/components/Hub/discussion/ApprovalCard
 */

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { getString } from "../../../utils/locale";

/** §16.7 ApprovalCard 的 300s 倒计时（引擎侧同值超时自动 Block） */
function ApprovalCountdown({ approvalId }: { approvalId: string }): React.ReactElement {
  const [left, setLeft] = useState(300);
  useEffect(() => {
    setLeft(300);
    const timer = setInterval(() => {
      setLeft((v) => (v > 0 ? v - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [approvalId]);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <span className="[font:var(--ui-font-caption)] tabular-nums text-muted-foreground">
      {mm}:{ss}
    </span>
  );
}

export interface ApprovalRequest {
  approvalId: string;
  toolId: string;
  argsSummary: string;
}

export type ApprovalDecision = "block" | "allow_once" | "allow_session";

export function ApprovalCard({
  approval,
  onResolve,
}: {
  approval: ApprovalRequest;
  onResolve: (approvalId: string, decision: ApprovalDecision) => void;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-[var(--space-2)] rounded-lg border border-border p-[var(--space-3)]">
      <div className="flex items-center justify-between gap-[var(--space-2)]">
        <h4 className="[font:var(--ui-font-heading)]">
          {getString("discussion-approval-title")}
        </h4>
        <ApprovalCountdown approvalId={approval.approvalId} />
      </div>
      <p className="min-w-0 break-words [font:var(--ui-font-meta)] text-muted-foreground">
        {approval.toolId}
        {approval.argsSummary ? ` — ${approval.argsSummary}` : ""}
      </p>
      <div className="flex flex-wrap gap-[var(--space-2)]">
        <Button
          variant="destructive"
          size="sm"
          onClick={() => onResolve(approval.approvalId, "block")}
        >
          {getString("discussion-block")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => onResolve(approval.approvalId, "allow_once")}
        >
          {getString("discussion-approve-once")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onResolve(approval.approvalId, "allow_session")}
        >
          {getString("discussion-approve-session")}
        </Button>
      </div>
    </div>
  );
}
