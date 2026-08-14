/**
 * ExecutionPanel — Unified execution display during agent run.
 * Single LiveProgress container renders thinking + tool steps + streaming text
 * as one narrative stream. Falls back to shimmer only when nothing to show.
 */

import React, { useEffect, useState } from "react";
import { useAtomValue } from "jotai";
import Button from "@/components/ui/button";
import { OrbitRings } from "@/components/ui/OrbitRings";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import {
  progressStepsAtom,
  streamingContentAtom,
  isStreamingAtom,
} from "../../atoms/chat";
import { LiveProgress } from "../Agent/LiveProgress";

/** mm:ss for a duration in seconds */
function formatElapsed(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const RunStatusIndicator: React.FC = () => {
  const progressSteps = useAtomValue(progressStepsAtom);
  const streamingContent = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);
  const hasProgress = progressSteps.length > 0;
  const hasStream = isStreaming || streamingContent.length > 0;

  // UX-M10: elapsed-time counter so users can distinguish "still thinking"
  // from "hung". No shared run-start timestamp exists in the atom store, so we
  // measure from component mount — this component mounts when the run starts
  // (AgentRunView renders it while isRunning && no assistant content yet).
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Single LiveProgress stream: steps + streaming text rendered together.
  if (hasProgress || hasStream) {
    return (
      <div className="execution-panel leadero-assistant-row flex flex-col gap-0 mb-[var(--space-2)] min-w-0">
        <LiveProgress
          steps={progressSteps}
          streamingText={streamingContent}
          isStreaming={isStreaming}
        />
      </div>
    );
  }

  // Shimmer when nothing else to show yet.
  return (
    <div className="execution-panel leadero-assistant-row flex flex-col gap-0 mb-[var(--space-2)] min-w-0">
      <div className="run-status-indicator flex flex-col min-w-0 rounded-[var(--radius-md)] border border-transparent py-[var(--space-0-5)] -mt-1">
        <Button
          variant="ghost"
          className="disabled-but-styled inline-flex items-center gap-[var(--space-1-5)] px-[var(--space-2)] py-[var(--space-1)] text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)] bg-transparent border-none rounded-[var(--radius-md)] cursor-default"
          disabled
          aria-busy="true"
          aria-live="polite"
        >
          <OrbitRings size={ICON.lg} />
          <span className="shimmer-text">
            {getString("chat-status-generating")}
          </span>
          {/* aria-hidden: keep the per-second updates out of the polite
              live region so screen readers are not spammed. */}
          <span
            className="text-[length:var(--text-2xs)] tabular-nums text-[color:var(--fill-tertiary)]"
            aria-hidden="true"
          >
            {formatElapsed(elapsed)}
          </span>
        </Button>
      </div>
    </div>
  );
};
