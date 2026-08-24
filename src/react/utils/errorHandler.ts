/**
 * Unified UI error handler.
 *
 * Consolidates the repeated pattern of:
 *   safeDebug(...) + friendlyErrorMessage
 *
 * Usage:
 *   // Return error string for banner/state
 *   catch (e) {
 *     const msg = handleUiError(e);
 *     setError(msg);
 *   }
 *
 *   // Silent — no notification, caller handles display
 *   catch (e) {
 *     const msg = handleUiError(e, { silent: true });
 *     setError(msg);
 *   }
 *
 * Decision rule for when to use which option:
 *   - { silent: true }: error will be shown via ErrorBanner or other persistent UI
 */

import { friendlyErrorMessage } from '../utils/locale';
import { safeDebug } from "../../utils/logger";

export interface HandleUiErrorOptions {
  /** Suppress toast — caller handles display */
  silent?: boolean;
}

/**
 * Normalize error → debug log → return error string.
 *
 * @returns The human-readable error message for the caller to use
 *   (e.g., setError state, ErrorBanner message, etc.)
 */
export function handleUiError(error: unknown, opts: HandleUiErrorOptions = {}): string {
  const errMsg = error instanceof Error ? error.message : String(error);
  safeDebug(`[Leadero] ${errMsg}`);

  return errMsg;
}
