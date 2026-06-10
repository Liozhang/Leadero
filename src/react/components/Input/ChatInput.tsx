/**
 * ChatInput — Full input with textarea, attachments, drag-drop, history, keyboard shortcuts.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAtomValue, useSetAtom, useAtom } from 'jotai';
import { isExecutingAtom, activeSessionIdAtom, inputTextAtom, zoteroSelectionAtom, zoteroCollectionAtom, addToastAtom, hasSeenSlashHintAtom, type ZoteroCollectionContext } from '../../atoms/chat';
import { pendingQuotesAtom } from '../../atoms/reader';
import { undoStateAtom } from '../../atoms/agent';
import { selectedPromptIdAtom, promptTemplatesAtom } from '../../atoms/sidebar';
import { useAutoResize } from '../../hooks/useAutoResize';
import { useInputHistory } from '../../hooks/useInputHistory';
import { useDragDrop } from '../../hooks/useDragDrop';
import { SendIcon, StopIcon, FileUpIcon, UndoIcon, CloseIcon, NoteIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { Spinner } from '../ui/Spinner';
import { AttachmentPreview } from './AttachmentPreview';
import { QuoteChip } from './QuoteBadges';
import { CollectionChip } from './CollectionChip';
import { DragDropOverlay } from './DragDropOverlay';
import { SlashMenu } from './SlashMenu';
import { ItemPicker } from './ItemPicker';
import { useSlashMenu } from '../../hooks/useSlashMenu';
import { runningInIframe, sendToBackend } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import type { ImageAttachment, ZoteroItemAttachment, FileAttachment } from './AttachmentPreview';
import type { SendOptions } from '../../../types/chat';
import type { QuoteData } from '../../hooks/useReaderTextSelection';
import { CommandSuggestions } from './CommandSuggestions';

export interface ChatInputProps {
  onSend: (content: string, options?: SendOptions) => void;
  onCancel: () => void;
  /** Called when user sends a steering message during agent execution */
  onSteer?: (content: string) => void;
  /** Sidebar location context */
  location?: 'library' | 'reader';
  /** Number of messages in current conversation — used to show empty-state suggestions */
  conversationLength?: number;
}

const MAX_IMAGES = 4;
const MAX_TEXT_FILE_SIZE = 100_000; // 100KB limit for dropped text files
const MAX_INPUT_LENGTH = 50_000; // ~12K-25K tokens, within AI provider limits

