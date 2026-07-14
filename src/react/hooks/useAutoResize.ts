/**
 * Hook for auto-resizing textarea.
 * Resets to single line when empty, caps at maxHeight.
 */

import { useCallback, type RefObject } from 'react';

export function useAutoResize(maxHeight: number = 200) {
  const resize = useCallback(
    (textarea: HTMLTextAreaElement | null) => {
      if (!textarea) return;
      textarea.style.height = 'auto';
      const scrollH = textarea.scrollHeight;
      textarea.style.height = Math.min(scrollH, maxHeight) + 'px';
    },
    [maxHeight],
  );

  return { resize };
}
