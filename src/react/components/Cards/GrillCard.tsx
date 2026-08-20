/**
 * GrillCard — Overlay card with per-question textareas.
 *
 * Renders one `<textarea>` per question in the current batch. Each textarea's
 * content maps directly to its question by index — no parsing needed.
 *
 * Submit:  collects all textarea values → `sendToBackend("grillAnswer", { answers })`.
 * Skip:    sends an empty-answers array → backend records blanks and advances.
 */

import { Card } from "@/components/ui/card";
import React, { useState, useRef, useEffect } from "react";
import { getString } from "../../utils/locale";
import { sendToBackend } from "../../utils/bridge";
import { useSetAtom, useAtomValue } from "jotai";
import {
  grillCardStateAtom,
  setGrillCardStateAtom,
  DEFAULT_GRILL_CARD_STATE,
  type GrillCardQuestion,
} from "../../atoms/grill";
import Button from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CheckIcon, ChevronDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";

export function GrillCard(): React.ReactElement {
  const state = useAtomValue(grillCardStateAtom);
  const setGrillCardState = useSetAtom(setGrillCardStateAtom);

  // One piece of state per question, keyed by question id.
  const [answers, setAnswers] = useState<Record<string, string>>({});
  // Track which questions have their recommended-answer expanded.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  // Auto-focus the first textarea when a new batch arrives.
  const firstTextareaRef = useRef<HTMLTextAreaElement>(null);

  const questions = state.questions;

  // Reset answers when questions change (new batch).
  useEffect(() => {
    setAnswers({});
    setExpanded({});
    setSubmitting(false);
    // Focus first input after render.
    const t = setTimeout(() => firstTextareaRef.current?.focus(), 50);
    return () => clearTimeout(t);
  }, [questions]);

  if (!state.active || questions.length === 0) return <></>;

  const handleSubmit = () => {
    if (submitting) return;
    setSubmitting(true);
    // Collect answers in question order — empty string for unanswered.
    const answerArray = questions.map((q) => answers[q.id]?.trim() ?? "");
    sendToBackend("grillAnswer", { answers: answerArray });
    // Card will be cleared by the backend's next grill_batch or grill_end event.
  };

  const handleSkip = () => {
    if (submitting) return;
    setSubmitting(true);
    const answerArray = questions.map(() => "");
    sendToBackend("grillAnswer", { answers: answerArray });
  };

  const handleCancel = () => {
    sendToBackend("grillEnd", {});
    setGrillCardState(DEFAULT_GRILL_CARD_STATE);
  };

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const answeredCount = questions.filter(
    (q) => (answers[q.id] ?? "").trim().length > 0,
  ).length;

  return (
    <Card className="leadero-overlay-card grill-card" id="grill-card-active">
      <div className="flex items-center justify-between mb-[var(--space-3)]">
        <span className="text-[length:var(--text-base)] font-bold text-[color:var(--fill-primary)]">
          {getString("grill-card-title") || "Grill Session"}
        </span>
        <span className="text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)] tabular-nums">
          {answeredCount}/{questions.length}
        </span>
      </div>

      <div className="flex flex-col gap-[var(--space-3)]">
        {questions.map((q, idx) => (
          <GrillQuestion
            key={q.id}
            question={q}
            isFirst={idx === 0}
            textareaRef={idx === 0 ? firstTextareaRef : undefined}
            value={answers[q.id] ?? ""}
            onChange={(val) => setAnswers((prev) => ({ ...prev, [q.id]: val }))}
            expanded={expanded[q.id] ?? false}
            onToggleExpand={() => toggleExpand(q.id)}
          />
        ))}
      </div>

      <div className="flex flex-wrap gap-[var(--space-2)] justify-end mt-[var(--space-3)]">
        <Button
          variant="ghost"
          size="lg"
          onClick={handleCancel}
          disabled={submitting}
        >
          {getString("grill-card-cancel") || "End Session"}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          onClick={handleSkip}
          disabled={submitting}
        >
          {getString("grill-card-skip") || "Skip"}
        </Button>
        <Button
          variant="default"
          size="lg"
          icon={<CheckIcon size={ICON.base} />}
          onClick={handleSubmit}
          loading={submitting}
        >
          {getString("grill-card-submit") || "Submit Answers"}
        </Button>
      </div>
    </Card>
  );
}

/** A single question row with label, recommended-answer toggle, and textarea. */
function GrillQuestion({
  question,
  isFirst,
  textareaRef,
  value,
  onChange,
  expanded,
  onToggleExpand,
}: {
  question: GrillCardQuestion;
  isFirst: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement> | undefined;
  value: string;
  onChange: (val: string) => void;
  expanded: boolean;
  onToggleExpand: () => void;
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-[var(--space-1)]">
      <div className="text-[length:var(--text-xs)] font-bold text-primary uppercase tracking-[var(--tracking-wide)]">
        {question.label}
      </div>
      <div className="text-[length:var(--text-base)] text-[color:var(--fill-primary)] leading-[var(--leading-normal)]">
        {question.question}
      </div>

      {/* Recommended answer — collapsible */}
      <Button
        variant="ghost"
        size="sm"
        className="grill-card-recommended-toggle"
        onClick={onToggleExpand}
        aria-expanded={expanded}
      >
        <ChevronDownIcon
          size={ICON.compact}
          className={`grill-card-chevron${expanded ? " expanded" : ""}`}
        />
        <span>
          {getString("grill-card-recommended") || "Recommended answer"}
        </span>
      </Button>
      {expanded && (
        <div className="text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] leading-[var(--leading-normal)] py-[var(--space-1)] px-[var(--space-2)] bg-[var(--fill-quinary)] rounded-sm mt-[var(--space-0-5)]">
          {question.recommendedAnswer}
        </div>
      )}

      <Textarea
        ref={isFirst ? textareaRef : undefined}
        className="grill-card-textarea"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        placeholder={getString("grill-card-placeholder") || "Type your answer…"}
      />
    </div>
  );
}
