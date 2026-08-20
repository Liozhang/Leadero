/**
 * InterruptBanner — Deep Research 工具调用中断审批横幅（whitebox HITL）。
 *
 * 受控组件：interruptRequestAtom 的读取与决定派发都由挂载点
 * （MessageList）承担——本组件只渲染请求与收集动作。
 * 决定经 sendToBackend("researchInterruptDecision") 回传，后端
 * AgentInterruptManager.resolve() 放行/阻断管线并发 interrupt_resolved
 * 清空 atom（单一数据流，本组件不自行清）。
 *
 * 三动作：Approve（放行原调用）/ Reject（阻断注入 permission_denied）/
 * Respond（注入用户指示替代执行，Phase 2.5）。
 * 后端 5 分钟无操作自动 reject，倒计时对齐展示（ApprovalCard 同参）。
 * 扁平约束（§19.1）：单一分离机制——warning 边框 + 淡底，零投影。
 *
 * @module react/components/Agent/InterruptBanner
 */

import React, { useEffect, useState } from "react";
import { TriangleAlertIcon, WrenchIcon } from "lucide-react";

import { getString } from "../../utils/locale";
import { ICON } from "../../utils/iconSizes";
import type { PendingInterrupt } from "../../atoms/research";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** 后端 auto-reject 上限（AgentInterruptManager 5min，保持同参） */
const AUTO_REJECT_MS = 5 * 60_000;

export type InterruptAction = "approve" | "reject" | "respond";

export function InterruptBanner({
  request,
  onDecide,
}: {
  request: PendingInterrupt;
  onDecide: (
    action: InterruptAction,
    responseText?: string,
  ) => void;
}): React.ReactElement {
  const [responseText, setResponseText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // 倒计时（后端超时自动 reject；此处仅展示，权威状态在后端）
  const [remainingMs, setRemainingMs] = useState(0);
  useEffect(() => {
    const tick = () =>
      setRemainingMs(
        Math.max(0, request.timestamp + AUTO_REJECT_MS - Date.now()),
      );
    tick();
    const interval = setInterval(tick, 1000);
    if ((interval as any).unref) (interval as any).unref();
    return () => clearInterval(interval);
  }, [request.timestamp]);

  const decide = (action: InterruptAction, text?: string) => {
    if (submitting) return;
    setSubmitting(true);
    onDecide(action, text);
  };

  const mm = String(Math.floor(remainingMs / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((remainingMs % 60_000) / 1000)).padStart(2, "0");

  return (
    <div
      data-slot="interrupt-banner"
      role="alert"
      aria-label={getString("ux3-interrupt-title")}
      className="mx-[var(--space-3)] mb-[var(--space-2)] rounded-md border border-[color:var(--accent-yellow)] bg-[color:var(--fill-quinary)] p-[var(--space-3)]"
    >
      <div className="flex items-center gap-[var(--space-2)]">
        <TriangleAlertIcon
          aria-hidden="true"
          size={ICON.base}
          className="shrink-0 text-[color:var(--accent-yellow-text)]"
        />
        <span className="text-sm font-medium text-[color:var(--fill-primary)]">
          {getString("ux3-interrupt-title")}
        </span>
        <span className="ml-auto text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)]">
          {getString("ux3-interrupt-timeout-hint", { time: `${mm}:${ss}` })}
        </span>
      </div>

      {request.reason && (
        <div className="mt-[var(--space-1-5)] text-xs text-[color:var(--fill-tertiary)]">
          {request.reason}
        </div>
      )}

      {request.toolCalls.length > 0 && (
        <div className="mt-[var(--space-2)] mb-[var(--space-2)] flex flex-wrap gap-[var(--space-1)]">
          {request.toolCalls.map((tc) => (
            <span
              key={tc.id}
              className="inline-flex items-center gap-[var(--space-0-5)] rounded-sm border border-[var(--fill-quarternary)] bg-[var(--material-sidepane)] px-[var(--space-1)] py-[var(--space-0-5)] text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)]"
              title={tc.arguments}
            >
              <WrenchIcon aria-hidden="true" size={ICON.xs} />
              <span className="font-mono">{tc.name}</span>
            </span>
          ))}
        </div>
      )}

      <div className="mt-[var(--space-2)] flex flex-wrap items-center gap-[var(--space-2)]">
        <Button
          variant="default"
          size="sm"
          disabled={submitting}
          onClick={() => decide("approve")}
        >
          {getString("ux3-interrupt-approve")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={submitting}
          onClick={() => decide("reject")}
        >
          {getString("ux3-interrupt-reject")}
        </Button>
        <div className="flex flex-1 items-center gap-[var(--space-1)] min-w-[200px]">
          <Input
            className="h-8 text-xs"
            placeholder={getString("ux3-interrupt-respond-placeholder")}
            value={responseText}
            disabled={submitting}
            onChange={(e) => setResponseText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (responseText.trim())
                  decide("respond", responseText.trim());
              }
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={!responseText.trim() || submitting}
            onClick={() => responseText.trim() && decide("respond", responseText.trim())}
          >
            {getString("ux3-interrupt-respond")}
          </Button>
        </div>
      </div>
    </div>
  );
}
