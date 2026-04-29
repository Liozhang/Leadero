/**
 * ChatInput — Full input with textarea, attachments, drag-drop, history, keyboard shortcuts.
 * Matches beaver-zotero's InputArea pattern with DragDropWrapper integration.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAtomValue } from 'jotai';
import { isExecutingAtom, activeSessionIdAtom } from '../../atoms/chat';
import { useAutoResize } from '../../hooks/useAutoResize';
import { useInputHistory } from '../../hooks/useInputHistory';
import { useDragDrop } from '../../hooks/useDragDrop';
import { SendIcon, StopIcon } from '../../utils/icons';
import { AttachmentPreview } from './AttachmentPreview';
import { ActionSuggestions } from './ActionSuggestions';
import { DragDropOverlay } from './DragDropOverlay';
import { SlashMenu } from './SlashMenu';
import { useSlashMenu } from '../../hooks/useSlashMenu';
import type { ImageAttachment, ZoteroItemAttachment, FileAttachment } from './AttachmentPreview';
import type { SendOptions } from '../../../types/chat';

export interface ChatInputProps {
  onSend: (content: string, options?: SendOptions) => void;
  onCancel: () => void;
  onAttachItems?: () => void;
}

const MAX_IMAGES = 4;

export function ChatInput({ onSend, onCancel, onAttachItems }: ChatInputProps) {
  const [text, setText] = useState('');
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [zoteroItems, setZoteroItems] = useState<ZoteroItemAttachment[]>([]);
  const [files, setFiles] = useState<FileAttachment[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { resize } = useAutoResize(120);
  const { navigate, add, setDraft, resetIndex } = useInputHistory();
  const isExecuting = useAtomValue(isExecutingAtom);
  const sessionId = useAtomValue(activeSessionIdAtom);
  const slashMenu = useSlashMenu(textareaRef);

  // Drag-drop handling
  const handleDropImages = useCallback((newImages: File[]) => {
    setImages((prev) => {
      const remaining = MAX_IMAGES - prev.length;
      const toAdd = newImages.slice(0, remaining);
      return [...prev, ...toAdd.map((f) => {
        const reader = new FileReader();
        reader.readAsDataURL(f);
        return { dataUrl: '', name: f.name };
      })];
    });
    // Since FileReader is async, we need to handle it properly
    newImages.slice(0, MAX_IMAGES - images.length).forEach((file) => {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          setImages((prev) => [...prev, { dataUrl: reader.result as string, name: file.name }]);
        };
        reader.readAsDataURL(file);
      }
    });
  }, [images.length]);

  const handleDropPdfFiles = useCallback((pdfFiles: File[]) => {
    setFiles((prev) => [
      ...prev,
      ...pdfFiles.map((f) => ({ name: f.name, size: f.size, type: 'pdf' as const })),
    ]);
  }, []);

  const handleDropTextFiles = useCallback((textFiles: File[]) => {
    textFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const content = reader.result as string;
        setText((prev) => prev + (prev ? '\n\n' : '') + content);
      };
      reader.readAsText(file);
    });
  }, []);

  const handleDropZoteroItems = useCallback((itemIds: number[]) => {
    try {
      const api = (window as any).leaderoAPI;
      if (api?.zotero?.getSelectedItems) {
        const items = api.zotero.getSelectedItems();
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
      }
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

  function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || isExecuting) return;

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

    onSend(trimmed, attachments.length > 0 ? { attachments } : undefined);
    add(trimmed);
    setText('');
    setImages([]);
    setZoteroItems([]);
    setFiles([]);
    resetIndex();

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (isExecuting) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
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
      setDraft(text);
      const entry = navigate('up');
      if (entry !== null) setText(entry);
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (const item of items) {
      if (item.type.startsWith('image/') && images.length < MAX_IMAGES) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = () => {
          setImages((prev) => [...prev, { dataUrl: reader.result as string, name: file.name }]);
        };
        reader.readAsDataURL(file);
      }
    }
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

  const hasAttachments = images.length > 0 || zoteroItems.length > 0 || files.length > 0;

  return (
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
      {hasAttachments && (
        <AttachmentPreview
          images={images}
          zoteroItems={zoteroItems}
          files={files}
          onRemoveImage={removeImage}
          onRemoveItem={removeItem}
          onRemoveFile={removeFile}
        />
      )}
      {!isExecuting && text.length === 0 && zoteroItems.length === 0 && files.length === 0 && (
        <ActionSuggestions
          selectedItemCount={zoteroItems.length}
          onAction={(prompt) => { setText(prompt); textareaRef.current?.focus(); }}
        />
      )}
      <div className="chat-input-body">
        <textarea
          ref={textareaRef}
          className="chat-input"
          placeholder={isExecuting ? '' : 'Type a message...'}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            slashMenu.handleChange(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={isExecuting}
          rows={1}
        />
        {/* Slash Menu */}
        <SlashMenu
          isOpen={slashMenu.isOpen}
          position={slashMenu.position}
          query={slashMenu.query}
          onSelect={(prompt) => {
            setText(prompt);
            slashMenu.handleDismiss();
            textareaRef.current?.focus();
          }}
          onDismiss={slashMenu.handleDismiss}
        />
        <div className="chat-input-actions">
          {onAttachItems && (
            <div
              className="attachment-btn"
              onClick={onAttachItems}
              role="button"
              tabIndex={0}
            >
              <span
                style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0 }}
                dangerouslySetInnerHTML={{ __html: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l1.06 1.06a1 1 0 0 0 1.41 0l5.66-5.66a1 1 0 0 0-1.41-1.41l-1.06-1.06a2 2 0 0 0-2.83 0l-4.24 4.24"/></svg>' }}
              />
            </div>
          )}
          <div className="flex-1" />
          <div
            className={`send-btn${isExecuting ? ' stop' : ''}`}
            onClick={isExecuting ? onCancel : handleSend}
            role="button"
            tabIndex={0}
          >
            {isExecuting ? <StopIcon size={16} /> : <SendIcon size={16} />}
          </div>
        </div>
      </div>
    </div>
  );
}
