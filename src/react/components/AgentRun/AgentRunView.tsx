/**
 * AgentRunView — Groups a user message + assistant response into a visual "run".
 *
 * Layout:
 *   ┌─ TimestampGap (if >5min gap) ────────────────┐
 *   │  ┌─ leadero-user-row (column, flex-end) ────┐ │
 *   │  │  ┌─ user-request (bubble) ─────────────┐ │ │
 *   │  │  │  content                            │ │ │
 *   │  │  └─────────────────────────────────────┘ │ │
 *   │  │  copy + edit actions (below bubble)      │ │
 *   │  └──────────────────────────────────────────┘ │
 *   │  ┌─ leadero-assistant-row (column) ─────────┐ │
 *   │  │  ┌─ model-response (bubble) ───────────┐ │ │
 *   │  │  │  timeline + markdown content        │ │ │
 *   │  │  └─────────────────────────────────────┘ │ │
 *   │  │  copy/source/regenerate/note actions     │ │
 *   │  └──────────────────────────────────────────┘ │
 *   └──────────────────────────────────────────────┘
 */

import React, { useState } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import type { ChatMessage } from '../../../types/chat';
import {
  EditIcon, CopyIcon, CodeIcon, RefreshIcon, NoteIcon, ChevronDownIcon,
  CheckIcon, CancelIcon,
} from '../../utils/icons';
import { thinkingExpandedAtom, toolExpandedAtom } from '../../atoms/messageUIState';
import { showSourceMessageIdAtom } from '../../atoms/chat';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { ToolCallDisplay } from './ToolCallDisplay/ToolCallDisplay';
import { RunStatusIndicator } from './RunStatusIndicator';
import { RunErrorDisplay } from './RunErrorDisplay';
import { TokenUsageDisplay } from './TokenUsageDisplay';
import { getToolInfo, type ToolIconInfo } from './ToolCallDisplay/ToolIconMap';
import { ArgumentDisplay } from './ToolCallDisplay/ArgumentDisplay';
import { ResultDisplay } from './ToolCallDisplay/ResultDisplay';

export interface AgentRunViewProps {
  userMessage: ChatMessage;
  assistantMessages: ChatMessage[];
  sessionId: string;
  isRunning?: boolean;
  compact?: boolean;
  onAction: (messageId: string, action: string) => void;
  onEdit: (messageId: string, newContent: string) => void;
}

/* ==================== TimestampGap ==================== */

export function TimestampGap({ timestamp }: { timestamp: number }) {
  const d = new Date(timestamp);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffMin / (60 * 24));

  let text: string;
  if (diffMin < 1) text = 'Just now';
  else if (diffMin < 60) text = `${diffMin}m ago`;
  else if (diffHr < 24) text = `${diffHr}h ago`;
  else if (diffDay < 7) text = `${diffDay}d ago`;
  else text = d.toLocaleDateString();

  return (
    <div className="leadero-timestamp-gap">{text}</div>
  );
}

/* ==================== Main Component ==================== */

