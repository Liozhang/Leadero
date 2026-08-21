/** Extracted from ChatInput.tsx */
import { useState, useRef, useCallback, useEffect } from 'react';
import { useAtomValue, useSetAtom, useAtom } from 'jotai';
import {
  zoteroSelectionAtom,
  zoteroCollectionAtom,
  addToastAtom,
  type ZoteroCollectionContext,
} from '../../atoms/chat';
import { pendingQuotesAtom } from '../../atoms/reader';
import { runningInIframe } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import { useDragDrop, type DragType } from '../../hooks/useDragDrop';
import type { ImageAttachment, ZoteroItemAttachment, FileAttachment } from './AttachmentPreview';
import type { QuoteData } from '../../types/quote';

const MAX_IMAGES = 4;
const MAX_TEXT_FILE_SIZE = 100_000; // 100KB limit for dropped text files

export interface UseInputAttachmentsResult {
  images: ImageAttachment[];
  zoteroItems: ZoteroItemAttachment[];
  files: FileAttachment[];
  quotes: QuoteData[];
  newQuoteIds: Set<string>;
  activeCollection: ZoteroCollectionContext | null;
  imagesLoading: boolean;
  itemsLoading: boolean;
  imageSlotsUsed: React.MutableRefObject<number>;
  pendingImageCount: React.MutableRefObject<number>;
  zoteroSelBufferRef: React.MutableRefObject<ZoteroItemAttachment[]>;
  dismissedItemIdsRef: React.MutableRefObject<Set<number>>;
  setText: React.Dispatch<React.SetStateAction<string>>;
  setImages: React.Dispatch<React.SetStateAction<ImageAttachment[]>>;
  setZoteroItems: React.Dispatch<React.SetStateAction<ZoteroItemAttachment[]>>;
  setFiles: React.Dispatch<React.SetStateAction<FileAttachment[]>>;
  setQuotes: React.Dispatch<React.SetStateAction<QuoteData[]>>;
  setNewQuoteIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setActiveCollection: React.Dispatch<React.SetStateAction<ZoteroCollectionContext | null>>;
  setImagesLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingQuotes: React.Dispatch<React.SetStateAction<QuoteData[]>>;
  setZoteroSelection: ReturnType<typeof useSetAtom<typeof zoteroSelectionAtom>>;
  removeImage: (index: number) => void;
  removeItem: (id: number) => void;
  removeFile: (index: number) => void;
  addFilePaths: (paths: string[], names: string[], sizes: number[]) => void;
  handleRemoveQuote: (id: string) => void;
  handlePaste: (e: React.ClipboardEvent) => void;
  drag: {
    isDragging: boolean;
    dragType: DragType;
    dragItemCount: number;
    handlers: ReturnType<typeof useDragDrop>['handlers'];
  };
}

/**
 * Encapsulates attachment state and handlers (images, zotero items, files, quotes, collection).
 * Side-effects: drag-drop, paste, zotero selection sync, pending quotes drain, PDF quote events.
 */