export function ChatInput({ onSend, onCancel, onSteer, location, conversationLength = 0 }: ChatInputProps) {
  const [text, setText] = useState('');
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [zoteroItems, setZoteroItems] = useState<ZoteroItemAttachment[]>([]);
  const [files, setFiles] = useState<FileAttachment[]>([]);
  const [quotes, setQuotes] = useState<QuoteData[]>([]);
  const [newQuoteIds, setNewQuoteIds] = useState<Set<string>>(new Set());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(120);
  const { navigate, add, setDraft, resetIndex } = useInputHistory();
  const isExecuting = useAtomValue(isExecutingAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const undoState = useAtomValue(undoStateAtom);
  const slashMenu = useSlashMenu(textareaRef);
  const setZoteroSelection = useSetAtom(zoteroSelectionAtom);
  const addToast = useSetAtom(addToastAtom);
  const zoteroCollection = useAtomValue(zoteroCollectionAtom);
  const [activeCollection, setActiveCollection] = useState<ZoteroCollectionContext | null>(null);
  const [undoing, setUndoing] = useState(false);
  const setUndoState = useSetAtom(undoStateAtom);

  // Sync undo stack state when session changes or execution ends
  useEffect(() => {
    if (!sessionId || isExecuting) return;
    const fetchUndo = async () => {
      try {
        if (runningInIframe()) {
          const bridge = (window as any).__bridge;
          if (!bridge) return;
          const res = await bridge.request('getUndoState', { sessionId });
          if (res?.success) {
            setUndoState({ depth: res.data?.depth ?? 0, description: res.data?.description ?? null });
          }
        }
      } catch { /* best-effort */ }
    };
    fetchUndo();
  }, [sessionId, isExecuting]);
  const [hasSeenSlashHint, setHasSeenSlashHint] = useAtom(hasSeenSlashHintAtom);
  const [showItemPicker, setShowItemPicker] = useState(false);
  const selectedPromptId = useAtomValue(selectedPromptIdAtom);
  const promptTemplates = useAtomValue(promptTemplatesAtom);
  const setSelectedPromptId = useSetAtom(selectedPromptIdAtom);

  // Derive the active template object
  const activeTemplate = selectedPromptId
    ? promptTemplates.find(t => t.id === selectedPromptId) || null
    : null;

  // Clear all attachments on session switch
  const prevSessionRef = useRef(sessionId);
  useEffect(() => {
    if (prevSessionRef.current !== sessionId) {
      setQuotes([]);
      setPendingQuotes([]);
      setActiveCollection(null);
      setZoteroItems([]);
      setImages([]);
      imageSlotsUsed.current = 0;
      pendingImageCount.current = 0;
      setImagesLoading(false);
      setFiles([]);
      prevSessionRef.current = sessionId;
    }
  }, [sessionId]);

  // Track pending image reads so we can disable send while images are loading
  const pendingImageCount = useRef(0);
  const [imagesLoading, setImagesLoading] = useState(false);

  // Auto-sync: merge Zotero selection changes into zoteroItems (dedup by id)
  // Uses a ref buffer to avoid losing selections from rapid updates
  const zoteroSelection = useAtomValue(zoteroSelectionAtom);
  const zoteroSelBufferRef = useRef<ZoteroItemAttachment[]>([]);
  useEffect(() => {
    if (zoteroSelection.length === 0) return;
    const newItems = zoteroSelection.map((s) => ({
      id: s.id,
      title: s.title,
      creators: '',
      year: '',
      itemType: s.itemType,
    }));
    zoteroSelBufferRef.current.push(...newItems);
    // Clear the atom so the same selection doesn't re-trigger
    setZoteroSelection([]);
  }, [zoteroSelection, setZoteroSelection]);

  // Flush buffered zotero selections into state (batched)
  useEffect(() => {
    const buffer = zoteroSelBufferRef.current;
    if (buffer.length === 0) return;
    zoteroSelBufferRef.current = [];
    setZoteroItems((prev) => {
      const existingIds = new Set(prev.map((i) => i.id));
      const unique = buffer.filter((s) => !existingIds.has(s.id));
      return unique.length > 0 ? [...prev, ...unique] : prev;
    });
  });

  // Sync collection context from atom to local state
  useEffect(() => {
    if (zoteroCollection) {
      setActiveCollection(zoteroCollection);
    }
  }, [zoteroCollection]);

  // Pre-reserve image slots to prevent over-limit from async FileReader
  const imageSlotsUsed = useRef(0);

  const handleDropImages = useCallback((newImages: File[]) => {
    const imageFiles = newImages.filter((f) => f.type.startsWith('image/'));
    const slotsAvailable = MAX_IMAGES - imageSlotsUsed.current;
    const toProcess = imageFiles.slice(0, slotsAvailable);
    if (toProcess.length === 0) return;

    imageSlotsUsed.current += toProcess.length;
    pendingImageCount.current += toProcess.length;
    setImagesLoading(true);

    toProcess.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setImages((prev) => [...prev, { dataUrl: reader.result as string, name: file.name }]);
        pendingImageCount.current -= 1;
        if (pendingImageCount.current <= 0) {
          pendingImageCount.current = 0;
          setImagesLoading(false);
        }
      };
      reader.onerror = () => {
        // On error, release the reserved slot
        imageSlotsUsed.current = Math.max(0, imageSlotsUsed.current - 1);
        pendingImageCount.current -= 1;
        if (pendingImageCount.current <= 0) {
          pendingImageCount.current = 0;
          setImagesLoading(false);
        }
        addToast({ message: getString('chat-error-load-image'), severity: 'error' });
      };
      reader.readAsDataURL(file);
    });
  }, [addToast]);

  const handleDropPdfFiles = useCallback((pdfFiles: File[]) => {
    setFiles((prev) => [
      ...prev,
      ...pdfFiles.map((f) => ({ name: f.name, size: f.size, type: 'pdf' as const })),
    ]);
  }, []);

  const handleDropTextFiles = useCallback((textFiles: File[]) => {
    textFiles.forEach((file) => {
      if (file.size > MAX_TEXT_FILE_SIZE) {
        addToast({ message: getString('chat-error-file-too-large', { size: `${MAX_TEXT_FILE_SIZE / 1000}KB` }), severity: 'warning' });
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        const content = reader.result as string;
        setText((prev) => prev + (prev ? '\n\n' : '') + content);
      };
      reader.onerror = () => {
        addToast({ message: getString('chat-error-generic'), severity: 'error' });
      };
      reader.readAsText(file);
    });
  }, [addToast]);

  const [itemsLoading, setItemsLoading] = useState(false);
  const handleDropZoteroItems = useCallback(async (itemIds: number[]) => {
    setItemsLoading(true);
    try {
      let items: any[] = [];
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          const res = await bridge.request('zotero.getSelectedItems');
          items = res?.data || [];
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.zotero?.getSelectedItems) {
          items = api.zotero.getSelectedItems();
        }
      }
      const newItems = items
        .filter((item: any) => itemIds.includes(item.id))
        .map((item: any) => ({
          id: item.id,
          title: item.title || item.key || `Item ${item.id}`,
          creators: item.creators?.map((c: any) => c.name).join(', ') || '',
          year: item.year || '',
          itemType: item.itemType || '',
        }));
      setZoteroItems((prev) => {
        const existingIds = new Set(prev.map((i) => i.id));
        return [...prev, ...newItems.filter((i) => !existingIds.has(i.id))];
      });
    } catch {
      addToast({ message: getString('chat-error-drop-items'), severity: 'error' });
    } finally {
      setItemsLoading(false);
    }
  }, [addToast]);

  const { isDragging, dragType, dragItemCount, handlers: dragHandlers } = useDragDrop({
    onImages: handleDropImages,
    onPdfFiles: handleDropPdfFiles,
    onTextFiles: handleDropTextFiles,
    onZoteroItems: handleDropZoteroItems,
  });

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
      setPendingFill('');
      // Use requestAnimationFrame to ensure state is applied before focusing
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [pendingFill, setPendingFill]);

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed && quotes.length === 0) return;
    if (imagesLoading) return; // Don't send while images are still loading
    if (isExecuting && onSteer) {
      onSteer(trimmed);
      setText('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      return;
    }

    if (slashMenu.isOpen) slashMenu.handleDismiss();

    const attachments: SendOptions['attachments'] = [];

    for (const img of images) {
      attachments.push({ type: 'image', content: img.dataUrl, name: img.name });
    }
    for (const item of zoteroItems) {
      attachments.push({
        type: 'zotero-item',
        content: String(item.id),
        name: item.title,
      });
    }
    for (const file of files) {
      attachments.push({
        type: file.type,
        content: file.name,
        name: file.name,
      });
    }
    for (const q of quotes) {
      attachments.push({
        type: 'quote' as const,
        content: JSON.stringify(q),
        name: q.title ? `${q.title} p.${q.page}` : `p.${q.page}`,
      });
    }
    if (activeCollection) {
      attachments.push({
        type: 'zotero-collection' as const,
        content: String(activeCollection.id),
        name: activeCollection.name,
        itemCount: activeCollection.itemCount,
      });
    }

    // If no user text but has quotes, generate a default message
    const finalContent = trimmed || quotes.map((q) => q.text).join('\n\n');

    onSend(finalContent, attachments.length > 0 ? { attachments } : undefined);
    add(trimmed);
    setText('');
    setImages([]);
    imageSlotsUsed.current = 0;
    pendingImageCount.current = 0;
    setImagesLoading(false);
    setZoteroItems([]);
    setZoteroSelection([]);
    setFiles([]);
    setQuotes([]);
    setNewQuoteIds(new Set());
    setPendingQuotes([]);
    setActiveCollection(null);
    setSelectedPromptId(undefined);
    // add() already resets index internally, but keep for clarity
    resetIndex();

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    // SlashMenu captures ArrowUp/ArrowDown/Enter/Escape via capture phase listener.
    // When slashMenu is open, skip all ArrowUp/ArrowDown handling to prevent
    // input history navigation from interfering with menu navigation.
    if (slashMenu.isOpen && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      return;
    }

    if (isExecuting) {
      if (e.key === 'Enter' && !e.shiftKey) {
        if (onSteer && text.trim()) {
          e.preventDefault();
          handleSend();
        }
        return;
      }
      // Allow arrow keys to pass through for history navigation
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // When SlashMenu is open, let its window-level keydown handler process the selection.
      if (slashMenu.isOpen) return;
      handleSend();
      return;
    }

    // Unified history navigation: only when textarea is empty or cursor at start
    if (e.key === 'ArrowUp' && textareaRef.current && textareaRef.current.value.length === 0) {
      e.preventDefault();
      const entry = navigate('up');
      if (entry !== null) setText(entry);
      return;
    }
    if (e.key === 'ArrowUp' && textareaRef.current?.selectionStart === 0 && textareaRef.current.selectionEnd === 0) {
      e.preventDefault();
      setDraft(text);
      const entry = navigate('up');
      if (entry !== null) setText(entry);
      return;
    }
    if (e.key === 'ArrowDown' && textareaRef.current && textareaRef.current.value.length === 0) {
      e.preventDefault();
      const entry = navigate('down');
      if (entry !== null) setText(entry);
      return;
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;

    // First pass: scan for any images to decide preventDefault
    const imageItems: DataTransferItem[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        imageItems.push(item);
      }
    }
    if (imageItems.length === 0) return; // No images — let default paste happen

    e.preventDefault(); // Prevent default early — avoid losing text in mixed clipboard

    // Pre-reserve slots
    const slotsAvailable = MAX_IMAGES - imageSlotsUsed.current;
    const toProcess = imageItems.slice(0, slotsAvailable);
    if (toProcess.length === 0) return;

    imageSlotsUsed.current += toProcess.length;
    pendingImageCount.current += toProcess.length;
    setImagesLoading(true);

    for (const item of toProcess) {
      const file = item.getAsFile();
      if (!file) {
        imageSlotsUsed.current = Math.max(0, imageSlotsUsed.current - 1);
        pendingImageCount.current -= 1;
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setImages((prev) => [...prev, { dataUrl: reader.result as string, name: file.name }]);
        pendingImageCount.current -= 1;
        if (pendingImageCount.current <= 0) {
          pendingImageCount.current = 0;
          setImagesLoading(false);
        }
      };
      reader.onerror = () => {
        imageSlotsUsed.current = Math.max(0, imageSlotsUsed.current - 1);
        pendingImageCount.current -= 1;
        if (pendingImageCount.current <= 0) {
          pendingImageCount.current = 0;
          setImagesLoading(false);
        }
        addToast({ message: getString('chat-error-load-image'), severity: 'error' });
      };
      reader.readAsDataURL(file);
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
    imageSlotsUsed.current = Math.max(0, imageSlotsUsed.current - 1);
  }

  function removeItem(id: number) {
    setZoteroItems((prev) => prev.filter((item) => item.id !== id));
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function handleRemoveQuote(id: string) {
    setQuotes((prev) => prev.filter((q) => q.id !== id));
    // Also clear pendingQuotesAtom to prevent removed quote from re-appearing
    setPendingQuotes([]);
  }

  // Drain any buffered quotes from Jotai atom on mount and when atom changes
  const [pendingQuotes, setPendingQuotes] = useAtom(pendingQuotesAtom);
  useEffect(() => {
    if (!pendingQuotes?.length) return;
    const newIds: string[] = [];
    setQuotes((prev) => {
      const merged = [...prev];
      for (const q of pendingQuotes) {
        if (!merged.some((m) => m.id === q.id || (m.text === q.text && m.page === q.page && m.itemId === q.itemId))) {
          merged.push(q);
          newIds.push(q.id);
        }
      }
      return merged;
    });
    if (newIds.length > 0) {
      setNewQuoteIds((prev) => new Set([...prev, ...newIds]));
    }
    // Clear atom after draining to prevent stale data
    setPendingQuotes([]);
  }, [pendingQuotes]);

  // Listen for PDF text selection quote badges
  useEffect(() => {
    function handleQuoteSelected(e: Event) {
      const quote = (e as CustomEvent).detail as QuoteData;
      if (!quote?.text) return;
      setQuotes((prev) => {
        if (prev.some((q) => q.text === quote.text && q.page === quote.page && q.itemId === quote.itemId)) return prev;
        return [...prev, quote];
      });
      setNewQuoteIds((prev) => new Set([...prev, quote.id]));
    }

    window.addEventListener('leadero:quoteSelected', handleQuoteSelected);
    return () => window.removeEventListener('leadero:quoteSelected', handleQuoteSelected);
  }, []);

  // Listen for Zotero item drag events from the outer window (backward compat)
  useEffect(() => {
    function handleItemDrop(e: Event) {
      const itemIds: number[] = (e as CustomEvent).detail;
      if (itemIds?.length > 0) {
        handleDropZoteroItems(itemIds);
      }
    }

    window.addEventListener('leadero:itemDrop' as any, handleItemDrop as EventListener);
    return () => {
      window.removeEventListener('leadero:itemDrop' as any, handleItemDrop as EventListener);
    };
  }, [handleDropZoteroItems]);

  const totalAttachments = quotes.length + images.length + zoteroItems.length + files.length + (activeCollection ? 1 : 0);
  const hasAttachments = totalAttachments > 0;
  const canSend = (text.trim() || quotes.length > 0) && !imagesLoading && !itemsLoading;

  const isEmptyConversation = !text && conversationLength === 0 && !isExecuting;

  // Show command suggestions when input is empty and conversation is new
  const showSuggestions = isEmptyConversation && !hasAttachments;

  // First-use hint: show once, then persist
  const showSlashHint = isEmptyConversation && !hasSeenSlashHint && !hasAttachments;
  const dismissSlashHint = useCallback(() => {
    setHasSeenSlashHint(true);
    try { localStorage.setItem('leadero-slash-hint-seen', '1'); } catch { /* storage unavailable */ }
  }, [setHasSeenSlashHint]);

  function handleSuggestionSelect(prompt: string) {
    if (prompt.startsWith('/') && !prompt.endsWith(' ')) {
      // Self-contained command — send immediately
      onSend(prompt);
    } else {
      setText(prompt);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }

  return (
    <>
      {/* Attachments — outside the input container */}
      {hasAttachments && (
        <div className="attachment-preview-area">
          {activeCollection && (
            <CollectionChip
              name={activeCollection.name}
              itemCount={activeCollection.itemCount}
              onRemove={() => setActiveCollection(null)}
            />
          )}
          {quotes.map((q) => (
            <QuoteChip key={q.id} quote={q} isNew={newQuoteIds.has(q.id)} onRemove={(id) => { handleRemoveQuote(id); setNewQuoteIds((prev) => { const next = new Set(prev); next.delete(id); return next; }); }} onNavigate={(quote) => {
              if (!quote.itemId) return;
              sendToBackend('navigateToPdf', { itemId: quote.itemId, pageLabel: quote.page });
            }} />
          ))}
          <AttachmentPreview
            images={images}
            zoteroItems={zoteroItems}
            files={files}
            onRemoveImage={removeImage}
            onRemoveItem={removeItem}
            onRemoveFile={removeFile}
          />
          {totalAttachments > 5 && (
            <div className="attachment-chip overflow-chip">+{totalAttachments - 5}</div>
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
            <span className="prompt-chip-icon"><NoteIcon size={ICON.sm} /></span>
            <span className="prompt-chip-name">{activeTemplate.name}</span>
            <span className="attachment-remove" onClick={() => setSelectedPromptId(undefined)}>
              <CloseIcon size={ICON.xs} />
            </span>
          </div>
        </div>
      )}
      {/* Command suggestions — empty state */}
      {showSuggestions && (
        <CommandSuggestions onSelect={handleSuggestionSelect} />
      )}
      <div
        className="chat-input-container"
        {...dragHandlers}
      >
        {/* Drag overlay */}
        <DragDropOverlay
          visible={isDragging}
          dragType={dragType}
          itemCount={dragItemCount}
        />
        <div className="chat-input-body">
        <textarea
          ref={textareaRef}
          className="chat-input"
          placeholder={isExecuting
            ? getString('chat-input-steer-placeholder')
            : (location === 'reader' ? getString('chat-input-placeholder-reader') : getString('chat-input-placeholder'))}
          value={text}
          onChange={(e) => {
            const value = e.target.value.length > MAX_INPUT_LENGTH
              ? e.target.value.slice(0, MAX_INPUT_LENGTH)
              : e.target.value;
            setText(value);
            slashMenu.handleChange(value, e.target.selectionStart);
            if (value && !hasSeenSlashHint) dismissSlashHint();
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          rows={3}
        />
        {/* Slash Menu */}
        <SlashMenu
          isOpen={slashMenu.isOpen}
          position={slashMenu.position}
          query={slashMenu.query}
          onSelect={(command) => {
            slashMenu.handleDismiss();
            onSend(command);
            setText('');
          }}
          onDismiss={slashMenu.handleDismiss}
        />
        {/* Floating buttons inside input */}
        <div className="chat-input-float">
          {!isExecuting && sessionId && (
            <div
              className={`attachment-btn${undoing || undoState.depth === 0 ? ' disabled' : ''}`}
              onClick={() => {
                if (undoing || undoState.depth === 0) return;
                setUndoing(true);
                sendToBackend('executeUndo', { sessionId });
                setTimeout(() => setUndoing(false), 2000);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (undoing || undoState.depth === 0) return;
                  setUndoing(true);
                  sendToBackend('executeUndo', { sessionId });
                  setTimeout(() => setUndoing(false), 2000);
                }
              }}
              role="button"
              tabIndex={undoing || undoState.depth === 0 ? -1 : 0}
              title={undoState.description
                ? `${getString('chat-action-undo')}: ${undoState.description}`
                : getString('chat-action-undo')}
              aria-label={getString('chat-action-undo')}
            >
              {undoing ? <Spinner size={ICON.lg} /> : <UndoIcon size={ICON.lg} />}
              {undoState.depth > 0 && (
                <span className="undo-badge">{undoState.depth}</span>
              )}
            </div>
          )}
          <div
            className="attachment-btn"
            onClick={() => setShowItemPicker(true)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowItemPicker(true); } }}
            role="button"
            tabIndex={0}
            title={getString('chat-input-attach-file')}
            aria-label={getString('chat-input-attach-file')}
          >
            <FileUpIcon size={ICON.lg} />
          </div>
          {isExecuting ? (
            <>
              {onSteer && text.trim() && (
                <div
                  className="send-btn steer ready"
                  onClick={handleSend}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSend(); } }}
                  role="button"
                  tabIndex={0}
                  title={getString('chat-action-send-steering')}
                  aria-label={getString('chat-action-send-steering')}
                >
                  <SendIcon size={ICON.lg} />
                </div>
              )}
              <div
                className="send-btn stop"
                onClick={onCancel}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCancel(); } }}
                role="button"
                tabIndex={0}
                title={getString('chat-action-stop')}
                aria-label={getString('chat-action-stop')}
              >
                <StopIcon size={ICON.lg} />
              </div>
            </>
          ) : (
            <div
              className={`send-btn${!canSend ? ' disabled' : ''}${canSend ? ' ready' : ''}`}
              onClick={handleSend}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSend(); } }}
              role="button"
              tabIndex={canSend ? 0 : -1}
              title={getString('chat-input-send')}
              aria-label={getString('chat-input-send')}
            >
              <SendIcon size={ICON.lg} />
            </div>
          )}
        </div>
        </div>
      </div>
      {/* First-use slash hint — shows once, auto-dismisses */}
      {showSlashHint && (
        <div className="cmd-slash-hint" onClick={dismissSlashHint}>
          <span className="cmd-slash-hint-text">{getString('cmd-slash-hint')}</span>
        </div>
      )}
      <ItemPicker
        open={showItemPicker}
        onSelect={(items) => {
          setZoteroItems((prev) => {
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
