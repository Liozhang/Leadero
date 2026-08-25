/**
 * ResearchResumeCard — Paused research sessions with resume/discard/new.
 */

import { getString } from "../../utils/locale";
import { formatRelativeTime } from "../../utils/locale";
import { PlayCircleIcon, TrashIcon, PlusIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import Button from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";

export interface PausedSession {
  sessionId: string;
  question: string;
  timestamp: number;
  currentPhaseIndex?: number;
  error?: string;
}

export interface ResearchResumeCardProps {
  sessions: PausedSession[];
  onResume: (sessionId: string) => void;
  onDiscard: (sessionId: string) => void;
  onNewResearch: () => void;
}

export function ResearchResumeCard({
  sessions,
  onResume,
  onDiscard,
  onNewResearch,
}: ResearchResumeCardProps) {
  if (sessions.length === 0) return null;

  return (
    <div className="leadero-overlay-card">
      <div className="flex items-center gap-[var(--space-2)] mb-[var(--space-3)] text-[length:var(--text-base)] font-bold text-[color:var(--text-primary)]">
        {getString("research-resume-title")}
      </div>
      <div className="flex flex-col gap-[var(--space-1)] max-h-[200px] overflow-y-auto">
        {sessions.map((s) => (
          <div key={s.sessionId} className="research-resume-item">
            <div className="text-[length:var(--text-base)] text-[color:var(--text-primary)] overflow-hidden text-ellipsis whitespace-nowrap">
              {s.question}
            </div>
            <div className="text-[length:var(--text-xs)] text-[color:var(--text-tertiary)] mt-[var(--space-0-5)] flex items-center gap-[var(--space-2)]">
              {formatRelativeTime(s.timestamp)}
              {s.currentPhaseIndex != null && s.currentPhaseIndex > 0 && (
                <span className="text-[color:var(--text-secondary)]">
                  {getString("research-completed-phases", {
                    phase: s.currentPhaseIndex,
                  })}
                </span>
              )}
            </div>
            {s.error && (
              <div className="text-[length:var(--text-xs)] text-[color:var(--color-error)] mt-[var(--space-0-5)] overflow-hidden text-ellipsis whitespace-nowrap">
                {s.error}
              </div>
            )}
            <div className="flex justify-end gap-[var(--space-2)] mt-[var(--space-3)]">
              <Button
                variant="default"
                size="default"
                icon={<PlayCircleIcon size={ICON.base} />}
                onClick={() => onResume(s.sessionId)}
              >
                {getString("research-resume")}
              </Button>
              <ConfirmButton
                variant="outline"
                size="md"
                icon={<TrashIcon size={ICON.base} />}
                confirmMessage={getString("research-delete-confirm")}
                confirmLabel={getString("research-discard")}
                cancelLabel={getString("btn-cancel")}
                onConfirm={() => onDiscard(s.sessionId)}
              >
                {getString("research-discard")}
              </ConfirmButton>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap justify-end gap-[var(--space-2)] mt-[var(--space-3)]">
        <Button
          variant="default"
          size="default"
          icon={<PlusIcon size={ICON.base} />}
          onClick={onNewResearch}
        >
          {getString("research-start-new")}
        </Button>
      </div>
    </div>
  );
}
