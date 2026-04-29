/**
 * Cross-environment clipboard hook.
 * Tries Zotero.Clipboard → navigator.clipboard → textarea fallback.
 */

import { useCallback } from 'react';

export function useClipboard() {
  const copy = useCallback(async (text: string): Promise<boolean> => {
    // Strategy 1: Zotero clipboard
    try {
      const zotero = (window as any).Zotero;
      if (zotero?.Clipboard?.copy) {
        zotero.Clipboard.copy(text);
        return true;
      }
    } catch {
      // Not in Zotero context
    }

    // Strategy 2: Navigator clipboard API
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Clipboard API may fail in non-secure contexts
    }

    // Strategy 3: Hidden textarea fallback
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }, []);

  return { copy };
}
