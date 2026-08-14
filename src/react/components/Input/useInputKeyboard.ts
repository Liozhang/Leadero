/** Extracted from ChatInput.tsx */
import { useCallback } from "react";

interface UseInputKeyboardParams {
  text: string;
  setText: React.Dispatch<React.SetStateAction<string>>;
  isExecuting: boolean;
  slashMenuIsOpen: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement>;
  onSteer?: (content: string) => void;
  onSend: () => void;
  navigate: (direction: "up" | "down") => string | null;
  setDraft: (text: string) => void;
}

/**
 * handleKeyDown extracted from ChatInput:
 * - Enter to send (Shift+Enter for newline)
 * - ArrowUp/ArrowDown history navigation when textarea is empty / cursor at start
 * - SlashMenu ArrowUp/ArrowDown bypass
 * - Execution-mode Enter behavior (steer if text present)
 */
export function useInputKeyboard(params: UseInputKeyboardParams) {
  const {
    text,
    setText,
    isExecuting,
    slashMenuIsOpen,
    textareaRef,
    onSteer,
    onSend,
    navigate,
    setDraft,
  } = params;

  return useCallback(
    (e: React.KeyboardEvent) => {
      // SlashMenu captures ArrowUp/ArrowDown/Enter/Escape via capture phase listener.
      // When slashMenu is open, skip all ArrowUp/ArrowDown handling to prevent
      // input history navigation from interfering with menu navigation.
      if (slashMenuIsOpen && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        return;
      }

      if (isExecuting) {
        if (e.key === "Enter" && !e.shiftKey) {
          if (onSteer && text.trim()) {
            e.preventDefault();
            onSend();
          }
          return;
        }
        // Allow arrow keys to pass through for history navigation
      }

      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        // When SlashMenu is open, let its window-level keydown handler process the selection.
        if (slashMenuIsOpen) return;
        onSend();
        return;
      }

      // Unified history navigation: only when textarea is empty or cursor at start
      if (
        e.key === "ArrowUp" &&
        textareaRef.current &&
        textareaRef.current.value.length === 0
      ) {
        e.preventDefault();
        const entry = navigate("up");
        if (entry !== null) setText(entry);
        return;
      }
      // History navigation when the cursor is at the very start. UX-L5: only
      // enter history when the content is single-line — on multi-line text the
      // user almost certainly means to move the caret, and replacing the whole
      // input with a history entry would destroy their draft.
      if (
        e.key === "ArrowUp" &&
        textareaRef.current?.selectionStart === 0 &&
        textareaRef.current.selectionEnd === 0 &&
        !textareaRef.current.value.includes("\n")
      ) {
        e.preventDefault();
        setDraft(text);
        const entry = navigate("up");
        if (entry !== null) setText(entry);
        return;
      }
      if (
        e.key === "ArrowDown" &&
        textareaRef.current &&
        textareaRef.current.value.length === 0
      ) {
        e.preventDefault();
        const entry = navigate("down");
        if (entry !== null) setText(entry);
        return;
      }
    },
    [
      text,
      setText,
      isExecuting,
      slashMenuIsOpen,
      textareaRef,
      onSteer,
      onSend,
      navigate,
      setDraft,
    ],
  );
}
