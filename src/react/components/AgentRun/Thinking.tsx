/**
 * Thinking.tsx — Extracted from AgentRunView.tsx
 *
 * Contains thinking-step rendering:
 *   - ThinkingPartView — legacy collapsible thinking block (no timeline)
 *   - ThinkingChip — inline thinking chip used inside TimelineView
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { BrainIcon, ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { thinkingExpandedAtom } from '../../atoms/messageUIState';
import { getString } from '../../utils/locale';
import { truncate } from '../../../utils/truncate';

/* ==================== ThinkingPartView (legacy fallback) ==================== */

export interface ThinkingPartViewProps {
  messageId: string;
  thinkingSteps?: string[];
}

export function ThinkingPartView({ messageId, thinkingSteps }: ThinkingPartViewProps) {
  const expandedMap = useAtomValue(thinkingExpandedAtom);
  const setThinkingExpanded = useSetAtom(thinkingExpandedAtom);
  const isExpanded = expandedMap[messageId] ?? false;

  const items = thinkingSteps || [];
  if (items.length === 0) return null;

  return (
    <div className="leadero-thinking-part">
      <button
        className="leadero-thinking-part-header"
        type="button"
        aria-expanded={isExpanded}
        aria-label={getString('chat-thinking-label')}
        onClick={() => setThinkingExpanded((prev) => ({ ...prev, [messageId]: !isExpanded }))}
      >
        <ChevronDownIcon
          size={ICON.sm}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
        <span className="leadero-thinking-part-label">{getString('chat-thinking-label')}</span>
      </button>
      {isExpanded && (
        <div className="leadero-thinking-part-content">
          {items.map((step, i) => (
            <div key={i} className="leadero-thinking-part-item">{step}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== ThinkingChip ==================== */

export function ThinkingChip({ content, index }: { content: string; index: number }) {
  const expandedMap = useAtomValue(thinkingExpandedAtom);
  const setThinkingExpanded = useSetAtom(thinkingExpandedAtom);
  const isExpanded = expandedMap[`thinking-${index}`] ?? false;
  const truncated = truncate(content, 80);

  return (
    <div className="leadero-thinking-chip-wrapper">
      <button
        className="leadero-thinking-chip"
        type="button"
        aria-expanded={isExpanded}
        onClick={() => setThinkingExpanded((prev) => ({
          ...prev,
          [`thinking-${index}`]: !(prev[`thinking-${index}`] ?? false),
        }))}
        title={content}
      >
        <span className="leadero-thinking-chip-icon"><BrainIcon size={ICON.sm} /></span>
        <span className="leadero-thinking-chip-text">{truncated}</span>
      </button>
      {isExpanded && (
        <div className="leadero-thinking-chip-content">{content}</div>
      )}
    </div>
  );
}
