/**
 * ModelResponse.tsx — Extracted from AgentRunView.tsx
 *
 * Contains assistant-side rendering:
 *   - ModelResponseView — unified model response via LiveProgress + normalizeSteps
 *   - ModelResponseActions — copy / source / regenerate / save-as-note buttons
 *   - renderContent — markdown vs source-mode renderer
 *   - renderTokenFooter — token usage footer
 */

import { useMemo } from "react";
import { useAtomValue, useSetAtom } from "jotai";
import type {
  ChatMessage,
  ChatMessageMetadata,
  ProgressStep,
} from "../../../types/chat";
import {
  CopyIcon,
  CodeIcon,
  RefreshIcon,
  NoteIcon,
  TrashIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import {
  showSourceMessageIdAtom,
  messagesAtom,
  addToastAtom,
} from "../../atoms/chat";
import { sendToBackend } from "../../utils/bridge";
import { LiveProgress } from "../Agent/LiveProgress";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { VerificationPanel } from "./VerificationPanel";
import { getString } from "../../utils/locale";
import { TokenUsageDisplay } from "./TokenUsageDisplay";
import Button from "@/components/ui/button";

/* ==================== normalizeSteps (lazy migration) ==================== */

/**
 * Convert persisted metadata into a unified ProgressStep[] for LiveProgress.
 * Handles three historical shapes: progressSteps (new) / timeline (Phase 4) /
 * thinkingSteps + toolCalls (legacy).
 */
function normalizeSteps(
  metadata: ChatMessageMetadata | undefined,
): ProgressStep[] {
  if (!metadata) return [];

  // New field — direct return, with safety-net sort in case the stored
  // order diverges from chronological completion order.
  if (metadata.progressSteps?.length) {
    return sortStepsByTime(metadata.progressSteps);
  }

  // Phase 4 timeline (DB may store legacy `arguments` or new `args`)
  if (metadata.timeline?.length) {
    const steps = metadata.timeline.map((t: any) => ({
      type: t.type,
      content: t.content || "",
      name: t.name,
      args: t.args ?? t.arguments,
      result: t.result,
      success: t.success,
      status: (t.success ? "done" : "error") as "done" | "error",
      subTimeline: t._subTimeline,
      completedAt: t.completedAt,
    }));
    // Safety-net sort for legacy timeline entries that may have completedAt
    return sortStepsByTime(steps);
  }

  // Legacy: thinkingSteps + toolCalls (parallel arrays, no interleaving)
  const steps: ProgressStep[] = [];
  if (metadata.thinkingSteps?.length) {
    for (const t of metadata.thinkingSteps) {
      steps.push({ type: "thinking", content: t });
    }
  }
  if (metadata.toolCalls?.length) {
    for (const c of metadata.toolCalls) {
      steps.push({
        type: "tool",
        content: c.name,
        name: c.name,
        args:
          typeof c.arguments === "string"
            ? c.arguments
            : JSON.stringify(c.arguments),
        result: c.result,
        success: c.success,
        status: c.success ? "done" : "error",
      });
    }
  }
  return steps;
}

/** Sort steps by completedAt if available; preserve original order otherwise. */
function sortStepsByTime(steps: ProgressStep[]): ProgressStep[] {
  const hasAnyTimestamp = steps.some((s) => s.completedAt != null);
  if (!hasAnyTimestamp) return steps;
  return [...steps].sort((a, b) => {
    const ta = a.completedAt ?? Number.MAX_SAFE_INTEGER;
    const tb = b.completedAt ?? Number.MAX_SAFE_INTEGER;
    if (ta !== tb) return ta - tb;
    return 0;
  });
}

/* ==================== ModelResponseView ==================== */

interface ModelResponseViewProps {
  message: ChatMessage;
  sessionId: string;
  onAction: (messageId: string, action: string) => void;
  searchQuery?: string;
}

export function ModelResponseView({
  message,
  sessionId,
  searchQuery,
}: ModelResponseViewProps) {
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const showSource = showSourceId === message.id;

  // C5: 三路历史 schema 判定（progressSteps/timeline/legacy）在每帧渲染重跑
  // 是迁移债；metadata 引用稳定时用 useMemo 缓存归一化结果。
  const steps = useMemo(
    () => normalizeSteps(message.metadata),
    [message.metadata],
  );
  const hasContent = message.content.trim().length > 0;
  const hasSteps = steps.length > 0;

  // Edge case: nothing to render
  if (!hasSteps && !hasContent) return null;

  // Main path: agent run with thinking/tools — render as narrative stream
  // (steps + final content as one flow, matching RunStatusIndicator visuals).
  // Source mode falls back to renderContent for raw markdown inspection.
  if (hasSteps && !showSource) {
    return (
      <div className="leadero-model-response max-w-full border-none rounded-none bg-transparent px-0 py-[var(--space-2)] overflow-hidden min-w-0">
        <LiveProgress
          steps={steps}
          streamingText={hasContent ? message.content : ""}
          isStreaming={false}
        />
        <VerificationPanel
          report={message.metadata?.verificationReport}
          mismatches={message.metadata?.metadataMismatches}
        />
        {renderTokenFooter(message, sessionId)}
      </div>
    );
  }

  // Plain conversation (no tools) OR source mode — single content bubble
  return (
    <div className="leadero-model-response max-w-full border-none rounded-none bg-transparent px-0 py-[var(--space-2)] overflow-hidden min-w-0">
      {renderContent(message, showSource, searchQuery)}
      <VerificationPanel
        report={message.metadata?.verificationReport}
        mismatches={message.metadata?.metadataMismatches}
      />
      {renderTokenFooter(message, sessionId)}
    </div>
  );
}

/* ==================== renderContent ==================== */

export function renderContent(
  message: ChatMessage,
  showSource: boolean,
  searchQuery?: string,
) {
  if (showSource) {
    return (
      <div className="text-foreground select-text font-[var(--font-mono)] text-[length:var(--text-2xs)] whitespace-pre-wrap break-all">
        {message.content}
      </div>
    );
  }
  return (
    <div className="text-[length:var(--text-base)] leading-[var(--leading-comfortable)] text-foreground select-text break-words">
      <MarkdownRenderer content={message.content} searchQuery={searchQuery} />
    </div>
  );
}

/* ==================== renderTokenFooter ==================== */

export function renderTokenFooter(message: ChatMessage, sessionId: string) {
  if (!message.metadata?.tokens) return null;
  return (
    <div className="text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] mt-[var(--space-1)] py-[var(--space-0-5)]">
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

export function ModelResponseActions({
  message,
  onAction,
}: ModelResponseActionsProps) {
  const showSourceId = useAtomValue(showSourceMessageIdAtom);
  const setShowSourceId = useSetAtom(showSourceMessageIdAtom);
  const setMessages = useSetAtom(messagesAtom);
  const addToast = useSetAtom(addToastAtom);
  const isSourceMode = showSourceId === message.id;

  /** UX-M4: optimistic delete — same recovery path as UserRequestActions. */
  function handleDelete() {
    setMessages((prev) => prev.filter((m) => m.id !== message.id));
    sendToBackend("deleteMessage", {
      messageId: message.id,
      sessionId: message.sessionId,
    });
    addToast({
      message: getString("ux3-chat-message-deleted"),
      severity: "success",
    });
  }

  return (
    <div
      className="leadero-model-response-actions flex items-center gap-[var(--space-0-5)] mt-[var(--space-1)] pl-[2px] opacity-0 transition-opacity focus-within:opacity-100"
      role="toolbar"
      aria-label={getString("ux3-chat-response-actions")}
    >
      <Button
        variant="ghost"
        className="action-btn"
        tooltip={getString("chat-action-copy-markdown")}
        ariaLabel={getString("chat-action-copy-markdown")}
        icon={<CopyIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, "copy")}
      />
      <Button
        variant="ghost"
        className={`action-btn${isSourceMode ? " active" : ""}`}
        tooltip={getString("chat-action-view-source")}
        ariaLabel={getString("chat-action-view-source")}
        icon={<CodeIcon size={ICON.sm} />}
        onClick={() => setShowSourceId(isSourceMode ? null : message.id)}
      />
      <Button
        variant="ghost"
        className="action-btn"
        tooltip={getString("action-regenerate")}
        ariaLabel={getString("action-regenerate")}
        icon={<RefreshIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, "regenerate")}
      />
      <Button
        variant="ghost"
        className="action-btn"
        tooltip={getString("chat-action-save-as-note")}
        ariaLabel={getString("chat-action-save-as-note")}
        icon={<NoteIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, "saveAsNote")}
      />
      <Button
        variant="ghost"
        className="action-btn"
        tooltip={getString("ux3-chat-action-delete")}
        ariaLabel={getString("ux3-chat-action-delete")}
        icon={<TrashIcon size={ICON.sm} />}
        onClick={handleDelete}
      />
    </div>
  );
}
