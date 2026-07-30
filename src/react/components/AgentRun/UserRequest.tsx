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
import Button from "../ui/Button";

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
      <div className="msg-att-chip quote-att-chip">
        <span className="msg-att-chip-text">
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
      <div className="msg-att-chip image-att-chip">
        <span className="msg-att-chip-icon">
          <ImageIcon size={ICON.xs} />
        </span>
        <span className="msg-att-chip-text">
          {attachment.name || getString("attachment-image")}
        </span>
      </div>
    );
  }

  if (attachment.type === "zotero-item") {
    return (
      <div className="msg-att-chip item-att-chip">
        <span className="msg-att-chip-icon">
          <FileTextIcon size={ICON.xs} />
        </span>
        <span className="msg-att-chip-text">
          {attachment.name || getString("attachment-zotero-item")}
        </span>
      </div>
    );
  }

  // file, pdf, text-file
  return (
    <div className="msg-att-chip file-att-chip">
      <span className="msg-att-chip-icon">
        <FileTextIcon size={ICON.xs} />
      </span>
      <span className="msg-att-chip-text">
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
      className="leadero-user-request-actions"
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
