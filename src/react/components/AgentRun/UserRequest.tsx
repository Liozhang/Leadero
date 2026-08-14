/**
 * UserRequest.tsx — Extracted from AgentRunView.tsx
 *
 * Contains user-side rendering:
 *   - UserRequestView — user message bubble
 *   - UserRequestActions — copy action below the bubble
 *   - MessageQuoteChip — quote attachment chip
 *   - MessageAttachmentChip — image / zotero-item / file attachment chip
 */

import type { ChatMessage } from "../../../types/chat";
import { CopyIcon, FileTextIcon, ImageIcon, EditIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { MarkdownRenderer } from "../Markdown/MarkdownRenderer";
import { getString } from "../../utils/locale";
import { QuoteChip } from "../Input/QuoteChip";
import type { QuoteData } from "../../types/quote";
import { sendToBackend } from "../../utils/bridge";
import Button from "@/components/ui/button";

/* ==================== UserRequestView ==================== */

export function UserRequestView({
  message,
  searchQuery,
}: {
  message: ChatMessage;
  searchQuery?: string;
}) {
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
  } catch {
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

  return <QuoteChip quote={quote} onNavigate={handleNavigate} />;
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
  return (
    <div
      className="leadero-user-request-actions flex items-center gap-[var(--space-0-5)] mt-[var(--space-1)] pr-[2px] opacity-0 transition-opacity focus-within:opacity-100"
      role="toolbar"
      aria-label="Message actions"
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
    </div>
  );
}
