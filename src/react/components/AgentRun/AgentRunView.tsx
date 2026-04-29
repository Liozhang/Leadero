/**
 * AgentRunView — Groups a user message + assistant response into a visual "run" card.
 * Matches beaver-zotero's AgentRunView pattern:
 * - Subtle border + padding
 * - UserRequest at top, ModelResponse below
 * - No avatar (beaver doesn't use avatars)
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import type { ChatMessage } from '../../../types/chat';
import {
  EditIcon, CopyIcon, CodeIcon, RefreshIcon, NoteIcon, ChevronDownIcon,
} from '../../utils/icons';
import { thinkingExpandedAtom } from '../../atoms/messageUIState';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { ToolCallDisplay } from './ToolCallDisplay/ToolCallDisplay';
import { RunStatusIndicator } from './RunStatusIndicator';
import { RunErrorDisplay } from './RunErrorDisplay';
import { TokenUsageDisplay } from './TokenUsageDisplay';

export interface AgentRunViewProps {
  userMessage: ChatMessage;
  assistantMessages: ChatMessage[];
  sessionId: string;
  isRunning?: boolean;
  onAction: (messageId: string, action: string) => void;
  onEdit: (messageId: string, newContent: string) => void;
}

export function AgentRunView({
  userMessage,
  assistantMessages,
  sessionId,
  isRunning,
  onAction,
  onEdit,
}: AgentRunViewProps) {
  return (
    <div className={`leadero-agent-run${isRunning ? ' running' : ''}`}>
      {/* User Request */}
      <UserRequestView
        message={userMessage}
        onAction={onAction}
        onEdit={onEdit}
      />
      {/* Error display */}
      {userMessage.role === 'error' && (
        <RunErrorDisplay
          messageId={userMessage.id}
          message={userMessage.content}
          isLastRun={!!isRunning}
          onRetry={() => onAction(userMessage.id, 'regenerate')}
        />
      )}
      {/* Model Response(s) */}
      {assistantMessages.map((msg) => (
        <ModelResponseView
          key={msg.id}
          message={msg}
          sessionId={sessionId}
          onAction={onAction}
        />
      ))}
      {/* Shimmer placeholder when running with no assistant messages yet */}
      {isRunning && assistantMessages.length === 0 && (
        <RunStatusIndicator hasToolCall={false} />
      )}
    </div>
  );
}

/* ==================== UserRequestView ==================== */

interface UserRequestViewProps {
  message: ChatMessage;
  onAction: (messageId: string, action: string) => void;
  onEdit: (messageId: string, newContent: string) => void;
}

function UserRequestView({ message, onAction, onEdit }: UserRequestViewProps) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [editText, setEditText] = React.useState(message.content);

  function handleStartEdit() {
    setEditText(message.content);
    setIsEditing(true);
  }

  function handleSave() {
    if (editText.trim() && editText !== message.content) {
      onEdit(message.id, editText.trim());
    }
    setIsEditing(false);
  }

  function handleCancel() {
    setIsEditing(false);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSave();
    }
    if (e.key === 'Escape') {
      handleCancel();
    }
  }

  return (
    <div className="leadero-user-request">
      {isEditing ? (
        <div className="leadero-user-request-edit">
          <textarea
            className="leadero-user-request-edit-textarea"
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
            rows={Math.max(2, Math.min(6, editText.split('\n').length))}
          />
          <div className="leadero-user-request-edit-actions">
            <button className="variant-ghost has-text" onClick={handleCancel}>Cancel</button>
            <button className="variant-surface has-text" onClick={handleSave}>Save</button>
          </div>
        </div>
      ) : (
        <>
          <div className="leadero-user-request-content">
            <MarkdownRenderer content={message.content} />
          </div>
          <div className="leadero-user-request-actions">
            <div
              className="leadero-user-request-edit-btn"
              onClick={handleStartEdit}
              title="Edit message"
            >
              <EditIcon size={12} />
            </div>
            <div
              className="leadero-user-request-copy-btn"
              onClick={() => onAction(message.id, 'copy')}
              title="Copy"
            >
              <CopyIcon size={12} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ==================== ModelResponseView ==================== */

interface ModelResponseViewProps {
  message: ChatMessage;
  sessionId: string;
  onAction: (messageId: string, action: string) => void;
}

function ModelResponseView({ message, sessionId, onAction }: ModelResponseViewProps) {
  const [showSource, setShowSource] = React.useState(false);

  const timeline = message.metadata?.timeline;
  const thinkingSteps = message.metadata?.thinkingSteps;
  const toolCalls = message.metadata?.toolCalls;

  return (
    <div className="leadero-model-response">
      {/* Thinking section (if present) */}
      {(timeline || thinkingSteps) && (
        <ThinkingPartView
          messageId={message.id}
          timeline={timeline as any[]}
          thinkingSteps={thinkingSteps as string[]}
        />
      )}

      {/* Main content */}
      {showSource ? (
        <div className="leadero-model-response-content source-mode">
          {message.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}
        </div>
      ) : (
        <div className="leadero-model-response-content">
          <MarkdownRenderer content={message.content} />
        </div>
      )}

      {/* Tool calls section */}
      {toolCalls && (
        <ToolCallDisplay
          messageId={message.id}
          toolCalls={toolCalls as any[]}
        />
      )}

      {/* Actions */}
      <div className="leadero-model-response-actions">
        <div onClick={() => onAction(message.id, 'copy')} title="Copy">
          <CopyIcon size={12} />
        </div>
        <div onClick={() => setShowSource(!showSource)} title="View source">
          <CodeIcon size={12} />
        </div>
        <div onClick={() => onAction(message.id, 'regenerate')} title="Regenerate">
          <RefreshIcon size={12} />
        </div>
        <div onClick={() => onAction(message.id, 'saveAsNote')} title="Save as note">
          <NoteIcon size={12} />
        </div>
      </div>

      {/* Token footer */}
      {message.metadata?.tokens && (
        <div className="leadero-model-response-footer">
          <TokenUsageDisplay
            tokens={message.metadata.tokens as any}
            sessionId={sessionId}
          />
        </div>
      )}
    </div>
  );
}

/* ==================== ThinkingPartView ==================== */

interface ThinkingPartViewProps {
  messageId: string;
  timeline?: Array<{ type: 'thinking' | 'tool'; content?: string }>;
  thinkingSteps?: string[];
}

function ThinkingPartView({ messageId, timeline, thinkingSteps }: ThinkingPartViewProps) {
  const expandedMap = useAtomValue(thinkingExpandedAtom);
  const setThinkingExpanded = useSetAtom(thinkingExpandedAtom);
  const isExpanded = expandedMap[messageId] ?? false;

  const items = timeline
    ? timeline.filter((e) => e.type === 'thinking').map((e) => e.content || '')
    : thinkingSteps || [];

  if (items.length === 0) return null;

  return (
    <div className="leadero-thinking-part">
      <div
        className="leadero-thinking-part-header"
        onClick={() => setThinkingExpanded((prev) => ({ ...prev, [messageId]: !isExpanded }))}
      >
        <ChevronDownIcon
          size={12}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
        <span className="leadero-thinking-part-label">Thinking</span>
      </div>
      {isExpanded && (
        <div className="leadero-thinking-part-content">
          {items.map((step, i) => (
            <div key={i} className="leadero-thinking-part-item">
              {step}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


