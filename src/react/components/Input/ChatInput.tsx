/**
 * ChatInput — Full input with textarea, attachments, drag-drop, history, keyboard shortcuts.
 *
 * Extracted into focused hooks/components:
 * - useInputAttachments: attachment state, drag-drop, paste, quote sync
 * - useInputSend: send assembly + state reset
 * - useInputKeyboard: Enter / ArrowUp / ArrowDown handling
 * - ChatInputToolbar: floating action buttons (undo / attach / send / stop)
 */

import React, { useState, useRef, useCallback, useEffect } from "react";
import { useAtomValue, useSetAtom, useAtom } from "jotai";
import {
  isExecutingAtom,
  activeSessionIdAtom,
  inputTextAtom,
  hasSeenSlashHintAtom,
  addToastAtom,
} from "../../atoms/chat";
import { undoStateAtom, bypassModeActiveAtom } from "../../atoms/agent";
import {
  selectedPromptIdAtom,
  promptTemplatesAtom,
  sessionsAtom,
} from "../../atoms/sidebar";
import { useAutoResize } from "../../hooks/useAutoResize";
import { useInputHistory } from "../../hooks/useInputHistory";
import { CloseIcon, SparklesIcon, AlertCircleIconSvg } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { AttachmentPreview } from "./AttachmentPreview";
import { QuoteChip } from "./QuoteChip";
import { CollectionChip } from "./CollectionChip";
import { DragDropOverlay } from "./DragDropOverlay";
import { SlashMenu } from "./SlashMenu";
import { ItemPicker } from "./ItemPicker";
import { useSlashMenu } from "../../hooks/useSlashMenu";
import { sendToBackend, getBridge } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { useInputAttachments } from "./useInputAttachments";
import { useInputSend } from "./useInputSend";
import { useInputKeyboard } from "./useInputKeyboard";
import { ChatInputToolbar } from "./ChatInputToolbar";
import { Toolbar } from "./Toolbar";
import Button from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SendOptions } from "../../../types/chat";

export interface ChatInputProps {
  onSend: (content: string, options?: SendOptions) => void;
  onCancel: () => void;
  /** Called when user sends a steering message during agent execution */
  onSteer?: (content: string) => void;
  /** Sidebar location context */
  location?: "library" | "reader";
  /** Number of messages in current conversation — used to show empty-state suggestions */
  conversationLength?: number;
  /** External trigger: when true, fill textarea with "/" and focus to open the slash command menu */
  openSlashMenu?: boolean;
  /** Called after the slash menu trigger has been handled */
  onSlashMenuOpened?: () => void;
}

const MAX_INPUT_LENGTH = 50_000; // ~12K-25K tokens, within AI provider limits

