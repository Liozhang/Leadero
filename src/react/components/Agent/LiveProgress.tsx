/**
 * LiveProgress — Real-time agent progress display during execution.
 * Completed tool calls render as expandable InlineToolCall-style cards
 * with ArgumentDisplay + ResultDisplay; pending tools show a spinner.
 */

import React, { useState, useEffect, useMemo } from "react";
import { ProgressStep } from "../../atoms/chat";
import { getString } from "../../utils/locale";
import { getToolInfo } from "../AgentRun/ToolCallDisplay/ToolIconMap";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { ArgumentDisplay } from "../AgentRun/ToolCallDisplay/ArgumentDisplay";
import { ResultDisplay } from "../AgentRun/ToolCallDisplay/ResultDisplay";
import { CheckIcon, CancelIcon, ChevronDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { OrbitRings } from "@/components/ui/OrbitRings";
import Button from "@/components/ui/button";

/**
 * ThinkingBlock — Expandable thinking step with full Markdown rendering.
 * Defaults to 2-line collapsed view; toggle button expands/collapses.
 */
const ThinkingBlock = React.memo(function ThinkingBlock({
  content,
  isLast,
}: {
  content: string;
  isLast: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasContent =
    content.trim().length > 0 && !/^[.……]+$/.test(content.trim());
  return (
    <div
      className={`live-progress-v2-step thinking${expanded ? " expanded" : ""} flex items-start gap-[var(--space-2)] py-[var(--space-1)]`}
    >
      <span className="lpv2-icon thinking-icon flex-shrink-0 w-[var(--icon-md)] h-[var(--icon-md)] flex items-center justify-center rounded-full text-[length:var(--text-2xs)] mt-[var(--space-px)] bg-[var(--fill-quinary)]">
        &#x1F9E0;
      </span>
      <div className="lpv2-thinking-body flex-1 flex flex-col gap-[var(--space-0-5)] min-w-0">
        <div
          className={`lpv2-thinking-content flex-1 relative overflow-hidden text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)] transition-[max-height] duration-[0.2s]${expanded ? " max-h-none" : " max-h-[calc(2*var(--text-xs)*1.5)]"}`}
        >
          <MarkdownRenderer content={content} />
        </div>
        {isLast && <OrbitRings size={ICON.sm} stroke="var(--accent-blue)" />}
      </div>
      {hasContent && (
        <Button
          variant="ghost"
          size="sm"
          className="lpv2-thinking-toggle bg-transparent border-none text-[color:var(--fill-secondary)] text-[length:var(--text-xs)] cursor-pointer py-[var(--space-1)] flex-shrink-0"
          onClick={() => setExpanded((p) => !p)}
          aria-expanded={expanded}
        >
          {expanded ? getString("btn-show-less") : getString("btn-show-more")}
        </Button>
      )}
    </div>
  );
});

export interface LiveProgressProps {
  steps: ProgressStep[];
  streamingText?: string;
  isStreaming?: boolean;
  showHeader?: boolean;
  /** 子时间线嵌套渲染时禁用 autoExpand(子工具卡片默认收起)。 */
  defaultAutoExpand?: boolean;
}

/** Parse JSON string args into an object; fall back gracefully. */
function parseArgs(args: string | undefined): Record<string, any> {
  if (!args) return {};
  if (typeof args !== "string") return args as any;
  try {
    return JSON.parse(args);
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\Agent\LiveProgress: " + e);
    return { input: args };
  }
}

/** 从已解析的 args 提取 description(agent 工具的目的)。 */
function extractDescription(args: Record<string, any>): string | undefined {
  const desc = args?.description;
  return typeof desc === "string" && desc.trim() ? desc.trim() : undefined;
}

/**
 * LiveToolCard — Expandable card for a completed tool step.
 * Mirrors the InlineToolCall component from AgentRunView but uses
 * local useState (no global atom) since these are ephemeral.
 */
const LiveToolCard = React.memo(function LiveToolCard({
  step,
  autoExpand,
  defaultAutoExpand,
}: {
  step: ProgressStep;
  autoExpand: boolean;
  defaultAutoExpand?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  /** L19: 子时间线截断可展开 — 展开后显示全部步骤 */
  const [subExpanded, setSubExpanded] = useState(false);

  useEffect(() => {
    if (autoExpand && defaultAutoExpand !== false) setExpanded(true);
  }, [autoExpand, defaultAutoExpand]);

  const { icon: ToolIcon, label } = getToolInfo(step.name || "");
  const failed = step.success === false;
  const args = useMemo(() => parseArgs(step.args), [step.args]);
  const description = extractDescription(args);
  const subTimeline = Array.isArray(step.subTimeline)
    ? step.subTimeline
    : undefined;
  // L19: 截 50 条保首屏可读，但 "+N more" 改为可展开按钮（subExpanded）
  const SUBTIMELINE_LIMIT = 50;
  const hiddenCount =
    !subExpanded && subTimeline && subTimeline.length > SUBTIMELINE_LIMIT
      ? subTimeline.length - SUBTIMELINE_LIMIT
      : 0;
  const cappedSub = subTimeline
    ? subTimeline.length > SUBTIMELINE_LIMIT && !subExpanded
      ? subTimeline.slice(-SUBTIMELINE_LIMIT)
      : subTimeline
    : undefined;

  return (
    <div
      className={`inline-tool-call${failed ? " failed" : ""} border rounded-[var(--radius-md)] bg-[var(--timeline-tool-bg)] overflow-hidden ${failed ? "border-[var(--accent-red-ring)]" : "border-[var(--timeline-tool-border)]"}`}
    >
      <Button
        variant="ghost"
        className="inline-tool-call-header flex flex-col gap-[var(--space-0-5)] px-[var(--space-2)] py-[var(--space-1)] cursor-pointer select-none transition-colors hover:bg-[var(--fill-quinary)]"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="inline-tool-call-header-row flex items-center gap-[var(--space-1)] w-full">
          <ToolIcon size={ICON.sm} />
          <span className="inline-tool-call-name flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-[var(--font-weight-medium)] text-[length:var(--text-xs)] text-[color:var(--fill-secondary)]">
            {label}
          </span>
          <span
            className={`inline-tool-call-status flex-shrink-0 ${failed ? "text-[color:var(--accent-red)]" : "text-[color:var(--accent-green)]"}`}
          >
            {failed ? (
              <CancelIcon size={ICON.xs} />
            ) : (
              <CheckIcon size={ICON.xs} />
            )}
          </span>
          {step.duration != null && (
            <span className="flex-shrink-0 text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] tabular-nums">
              {step.duration < 1000 ? "<1s" : `${(step.duration / 1000).toFixed(1)}s`}
            </span>
          )}
          <ChevronDownIcon
            size={ICON.xs}
            className={`chevron-toggle${expanded ? " expanded" : ""}`}
          />
        </span>
        {description && (
          <span
            className="inline-tool-call-desc pl-[var(--indent-tool-icon)] whitespace-nowrap overflow-hidden text-ellipsis font-normal text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)]"
            title={description}
          >
            {description}
          </span>
        )}
      </Button>
      {expanded && (
        <div className="inline-tool-call-body overflow-hidden min-w-0 pt-[var(--space-1)] pb-[var(--space-1-5)] pl-[var(--indent-tool-icon)] pr-[var(--space-2)]">
          {cappedSub && (
            <div className="inline-tool-call-subtimeline my-[var(--space-1)] pl-[var(--nested-timeline-indent)] py-[var(--nested-timeline-padding-block)] border-l-2 border-l-[var(--nested-timeline-border)] max-h-[var(--nested-timeline-max-height)] overflow-y-auto">
              <LiveProgress
                steps={cappedSub}
                showHeader={false}
                defaultAutoExpand={false}
              />
              {(hiddenCount > 0 || subExpanded) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full bg-transparent border-none text-[color:var(--fill-tertiary)] text-[length:var(--text-2xs)] py-[var(--space-0-5)] cursor-pointer"
                  aria-expanded={subExpanded}
                  onClick={() => setSubExpanded((prev) => !prev)}
                >
                  {subExpanded
                    ? getString("btn-show-less")
                    : getString("arg-badge-more", { count: hiddenCount })}
                </Button>
              )}
            </div>
          )}
          <ArgumentDisplay args={args} />
          {step.result !== undefined && (
            <div className="inline-tool-call-result mt-[var(--space-1)] max-h-[250px] overflow-y-auto">
              <ResultDisplay
                toolName={step.name || ""}
                result={step.result}
                args={args}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export function LiveProgress({
  steps,
  streamingText = "",
  isStreaming = false,
  showHeader = false,
  defaultAutoExpand,
}: LiveProgressProps) {
  // Filter out empty thinking placeholders — they render as meaningless black boxes.
  let effectiveSteps = steps.filter(
    (step) =>
      !(
        step.type === "thinking" &&
        (!step.content.trim() || /^[.……]+$/.test(step.content.trim()))
      ),
  );
  // Sort by completion time when available so out-of-order tool completions
  // (concurrency > 1) are displayed in chronological order.
  const hasAnyTimestamp = effectiveSteps.some((s) => s.completedAt != null);
  if (hasAnyTimestamp) {
    effectiveSteps = [...effectiveSteps].sort((a, b) => {
      const ta = a.completedAt ?? Number.MAX_SAFE_INTEGER;
      const tb = b.completedAt ?? Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
      return 0;
    });
  }
  const hasSteps = effectiveSteps.length > 0;
  const hasStream = isStreaming || streamingText.length > 0;
  const hasFilteredPlaceholders = steps.length > 0 && !hasSteps;
  if (!hasSteps && !hasStream && !hasFilteredPlaceholders) return null;

  // Find the most recently completed tool step by completedAt timestamp.
  // Falls back to the last completed tool in array order when timestamps are absent.
  let latestCompletedToolIndex = -1;
  let latestCompletedToolAt = -1;
  for (let i = 0; i < effectiveSteps.length; i++) {
    const s = effectiveSteps[i];
    if (s.type === "tool" && s.success !== undefined) {
      const at = s.completedAt ?? 0;
      if (at >= latestCompletedToolAt) {
        latestCompletedToolAt = at;
        latestCompletedToolIndex = i;
      }
    }
  }

  // Determine if the last step is fully done (execution finished)
  const lastStepIndex = effectiveSteps.length - 1;
  const isLastStepDone =
    effectiveSteps[lastStepIndex]?.type === "tool"
      ? effectiveSteps[lastStepIndex].success !== undefined
      : false;

  return (
    <div
      className={`live-progress-v2 my-[var(--space-1)] animate-[leadero-fade-in_0.2s_var(--ease-decelerate)]${showHeader ? " py-[var(--space-2)]" : ""}`}
    >
      {showHeader && (
        <div className="live-progress-v2-header flex items-center gap-[var(--space-2)] py-[var(--space-1)] mb-[var(--space-1)]">
          {!isLastStepDone && (
            <span className="inline-block w-[var(--icon-sm)] h-[var(--icon-sm)] border-2 border-[var(--fill-quinary)] border-t-[var(--accent-blue)] rounded-full flex-shrink-0 animate-[le-spin_0.8s_linear_infinite]" />
          )}
          <span className="live-progress-v2-label text-[length:var(--text-xs)] text-[color:var(--fill-secondary)] font-[var(--font-weight-medium)]">
            {isLastStepDone
              ? getString("common-done")
              : getString("live-progress-running")}
          </span>
        </div>
      )}
      <div
        className="live-progress-v2-steps flex flex-col gap-[var(--space-0-5)]"
        aria-live="polite"
        aria-label={getString("live-progress-running")}
      >
        {effectiveSteps.map((step, i) => {
          if (step.type === "thinking") {
            return (
              <ThinkingBlock
                key={i}
                content={step.content}
                isLast={i === lastStepIndex}
              />
            );
          }

          if (step.type === "tool") {
            // Pending (running) tool — minimal spinner rendering
            if (step.success === undefined) {
              const { icon: ToolIcon, label } = getToolInfo(step.name || "");
              const description = extractDescription(parseArgs(step.args));
              return (
                <div
                  key={i}
                  className="live-progress-v2-step tool flex items-start gap-[var(--space-1-5)] py-[var(--space-0-5)] text-[length:var(--text-xs)]"
                >
                  <span className="lpv2-icon flex-shrink-0 w-[var(--icon-md)] h-[var(--icon-md)] flex items-center justify-center rounded-full text-[length:var(--text-2xs)] mt-[var(--space-px)] text-[color:var(--accent-blue)]">
                    <ToolIcon
                      size={ICON.sm}
                      className="text-[color:var(--accent-green)]"
                    />
                  </span>
                  <span className="lpv2-text flex-1 min-w-0 text-[color:var(--fill-secondary)] leading-[var(--leading-tight)] overflow-hidden text-ellipsis whitespace-nowrap">
                    <span className="lpv2-tool-name font-[var(--font-mono)] font-[var(--font-weight-medium)] text-[color:var(--fill-primary)]">
                      {/* M-26: JSX text children are auto-escaped — wrapping in
                          escapeHtml() double-escaped, rendering `&amp;` etc. */}
                      {label}
                    </span>
                    {description && (
                      <span
                        className="lpv2-tool-desc block text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] whitespace-nowrap overflow-hidden text-ellipsis mt-[var(--space-0-5)]"
                        title={description}
                      >
                        {description}
                      </span>
                    )}
                  </span>
                  <OrbitRings size={ICON.sm} stroke="var(--accent-blue)" />
                </div>
              );
            }

            // Completed tool — expandable card
            const isAgentTool = step.name === "agent";
            return (
              <LiveToolCard
                key={i}
                step={step}
                autoExpand={
                  isAgentTool ? false : i === latestCompletedToolIndex
                }
                defaultAutoExpand={defaultAutoExpand}
              />
            );
          }

          // System step
          return (
            <div
              key={i}
              className="live-progress-v2-step system flex items-start gap-[var(--space-1-5)] py-[var(--space-0-5)] text-[length:var(--text-xs)]"
            >
              <span className="lpv2-icon flex-shrink-0 w-[var(--icon-md)] h-[var(--icon-md)] flex items-center justify-center rounded-full text-[length:var(--text-2xs)] mt-[var(--space-px)] bg-[var(--fill-quinary)] text-[color:var(--accent-yellow)]">
                &#x26A1;
              </span>
              <span className="lpv2-text flex-1 min-w-0 text-[color:var(--fill-tertiary)] italic leading-[var(--leading-tight)] overflow-hidden text-ellipsis whitespace-nowrap">
                {step.content}
              </span>
            </div>
          );
        })}
        {!hasSteps && hasFilteredPlaceholders && (
          <div className="live-progress-v2-step thinking flex items-start gap-[var(--space-2)] py-[var(--space-1)]">
            <span className="lpv2-icon thinking-icon flex-shrink-0 w-[var(--icon-md)] h-[var(--icon-md)] flex items-center justify-center rounded-full text-[length:var(--text-2xs)] mt-[var(--space-px)] bg-[var(--fill-quinary)]">
              &#x1F9E0;
            </span>
            <div className="lpv2-thinking-content flex-1 relative overflow-hidden text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)] max-h-[calc(2*var(--text-xs)*1.5)]">
              <OrbitRings size={ICON.sm} stroke="var(--accent-blue)" />
            </div>
          </div>
        )}
      </div>
      {hasStream && (
        <div className="live-progress-v2-streaming mt-[var(--space-2)] pt-[var(--space-2)] border-t border-t-[var(--fill-quarternary)]">
          <MarkdownRenderer content={streamingText} streaming={isStreaming} />
          {isStreaming && <span className="streaming-cursor" />}
        </div>
      )}
    </div>
  );
}
