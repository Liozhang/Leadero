/**
 * ChatInput — Full input with textarea, attachments, drag-drop, history, keyboard shortcuts.
 * Matches beaver-zotero's InputArea pattern with DragDropWrapper integration.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { isExecutingAtom, activeSessionIdAtom, inputTextAtom, zoteroSelectionAtom } from '../../atoms/chat';
import { pendingQuotesAtom } from '../../atoms/reader';
import { getStore } from '../../store';
import { useAutoResize } from '../../hooks/useAutoResize';
import { useInputHistory } from '../../hooks/useInputHistory';
import { useDragDrop } from '../../hooks/useDragDrop';
import { SendIcon, StopIcon, FileUpIcon, UndoIcon } from '../../utils/icons';
import { AttachmentPreview } from './AttachmentPreview';
import { QuoteChip } from './QuoteBadges';
import { ActionSuggestions } from './ActionSuggestions';
import { DragDropOverlay } from './DragDropOverlay';
import { SlashMenu } from './SlashMenu';
import { useSlashMenu } from '../../hooks/useSlashMenu';
import { runningInIframe, sendToBackend } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import type { ImageAttachment, ZoteroItemAttachment, FileAttachment } from './AttachmentPreview';
import type { SendOptions } from '../../../types/chat';
import type { QuoteData } from '../../hooks/useReaderTextSelection';

export interface ChatInputProps {
  onSend: (content: string, options?: SendOptions) => void;
  onCancel: () => void;
  /** Called when user sends a steering message during agent execution */
  onSteer?: (content: string) => void;
  onAttachItems?: () => void;
  /** Sidebar location context */
  location?: 'library' | 'reader';
}

const MAX_IMAGES = 4;

