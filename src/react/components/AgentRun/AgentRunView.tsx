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

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import type { ChatMessage } from '../../../types/chat';
import {
  CopyIcon, CodeIcon, RefreshIcon, NoteIcon, ChevronDownIcon,
  CheckIcon, CancelIcon, FileTextIcon, BrainIcon, ImageIcon,
} from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { thinkingExpandedAtom, toolExpandedAtom } from '../../atoms/messageUIState';
import { showSourceMessageIdAtom } from '../../atoms/chat';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { getString, formatRelativeTime } from '../../utils/locale';
import { ToolCallDisplay } from './ToolCallDisplay/ToolCallDisplay';
import { RunStatusIndicator } from './RunStatusIndicator';
import { RunErrorDisplay } from './RunErrorDisplay';
import { TokenUsageDisplay } from './TokenUsageDisplay';
import { getToolInfo } from './ToolCallDisplay/ToolIconMap';
import { ArgumentDisplay } from './ToolCallDisplay/ArgumentDisplay';
import { ResultDisplay } from './ToolCallDisplay/ResultDisplay';
import { QuoteChip } from '../Input/QuoteBadges';
import type { QuoteData } from '../../hooks/useReaderTextSelection';
import { sendToBackend } from '../../utils/bridge';

export interface AgentRunViewProps {
  userMessage: ChatMessage;
  assistantMessages: ChatMessage[];
  sessionId: string;
  isRunning?: boolean;
  compact?: boolean;
  onAction: (messageId: string, action: string) => void;
  /** In-conversation search query for highlighting matches */
  searchQuery?: string;
}

/* ==================== TimestampGap ==================== */

export function TimestampGap({ timestamp }: { timestamp: number }) {
  const text = formatRelativeTime(timestamp);

  return (
    <div className="leadero-timestamp-gap">{text}</div>
  );
}

/* ==================== Main Component ==================== */

export const AgentRunView = React.memo(function AgentRunView({
  userMessage,
  assistantMessages,
  sessionId,
  isRunning,
  compact,
  onAction,
  searchQuery,
}: AgentRunViewProps) {
  return (
    <div className={`leadero-agent-run${compact ? ' compact' : ''}${isRunning ? ' running' : ''}`}>
      {/* User Request — right-aligned bubble */}
      <div className="leadero-user-row">
        <UserRequestView message={userMessage} searchQuery={searchQuery} />
        <UserRequestActions message={userMessage} onAction={onAction} />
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
            searchQuery={searchQuery}
          />
          <ModelResponseActions message={msg} onAction={onAction} />
        </div>
      ))}
      {/* Shimmer placeholder when running with no assistant messages yet */}
      {isRunning && assistantMessages.length === 0 && (
        <RunStatusIndicator />
      )}
    </div>
  );
});

/* ==================== UserRequestView ==================== */

function UserRequestView({ message, searchQuery }: { message: ChatMessage; searchQuery?: string }) {
  const attachments = message.metadata?.attachments || [];
  const quoteAtts = attachments.filter((a) => a.type === 'quote');
  const otherAtts = attachments.filter((a) => a.type !== 'quote');

  return (
    <>
      {quoteAtts.length > 0 && (
        <div className="leadero-user-request-attachments">
          {quoteAtts.map((att, i) => (
            <MessageQuoteChip key={i} attachment={att} />
          ))}
        </div>
      )}
      <div className="leadero-user-request">
        {otherAtts.length > 0 && (
          <div className="leadero-user-request-attachments">
            {otherAtts.map((att, i) => (
              <MessageAttachmentChip key={i} attachment={att} />
            ))}
          </div>
        )}
        <div className="leadero-user-request-content">
          <MarkdownRenderer content={message.content} searchQuery={searchQuery} />
        </div>
      </div>
    </>
  );
}

/* ==================== MessageQuoteChip (reuses QuoteChip, read-only) ==================== */

function MessageQuoteChip({ attachment }: { attachment: { type: string; content: string; name?: string } }) {
  let quote: QuoteData | null = null;
  try { quote = JSON.parse(attachment.content); } catch { /* corrupted data — show fallback */ }
  if (!quote?.text) {
    return (
      <div className="msg-att-chip quote-att-chip">
        <span className="msg-att-chip-text">{attachment.name || 'Quote'}</span>
      </div>
    );
  }

  const handleNavigate = (q: QuoteData) => {
    if (!q.itemId) return;
    sendToBackend('navigateToPdf', { itemId: q.itemId, pageLabel: q.page });
  };

  return <QuoteChip quote={quote} onNavigate={handleNavigate} />;
}

/* ==================== MessageAttachmentChip (non-quote types) ==================== */

function MessageAttachmentChip({ attachment }: { attachment: { type: string; content: string; name?: string } }) {
  if (attachment.type === 'image') {
    return (
      <div className="msg-att-chip image-att-chip">
        <span className="msg-att-chip-icon"><ImageIcon size={ICON.xs} /></span>
        <span className="msg-att-chip-text">{attachment.name || 'Image'}</span>
      </div>
    );
  }

  if (attachment.type === 'zotero-item') {
    return (
      <div className="msg-att-chip item-att-chip">
        <span className="msg-att-chip-icon"><FileTextIcon size={ICON.xs} /></span>
        <span className="msg-att-chip-text">{attachment.name || 'Zotero Item'}</span>
      </div>
    );
  }

  // file, pdf, text-file
  return (
    <div className="msg-att-chip file-att-chip">
      <span className="msg-att-chip-icon"><FileTextIcon size={ICON.xs} /></span>
      <span className="msg-att-chip-text">{attachment.name || attachment.type}</span>
    </div>
  );
}

