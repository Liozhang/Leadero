/**
 * useSlashMenu — Hook for slash command menu in textarea.
 * Detects "/" at the start of input, manages open/close/filter state.
 */

import { useState, useCallback, useRef } from 'react';

interface SlashMenuState {
  isOpen: boolean;
  position: { top: number; left: number };
  query: string;
}

export function useSlashMenu(textareaRef: React.RefObject<HTMLTextAreaElement | null>) {
  const [state, setState] = useState<SlashMenuState>({
    isOpen: false,
    position: { top: 0, left: 0 },
    query: '',
  });
  const slashStartRef = useRef(0);

  const handleChange = useCallback((value: string, cursorPos: number) => {
    // Check if "/" is at the start of input or after a space
    if (value.startsWith('/')) {
      const query = value.substring(1);
      slashStartRef.current = 0;
      setState({
        isOpen: query.length < 30,
        position: getPosition(textareaRef),
        query,
      });
    } else {
      // Check for "/ " pattern anywhere
      const lastSlash = value.lastIndexOf('/ ', cursorPos - 1);
      if (lastSlash >= 0 && cursorPos > lastSlash + 1) {
        const query = value.substring(lastSlash + 1, cursorPos).replace(/^\/\s*/, '');
        if (query.length < 30 && !query.includes(' ')) {
          slashStartRef.current = lastSlash;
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

  const handleSelect = useCallback((prompt: string) => {
    setState({ isOpen: false, position: { top: 0, left: 0 }, query: '' });
    if (textareaRef.current) {
      textareaRef.current.value = '';
      // Dispatch input event for React to pick up
      textareaRef.current.dispatchEvent(new Event('input', { bubbles: true }));
    }
    // Return the prompt for the parent to use
    return prompt;
  }, [textareaRef]);

  const handleDismiss = useCallback(() => {
    setState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  return { ...state, handleChange, handleSelect, handleDismiss };
}

function getPosition(ref: React.RefObject<HTMLTextAreaElement | null>): { top: number; left: number } {
  if (!ref.current) return { top: 0, left: 0 };
  const rect = ref.current.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
  };
}
