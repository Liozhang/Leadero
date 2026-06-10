/**
 * ToolCallDisplay — Rich tool call list replacing raw JSON <pre> blocks.
 * Each tool call shows: icon, readable label, status, expandable args/results.
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { ChevronDownIcon } from '../../../utils/icons';
import { ICON } from '../../../utils/iconSizes';
import { toolExpandedAtom } from '../../../atoms/messageUIState';
import { getString } from '../../../utils/locale';
import { ToolCallItem, type ToolCall } from './ToolCallItem';

interface ToolCallDisplayProps {
  messageId: string;
  toolCalls: ToolCall[];
}

export const ToolCallDisplay: React.FC<ToolCallDisplayProps> = ({ messageId, toolCalls }) => {
  const expandedMap = useAtomValue(toolExpandedAtom);
  const setToolExpanded = useSetAtom(toolExpandedAtom);
  const isExpanded = expandedMap[messageId] ?? false;

  if (toolCalls.length === 0) return null;

  const successCount = toolCalls.filter((tc) => tc.success !== false).length;

  return (
    <div className="tool-call-display">
      <div
        className="tool-call-display-header"
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        aria-label={getString('chat-tool-calls-label', { args: { count: toolCalls.length } })}
        onClick={() => setToolExpanded((prev) => ({ ...prev, [messageId]: !isExpanded }))}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setToolExpanded((prev) => ({ ...prev, [messageId]: !isExpanded })); } }}
      >
        <ChevronDownIcon
          size={ICON.sm}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
        <span className="tool-call-display-label">
          {getString('chat-tool-count', { args: { success: successCount, total: toolCalls.length } })}
        </span>
      </div>
      {isExpanded && (
        <div className="tool-call-display-content">
          {toolCalls.map((tc, i) => (
            <ToolCallItem key={tc.id || i} toolCall={tc} />
          ))}
        </div>
      )}
    </div>
  );
};