export function AgentRunView({
  userMessage,
  assistantMessages,
  sessionId,
  isRunning,
  compact,
  onAction,
  onEdit,
}: AgentRunViewProps) {
  return (
    <div className={`leadero-agent-run${compact ? ' compact' : ''}${isRunning ? ' running' : ''}`}>
      {/* User Request — right-aligned bubble */}
      <div className="leadero-user-row">
        <UserRequestView
          message={userMessage}
          onAction={onAction}
          onEdit={onEdit}
        />
        <UserRequestActions message={userMessage} onAction={onAction} onEdit={onEdit} />
      </div>
      {/* Error display */}
      {userMessage.role === 'error' && (
        <RunErrorDisplay
          messageId={userMessage.id}
          message={userMessage.content}
          isLastRun={!!isRunning}
          onRetry={() => onAction(userMessage.id, 'regenerate')}
        />
      )}
      {/* Model Response(s) — left-aligned */}
      {assistantMessages.map((msg) => (
        <div key={msg.id} className="leadero-assistant-row">
          <ModelResponseView
            message={msg}
            sessionId={sessionId}
            onAction={onAction}
          />
          <ModelResponseActions message={msg} onAction={onAction} />
        </div>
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

function UserRequestView({ message }: UserRequestViewProps) {
  return (
    <div className="leadero-user-request">
      <div className="leadero-user-request-content">
        <MarkdownRenderer content={message.content} />
      </div>
    </div>
  );
}

/* ==================== ModelResponseView ==================== */

/* ==================== UserRequestActions (below bubble) ==================== */

function UserRequestActions({ message, onAction, onEdit }: UserRequestViewProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.content);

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

  if (isEditing) {
    return (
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
    );
  }

  return (
    <div className="leadero-user-request-actions">
      <div className="leadero-action-btn" data-tooltip="Copy" onClick={() => onAction(message.id, 'copy')}>
        <CopyIcon size={12} />
      </div>
      <div className="leadero-action-btn" data-tooltip="Edit" onClick={handleStartEdit}>
        <EditIcon size={12} />
      </div>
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
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const showSource = showSourceId === message.id;

  const timeline = message.metadata?.timeline;
  const thinkingSteps = message.metadata?.thinkingSteps;
  const toolCalls = message.metadata?.toolCalls;
  const hasTimeline = timeline && timeline.length > 0;

  return (
    <div className="leadero-model-response">
      {/* Inline timeline (new) or legacy thinking (fallback) */}
      {hasTimeline ? (
        <TimelineView timeline={timeline} messageId={message.id} />
      ) : thinkingSteps && (
        <ThinkingPartView
          messageId={message.id}
          thinkingSteps={thinkingSteps}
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

      {/* Legacy tool call display (fallback when no timeline) */}
      {!hasTimeline && toolCalls && (
        <ToolCallDisplay
          messageId={message.id}
          toolCalls={toolCalls}
        />
      )}

      {/* Token footer */}
      {message.metadata?.tokens && (
        <div className="leadero-model-response-footer">
          <TokenUsageDisplay
            tokens={message.metadata.tokens}
            sessionId={sessionId}
          />
        </div>
      )}
    </div>
  );
}

/* ==================== ModelResponseActions (outside bubble) ==================== */

interface ModelResponseActionsProps {
  message: ChatMessage;
  onAction: (messageId: string, action: string) => void;
}

function ModelResponseActions({ message, onAction }: ModelResponseActionsProps) {
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const setShowSourceId = useSetAtom(showSourceMessageIdAtom);
  const isSourceMode = showSourceId === message.id;

  return (
    <div className="leadero-model-response-actions">
      <div className="leadero-action-btn" data-tooltip="Copy" onClick={() => onAction(message.id, 'copy')}>
        <CopyIcon size={12} />
      </div>
      <div
        className={`leadero-action-btn${isSourceMode ? ' active' : ''}`}
        data-tooltip={isSourceMode ? 'Render markdown' : 'View source'}
        onClick={() => setShowSourceId(isSourceMode ? null : message.id)}
      >
        <CodeIcon size={12} />
      </div>
      <div className="leadero-action-btn" data-tooltip="Regenerate" onClick={() => onAction(message.id, 'regenerate')}>
        <RefreshIcon size={12} />
      </div>
      <div className="leadero-action-btn" data-tooltip="Save as note" onClick={() => onAction(message.id, 'saveAsNote')}>
        <NoteIcon size={12} />
      </div>
    </div>
  );
}

/* ==================== ThinkingPartView (legacy fallback) ==================== */

interface ThinkingPartViewProps {
  messageId: string;
  thinkingSteps?: string[];
}

function ThinkingPartView({ messageId, thinkingSteps }: ThinkingPartViewProps) {
  const expandedMap = useAtomValue(thinkingExpandedAtom);
  const setThinkingExpanded = useSetAtom(thinkingExpandedAtom);
  const isExpanded = expandedMap[messageId] ?? false;

  const items = thinkingSteps || [];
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
            <div key={i} className="leadero-thinking-part-item">{step}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== TimelineView (Phase 4 — inline tool calls) ==================== */

interface TimelineEntry {
  type: 'thinking' | 'tool';
  content?: string;
  id?: string;
  name?: string;
  arguments?: any;
  result?: any;
  success?: boolean;
}

interface TimelineViewProps {
  timeline: TimelineEntry[];
  messageId: string;
}

function TimelineView({ timeline, messageId }: TimelineViewProps) {
  if (!timeline || timeline.length === 0) return null;

  return (
    <div className="leadero-timeline">
      {timeline.map((entry, i) => {
        if (entry.type === 'thinking') {
          return (
            <ThinkingChip key={i} content={entry.content || ''} />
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

/* ==================== ThinkingChip ==================== */

function ThinkingChip({ content }: { content: string }) {
  const expandedMap = useAtomValue(thinkingExpandedAtom);
  const setThinkingExpanded = useSetAtom(thinkingExpandedAtom);
  const truncated = content.length > 80 ? content.slice(0, 80) + '...' : content;

  return (
    <div
      className="leadero-thinking-chip"
      onClick={() => setThinkingExpanded((prev) => ({
        ...prev,
        [content]: !(prev[content] ?? false),
      }))}
      title={content}
    >
      <span className="leadero-thinking-chip-icon">&#x1F9E0;</span>
      <span className="leadero-thinking-chip-text">{truncated}</span>
    </div>
  );
}

/* ==================== InlineToolCall ==================== */

function parseArgs(args: any): Record<string, any> {
  if (!args) return {};
  return typeof args === 'string' ? tryParseJSON(args) : args;
}

function tryParseJSON(str: string): Record<string, any> {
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
  const args = parseArgs(entry.arguments);

  return (
    <div className={`inline-tool-call${failed ? ' failed' : ''}`}>
      <div
        className="inline-tool-call-header"
        onClick={() => setToolExpanded((prev) => ({ ...prev, [toolKey]: !isExpanded }))}
      >
        <ToolIcon size={12} />
        <span className="inline-tool-call-name">{label}</span>
        <span className="inline-tool-call-status">
          {failed ? <CancelIcon size={10} /> : <CheckIcon size={10} />}
        </span>
        <ChevronDownIcon
          size={10}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
      </div>
      {isExpanded && (
        <div className="inline-tool-call-body">
          <ArgumentDisplay args={args} />
          {entry.result !== undefined && (
            <div className="inline-tool-call-result">
              <ResultDisplay toolName={entry.name || ''} result={entry.result} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
