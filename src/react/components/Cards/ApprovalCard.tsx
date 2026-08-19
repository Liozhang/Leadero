/**
 * ApprovalCard — Tool permission approval UI.
 * 3 buttons: Block (red), Allow Once (blue), Allow Session (green).
 * Auto-resolves as "block" after 5 minutes.
 */

import { Card } from "@/components/ui/card";
import React, { useState, useEffect, useCallback } from "react";
import type { ApprovalDecision } from "../../atoms/agent";
import { getString } from "../../utils/locale";
import {
  ShieldIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import Button from "@/components/ui/button";

export interface ApprovalCardProps {
  skillId: string;
  argsSummary: string;
  onDecision: (decision: ApprovalDecision) => void;
}

export function ApprovalCard({
  skillId,
  argsSummary,
  onDecision,
}: ApprovalCardProps) {
  const [submitting, setSubmitting] = useState(false);
  const [clickedBtn, setClickedBtn] = useState<ApprovalDecision | null>(null);
  const [remaining, setRemaining] = useState(300);

  const handleDecision = useCallback(
    (decision: ApprovalDecision) => {
      if (submitting) return;
      setClickedBtn(decision);
      setSubmitting(true);
      onDecision(decision);
    },
    [submitting, onDecision],
  );

  // 5-minute auto-timeout with live countdown
  useEffect(() => {
    const interval = setInterval(() => {
      setRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    if ((interval as any).unref) (interval as any).unref();
    const timeout = setTimeout(() => {
      onDecision("block");
    }, 300000);
    if ((timeout as any).unref) (timeout as any).unref();
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [onDecision]);

  const buttons: Array<{
    label: string;
    value: ApprovalDecision;
    variant: "default" | "destructive";
    className?: string;
    icon: React.ReactElement;
  }> = [
    {
      label: getString("approval-card-block"),
      value: "block",
      variant: "destructive",
      icon: <ShieldIcon size={ICON.base} />,
    },
    {
      label: getString("approval-card-allow-once"),
      value: "allow_once",
      variant: "default",
      icon: <CheckCircleIcon size={ICON.base} />,
    },
    {
      label: getString("approval-card-allow-session"),
      value: "allow_session",
      variant: "default",
      className: "bg-success text-success-foreground hover:bg-success/90",
      icon: <ShieldCheckIcon size={ICON.base} />,
    },
  ];

  const mm = Math.floor(remaining / 60);
  const ss = String(remaining % 60).padStart(2, "0");
  const countdown = `${mm}:${ss}`;

  return (
    <Card
      className="approval-card pointer-events-auto my-[var(--space-2)] mx-[var(--space-3)] shadow-[var(--shadow-md)] bg-[var(--material-sidepane)]"
      id="approval-card-active"
    >
      <div className="text-[length:var(--text-base)] font-bold text-[color:var(--fill-primary)] mb-[var(--space-1-5)] font-[var(--font-mono)] break-words overflow-wrap-break-word">
        {skillId}
      </div>
      <div className="text-[length:var(--text-base)] text-[color:var(--fill-secondary)] leading-[var(--leading-normal)] mb-[var(--space-3)] break-words">
        {argsSummary}
      </div>
      <div className="flex flex-wrap gap-[var(--space-2)] justify-end">
        {buttons.map((btn) => (
          <Button
            key={btn.value}
            variant={btn.variant}
            className={btn.className}
            size="lg"
            icon={btn.icon}
            loading={submitting && clickedBtn === btn.value}
            disabled={submitting}
            onClick={() => handleDecision(btn.value)}
          >
            {btn.label}
          </Button>
        ))}
      </div>
      <div className="mt-[var(--space-2)] text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] text-right tabular-nums">
        {getString("approval-card-auto-reject-hint")} ({countdown})
      </div>
    </Card>
  );
}
