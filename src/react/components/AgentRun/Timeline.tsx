/**
 * Timeline.tsx — Extracted from AgentRunView.tsx
 *
 * Contains Phase 4 timeline rendering (inline tool calls + thinking chips):
 *   - TimelineView — top-level timeline renderer
 *   - InlineToolCall — single inline tool call entry
 *   - parseArgs / tryParseJSON — argument parsing utilities
 *   - TimelineEntry type
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  ChevronDownIcon, CheckIcon, CancelIcon,
} from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { toolExpandedAtom } from '../../atoms/messageUIState';
import { getToolInfo } from './ToolCallDisplay/ToolIconMap';
import { ArgumentDisplay } from './ToolCallDisplay/ArgumentDisplay';
import { ResultDisplay } from './ToolCallDisplay/ResultDisplay';
import { ThinkingChip } from './Thinking';

/* ==================== TimelineEntry ==================== */

export type TimelineEntry =
  | { type: 'thinking'; content: string }
  | { type: 'tool'; id?: string; name?: string; args?: any; result?: any; success?: boolean; status?: 'running' | 'done' | 'error'; _preState?: any };

/* ==================== TimelineView ==================== */

interface TimelineViewProps {
  timeline: TimelineEntry[];
  messageId: string;
}

export function TimelineView({ timeline, messageId }: TimelineViewProps) {
  return (
    <div className="leadero-timeline">
      {timeline.map((entry, i) => {
        if (entry.type === 'thinking') {
          return (
            <ThinkingChip key={`thinking-${i}`} content={entry.content || ''} index={i} />
          );
        }
        if (entry.type === 'tool') {
          const toolKey = entry.id || `${messageId}-tool-${i}`;
          return (
            <InlineToolCall key={toolKey} entry={entry} toolKey={toolKey} />
          );
        }
        return null;
      })}
    </div>
  );
}

/* ==================== InlineToolCall ==================== */

export function parseArgs(args: any): Record<string, any> {
  if (!args) return {};
  return typeof args === 'string' ? tryParseJSON(args) : args;
}

export function tryParseJSON(str: string): Record<string, any> {
  try { return JSON.parse(str); }
  catch { return { input: str }; }
}

interface InlineToolCallProps {
  entry: TimelineEntry;
  toolKey: string;
}

function InlineToolCall({ entry, toolKey }: InlineToolCallProps) {
  const expandedMap = useAtomValue(toolExpandedAtom);
  const setToolExpanded = useSetAtom(toolExpandedAtom);
  const isExpanded = expandedMap[toolKey] ?? false;

  const { icon: ToolIcon, label } = getToolInfo(entry.name || '');
  const failed = entry.success === false;
  const args = parseArgs(entry.args);

  return (
    <div className={`inline-tool-call${failed ? ' failed' : ''}`} role="region" aria-label={label}>
      <button
        className="inline-tool-call-header"
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setToolExpanded((prev) => ({ ...prev, [toolKey]: !isExpanded }))}
      >
        <ToolIcon size={ICON.sm} />
        <span className="inline-tool-call-name">{label}</span>
        <span className="inline-tool-call-status">
          {failed ? <CancelIcon size={ICON.xs} /> : <CheckIcon size={ICON.xs} />}
        </span>
        <ChevronDownIcon
          size={ICON.xs}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
      </button>
      {isExpanded && (
        <div className="inline-tool-call-body">
          <ArgumentDisplay args={args} />
          {entry.result !== undefined && (
            <div className="inline-tool-call-result">
              <ResultDisplay toolName={entry.name || ''} result={entry.result} args={args} preState={entry._preState} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
