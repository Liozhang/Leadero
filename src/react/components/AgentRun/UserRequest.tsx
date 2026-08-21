/**
 * UserRequest.tsx — Extracted from AgentRunView.tsx
 *
 * Contains user-side rendering:
 *   - UserRequestView — user message bubble
 *   - UserRequestActions — copy action below the bubble
 *   - MessageQuoteChip — quote attachment chip
 *   - MessageAttachmentChip — image / zotero-item / file attachment chip
 */

import { useState } from "react";
import { atom, useAtomValue, useSetAtom } from "jotai";
import type { ChatMessage } from "../../../types/chat";
import {
  CopyIcon,
  FileTextIcon,
  ImageIcon,
  EditIcon,
  TrashIcon,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { getString } from "../../utils/locale";
import { Textarea } from "@/components/ui/textarea";
import { QuoteChip } from "../Input/QuoteChip";
import type { QuoteData } from "../../types/quote";
import {
  sendToBackend,
  bridgeRequest,
  runningInIframe,
} from "../../utils/bridge";
import { messagesAtom, addToastAtom } from "../../atoms/chat";
import Button from "@/components/ui/button";

/* ==================== Inline edit state (UX-H12) ==================== */

/** Message ID whose bubble is currently in inline-edit mode (null = none).
 *  Replaces the old window.prompt flow — iframe hosts may block prompt()
 *  and a native prompt can't offer save-and-regenerate. */
export const editingMessageIdAtom = atom<string | null>(null);

/** Persist an edited message. Sidebar (legacy) mode calls the synchronous
 *  window.leaderoAPI directly; iframe mode sends an explicit RPC payload —
 *  the auto-generated api proxy wraps updateMessage(id) single-arg style and
 *  would drop the newContent parameter. */
async function updateMessageContent(
  messageId: string,
  newContent: string,
): Promise<void> {
  if (runningInIframe()) {
    await bridgeRequest("chat.updateMessage", { id: messageId, newContent });
    return;
  }
  const api = (window as any).leaderoAPI;
  if (typeof api?.chat?.updateMessage !== "function") {
    throw new Error("updateMessage unavailable");
  }
  await api.chat.updateMessage(messageId, newContent);
}

/* ==================== UserRequestEditor (UX-H12) ==================== */

/** Inline textarea editor replacing the user bubble while editing.
 *  Save keeps context as-is; "Save & Regenerate" also re-runs the agent from
 *  this message (backend regenerateMessage walks back to the user turn). */
function UserRequestEditor({ message }: { message: ChatMessage }) {
  const [draft, setDraft] = useState(message.content);
  const [saving, setSaving] = useState(false);
  const setEditingMessageId = useSetAtom(editingMessageIdAtom);
  const setMessages = useSetAtom(messagesAtom);
  const addToast = useSetAtom(addToastAtom);

  const trimmed = draft.trim();
  const rows = Math.min(12, Math.max(3, draft.split("\n").length + 1));

  function cancel() {
    setEditingMessageId(null);
  }

  function regenerateFromHere() {
    sendToBackend("regenerateMessage", {
      messageId: message.id,
      sessionId: message.sessionId,
    });
  }

  async function save(andRegenerate: boolean) {
    if (!trimmed || saving) return;
    if (trimmed === message.content) {
      setEditingMessageId(null);
      if (andRegenerate) regenerateFromHere();
      return;
    }
    setSaving(true);
    try {
      await updateMessageContent(message.id, trimmed);
      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? { ...m, content: trimmed } : m)),
      );
      setEditingMessageId(null);
      if (andRegenerate) regenerateFromHere();
    } catch (e) {
      Zotero.debug("[Leadero] src\react\components\AgentRun\UserRequest: " + e);
      addToast({
        message: getString("chat-error-edit-message"),
        severity: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="leadero-user-request-edit relative w-full min-w-0 flex flex-col gap-[var(--space-1)] p-[var(--space-2)] rounded-[var(--radius-lg)] border border-[var(--accent-blue-ring)] bg-[var(--user-bubble-bg)] text-[color:var(--user-bubble-text)]">
      <Textarea
        className="w-full resize-y min-h-[80px] max-h-[40vh] px-[var(--space-1)] py-[var(--space-0-5)] text-[length:var(--text-base)] leading-[var(--leading-normal)] bg-transparent text-[color:var(--user-bubble-text)] border-none outline-none"
        value={draft}
        rows={rows}
        autoFocus
        aria-label={getString("chat-edit-prompt")}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            cancel();
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save(false);
          }
        }}
      />
      <div className="flex items-center justify-end gap-[var(--space-1)]">
        <Button variant="ghost" size="sm" onClick={cancel} disabled={saving}>
          {getString("btn-cancel")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void save(false)}
          disabled={saving || !trimmed}
        >
          {getString("ux3-chat-edit-save")}
        </Button>
        <Button
          variant="default"
          size="sm"
          onClick={() => void save(true)}
          disabled={saving || !trimmed}
        >
          {getString("ux3-chat-edit-save-regenerate")}
        </Button>
      </div>
    </div>
  );
}

