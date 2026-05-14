/**
 * useSlashMenu — Hook for slash command menu in textarea.
 * Detects "/" at the start of input, manages open/close/filter state.
 */

import { useState, useCallback, useRef } from 'react';

interface SlashMenuState {
  isOpen: boolean;
  position: { bottom: number; left: number };
  query: string;
}

export function useSlashMenu(textareaRef: React.RefObject<HTMLTextAreaElement | null>) {
  const [state, setState] = useState<SlashMenuState>({
    isOpen: false,
    position: { bottom: 0, left: 0 },
    query: '',
  });
  const slashStartRef = useRef(0);

  const handleChange = useCallback((value: string, cursorPos: number) => {
    // Check if "/" is at the start of input or after a space
    if (value.startsWith('/')) {
      const query = value.substring(1);
      slashStartRef.current = 0;
      if (query.includes(' ')) {
        // User is typing command arguments — close menu so Enter can send
        setState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
      } else {
        setState({
          isOpen: query.length < 30,
          position: getPosition(textareaRef),
          query,
        });
      }
    } else {
      // Only match "/ " at line start or after whitespace — avoid matching URLs/paths
      const beforeCursor = value.substring(0, cursorPos);
      const lineStart = beforeCursor.lastIndexOf('\n') + 1;
      const textOnLine = beforeCursor.substring(lineStart);
      const slashMatch = textOnLine.match(/(?:^|\s)\/(\S*)$/);
      if (slashMatch && slashMatch.index !== undefined) {
        const query = slashMatch[1];
        if (query.length < 30 && query.length > 0 && !query.includes(' ')) {
          const absolutePos = lineStart + slashMatch.index + (textOnLine[slashMatch.index] === ' ' ? 2 : 1);
          slashStartRef.current = absolutePos;
          setState({
            isOpen: true,
            position: getPosition(textareaRef),
            query,
          });
          return;
        }
      }
      setState((prev) => (prev.isOpen ? { ...prev, isOpen: false } : prev));
    }
  }, [textareaRef]);

  const handleDismiss = useCallback(() => {
    setState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  return { ...state, handleChange, handleDismiss };
}

function getPosition(ref: React.RefObject<HTMLTextAreaElement | null>): { bottom: number; left: number } {
  if (!ref.current) return { bottom: 0, left: 0 };
  const rect = ref.current.getBoundingClientRect();
  const parent = ref.current.closest('.chat-input-body');
  if (parent) {
    const parentRect = parent.getBoundingClientRect();
    return {
      bottom: parentRect.bottom - rect.top + 4,
      left: rect.left - parentRect.left,
    };
  }
  return { bottom: 0, left: rect.left };
}