export function useInputAttachments(
  setText: React.Dispatch<React.SetStateAction<string>>,
): UseInputAttachmentsResult {
  const [images, setImages] = useState<ImageAttachment[]>([]);
  const [zoteroItems, setZoteroItems] = useState<ZoteroItemAttachment[]>([]);
  const [files, setFiles] = useState<FileAttachment[]>([]);
  const [quotes, setQuotes] = useState<QuoteData[]>([]);
  const [newQuoteIds, setNewQuoteIds] = useState<Set<string>>(new Set());

  const [pendingQuotes, setPendingQuotes] = useAtom(pendingQuotesAtom);
  const addToast = useSetAtom(addToastAtom);

  // Track pending image reads so we can disable send while images are loading
  const pendingImageCount = useRef(0);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [itemsLoading, setItemsLoading] = useState(false);

  // Pre-reserve image slots to prevent over-limit from async FileReader
  const imageSlotsUsed = useRef(0);

  // Auto-sync: Zotero selection replaces zoteroItems (empty → clear)
  // Uses a ref buffer to avoid losing selections from rapid updates
  const zoteroSelection = useAtomValue(zoteroSelectionAtom);
  const setZoteroSelection = useSetAtom(zoteroSelectionAtom);
  const zoteroSelBufferRef = useRef<ZoteroItemAttachment[]>([]);
  // Track items the user explicitly dismissed (clicked X) — user intent takes priority over selection sync
  const dismissedItemIdsRef = useRef<Set<number>>(new Set());

  const zoteroCollection = useAtomValue(zoteroCollectionAtom);
  const [activeCollection, setActiveCollection] = useState<ZoteroCollectionContext | null>(null);

  useEffect(() => {
    // Clear the atom so the same selection doesn't re-trigger
    setZoteroSelection([]);
    if (zoteroSelection.length === 0) {
      // Empty selection: flush buffer + clear stale items + reset dismissed
      zoteroSelBufferRef.current = [];
      dismissedItemIdsRef.current.clear();
      setZoteroItems([]);
      return;
    }
    const newItems = zoteroSelection.map((s) => ({
      id: s.id,
      title: s.title,
      creators: '',
      year: '',
      itemType: s.itemType,
    }));
    zoteroSelBufferRef.current.push(...newItems);
  }, [zoteroSelection, setZoteroSelection]);

  // Flush buffered zotero selections into state (batched, replace by id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const buffer = zoteroSelBufferRef.current;
    if (buffer.length === 0) return;
    zoteroSelBufferRef.current = [];
    const dismissed = dismissedItemIdsRef.current;
    setZoteroItems((prev) => {
      const incomingIds = new Set(buffer.map((s) => s.id));
      // Remove items no longer in selection, add new ones
      const kept = prev.filter((i) => incomingIds.has(i.id));
      const newOnes = buffer.filter((s) => !kept.some((k) => k.id === s.id) && !dismissed.has(s.id));
      return newOnes.length > 0 ? [...kept, ...newOnes] : kept;
    });
  });

  // Sync collection context from atom to local state
  useEffect(() => {
    if (zoteroCollection) {
      setActiveCollection(zoteroCollection);
    }
  }, [zoteroCollection]);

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

  // 数据源文件入口：通过文件选择器选的绝对路径文件（CSV/JSON/TXT 等）
  const addFilePaths = useCallback((paths: string[], names: string[], sizes: number[]) => {
    setFiles((prev) => {
      const newFiles: FileAttachment[] = paths.map((p, i) => ({
        name: names[i],
        size: sizes[i],
        type: 'other', // 后续可扩展识别 csv/json/txt
        path: p,
      }));
      return [...prev, ...newFiles];
    });
  }, [setFiles]);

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
  }, [addToast, setText]);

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
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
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

  // Drain any buffered quotes from Jotai atom on mount and when atom changes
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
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

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
    imageSlotsUsed.current = Math.max(0, imageSlotsUsed.current - 1);
  }

  function removeItem(id: number) {
    dismissedItemIdsRef.current.add(id);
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

  return {
    images,
    zoteroItems,
    files,
    quotes,
    newQuoteIds,
    activeCollection,
    imagesLoading,
    itemsLoading,
    imageSlotsUsed,
    pendingImageCount,
    zoteroSelBufferRef,
    dismissedItemIdsRef,
    setText,
    setImages,
    setZoteroItems,
    setFiles,
    setQuotes,
    setNewQuoteIds,
    setActiveCollection,
    setImagesLoading,
    setPendingQuotes,
    setZoteroSelection,
    removeImage,
    removeItem,
    removeFile,
    addFilePaths,
    handleRemoveQuote,
    handlePaste,
    drag: {
      isDragging,
      dragType,
      dragItemCount,
      handlers: dragHandlers,
    },
  };
}