export function ChatInput({
  onSend,
  onCancel,
  onSteer,
  location,
  conversationLength = 0,
  openSlashMenu,
  onSlashMenuOpened,
}: ChatInputProps) {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(200);
  const { navigate, add, setDraft, resetIndex } = useInputHistory();
  const isExecuting = useAtomValue(isExecutingAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const _undoState = useAtomValue(undoStateAtom);
  const bypassActive = useAtomValue(bypassModeActiveAtom);
  const slashMenu = useSlashMenu(textareaRef);
  const setUndoState = useSetAtom(undoStateAtom);
  const addToast = useSetAtom(addToastAtom);

  const [hasSeenSlashHint, setHasSeenSlashHint] = useAtom(hasSeenSlashHintAtom);
  const [showItemPicker, setShowItemPicker] = useState(false);
  const selectedPromptId = useAtomValue(selectedPromptIdAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const setSelectedPromptId = useSetAtom(selectedPromptIdAtom);

  // Derive the active template object
  const activeTemplate = selectedPromptId
    ? promptTemplates.find((t) => t.id === selectedPromptId) || null
    : null;

  // Attachments, drag-drop, paste, quote sync — all extracted
  const attachments = useInputAttachments(setText);

  // Sync undo stack state when session changes or execution ends
  useEffect(() => {
    if (!sessionId || isExecuting) return;
    const fetchUndo = async () => {
      try {
        const bridge = getBridge();
        if (!bridge) return;
        const res = await bridge.request("getUndoState", { sessionId });
        if (res?.success) {
          setUndoState({
            depth: res.data?.depth ?? 0,
            description: res.data?.description ?? null,
          });
        }
      } catch {
        /* best-effort */
      }
    };
    fetchUndo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, isExecuting]);

  // On session switch, attachments are KEPT (consistent with the input text,
  // which is also preserved across session switches). UX-M3: silently wiping
  // user-curated attachments was inconsistent and lossy. The only filtered
  // kind is PDF quotes: they are bound to a specific reader item, so when the
  // new session belongs to a different item they would be stale context.
  const sessions = useAtomValue(sessionsAtom);
  const prevSessionRef = useRef(sessionId);
  // Dedup: warn once per truncation episode, not on every keystroke at the limit.
  const truncationWarnedRef = useRef(false);
  useEffect(() => {
    if (prevSessionRef.current === sessionId) return;
    prevSessionRef.current = sessionId;
    const newItemId = sessionId
      ? sessions.find((s) => s.id === sessionId)?.context?.itemId
      : undefined;
    if (newItemId != null) {
      // Drop quotes that belong to a different PDF than the new session.
      // Quotes without an itemId are kept — they carry no item binding.
      attachments.setQuotes((prev) =>
        prev.filter((q) => q.itemId == null || q.itemId === newItemId),
      );
      attachments.setPendingQuotes([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Auto-resize on text change
  useEffect(() => {
    if (textareaRef.current) resize(textareaRef.current);
  }, [text, resize]);

  // Watch for external fill requests (quote, prompt templates)
  // Uses a generation counter to avoid React batching race conditions
  const pendingFill = useAtomValue(inputTextAtom);
  const setPendingFill = useSetAtom(inputTextAtom);
  useEffect(() => {
    if (pendingFill) {
      setText(pendingFill);
      // Clear atom before focus to avoid re-trigger
      setPendingFill("");
      // Use requestAnimationFrame to ensure state is applied before focusing
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [pendingFill, setPendingFill]);

  // External trigger to open the slash command menu (e.g. from homepage command palette button)
  useEffect(() => {
    if (openSlashMenu) {
      setText("/");
      requestAnimationFrame(() => textareaRef.current?.focus());
      onSlashMenuOpened?.();
    }
  }, [openSlashMenu, setText, onSlashMenuOpened]);

  // Send logic extracted
  const handleSend = useInputSend({
    text,
    setText,
    quotes: attachments.quotes,
    images: attachments.images,
    zoteroItems: attachments.zoteroItems,
    files: attachments.files,
    activeCollection: attachments.activeCollection,
    imagesLoading: attachments.imagesLoading,
    isExecuting,
    onSend,
    onSteer,
    textareaRef,
    slashMenuClose: slashMenu.handleDismiss,
    slashMenuIsOpen: slashMenu.isOpen,
    addHistory: add,
    resetHistoryIndex: resetIndex,
    setImages: attachments.setImages,
    setZoteroItems: attachments.setZoteroItems,
    setFiles: attachments.setFiles,
    setQuotes: attachments.setQuotes,
    setNewQuoteIds: attachments.setNewQuoteIds,
    setActiveCollection: attachments.setActiveCollection,
    setImagesLoading: attachments.setImagesLoading,
    setPendingQuotes: attachments.setPendingQuotes,
    setZoteroSelection: attachments.setZoteroSelection,
    setSelectedPromptId,
    imageSlotsUsed: attachments.imageSlotsUsed,
    pendingImageCount: attachments.pendingImageCount,
  });

  // Keyboard logic extracted
  const handleKeyDown = useInputKeyboard({
    text,
    setText,
    isExecuting,
    slashMenuIsOpen: slashMenu.isOpen,
    textareaRef,
    onSteer,
    onSend: handleSend,
    navigate,
    setDraft,
  });

  const totalAttachments =
    attachments.quotes.length +
    attachments.images.length +
    attachments.zoteroItems.length +
    attachments.files.length +
    (attachments.activeCollection ? 1 : 0);
  const hasAttachments = totalAttachments > 0;
  const canSend =
    !!(text.trim() || attachments.quotes.length > 0) &&
    !attachments.imagesLoading &&
    !attachments.itemsLoading;

  const isEmptyConversation = !text && conversationLength === 0 && !isExecuting;

  // First-use hint: show once, then persist
  const showSlashHint =
    isEmptyConversation && !hasSeenSlashHint && !hasAttachments;
  const dismissSlashHint = useCallback(() => {
    setHasSeenSlashHint(true);
    try {
      localStorage.setItem("leadero-slash-hint-seen", "1");
    } catch {
      /* storage unavailable */
    }
  }, [setHasSeenSlashHint]);

  // Open native file picker to attach data files (CSV/JSON/TXT) via absolute
  // path. Uses window.leaderoAPI.datasource.pickFile exposed by Task 7.
  // Defensive access via `as any` so older hosts without the API don't crash.
  const onOpenFilePathPicker = useCallback(async () => {
    const datasource = (window as any)?.leaderoAPI?.datasource;
    if (!datasource?.pickFile) {
      addToast({
        message: getString("chat-file-picker-unavailable"),
        severity: "warning",
      });
      return;
    }
    let result: string | string[] | null;
    try {
      result = await datasource.pickFile({
        title: getString("chat-input-pick-data-file"),
        filters: [
          { name: "CSV", extensions: ["csv"] },
          { name: "JSON", extensions: ["json"] },
          { name: "Text", extensions: ["txt"] },
        ],
        multiple: true,
      });
    } catch {
      // Picker rejected (e.g. host without filePicker) — nothing to do.
      return;
    }
    if (!result) return; // user cancelled
    const paths = Array.isArray(result) ? result : [result];
    const names = paths.map((p) => p.split(/[\\/]/).pop() ?? p);
    // Bridge.pickFile doesn't return sizes; pass 0 — useInputSend pushes path
    // as content regardless of size, so 0 is harmless here.
    const sizes = paths.map(() => 0);
    attachments.addFilePaths(paths, names, sizes);
  }, [attachments]);

  // Whether to show the steering-send button during execution
  const showSteerSend = !!(onSteer && text.trim());

  return (
    <>
      {/* Attachments — outside the input container */}
      {hasAttachments && (
        <div className="attachment-preview-area">
          {attachments.activeCollection && (
            <CollectionChip
              name={attachments.activeCollection.name}
              itemCount={attachments.activeCollection.itemCount}
              onRemove={() => attachments.setActiveCollection(null)}
            />
          )}
          {attachments.quotes.map((q) => (
            <QuoteChip
              key={q.id}
              quote={q}
              isNew={attachments.newQuoteIds.has(q.id)}
              onRemove={(id) => {
                attachments.handleRemoveQuote(id);
                attachments.setNewQuoteIds((prev) => {
                  const next = new Set(prev);
                  next.delete(id);
                  return next;
                });
              }}
              onNavigate={(quote) => {
                if (!quote.itemId) return;
                sendToBackend("navigateToPdf", {
                  itemId: quote.itemId,
                  pageLabel: quote.page,
                });
              }}
            />
          ))}
          <AttachmentPreview
            images={attachments.images}
            zoteroItems={attachments.zoteroItems}
            files={attachments.files}
            onRemoveImage={attachments.removeImage}
            onRemoveItem={attachments.removeItem}
            onRemoveFile={attachments.removeFile}
          />
          {totalAttachments > 5 && (
            <div className="attachment-chip overflow-chip">
              +{totalAttachments - 5}
            </div>
          )}
        </div>
      )}
      {/* Active prompt template chip */}
      {activeTemplate && (
        <div className="attachment-preview-area">
          <div
            className="attachment-chip prompt-chip"
            title={activeTemplate.description || activeTemplate.name}
          >
            <span className="prompt-chip-icon">
              <SparklesIcon size={ICON.sm} />
            </span>
            <span className="prompt-chip-name">{activeTemplate.name}</span>
            <Button
              variant="ghost"
              size="icon"
              className="attachment-remove"
              aria-label={getString("ux3-aria-remove-prompt-template")}
              onClick={() => setSelectedPromptId(undefined)}
            >
              <CloseIcon size={ICON.xs} />
            </Button>
          </div>
        </div>
      )}
      {/* Bypass mode warning chip — shown while agent runs with confirmations skipped */}
      {bypassActive && (
        <div className="attachment-preview-area">
          <div
            className="attachment-chip bypass-chip"
            title={getString("bypass-mode-tooltip")}
          >
            <span className="bypass-chip-icon" aria-hidden="true">
              <AlertCircleIconSvg size={ICON.sm} />
            </span>
            <span className="bypass-chip-label">
              {getString("bypass-mode-label")}
            </span>
          </div>
        </div>
      )}
      <div className="chat-input-container" {...attachments.drag.handlers}>
        {/* Drag overlay */}
        <DragDropOverlay
          visible={attachments.drag.isDragging}
          dragType={attachments.drag.dragType}
          itemCount={attachments.drag.dragItemCount}
        />
        <div className="chat-input-body">
          {conversationLength === 0 && <Toolbar onSendMessage={onSend} />}
          <Textarea
            ref={textareaRef}
            className="chat-input"
            placeholder={
              isExecuting
                ? getString("chat-input-steer-placeholder")
                : location === "reader"
                  ? getString("chat-input-placeholder-reader")
                  : getString("chat-input-placeholder")
            }
            value={text}
            onChange={(e) => {
              const raw = e.target.value;
              const truncated = raw.length > MAX_INPUT_LENGTH;
              const value = truncated ? raw.slice(0, MAX_INPUT_LENGTH) : raw;
              // Pasted input over MAX_INPUT_LENGTH is truncated; warn the
              // user instead of silently dropping content (the character
              // counter only appears at >= 80% of the limit).
              if (truncated) {
                if (!truncationWarnedRef.current) {
                  truncationWarnedRef.current = true;
                  addToast({
                    message: getString("chat-input-truncated", {
                      args: { limit: MAX_INPUT_LENGTH.toLocaleString() },
                    }),
                    severity: "warning",
                  });
                }
              } else {
                truncationWarnedRef.current = false;
              }
              setText(value);
              slashMenu.handleChange(value, e.target.selectionStart ?? 0);
              if (value && !hasSeenSlashHint) dismissSlashHint();
            }}
            onKeyDown={handleKeyDown}
            onPaste={attachments.handlePaste}
            rows={4}
          />
          {/* Slash Menu */}
          <SlashMenu
            isOpen={slashMenu.isOpen}
            position={slashMenu.position}
            query={slashMenu.query}
            onSelect={(command) => {
              slashMenu.handleDismiss();
              onSend(command);
              setText("");
            }}
            onDismiss={slashMenu.handleDismiss}
          />
          {/* Floating buttons inside input */}
          <ChatInputToolbar
            canSend={canSend}
            showSteerSend={showSteerSend}
            onCancel={onCancel}
            onSend={handleSend}
            onOpenItemPicker={() => setShowItemPicker(true)}
            onOpenFilePathPicker={onOpenFilePathPicker}
          />
          {/* Character counter — only visible past 80% of the limit */}
          {text.length > MAX_INPUT_LENGTH * 0.8 && (
            <span
              className={`chat-input-counter${text.length >= MAX_INPUT_LENGTH ? " at-limit" : ""}`}
              aria-live="polite"
            >
              {text.length.toLocaleString()} /{" "}
              {MAX_INPUT_LENGTH.toLocaleString()}
            </span>
          )}
        </div>
      </div>
      {/* First-use slash hint — shows once, auto-dismisses */}
      {showSlashHint && (
        <div
          className="cmd-slash-hint"
          onClick={dismissSlashHint}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.currentTarget.click();
            }
          }}
        >
          <span className="cmd-slash-hint-text">
            {getString("cmd-slash-hint")}
          </span>
        </div>
      )}
      <ItemPicker
        open={showItemPicker}
        onSelect={(items) => {
          attachments.setZoteroItems((prev) => {
            const existingIds = new Set(prev.map((i) => i.id));
            return [...prev, ...items.filter((i) => !existingIds.has(i.id))];
          });
          setShowItemPicker(false);
        }}
        onClose={() => setShowItemPicker(false)}
      />
    </>
  );
}
