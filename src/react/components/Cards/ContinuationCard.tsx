/**
 * ContinuationCard — Agent iteration limit reached, let user choose.
 * 2 buttons: Continue (green), Stop & Summarize (red).
 */

import { Card } from "@/components/ui/card";
import React, { useState, useCallback } from "react";
import { getString } from "../../utils/locale";
import { PlayCircleIcon, StopIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import Button from "@/components/ui/button";

export interface ContinuationCardProps {
  iterations: number;
  onDecision: (shouldContinue: boolean) => void;
}

export function ContinuationCard({
  iterations,
  onDecision,
}: ContinuationCardProps) {
  const [submitting, setSubmitting] = useState(false);
  const [clickedContinue, setClickedContinue] = useState<boolean | null>(null);

  const handleDecision = useCallback(
    (shouldContinue: boolean) => {
      if (submitting) return;
      setClickedContinue(shouldContinue);
      setSubmitting(true);
      onDecision(shouldContinue);
    },
    [submitting, onDecision],
  );

  return (
    <Card
      className="approval-card pointer-events-auto my-[var(--space-2)] mx-[var(--space-3)] shadow-[var(--shadow-md)] bg-[var(--material-sidepane)]"
      id="continuation-card-active"
    >
      <div className="text-[length:var(--text-base)] font-bold text-[color:var(--fill-primary)] mb-[var(--space-1-5)] font-[var(--font-mono)] break-words overflow-wrap-break-word">
        {getString("continuation-card-title")}
      </div>
      <div className="text-[length:var(--text-base)] text-[color:var(--fill-secondary)] leading-[var(--leading-normal)] mb-[var(--space-3)] break-words">
        {getString("continuation-card-desc", { args: { iterations } })}
      </div>
      <div className="flex flex-wrap gap-[var(--space-2)] justify-end">
        <Button
          className="bg-success text-success-foreground hover:bg-success/90"
          variant="default"
          size="lg"
          icon={<PlayCircleIcon size={ICON.base} />}
          loading={submitting && clickedContinue === true}
          disabled={submitting}
          onClick={() => handleDecision(true)}
        >
          {getString("continuation-card-continue")}
        </Button>
        <Button
          variant="destructive"
          size="lg"
          icon={<StopIcon size={ICON.base} />}
          loading={submitting && clickedContinue === false}
          disabled={submitting}
          onClick={() => handleDecision(false)}
        >
          {getString("continuation-card-stop")}
        </Button>
      </div>
    </Card>
  );
}