export function ChatInput({ onSend, onCancel, onSteer, onAttachItems, location }: ChatInputProps) {
  const [text, setText] = useState('');
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [zoteroItems, setZoteroItems] = useState<ZoteroItemAttachment[]>([]);
  const [files, setFiles] = useState<FileAttachment[]>([]);
  const [quotes, setQuotes] = useState<QuoteData[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(120);
  const { navigate, add, setDraft, resetIndex } = useInputHistory();
  const isExecuting = useAtomValue(isExecutingAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const slashMenu = useSlashMenu(textareaRef);
  const setZoteroSelection = useSetAtom(zoteroSelectionAtom);

  // Auto-sync: merge Zotero selection changes into zoteroItems (dedup by id)
  const zoteroSelection = useAtomValue(zoteroSelectionAtom);
  useEffect(() => {
    if (zoteroSelection.length === 0) return;
    setZoteroItems((prev) => {
      const existingIds = new Set(prev.map((i) => i.id));
      const newItems = zoteroSelection
        .filter((s) => !existingIds.has(s.id))
        .map((s) => ({
          id: s.id,
          title: s.title,
          creators: '',
          year: '',
          itemType: s.itemType,
        }));
      return newItems.length > 0 ? [...prev, ...newItems] : prev;
    });
    // Clear the atom so the same selection doesn't re-trigger
    setZoteroSelection([]);
  }, [zoteroSelection, setZoteroSelection]);

  // Drag-drop handling
  const handleDropImages = useCallback((newImages: File[]) => {
    const imageFiles = newImages.filter((f) => f.type.startsWith('image/'));
    imageFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setImages((prev) => {
          if (prev.length >= MAX_IMAGES) return prev;
          return [...prev, { dataUrl: reader.result as string, name: file.name }];
        });
      };
      reader.readAsDataURL(file);
    });
  }, []);

  const handleDropPdfFiles = useCallback((pdfFiles: File[]) => {
    setFiles((prev) => [
      ...prev,
      ...pdfFiles.map((f) => ({ name: f.name, size: f.size, type: 'pdf' as const })),
    ]);
  }, []);

  const MAX_TEXT_FILE_SIZE = 100_000; // 100KB limit for dropped text files

  const handleDropTextFiles = useCallback((textFiles: File[]) => {
    textFiles.forEach((file) => {
      if (file.size > MAX_TEXT_FILE_SIZE) return;

      const reader = new FileReader();
      reader.onload = () => {
        const content = reader.result as string;
        setText((prev) => prev + (prev ? '\n\n' : '') + content);
      };
      reader.readAsText(file);
    });
  }, []);

  const handleDropZoteroItems = useCallback(async (itemIds: number[]) => {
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
    } catch {}
  }, []);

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
  const pendingFill = useAtomValue(inputTextAtom);
  const setPendingFill = useSetAtom(inputTextAtom);
  useEffect(() => {
    if (pendingFill) {
      setText(pendingFill);
      setPendingFill('');
      textareaRef.current?.focus();
    }
  }, [pendingFill, setPendingFill]);

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed && quotes.length === 0) return;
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

    // If no user text but has quotes, generate a default message
    const finalContent = trimmed || quotes.map((q) => q.text).join('\n\n');

    onSend(finalContent, attachments.length > 0 ? { attachments } : undefined);
    add(trimmed);
    setText('');
    setImages([]);
    setZoteroItems([]);
    setZoteroSelection([]);
    setFiles([]);
    setQuotes([]);
    resetIndex();

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (isExecuting) {
      if (e.key === 'Enter' && !e.shiftKey && onSteer && text.trim()) {
        e.preventDefault();
        handleSend();
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // When SlashMenu is open, let its window-level keydown handler process the selection.
      // SlashMenu's onSelect callback will call onSend directly for slash commands.
      if (slashMenu.isOpen) return;
      handleSend();
      return;
    }

    if (textareaRef.current && textareaRef.current.value === '') {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const entry = navigate('up');
        if (entry !== null) setText(entry);
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const entry = navigate('down');
        if (entry !== null) setText(entry);
        return;
      }
    }

    if (e.key === 'ArrowUp' && textareaRef.current?.selectionStart === 0) {
      e.preventDefault();
      setDraft(text);
      const entry = navigate('up');
      if (entry !== null) setText(entry);
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;

    let hasImage = false;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        hasImage = true;
        // Only prevent default if we actually added an image
        setImages((prev) => {
          if (prev.length >= MAX_IMAGES) return prev;
          const file = item.getAsFile();
          if (!file) return prev;
          // Read async — will be appended via onload below
          const reader = new FileReader();
          reader.onload = () => {
            setImages((p) => {
              if (p.length >= MAX_IMAGES) return p;
              return [...p, { dataUrl: reader.result as string, name: file.name }];
            });
          };
          reader.readAsDataURL(file);
          return prev; // return same ref — actual append happens in onload
        });
      }
    }
    // Only prevent default if clipboard contained images (to avoid duplicate text paste)
    if (hasImage) e.preventDefault();
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }

  function removeItem(id: number) {
    setZoteroItems((prev) => prev.filter((item) => item.id !== id));
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  function handleRemoveQuote(id: string) {
    setQuotes((prev) => prev.filter((q) => q.id !== id));
  }

  // On mount, drain any buffered quotes from Jotai atom (H2: handles unmounted ChatInput)
  useEffect(() => {
    const store = getStore();
    if (!store) return;
    try {
      const pending = store.get(pendingQuotesAtom);
      if (pending?.length) {
        setQuotes((prev) => {
          const merged = [...prev];
          for (const q of pending) {
            if (!merged.some((m) => m.text === q.text && m.page === q.page && m.itemId === q.itemId)) {
              merged.push(q);
            }
          }
          return merged;
        });
        store.set(pendingQuotesAtom, []);
      }
    } catch {}
  }, []);

  // Listen for PDF text selection quote badges
  useEffect(() => {
    function handleQuoteSelected(e: Event) {
      const quote = (e as CustomEvent).detail as QuoteData;
      if (!quote?.text) return;
      setQuotes((prev) => {
        // Dedup: skip if same text + page + itemId already exists (H3)
        if (prev.some((q) => q.text === quote.text && q.page === quote.page && q.itemId === quote.itemId)) return prev;
        return [...prev, quote];
      });
    }

    window.addEventListener('leadero:quoteSelected', handleQuoteSelected);
    return () => window.removeEventListener('leadero:quoteSelected', handleQuoteSelected);
  }, []);

  // Listen for Zotero item drag events from the outer window (backward compat)
  useEffect(() => {
    function handleItemDrop(e: CustomEvent) {
      const itemIds: number[] = e.detail;
      if (itemIds && itemIds.length > 0) {
        handleDropZoteroItems(itemIds);
      }
    }

    window.addEventListener('leadero:itemDrop' as any, handleItemDrop as EventListener);
    return () => {
      window.removeEventListener('leadero:itemDrop' as any, handleItemDrop as EventListener);
    };
  }, [handleDropZoteroItems]);

  const totalAttachments = quotes.length + images.length + zoteroItems.length + files.length;
  const hasAttachments = totalAttachments > 0;

  return (
    <>
      {/* Attachments — outside the input container */}
      {hasAttachments && (
        <div className="attachment-preview-area">
          {quotes.map((q) => (
            <QuoteChip key={q.id} quote={q} onRemove={handleRemoveQuote} onNavigate={(quote) => {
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
        {!isExecuting && text.length === 0 && zoteroItems.length === 0 && files.length === 0 && quotes.length === 0 && (
          <ActionSuggestions
            selectedItemCount={zoteroItems.length}
            onAction={(prompt) => { setText(prompt); textareaRef.current?.focus(); }}
          />
        )}
        <div className="chat-input-body">
        <textarea
          ref={textareaRef}
          className="chat-input"
          placeholder={isExecuting
            ? 'Type to steer the agent...'
            : (location === 'reader' ? getString('chat-input-placeholder-reader') : getString('chat-input-placeholder'))}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            slashMenu.handleChange(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={false}
          rows={3}
        />
        {/* Slash Menu */}
        <SlashMenu
          isOpen={slashMenu.isOpen}
          position={slashMenu.position}
          query={slashMenu.query}
          onSelect={(prompt) => {
            slashMenu.handleDismiss();
            if (prompt.startsWith('/') && !prompt.endsWith(' ')) {
              // Self-contained slash commands (e.g. /help, /clear) — send immediately
              onSend(prompt);
              setText('');
            } else {
              // Incomplete slash commands needing input (e.g. /research <topic>)
              // or regular prompts — insert into textarea for user to complete
              setText(prompt);
              textareaRef.current?.focus();
            }
          }}
          onDismiss={slashMenu.handleDismiss}
        />
        {/* Floating buttons inside input */}
        <div className="chat-input-float">
          {!isExecuting && (
            <div
              className="attachment-btn"
              onClick={() => sendToBackend('executeUndo', { sessionId })}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sendToBackend('executeUndo', { sessionId }); } }}
              role="button"
              tabIndex={0}
              title="Undo"
              aria-label="Undo"
            >
              <UndoIcon size={16} />
            </div>
          )}
          {onAttachItems && (
            <div
              className="attachment-btn"
              onClick={onAttachItems}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAttachItems(); } }}
              role="button"
              tabIndex={0}
              title="Attach"
              aria-label="Attach"
            >
              <FileUpIcon size={16} />
            </div>
          )}
          {isExecuting ? (
            <>
              {onSteer && text.trim() && (
                <div
                  className="send-btn steer ready"
                  onClick={handleSend}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSend(); } }}
                  role="button"
                  tabIndex={0}
                  title="Send steering"
                  aria-label="Send steering"
                >
                  <SendIcon size={16} />
                </div>
              )}
              <div
                className="send-btn stop"
                onClick={onCancel}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onCancel(); } }}
                role="button"
                tabIndex={0}
                title="Stop"
                aria-label="Stop"
              >
                <StopIcon size={16} />
              </div>
            </>
          ) : (
            <div
              className={`send-btn${!text.trim() && quotes.length === 0 ? ' disabled' : ''}${text.trim() || quotes.length > 0 ? ' ready' : ''}`}
              onClick={handleSend}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSend(); } }}
              role="button"
              tabIndex={text.trim() || quotes.length > 0 ? 0 : -1}
              title={getString('chat-input-send')}
              aria-label={getString('chat-input-send')}
            >
              <SendIcon size={16} />
            </div>
          )}
        </div>
        </div>
      </div>
    </>
  );
}
