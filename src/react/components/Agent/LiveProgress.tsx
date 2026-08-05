/**
 * LiveProgress — Real-time agent progress display during execution.
 * Completed tool calls render as expandable InlineToolCall-style cards
 * with ArgumentDisplay + ResultDisplay; pending tools show a spinner.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { ProgressStep } from '../../atoms/chat';
import { escapeHtml } from '../../../utils/escapeHtml';
import { getString } from '../../utils/locale';
import { getToolInfo } from '../AgentRun/ToolCallDisplay/ToolIconMap';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { ArgumentDisplay } from '../AgentRun/ToolCallDisplay/ArgumentDisplay';
import { ResultDisplay } from '../AgentRun/ToolCallDisplay/ResultDisplay';
import { CheckIcon, CancelIcon, ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { OrbitRings } from '../ui';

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
  const hasContent = content.trim().length > 0 && !/^[.……]+$/.test(content.trim());
  return (
    <div className={`live-progress-v2-step thinking${expanded ? ' expanded' : ''}`}>
      <span className="lpv2-icon thinking-icon">&#x1F9E0;</span>
      <div className="lpv2-thinking-body">
        <div className="lpv2-thinking-content">
          <MarkdownRenderer content={content} />
        </div>
        {isLast && <OrbitRings size={ICON.sm} stroke="var(--accent-blue)" />}
      </div>
      {hasContent && (
        <button
          type="button"
          className="lpv2-thinking-toggle"
          onClick={() => setExpanded((p) => !p)}
          aria-expanded={expanded}
        >
          {expanded ? getString('btn-show-less') : getString('btn-show-more')}
        </button>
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
  if (typeof args !== 'string') return args as any;
  try { return JSON.parse(args); }
  catch { return { input: args }; }
}

/** 从已解析的 args 提取 description(agent 工具的目的)。 */
function extractDescription(args: Record<string, any>): string | undefined {
  const desc = args?.description;
  return typeof desc === 'string' && desc.trim() ? desc.trim() : undefined;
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

  useEffect(() => {
    if (autoExpand && defaultAutoExpand !== false) setExpanded(true);
  }, [autoExpand, defaultAutoExpand]);

  const { icon: ToolIcon, label } = getToolInfo(step.name || '');
  const failed = step.success === false;
  const args = useMemo(() => parseArgs(step.args), [step.args]);
  const description = extractDescription(args);
  const subTimeline = Array.isArray(step.subTimeline) ? step.subTimeline : undefined;
  const cappedSub = subTimeline
    ? subTimeline.length > 50
      ? subTimeline.slice(-50)
      : subTimeline
    : undefined;
  const hiddenCount = subTimeline && subTimeline.length > 50 ? subTimeline.length - 50 : 0;

  return (
    <div className={`inline-tool-call${failed ? ' failed' : ''}`}>
      <button
        className="inline-tool-call-header"
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span className="inline-tool-call-header-row">
          <ToolIcon size={ICON.sm} />
          <span className="inline-tool-call-name">{label}</span>
          <span className="inline-tool-call-status">
            {failed ? <CancelIcon size={ICON.xs} /> : <CheckIcon size={ICON.xs} />}
          </span>
          <ChevronDownIcon
            size={ICON.xs}
            className={`chevron-toggle${expanded ? ' expanded' : ''}`}
          />
        </span>
        {description && (
          <span className="inline-tool-call-desc" title={description}>{description}</span>
        )}
      </button>
      {expanded && (
        <div className="inline-tool-call-body">
          {cappedSub && (
            <div className="inline-tool-call-subtimeline">
              <LiveProgress steps={cappedSub} showHeader={false} defaultAutoExpand={false} />
              {hiddenCount > 0 && (
                <div className="inline-tool-call-subtimeline-more">
                  {getString('arg-badge-more', { count: hiddenCount })}
                </div>
              )}
            </div>
          )}
          <ArgumentDisplay args={args} />
          {step.result !== undefined && (
            <div className="inline-tool-call-result">
              <ResultDisplay
                toolName={step.name || ''}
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
  streamingText = '',
  isStreaming = false,
  showHeader = false,
  defaultAutoExpand,
}: LiveProgressProps) {
  // Filter out empty thinking placeholders — they render as meaningless black boxes.
  let effectiveSteps = steps.filter(
    (step) => !(step.type === 'thinking' && (!step.content.trim() || /^[.……]+$/.test(step.content.trim())))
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
    if (s.type === 'tool' && s.success !== undefined) {
      const at = s.completedAt ?? 0;
      if (at >= latestCompletedToolAt) {
        latestCompletedToolAt = at;
        latestCompletedToolIndex = i;
      }
    }
  }

  // Determine if the last step is fully done (execution finished)
  const lastStepIndex = effectiveSteps.length - 1;
  const isLastStepDone = effectiveSteps[lastStepIndex]?.type === 'tool'
    ? effectiveSteps[lastStepIndex].success !== undefined
    : false;

  return (
    <div className="live-progress-v2">
      {showHeader && (
        <div className="live-progress-v2-header">
          {!isLastStepDone && (
            <span className="live-progress-v2-spinner" />
          )}
          <span className="live-progress-v2-label">
            {isLastStepDone ? getString('common-done') : getString('live-progress-running')}
          </span>
        </div>
      )}
      <div className="live-progress-v2-steps" aria-live="polite" aria-label={getString('live-progress-running')}>
        {effectiveSteps.map((step, i) => {
          if (step.type === 'thinking') {
            return (
              <ThinkingBlock
                key={i}
                content={step.content}
                isLast={i === lastStepIndex}
              />
            );
          }

          if (step.type === 'tool') {
            // Pending (running) tool — minimal spinner rendering
            if (step.success === undefined) {
              const { icon: ToolIcon, label } = getToolInfo(step.name || '');
              const description = extractDescription(parseArgs(step.args));
              return (
                <div key={i} className="live-progress-v2-step tool">
                  <span className="lpv2-icon">
                    <ToolIcon size={ICON.sm} />
                  </span>
                  <span className="lpv2-text">
                    <span className="lpv2-tool-name">{escapeHtml(label)}</span>
                    {description && (
                      <span className="lpv2-tool-desc" title={description}>{escapeHtml(description)}</span>
                    )}
                  </span>
                  <OrbitRings size={ICON.sm} stroke="var(--accent-blue)" />
                </div>
              );
            }

            // Completed tool — expandable card
            const isAgentTool = step.name === 'agent';
            return (
              <LiveToolCard
                key={i}
                step={step}
                autoExpand={isAgentTool ? false : (i === latestCompletedToolIndex)}
                defaultAutoExpand={defaultAutoExpand}
              />
            );
          }

          // System step
          return (
            <div key={i} className="live-progress-v2-step system">
              <span className="lpv2-icon">&#x26A1;</span>
              <span className="lpv2-text">{escapeHtml(step.content)}</span>
            </div>
          );
        })}
        {!hasSteps && hasFilteredPlaceholders && (
          <div className="live-progress-v2-step thinking">
            <span className="lpv2-icon thinking-icon">&#x1F9E0;</span>
            <div className="lpv2-thinking-content">
              <OrbitRings size={ICON.sm} stroke="var(--accent-blue)" />
            </div>
          </div>
        )}
      </div>
      {hasStream && (
        <div className="live-progress-v2-streaming">
          <MarkdownRenderer content={streamingText} streaming={isStreaming} />
          {isStreaming && <span className="streaming-cursor" />}
        </div>
      )}
    </div>
  );
}
