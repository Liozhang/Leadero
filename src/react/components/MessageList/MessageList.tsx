/**
 * MessageList — Native-scroll message thread with AgentRun grouping.
 *
 * Replaces the buggy VirtualList with simple overflow-y:auto scrolling.
 * Uses useAutoScroll hook for intelligent auto-scroll behavior.
 */

import React, { useMemo, useCallback, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { messagesAtom, isExecutingAtom, progressStepsAtom } from '../../atoms/chat';
import { approvalStateAtom, setApprovalStateAtom, continuationStateAtom, reviewCardStateAtom, DEFAULT_APPROVAL_STATE, DEFAULT_CONTINUATION_STATE } from '../../atoms/agent';
import { researchStateAtom, researchProgressAtom } from '../../atoms/research';
import { AgentRunView, TimestampGap } from '../AgentRun/AgentRunView';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import { LiveProgress } from '../Agent/LiveProgress';
import { ResearchProgressView } from '../Agent/ResearchProgressView';
import { ApprovalCard } from '../Cards/ApprovalCard';
import { ContinuationCard } from '../Cards/ContinuationCard';
import { ReviewCard } from '../Cards/ReviewCard';
import { sendToBackend } from '../../utils/bridge';
import { ScrollToBottomButton } from './ScrollToBottomButton';
import { useAutoScroll } from '../../hooks/useAutoScroll';
import { groupMessagesIntoRuns } from '../../utils/messageGrouping';
import type { ApprovalDecision } from '../../atoms/agent';
import type { ArticleResult } from '../../atoms/agent';
import type { AgentRun } from '../../utils/messageGrouping';

export interface MessageListProps {
  sessionId: string;
  onSendMessage: (content: string) => void;
  onMessageAction: (messageId: string, action: string) => void;
}

/* ==================== OverlayCards ==================== */

/**
 * Overlay cards (approval, continuation, review) extracted from MessageList
 * to isolate their atom subscriptions. Changes to these atoms no longer
 * trigger re-renders of the entire message list.
 */
function OverlayCards({
  onSendMessage,
}: {
  onSendMessage: (content: string) => void;
}) {
  const approvalState = useAtomValue(approvalStateAtom);
  const continuationState = useAtomValue(continuationStateAtom);
  const setApprovalState = useSetAtom(setApprovalStateAtom);
  const reviewCard = useAtomValue(reviewCardStateAtom);

  return (
    <>
      {/* Approval card */}
      {approvalState.active && (
        <ApprovalCard
          skillId={approvalState.skillId}
          argsSummary={approvalState.argsSummary}
          onDecision={(decision: ApprovalDecision) => {
            sendToBackend('approval', {
              approvalId: approvalState.approvalId,
              decision,
            });
            setApprovalState(DEFAULT_APPROVAL_STATE);
          }}
        />
      )}

      {/* Continuation card */}
      {continuationState.active && (
        <ContinuationCard
          iterations={continuationState.iterations}
          onDecision={(shouldContinue: boolean) => {
            sendToBackend('continuation', {
              continuationId: continuationState.continuationId,
              shouldContinue,
            });
          }}
        />
      )}

      {/* Review card */}
      {reviewCard?.visible && reviewCard.articles.length > 0 && (
        <ReviewCard
          articles={reviewCard.articles}
          onImport={async (selected: ArticleResult[]) => {
            sendToBackend('importArticles', { articles: selected });
          }}
          onSaveAsNote={(selected: ArticleResult[]) => {
            const content = selected
              .map((a) => `- ${a.title} (${a.authors}, ${a.year})`)
              .join('\n');
            onSendMessage(content);
          }}
          onCancel={() => {
            sendToBackend('cancelReview');
          }}
        />
      )}
    </>
  );
}

/* ==================== Main Component ==================== */

export function MessageList({
  sessionId,
  onSendMessage,
  onMessageAction,
}: MessageListProps) {
  const messages = useAtomValue(messagesAtom);
  const isExecuting = useAtomValue(isExecutingAtom);
  const progressSteps = useAtomValue(progressStepsAtom);
  const researchState = useAtomValue(researchStateAtom);
  const researchProgress = useAtomValue(researchProgressAtom);

  // Stabilize onMessageAction via ref so AgentRunView's React.memo stays valid.
  // Parent re-renders create new function refs; we capture the latest in a ref
  // and pass a stable callback identity to children.
  const onMessageActionRef = useRef(onMessageAction);
  onMessageActionRef.current = onMessageAction;
  const stableOnAction = useCallback((messageId: string, action: string) => {
    onMessageActionRef.current(messageId, action);
  }, []);

  const runs = useMemo(() => groupMessagesIntoRuns(messages), [messages]);
  // Determine scroll mode based on last message role and execution state.
  // 'bottom': user message or during execution — immediate scroll to bottom.
  // 'response': execution just ended with assistant response — positioned scroll for reading.
  const lastMessageRole = messages.length > 0 ? messages[messages.length - 1].role : null;
  const scrollMode: 'bottom' | 'response' = !isExecuting && lastMessageRole === 'assistant' ? 'response' : 'bottom';
  // Use length*2 + isExecuting to avoid dependency collision:
  // execution_end sets isExecuting=false (-1) while reloadMessages adds a message (+1),
  // so length+isExecuting stays the same. Multiplying by 2 gives a unique value.
  const [containerRef, scrollToBottom, userScrolledUp] = useAutoScroll(
    messages.length * 2 + isExecuting,
    scrollMode,
    isExecuting,
  );

  return (
    <div className="leadero-thread-container">
      <div ref={containerRef} className="leadero-thread-view">
          {runs.map((run, index) => {
            // Standalone system/error message
            if (!run.userMessage && run.assistantMessages.length === 0) return null;
            // Orphaned assistant message
            if (!run.userMessage && run.assistantMessages.length > 0) {
              return (
                <div key={run.id} className="leadero-system-message">
                  <MarkdownRenderer content={run.assistantMessages[0].content} />
                </div>
              );
            }
            // System/error standalone
            if (run.userMessage && (run.userMessage.role === 'system' || run.userMessage.role === 'error')) {
              return (
                <div key={run.id} className={`leadero-system-message${run.userMessage.role === 'error' ? ' leadero-system-error' : ''}`}>
                  <MarkdownRenderer content={run.userMessage.content} />
                </div>
              );
            }
            if (!run.userMessage) return null;

            return (
              <React.Fragment key={run.id}>
                {run.showTimestamp && (
                  <TimestampGap timestamp={run.userMessage.timestamp || 0} />
                )}
                <AgentRunView
                  userMessage={run.userMessage}
                  assistantMessages={run.assistantMessages}
                  sessionId={sessionId}
                  isRunning={index === runs.length - 1 && isExecuting}
                  compact={run.compact}
                  onAction={stableOnAction}
                />
              </React.Fragment>
            );
          })}

          {/* Research progress (5-phase pipeline) */}
          {isExecuting && researchState?.phase === 'executing' && researchProgress.version > 0 && (
            <ResearchProgressView />
          )}

          {/* Live progress at the bottom of the thread */}
          {isExecuting && progressSteps.length > 0 && (
            <LiveProgress steps={progressSteps} />
          )}
        </div>

      <OverlayCards onSendMessage={onSendMessage} />

      <ScrollToBottomButton
        visible={userScrolledUp && messages.length > 0}
        onClick={scrollToBottom}
      />
    </div>
  );
}
