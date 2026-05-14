/**
 * useDragDrop — Hook for drag-and-drop handling on chat input.
 * Matches beaver-zotero's DragDropWrapper pattern:
 * - Detects Zotero item drags (application/x-moz-item-id, text/x-moz-url)
 * - Detects file drags (images, PDFs, text files)
 * - Visual overlay feedback via state
 * - dragCount handles nested element drag events
 */

import { useState, useCallback, useRef } from 'react';

export type DragType = 'none' | 'image' | 'pdf' | 'text' | 'zotero-item' | 'file';

interface UseDragDropOptions {
  onImages?: (files: File[]) => void;
  onPdfFiles?: (files: File[]) => void;
  onTextFiles?: (files: File[]) => void;
  onFiles?: (files: File[]) => void;
  onZoteroItems?: (itemIds: number[]) => void;
}

interface DragDropResult {
  isDragging: boolean;
  dragType: DragType;
  dragItemCount: number;
  handlers: {
    onDragEnter: (e: React.DragEvent) => void;
    onDragOver: (e: React.DragEvent) => void;
    onDragLeave: (e: React.DragEvent) => void;
    onDrop: (e: React.DragEvent) => void;
  };
}

function detectDragType(e: React.DragEvent): DragType {
  const dt = e.dataTransfer;
  if (!dt) return 'none';

  const types = Array.from(dt.types || []);

  // Zotero item drag detection (same as ChatWindowInitializer)
  const hasZoteroItem = types.some(
    (t) =>
      t === 'application/x-moz-item-id' ||
      t === 'text/x-moz-url' ||
      t === 'application/x-moz-file-promise',
  );
  if (hasZoteroItem) return 'zotero-item';

  // File drag detection
  if (dt.files && dt.files.length > 0) {
    const firstFile = dt.files[0];
    if (firstFile.type.startsWith('image/')) return 'image';
    if (firstFile.type === 'application/pdf') return 'pdf';
    if (
      firstFile.type.startsWith('text/') ||
      firstFile.type === 'application/json' ||
      firstFile.type === 'application/xml'
    )
      return 'text';
    return 'file';
  }

  return 'none';
}

function extractZoteroItemIds(e: React.DragEvent): number[] {
  const dt = e.dataTransfer;
  if (!dt) return [];

  const itemIds: number[] = [];

  // Try application/x-moz-item-id
  const mozItemId = dt.getData('application/x-moz-item-id');
  if (mozItemId) {
    const id = parseInt(mozItemId, 10);
    if (id) itemIds.push(id);
  }

  // Try text/x-moz-url
  if (itemIds.length === 0) {
    const mozUrl = dt.getData('text/x-moz-url');
    if (mozUrl) {
      const match = mozUrl.match(/zotero:\/\/select\/items\/(\d+)/);
      if (match) itemIds.push(parseInt(match[1], 10));
    }
  }

  // Try text/plain
  if (itemIds.length === 0) {
    const text = dt.getData('text/plain');
    if (text) {
      const matches = text.matchAll(/zotero:\/\/select\/items\/(\d+)/g);
      for (const m of matches) {
        itemIds.push(parseInt(m[1], 10));
      }
    }
  }

  return itemIds;
}

function classifyFiles(files: FileList): {
  images: File[];
  pdfs: File[];
  texts: File[];
  others: File[];
} {
  const images: File[] = [];
  const pdfs: File[] = [];
  const texts: File[] = [];
  const others: File[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (file.type.startsWith('image/')) {
      images.push(file);
    } else if (file.type === 'application/pdf') {
      pdfs.push(file);
    } else if (
      file.type.startsWith('text/') ||
      file.type === 'application/json' ||
      file.type === 'application/xml'
    ) {
      texts.push(file);
    } else {
      others.push(file);
    }
  }

  return { images, pdfs, texts, others };
}

export function useDragDrop(options: UseDragDropOptions): DragDropResult {
  const [isDragging, setIsDragging] = useState(false);
  const [dragType, setDragType] = useState<DragType>('none');
  const [dragItemCount, setDragItemCount] = useState(0);
  const dragCountRef = useRef(0);
  // Stable ref so callbacks never go stale — avoids recreating handlers on every render
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCountRef.current += 1;
    const type = detectDragType(e);
    setDragType(type);
    if (type !== 'none') {
      setIsDragging(true);
      const count = e.dataTransfer?.files?.length || 1;
      setDragItemCount(count);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    dragCountRef.current -= 1;
    if (dragCountRef.current <= 0) {
      dragCountRef.current = 0;
      setIsDragging(false);
      setDragType('none');
      setDragItemCount(0);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCountRef.current = 0;
      setIsDragging(false);
      setDragType('none');
      setDragItemCount(0);

      const dt = e.dataTransfer;
      if (!dt) return;
      const opts = optionsRef.current;

      // Zotero items
      const itemIds = extractZoteroItemIds(e);
      if (itemIds.length > 0) {
        opts.onZoteroItems?.(itemIds);
        return;
      }

      // Files
      if (dt.files && dt.files.length > 0) {
        const { images, pdfs, texts, others } = classifyFiles(dt.files);
        if (images.length > 0) opts.onImages?.(images);
        if (pdfs.length > 0) opts.onPdfFiles?.(pdfs);
        if (texts.length > 0) opts.onTextFiles?.(texts);
        if (others.length > 0) opts.onFiles?.(others);
      }
    },
    [],
  );

  return {
    isDragging,
    dragType,
    dragItemCount,
    handlers: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop,
    },
  };
}
