/**
 * MessageList — Native-scroll message thread with AgentRun grouping.
 *
 * Replaces the buggy VirtualList with simple overflow-y:auto scrolling.
 * Uses useAutoScroll hook for intelligent auto-scroll behavior.
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useAtomValue, useSetAtom, useAtom } from "jotai";
import {
  messagesAtom,
  isExecutingAtom,
  addToastAtom,
  streamingContentAtom,
  visibleMessageCountAtom,
  pendingAssistantAtom,
} from "../../atoms/chat";
import { executionStateAtom } from "../../atoms/agent";
import {
  approvalStateAtom,
  setApprovalStateAtom,
  continuationStateAtom,
  reviewCardStateAtom,
  DEFAULT_APPROVAL_STATE,
} from "../../atoms/agent";
import { researchStateAtom, researchProgressAtom, interruptRequestAtom, type PendingInterrupt } from "../../atoms/research";
import {
  inChatSearchQueryAtom,
  inChatSearchCountAtom,
} from "../../atoms/search";
import { AgentRunView, TimestampGap } from "../AgentRun/AgentRunView";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { ResearchProgressView } from "../Agent/ResearchProgressView";
import { InterruptBanner } from "../Agent/InterruptBanner";
import { PendingAssistantView } from "../AgentRun/PendingAssistantView";
import { ApprovalCard } from "../Cards/ApprovalCard";
import { ContinuationCard } from "../Cards/ContinuationCard";
import { ReviewCard } from "../Cards/ReviewCard";
import { GrillCard } from "../Cards/GrillCard";
import { sendToBackend } from "../../utils/bridge";
import { ScrollToBottomButton } from "./ScrollToBottomButton";
import { MessageSearch } from "./MessageSearch";
import Button from "@/components/ui/button";
import { useAutoScroll } from "../../hooks/useAutoScroll";
import { groupMessagesIntoRuns } from "../../utils/messageGrouping";
import { ArrowDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import { countMatches } from "../../utils/highlight";
import type { ApprovalDecision } from "../../atoms/agent";
import type { ArticleResult } from "../../atoms/agent";

export interface MessageListProps {
  sessionId: string;
  onMessageAction: (messageId: string, action: string) => void;
  /** 渲染到 overlay-zone 底部浮层的额外内容（如 ResearchResumeCard）。
   *  与 ApprovalCard/ReviewCard/GrillCard 共享 .leadero-overlay-zone 的 absolute
   *  底部定位，不挤压消息列表。 */
  extraOverlay?: React.ReactNode;
  /** 独立窗口设为 true 时不渲染内置 overlay-zone（审批卡片改由 ChatPane 右侧
   *  操作面板渲染，见导出的 OverlayCards）。侧边栏保持 false（就地浮层）。 */
  hideOverlay?: boolean;
}

/* ==================== OverlayCards ==================== */

/**
 * 审批/续轮/文献导入/追问卡片。订阅 approvalState/continuation/review/grill 等 atom。
 * 导出供 ChatPane 在独立窗口右侧操作面板复用（isWindow 时不再就地浮层）。
 *
 * Overlay cards (approval, continuation, review) extracted from MessageList
 * to isolate their atom subscriptions. Changes to these atoms no longer
 * trigger re-renders of the entire message list.
 */
export function OverlayCards() {
  const approvalState = useAtomValue(approvalStateAtom);
  const continuationState = useAtomValue(continuationStateAtom);
  const setApprovalState = useSetAtom(setApprovalStateAtom);
  const reviewCard = useAtomValue(reviewCardStateAtom);
  const addToast = useSetAtom(addToastAtom);
  const interruptRequest = useAtomValue(interruptRequestAtom);

  return (
    <>
      {/* Approval card */}
      {approvalState.active && (
        <ApprovalCard
          skillId={approvalState.skillId}
          argsSummary={approvalState.argsSummary}
          onDecision={(decision: ApprovalDecision) => {
            try {
              sendToBackend("approval", {
                approvalId: approvalState.approvalId,
                sessionId: approvalState.sessionId,
                decision,
              });
              setApprovalState(DEFAULT_APPROVAL_STATE);
            } catch (e) {
              Zotero.debug("[Leadero] src\react\components\MessageList\MessageList: " + e);
              addToast({
                message: getString("chat-error-generic"),
                severity: "error",
              });
            }
          }}
        />
      )}

      {/* Continuation card */}
      {continuationState.active && (
        <ContinuationCard
          iterations={continuationState.iterations}
          onDecision={(shouldContinue: boolean) => {
            try {
              sendToBackend("continuation", {
                continuationId: continuationState.continuationId,
                shouldContinue,
              });
            } catch (e) {
              Zotero.debug("[Leadero] src\react\components\MessageList\MessageList: " + e);
              addToast({
                message: getString("chat-error-generic"),
                severity: "error",
              });
            }
          }}
        />
      )}

      {/* Review card */}
      {reviewCard?.visible && reviewCard.articles.length > 0 && (
        <ReviewCard
          articles={reviewCard.articles}
          onImport={async (selected: ArticleResult[]) => {
            try {
              sendToBackend("importArticles", { articles: selected });
            } catch (e) {
              Zotero.debug("[Leadero] src\react\components\MessageList\MessageList: " + e);
              addToast({
                message: getString("chat-error-generic"),
                severity: "error",
              });
            }
          }}
          onSaveAsNote={(selected: ArticleResult[]) => {
            const content = selected
              .map((a) => `- ${a.title} (${a.authors}, ${a.year})`)
              .join("\n");
            // 存为 Zotero 笔记（文献检索清单，不挂 parentId）
            sendToBackend("saveAsNote", { content });
          }}
          onCancel={() => {
            sendToBackend("cancelReview");
          }}
        />
      )}

      {/* Interrupt banner — whitebox HITL (Phase 2 L3) */}
      {interruptRequest && (
        <InterruptBanner
          request={interruptRequest}
          onDecide={(action, responseText) => {
            const decision: any = {
              interruptId: interruptRequest.interruptId,
              action,
            };
            if (action === "respond" && responseText) {
              decision.response = responseText;
            }
            sendToBackend("researchInterruptDecision", {
              interruptId: interruptRequest.interruptId,
              decision,
            });
          }}
        />
      )}

      {/* Grill card — per-question textareas */}
      <GrillCard />
    </>
  );
}

