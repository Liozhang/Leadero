/**
 * ExecutionPanel — Unified execution display during agent run.
 * Single LiveProgress container renders thinking + tool steps + streaming text
 * as one narrative stream. Falls back to shimmer only when nothing to show.
 */

import React from "react";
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

export const RunStatusIndicator: React.FC = () => {
  const progressSteps = useAtomValue(progressStepsAtom);
  const streamingContent = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);
  const hasProgress = progressSteps.length > 0;
  const hasStream = isStreaming || streamingContent.length > 0;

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
        </Button>
      </div>
    </div>
  );
};
