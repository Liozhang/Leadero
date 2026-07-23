/**
 * useSlashMenu — Hook for slash command menu in textarea.
 * Detects "/" at the start of input, manages open/close/filter state.
 *
 * Commands marked `acceptsArgument` in slashCommands.ts (e.g. `/research`)
 * close the menu on space but are tracked via `activeCommand` so callers can
 * know the user is composing arguments for a known command.
 */

import { useState, useCallback, useRef } from "react";
import { findSlashCommand } from "../components/Input/slashCommands";

interface SlashMenuState {
  isOpen: boolean;
  position: { bottom: number; left: number };
  query: string;
  /** The slash command the user is currently composing, if any. Set when the
   *  input matches a known command token (e.g. `/research`); cleared when the
   *  user deletes back past the `/` or types an unknown command. */
  activeCommand: string | null;
}

export function useSlashMenu(
  textareaRef: React.RefObject<HTMLTextAreaElement | null>,
) {
  const [state, setState] = useState<SlashMenuState>({
    isOpen: false,
    position: { bottom: 0, left: 0 },
    query: "",
    activeCommand: null,
  });
  const slashStartRef = useRef(0);

  const handleChange = useCallback(
    (value: string, cursorPos: number) => {
      // Check if "/" is at the start of input or after a space
      if (value.startsWith("/")) {
        const query = value.substring(1);
        slashStartRef.current = 0;
        if (query.includes(" ")) {
          // User is typing command arguments — close menu so Enter can send.
          // Record the active command so callers can detect argument-accepting
          // commands (e.g. to suppress auto-send or show a hint).
          const def = findSlashCommand(value);
          setState((prev) =>
            prev.isOpen || prev.activeCommand !== (def?.command ?? null)
              ? { ...prev, isOpen: false, activeCommand: def?.command ?? null }
              : prev,
          );
        } else {
          const def = findSlashCommand(`${value} `); // trailing space to satisfy the regex
          setState({
            isOpen: query.length < 30,
            position: getPosition(textareaRef),
            query,
            activeCommand: def?.command ?? null,
          });
        }
      } else {
        // Only match "/ " at line start or after whitespace — avoid matching URLs/paths
        const beforeCursor = value.substring(0, cursorPos);
        const lineStart = beforeCursor.lastIndexOf("\n") + 1;
        const textOnLine = beforeCursor.substring(lineStart);
        const slashMatch = textOnLine.match(/(?:^|\s)\/(\S*)$/);
        if (slashMatch && slashMatch.index !== undefined) {
          const query = slashMatch[1];
          if (query.length < 30 && query.length > 0 && !query.includes(" ")) {
            const absolutePos =
              lineStart +
              slashMatch.index +
              (textOnLine[slashMatch.index] === " " ? 2 : 1);
            slashStartRef.current = absolutePos;
            const def = findSlashCommand(`/${query} `);
            setState({
              isOpen: true,
              position: getPosition(textareaRef),
              query,
              activeCommand: def?.command ?? null,
            });
            return;
          }
        }
        setState((prev) =>
          prev.isOpen || prev.activeCommand !== null
            ? { ...prev, isOpen: false, activeCommand: null }
            : prev,
        );
      }
    },
    [textareaRef],
  );

  const handleDismiss = useCallback(() => {
    setState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  return { ...state, handleChange, handleDismiss };
}

function getPosition(ref: React.RefObject<HTMLTextAreaElement | null>): {
  bottom: number;
  left: number;
} {
  if (!ref.current) return { bottom: 0, left: 0 };
  const rect = ref.current.getBoundingClientRect();
  const parent = ref.current.closest(".chat-input-body");
  if (parent) {
    const parentRect = parent.getBoundingClientRect();
    return {
      bottom: parentRect.bottom - rect.top + 4,
      left: rect.left - parentRect.left,
    };
  }
  return { bottom: 0, left: rect.left };
}