/* ==================== Main Component ==================== */

export function MessageList({
  sessionId,
  onMessageAction,
  extraOverlay,
  hideOverlay,
}: MessageListProps) {
  const messages = useAtomValue(messagesAtom);
  const isExecuting = useAtomValue(isExecutingAtom);
  const executionState = useAtomValue(executionStateAtom);
  const streamingContent = useAtomValue(streamingContentAtom);
  const researchState = useAtomValue(researchStateAtom);
  const researchProgress = useAtomValue(researchProgressAtom);
  const searchQuery = useAtomValue(inChatSearchQueryAtom);
  const setMatchCount = useSetAtom(inChatSearchCountAtom);
  const [visibleCount, setVisibleCount] = useAtom(visibleMessageCountAtom);
  const pending = useAtomValue(pendingAssistantAtom);

  // Reset pagination when switching sessions
  useEffect(() => {
    setVisibleCount(50);
  }, [sessionId, setVisibleCount]);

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
  const lastMessageRole =
    messages.length > 0 ? messages[messages.length - 1].role : null;
  const scrollMode: "bottom" | "response" =
    !isExecuting && lastMessageRole === "assistant" ? "response" : "bottom";
  // Use length*2 + isExecuting to avoid dependency collision:
  // execution_end sets isExecuting=false (-1) while reloadMessages adds a message (+1),
  // so length+isExecuting stays the same. Multiplying by 2 gives a unique value.
  const [containerRef, scrollToBottom, userScrolledUp] = useAutoScroll(
    messages.length * 2 + (isExecuting ? 1 : 0),
    scrollMode,
    isExecuting,
  );

  // Compute total match count across all messages for in-conversation search.
  // Pure computation — side effect (setState) is forwarded to a separate
  // useEffect to avoid calling setState during render.
  const matchCount = useMemo(() => {
    if (!searchQuery) return 0;
    let total = 0;
    for (const msg of messages) {
      total += countMatches(msg.content, searchQuery);
    }
    return total;
  }, [messages, searchQuery]);

  useEffect(() => {
    setMatchCount(matchCount);
  }, [matchCount, setMatchCount]);

  const visibleRuns =
    runs.length > visibleCount ? runs.slice(-visibleCount) : runs;

  return (
    <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
      <MessageSearch />
      <div
        ref={containerRef}
        className="flex-1 m-0 overflow-y-auto overflow-x-hidden pt-[var(--space-2)] px-[var(--space-3)] pb-[var(--space-4)] leadero-scroll"
      >
        {runs.length > visibleCount && (
          <Button
            variant="ghost"
            className="w-full flex items-center justify-center gap-[var(--space-1)] py-[var(--space-1)] text-xs text-muted-foreground border-t border-[var(--fill-quarternary)] my-[var(--space-1)] hover:text-[color:var(--accent-blue)] hover:bg-[var(--fill-quinary)]"
            onClick={() => {
              const container = containerRef.current;
              const topRun = container?.querySelector("[data-run-id]");
              const topRunId = topRun?.getAttribute("data-run-id");
              setVisibleCount((c) => c + 50);
              requestAnimationFrame(() => {
                if (topRunId) {
                  const el = container?.querySelector(
                    `[data-run-id="${topRunId}"]`,
                  );
                  el?.scrollIntoView({ block: "start" });
                }
              });
            }}
          >
            {getString("chat-load-more", { count: runs.length - visibleCount })}
          </Button>
        )}
        {/* UX-L6: jump straight to the full history instead of paging 50 at a time */}
        {runs.length > visibleCount + 50 && (
          <Button
            variant="ghost"
            className="w-full flex items-center justify-center gap-[var(--space-1)] py-[var(--space-0-5)] text-xs text-muted-foreground hover:text-[color:var(--accent-blue)]"
            onClick={() => setVisibleCount(runs.length)}
          >
            {getString("ux3-chat-load-all", { count: runs.length })}
          </Button>
        )}
        {visibleRuns.map((run, index) => {
          // Standalone system/error message
          if (!run.userMessage && run.assistantMessages.length === 0)
            return null;
          // Orphaned assistant message
          if (!run.userMessage && run.assistantMessages.length > 0) {
            return (
              <div
                key={run.id}
                className="leadero-system-message py-[var(--space-1-5)] px-[var(--space-4)] text-xs italic text-[color:var(--fill-tertiary)] text-center"
              >
                <MarkdownRenderer
                  content={run.assistantMessages[0].content}
                  searchQuery={searchQuery}
                />
              </div>
            );
          }
          // System standalone messages (compact summaries etc.) — errors are
          // NOT intercepted here: they fall through to AgentRunView, which
          // renders them via RunErrorDisplay (friendly message + retry).
          if (run.userMessage && run.userMessage.role === "system") {
            const isCompactSummary = run.userMessage.content.startsWith(
              "[Conversation Summary]",
            );
            return (
              <div
                key={run.id}
                className={`leadero-system-message py-[var(--space-1-5)] px-[var(--space-4)] text-xs italic text-[color:var(--fill-tertiary)] text-center${isCompactSummary ? " leadero-compact-boundary" : ""}`}
              >
                <MarkdownRenderer
                  content={run.userMessage.content}
                  searchQuery={searchQuery}
                />
              </div>
            );
          }
          if (!run.userMessage) return null;

          return (
            <div key={run.id} data-run-id={run.id}>
              {run.showTimestamp && (
                <TimestampGap timestamp={run.userMessage.timestamp || 0} />
              )}
              <AgentRunView
                userMessage={run.userMessage}
                assistantMessages={run.assistantMessages}
                sessionId={sessionId}
                isRunning={index === visibleRuns.length - 1 && isExecuting}
                isLastRun={index === visibleRuns.length - 1}
                compact={run.compact}
                onAction={stableOnAction}
                searchQuery={searchQuery}
              />
            </div>
          );
        })}

        {/* Research progress (5-phase pipeline) */}
        {isExecuting &&
          researchState?.phase === "executing" &&
          researchProgress.version > 0 && <ResearchProgressView />}

        {/* Pending assistant placeholder — bridges execution_end → reloadMessages gap */}
        {!isExecuting && pending && <PendingAssistantView />}
      </div>

      {/* overlay-zone：侧边栏就地浮层；独立窗口（hideOverlay）改由右侧操作面板渲染 */}
      {!hideOverlay && (
        <div className="leadero-overlay-zone absolute left-0 right-0 bottom-0 pointer-events-none z-[var(--z-toolbar)]">
          <OverlayCards />
          {extraOverlay}
        </div>
      )}

      {/* New content indicator — shown when user scrolled up during execution
          or during the execution_end → reloadMessages gap (UX-L8: `pending`
          bridges that DB-persistence interval so the bar doesn't flicker off) */}
      {(isExecuting || pending) && userScrolledUp && (
        <Button
          variant="ghost"
          className="absolute bottom-[calc(var(--space-3)+2.5rem)] left-1/2 -translate-x-1/2 z-[var(--z-layout)] flex items-center gap-[var(--space-1-5)] py-[var(--space-1)] px-[var(--space-3)] rounded-[var(--radius-xl)] bg-background border border-[var(--fill-quarternary)] shadow-md cursor-pointer text-xs text-muted-foreground whitespace-nowrap max-w-[80%] overflow-hidden hover:bg-[var(--fill-quinary)] hover:text-foreground"
          onClick={scrollToBottom}
        >
          <span className="inline-block w-[var(--icon-sm)] h-[var(--icon-sm)] rounded-full border-[1.5px] border-[var(--fill-quinary)] border-t-[color:var(--accent-blue)] shrink-0 animate-[le-spin_0.8s_linear_infinite]" />
          <span className="truncate">
            {streamingContent.length > 0
              ? streamingContent.slice(-60) +
                (streamingContent.length > 60 ? "..." : "")
              : executionState === "approving"
                ? getString("chat-status-approving")
                : getString("chat-status-generating")}
          </span>
          <ArrowDownIcon size={ICON.xs} />
        </Button>
      )}

      <ScrollToBottomButton
        visible={userScrolledUp && messages.length > 0 && !isExecuting}
        onClick={scrollToBottom}
      />
    </div>
  );
}