/* ==================== UserRequestView ==================== */

export function UserRequestView({
  message,
  searchQuery,
}: {
  message: ChatMessage;
  searchQuery?: string;
}) {
  const editingMessageId = useAtomValue(editingMessageIdAtom);
  const isEditing = editingMessageId === message.id;
  const attachments = message.metadata?.attachments || [];
  const quoteAtts = attachments.filter((a) => a.type === "quote");
  const otherAtts = attachments.filter((a) => a.type !== "quote");

  return (
    <>
      {quoteAtts.length > 0 && (
        <div className="leadero-user-request-attachments self-end max-w-[var(--bubble-max-width)] mb-[var(--space-1)] flex flex-wrap gap-[var(--space-1)] pt-[var(--space-2)] pr-[var(--space-3)] pb-[var(--space-1-5)]">
          {quoteAtts.map((att, i) => (
            <MessageQuoteChip key={i} attachment={att} />
          ))}
        </div>
      )}
      {isEditing ? (
        <UserRequestEditor message={message} />
      ) : (
        <div className="leadero-user-request relative p-[var(--space-3)] rounded-[var(--radius-lg)_var(--radius-lg)_var(--radius-sm)_var(--radius-lg)] bg-[var(--user-bubble-bg)] hover:bg-[var(--user-bubble-hover)] text-[color:var(--user-bubble-text)] select-text cursor-default transition-colors">
          {otherAtts.length > 0 && (
            <div className="leadero-user-request-attachments flex flex-wrap gap-[var(--space-1)] pt-[var(--space-2)] pr-[var(--space-3)] pb-[var(--space-1-5)]">
              {otherAtts.map((att, i) => (
                <MessageAttachmentChip key={i} attachment={att} />
              ))}
            </div>
          )}
          <div className="leadero-user-request-content text-[length:var(--text-base)] leading-[var(--leading-normal)] select-text break-words min-w-0 text-[color:var(--user-bubble-text)]">
            <MarkdownRenderer
              content={message.content}
              searchQuery={searchQuery}
            />
          </div>
        </div>
      )}
    </>
  );
}

/* ==================== MessageQuoteChip (reuses QuoteChip, read-only) ==================== */

export function MessageQuoteChip({
  attachment,
}: {
  attachment: { type: string; content: string; name?: string };
}) {
  let quote: QuoteData | null = null;
  try {
    quote = JSON.parse(attachment.content);
  } catch (e) {
    Zotero.debug("[Leadero] src\react\components\AgentRun\UserRequest: " + e);
    /* corrupted data — show fallback */
  }
  if (!quote?.text) {
    return (
      <div className="msg-att-chip quote-att-chip inline-flex items-center gap-[var(--space-1)] px-[var(--space-2)] py-[var(--space-0-5)] rounded-[var(--radius-sm)] text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)] max-w-[min(220px,100%)]">
        <span className="msg-att-chip-text overflow-hidden text-ellipsis whitespace-nowrap flex-1 min-w-0">
          {attachment.name || getString("attachment-quote")}
        </span>
      </div>
    );
  }

  const handleNavigate = (q: QuoteData) => {
    if (!q.itemId) return;
    sendToBackend("navigateToPdf", { itemId: q.itemId, pageLabel: q.page });
  };

  /* 原 agent.css 后代覆盖（消息内 chip 限宽 220px）转 props 传递 */
  return (
    <QuoteChip
      quote={quote}
      onNavigate={handleNavigate}
      className="max-w-[min(220px,100%)]"
    />
  );
}