/* ==================== UserRequestActions (below bubble) ==================== */

interface UserRequestViewProps {
  message: ChatMessage;
  onAction: (messageId: string, action: string) => void;
}

function UserRequestActions({ message, onAction }: UserRequestViewProps) {
  return (
    <div className="leadero-user-request-actions" role="toolbar" aria-label="Message actions">
      <div className="leadero-action-btn" role="button" tabIndex={0} data-tooltip={getString('chat-action-copy-markdown')} aria-label={getString('chat-action-copy-markdown')} onClick={() => onAction(message.id, 'copy')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAction(message.id, 'copy'); } }}>
        <CopyIcon size={ICON.sm} />
      </div>
    </div>
  );
}

/* ==================== ModelResponseView ==================== */

interface ModelResponseViewProps {
  message: ChatMessage;
  sessionId: string;
  onAction: (messageId: string, action: string) => void;
  searchQuery?: string;
}

function ModelResponseView({ message, sessionId, onAction, searchQuery }: ModelResponseViewProps) {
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

function renderContent(message: ChatMessage, showSource: boolean, searchQuery?: string) {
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

function renderTokenFooter(message: ChatMessage, sessionId: string) {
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

function ModelResponseActions({ message, onAction }: ModelResponseActionsProps) {
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const setShowSourceId = useSetAtom(showSourceMessageIdAtom);
  const isSourceMode = showSourceId === message.id;

  return (
    <div className="leadero-model-response-actions" role="toolbar" aria-label="Response actions">
      <div className="leadero-action-btn" role="button" tabIndex={0} data-tooltip={getString('chat-action-copy-markdown')} aria-label={getString('chat-action-copy-markdown')} onClick={() => onAction(message.id, 'copy')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAction(message.id, 'copy'); } }}>
        <CopyIcon size={ICON.sm} />
      </div>
      <div
        className={`leadero-action-btn${isSourceMode ? ' active' : ''}`}
        role="button"
        tabIndex={0}
        data-tooltip={getString('chat-action-view-source')}
        aria-label={getString('chat-action-view-source')}
        aria-pressed={isSourceMode}
        onClick={() => setShowSourceId(isSourceMode ? null : message.id)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowSourceId(isSourceMode ? null : message.id); } }}
      >
        <CodeIcon size={ICON.sm} />
      </div>
      <div className="leadero-action-btn" role="button" tabIndex={0} data-tooltip={getString('chat-action-regenerate')} aria-label={getString('chat-action-regenerate')} onClick={() => onAction(message.id, 'regenerate')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAction(message.id, 'regenerate'); } }}>
        <RefreshIcon size={ICON.sm} />
      </div>
      <div className="leadero-action-btn" role="button" tabIndex={0} data-tooltip={getString('chat-action-save-as-note')} aria-label={getString('chat-action-save-as-note')} onClick={() => onAction(message.id, 'saveAsNote')} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAction(message.id, 'saveAsNote'); } }}>
        <NoteIcon size={ICON.sm} />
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
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        aria-label={getString('chat-thinking-label')}
        onClick={() => setThinkingExpanded((prev) => ({ ...prev, [messageId]: !isExpanded }))}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setThinkingExpanded((prev) => ({ ...prev, [messageId]: !isExpanded })); } }}
      >
        <ChevronDownIcon
          size={ICON.sm}
          className={`chevron-toggle${isExpanded ? ' expanded' : ''}`}
        />
        <span className="leadero-thinking-part-label">{getString('chat-thinking-label')}</span>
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

export type TimelineEntry =
  | { type: 'thinking'; content: string }
  | { type: 'tool'; id?: string; name?: string; arguments?: any; result?: any; success?: boolean; _preState?: any };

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

/* ==================== ThinkingChip ==================== */

function ThinkingChip({ content, index }: { content: string; index: number }) {
  const expandedMap = useAtomValue(thinkingExpandedAtom);
  const setThinkingExpanded = useSetAtom(thinkingExpandedAtom);
  const truncated = content.length > 80 ? content.slice(0, 80) + '...' : content;

  return (
    <div
      className="leadero-thinking-chip"
      role="button"
      tabIndex={0}
      aria-expanded={expandedMap[`thinking-${index}`] ?? false}
      onClick={() => setThinkingExpanded((prev) => ({
        ...prev,
        [`thinking-${index}`]: !(prev[`thinking-${index}`] ?? false),
      }))}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setThinkingExpanded((prev) => ({ ...prev, [`thinking-${index}`]: !(prev[`thinking-${index}`] ?? false) })); } }}
      title={content}
    >
      <span className="leadero-thinking-chip-icon"><BrainIcon size={ICON.sm} /></span>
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
    <div className={`inline-tool-call${failed ? ' failed' : ''}`} role="region" aria-label={label}>
      <div
        className="inline-tool-call-header"
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={() => setToolExpanded((prev) => ({ ...prev, [toolKey]: !isExpanded }))}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setToolExpanded((prev) => ({ ...prev, [toolKey]: !isExpanded })); } }}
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
      </div>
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
