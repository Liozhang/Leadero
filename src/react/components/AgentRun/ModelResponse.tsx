/**
 * ModelResponse.tsx — Extracted from AgentRunView.tsx
 *
 * Contains assistant-side rendering:
 *   - ModelResponseView — model response bubble (timeline / legacy paths)
 *   - ModelResponseActions — copy / source / regenerate / save-as-note buttons
 *   - renderContent — markdown vs source-mode renderer
 *   - renderTokenFooter — token usage footer
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import type { ChatMessage } from '../../../types/chat';
import {
  CopyIcon, CodeIcon, RefreshIcon, NoteIcon,
} from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { showSourceMessageIdAtom } from '../../atoms/chat';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString } from '../../utils/locale';
import { ToolCallDisplay } from './ToolCallDisplay/ToolCallDisplay';
import { TokenUsageDisplay } from './TokenUsageDisplay';
import { TimelineView } from './Timeline';
import { ThinkingPartView } from './Thinking';
import Button from '../ui/Button';

/* ==================== ModelResponseView ==================== */

interface ModelResponseViewProps {
  message: ChatMessage;
  sessionId: string;
  onAction: (messageId: string, action: string) => void;
  searchQuery?: string;
}

export function ModelResponseView({ message, sessionId, onAction, searchQuery }: ModelResponseViewProps) {
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const showSource = showSourceId === message.id;

  const timeline = message.metadata?.timeline;
  const thinkingSteps = message.metadata?.thinkingSteps;
  const toolCalls = message.metadata?.toolCalls;
  const hasTimeline = timeline && timeline.length > 0;
  const hasContent = message.content.trim().length > 0;

  // Timeline + content → two separate bubbles
  if (hasTimeline && hasContent) {
    return (
      <>
        <div className="leadero-model-response">
          <TimelineView timeline={timeline} messageId={message.id} />
        </div>
        <div className="leadero-model-response">
          {renderContent(message, showSource, searchQuery)}
          {renderTokenFooter(message, sessionId)}
        </div>
      </>
    );
  }

  // Timeline only (no final content)
  if (hasTimeline) {
    return (
      <div className="leadero-model-response">
        <TimelineView timeline={timeline} messageId={message.id} />
      </div>
    );
  }

  // No timeline — legacy path (single bubble)
  return (
    <div className="leadero-model-response">
      {thinkingSteps && (
        <ThinkingPartView
          messageId={message.id}
          thinkingSteps={thinkingSteps}
        />
      )}

      {renderContent(message, showSource, searchQuery)}

      {toolCalls && (
        <ToolCallDisplay
          messageId={message.id}
          toolCalls={toolCalls}
        />
      )}

      {renderTokenFooter(message, sessionId)}
    </div>
  );
}

/* ==================== renderContent ==================== */

export function renderContent(message: ChatMessage, showSource: boolean, searchQuery?: string) {
  if (showSource) {
    return (
      <div className="leadero-model-response-content source-mode">
        {message.content}
      </div>
    );
  }
  return (
    <div className="leadero-model-response-content">
      <MarkdownRenderer content={message.content} searchQuery={searchQuery} />
    </div>
  );
}

/* ==================== renderTokenFooter ==================== */

export function renderTokenFooter(message: ChatMessage, sessionId: string) {
  if (!message.metadata?.tokens) return null;
  return (
    <div className="leadero-model-response-footer">
      <TokenUsageDisplay
        tokens={message.metadata.tokens}
        sessionId={sessionId}
      />
    </div>
  );
}

/* ==================== ModelResponseActions (outside bubble) ==================== */

interface ModelResponseActionsProps {
  message: ChatMessage;
  onAction: (messageId: string, action: string) => void;
}

export function ModelResponseActions({ message, onAction }: ModelResponseActionsProps) {
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const setShowSourceId = useSetAtom(showSourceMessageIdAtom);
  const isSourceMode = showSourceId === message.id;

  return (
    <div className="leadero-model-response-actions" role="toolbar" aria-label="Response actions">
      <Button
        variant="ghost-tertiary"
        className="action-btn"
        tooltip={getString('chat-action-copy-markdown')}
        ariaLabel={getString('chat-action-copy-markdown')}
        icon={<CopyIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, 'copy')}
      />
      <Button
        variant="ghost-tertiary"
        className={`action-btn${isSourceMode ? ' active' : ''}`}
        tooltip={getString('chat-action-view-source')}
        ariaLabel={getString('chat-action-view-source')}
        icon={<CodeIcon size={ICON.sm} />}
        onClick={() => setShowSourceId(isSourceMode ? null : message.id)}
      />
      <Button
        variant="ghost-tertiary"
        className="action-btn"
        tooltip={getString('chat-action-regenerate')}
        ariaLabel={getString('chat-action-regenerate')}
        icon={<RefreshIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, 'regenerate')}
      />
      <Button
        variant="ghost-tertiary"
        className="action-btn"
        tooltip={getString('chat-action-save-as-note')}
        ariaLabel={getString('chat-action-save-as-note')}
        icon={<NoteIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, 'saveAsNote')}
      />
    </div>
  );
}