/* ==================== MessageAttachmentChip (non-quote types) ==================== */

export function MessageAttachmentChip({
  attachment,
}: {
  attachment: { type: string; content: string; name?: string };
}) {
  if (attachment.type === "image") {
    return (
      <div className="msg-att-chip image-att-chip inline-flex items-center gap-[var(--space-1)] px-[var(--space-2)] py-[var(--space-0-5)] rounded-[var(--radius-sm)] text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)] max-w-[min(220px,100%)] bg-[var(--fill-senary)] border border-[var(--fill-quinary)]">
        <span className="msg-att-chip-icon flex-shrink-0 text-[color:var(--fill-tertiary)]">
          <ImageIcon size={ICON.xs} />
        </span>
        <span className="msg-att-chip-text overflow-hidden text-ellipsis whitespace-nowrap flex-1 min-w-0">
          {attachment.name || getString("attachment-image")}
        </span>
      </div>
    );
  }

  if (attachment.type === "zotero-item") {
    return (
      <div className="msg-att-chip item-att-chip inline-flex items-center gap-[var(--space-1)] px-[var(--space-2)] py-[var(--space-0-5)] rounded-[var(--radius-sm)] text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)] max-w-[min(220px,100%)] bg-[var(--fill-senary)] border border-[var(--fill-quinary)]">
        <span className="msg-att-chip-icon flex-shrink-0 text-[color:var(--fill-tertiary)]">
          <FileTextIcon size={ICON.xs} />
        </span>
        <span className="msg-att-chip-text overflow-hidden text-ellipsis whitespace-nowrap flex-1 min-w-0">
          {attachment.name || getString("attachment-zotero-item")}
        </span>
      </div>
    );
  }

  // file, pdf, text-file
  return (
    <div className="msg-att-chip file-att-chip inline-flex items-center gap-[var(--space-1)] px-[var(--space-2)] py-[var(--space-0-5)] rounded-[var(--radius-sm)] text-[length:var(--text-2xs)] text-[color:var(--fill-secondary)] max-w-[min(220px,100%)] bg-[var(--fill-senary)] border border-[var(--fill-quinary)]">
      <span className="msg-att-chip-icon flex-shrink-0 text-[color:var(--fill-tertiary)]">
        <FileTextIcon size={ICON.xs} />
      </span>
      <span className="msg-att-chip-text overflow-hidden text-ellipsis whitespace-nowrap flex-1 min-w-0">
        {attachment.name || getString("attachment-unknown")}
      </span>
    </div>
  );
}

/* ==================== UserRequestActions (below bubble) ==================== */

interface UserRequestActionsProps {
  message: ChatMessage;
  onAction: (messageId: string, action: string) => void;
}

export function UserRequestActions({
  message,
  onAction,
}: UserRequestActionsProps) {
  const setMessages = useSetAtom(messagesAtom);
  const addToast = useSetAtom(addToastAtom);

  /** UX-M4: optimistic delete — removed from view immediately; the backend
   *  handler broadcasts message_delete_failed on DB error, which triggers a
   *  message reload + error toast in useSessionManager. */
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
      className="leadero-user-request-actions flex items-center gap-[var(--space-0-5)] mt-[var(--space-1)] pr-[2px] opacity-0 transition-opacity focus-within:opacity-100"
      role="toolbar"
      aria-label={getString("ux3-chat-message-actions")}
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
        className="action-btn"
        tooltip={getString("chat-action-edit")}
        ariaLabel={getString("chat-action-edit")}
        icon={<EditIcon size={ICON.sm} />}
        onClick={() => onAction(message.id, "edit")}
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
