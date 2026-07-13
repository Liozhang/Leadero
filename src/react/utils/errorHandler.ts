/**
 * Unified UI error handler.
 *
 * Consolidates the repeated pattern of:
 *   Zotero.debug(...) + friendlyErrorMessage + addToastAtom
 *
 * Usage:
 *   // Toast + return error string for banner/state
 *   catch (e) {
 *     const msg = handleUiError(e);
 *     setError(msg);
 *   }
 *
 *   // Silent — no toast, caller handles display
 *   catch (e) {
 *     const msg = handleUiError(e, { silent: true });
 *     setError(msg);
 *   }
 *
 *   // Custom toast message
 *   catch (e) {
 *     handleUiError(e, { toast: getString('custom-key') });
 *   }
 *
 * Decision rule for when to use which option:
 *   - Default (no opts): transient error, toast is enough
 *   - { silent: true }: error will be shown via ErrorBanner or other persistent UI
 *   - { toast: custom }: error has a specific, actionable message
 */

import { getStore } from '../store';
import { addToastAtom } from '../atoms/chat';
import { getString, friendlyErrorMessage } from '../utils/locale';

export interface HandleUiErrorOptions {
  /** Custom toast message (default: friendlyErrorMessage of the error) */
  toast?: string;
  /** Toast severity (default: 'error') */
  severity?: 'info' | 'success' | 'warning' | 'error';
  /** Toast duration in ms (default: 5000) */
  duration?: number;
  /** Suppress toast — caller handles display */
  silent?: boolean;
}

/**
 * Normalize error → debug log → optional toast → return error string.
 *
 * @returns The human-readable error message for the caller to use
 *   (e.g., setError state, ErrorBanner message, etc.)
 */
export function handleUiError(error: unknown, opts: HandleUiErrorOptions = {}): string {
  const errMsg = error instanceof Error ? error.message : String(error);
  Zotero.debug(`[Leadero] ${errMsg}`);

  if (!opts.silent) {
    const message = opts.toast ?? friendlyErrorMessage(errMsg);
    getStore().set(addToastAtom, {
      message,
      severity: opts.severity ?? 'error',
      duration: opts.duration ?? 5000,
    });
  }

  return errMsg;
}
