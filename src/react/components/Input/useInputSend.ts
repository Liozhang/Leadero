/** Extracted from ChatInput.tsx */
import { useCallback } from 'react';
import type { ImageAttachment, ZoteroItemAttachment, FileAttachment } from './AttachmentPreview';
import type { QuoteData } from '../../hooks/useReaderTextSelection';
import type { SendOptions } from '../../../types/chat';
import type { ZoteroCollectionContext } from '../../atoms/chat';

interface UseInputSendParams {
  text: string;
  setText: React.Dispatch<React.SetStateAction<string>>;
  quotes: QuoteData[];
  images: ImageAttachment[];
  zoteroItems: ZoteroItemAttachment[];
  files: FileAttachment[];
  activeCollection: ZoteroCollectionContext | null;
  imagesLoading: boolean;
  isExecuting: boolean;
  onSend: (content: string, options?: SendOptions) => void;
  onSteer?: (content: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  slashMenuClose: () => void;
  slashMenuIsOpen: boolean;
  addHistory: (entry: string) => void;
  resetHistoryIndex: () => void;
  setImages: React.Dispatch<React.SetStateAction<ImageAttachment[]>>;
  setZoteroItems: React.Dispatch<React.SetStateAction<ZoteroItemAttachment[]>>;
  setFiles: React.Dispatch<React.SetStateAction<FileAttachment[]>>;
  setQuotes: React.Dispatch<React.SetStateAction<QuoteData[]>>;
  setNewQuoteIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setActiveCollection: React.Dispatch<React.SetStateAction<ZoteroCollectionContext | null>>;
  setImagesLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingQuotes: React.Dispatch<React.SetStateAction<QuoteData[]>>;
  setZoteroSelection: (value: never[]) => void;
  setSelectedPromptId: (id: string | undefined) => void;
  imageSlotsUsed: React.MutableRefObject<number>;
  pendingImageCount: React.MutableRefObject<number>;
}

/**
 * handleSend: assembles attachments, calls onSend/onSteer, resets all input state.
 * Returns a stable callback.
 */
export function useInputSend(params: UseInputSendParams) {
  const {
    text,
    setText,
    quotes,
    images,
    zoteroItems,
    files,
    activeCollection,
    imagesLoading,
    isExecuting,
    onSend,
    onSteer,
    textareaRef,
    slashMenuClose,
    slashMenuIsOpen,
    addHistory,
    resetHistoryIndex,
    setImages,
    setZoteroItems,
    setFiles,
    setQuotes,
    setNewQuoteIds,
    setActiveCollection,
    setImagesLoading,
    setPendingQuotes,
    setZoteroSelection,
    setSelectedPromptId,
    imageSlotsUsed,
    pendingImageCount,
  } = params;

  return useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed && quotes.length === 0) return;
    if (imagesLoading) return; // Don't send while images are still loading
    if (isExecuting && onSteer) {
      onSteer(trimmed);
      setText('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      return;
    }

    if (slashMenuIsOpen) slashMenuClose();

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
      if (file.path) {
        // 新链路：通过文件选择器选的，有绝对路径
        attachments.push({
          type: 'file-path' as any,
          content: file.path, // ⚠️ content 是路径，不是文件名
          name: file.name,
        });
      } else {
        // 旧链路：拖拽的 PDF/TXT（保留原行为）
        attachments.push({
          type: file.type,
          content: file.name,
          name: file.name,
        });
      }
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
    addHistory(trimmed);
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
    resetHistoryIndex();

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }, [
    text,
    quotes,
    images,
    zoteroItems,
    files,
    activeCollection,
    imagesLoading,
    isExecuting,
    onSend,
    onSteer,
    setText,
    textareaRef,
    slashMenuIsOpen,
    slashMenuClose,
    addHistory,
    resetHistoryIndex,
    setImages,
    setZoteroItems,
    setFiles,
    setQuotes,
    setNewQuoteIds,
    setActiveCollection,
    setImagesLoading,
    setPendingQuotes,
    setZoteroSelection,
    setSelectedPromptId,
    imageSlotsUsed,
    pendingImageCount,
  ]);
}
