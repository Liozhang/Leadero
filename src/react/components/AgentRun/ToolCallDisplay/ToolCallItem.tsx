/**
 * ToolCallItem — Single tool call with icon, label, args, and result.
 */

import React, { useState } from 'react';
import { ChevronDownIcon, CheckIcon, CancelIcon } from '../../../utils/icons';
import { ICON } from '../../../utils/iconSizes';
import { getToolInfo } from './ToolIconMap';
import { ArgumentDisplay } from './ArgumentDisplay';
import { ResultDisplay } from './ResultDisplay';

export interface ToolCall {
  id?: string;
  name: string;
  arguments: any;
  result?: any;
  success?: boolean;
}

interface ToolCallItemProps {
  toolCall: ToolCall;
}

export const ToolCallItem: React.FC<ToolCallItemProps> = ({ toolCall }) => {
  const [expanded, setExpanded] = useState(false);
  const { icon: ToolIcon, label } = getToolInfo(toolCall.name);
  const failed = toolCall.success === false;

  // Parse arguments if string
  let args: Record<string, any> = {};
  if (toolCall.arguments !== undefined) {
    args = typeof toolCall.arguments === 'string'
      ? tryParse(toolCall.arguments)
      : toolCall.arguments;
  }

  return (
    <div className={`tool-call-item${failed ? ' failed' : ''}`}>
      <div
        className="tool-call-item-header"
        onClick={() => setExpanded(!expanded)}
      >
        <span className="tool-call-item-icon">
          <ToolIcon size={ICON.sm} />
        </span>
        <span className="tool-call-item-name">{label}</span>
        <span className="tool-call-item-status">
          {failed
            ? <CancelIcon size={ICON.xs} />
            : <CheckIcon size={ICON.xs} />
          }
        </span>
        <ChevronDownIcon
          size={ICON.xs}
          className={`chevron-toggle tool-call-item-chevron${expanded ? ' expanded' : ''}`}
        />
      </div>
      {expanded && (
        <div className="tool-call-item-body">
          <ArgumentDisplay args={args} />
          {toolCall.result !== undefined && (
            <div className="tool-call-result">
              <ResultDisplay toolName={toolCall.name} result={toolCall.result} args={args} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function tryParse(str: string): Record<string, any> {
  try {
    return JSON.parse(str);
  } catch {
    return { input: str };
  }
}
