/**
 * Shared utility functions for chat sub-modules.
 *
 * Extracted from ChatWindow.ts to avoid duplication across
 * SessionManager, InputController, MessageRenderer, etc.
 */

import Icons, { IconName } from "../../utils/icons";
import { getString, formatRelativeTime } from "../../utils/locale";

/**
 * Escape text for safe HTML insertion.
 * Uses DOM-based escaping when a document context is available,
 * falls back to regex replacement otherwise.
 */
export function escapeHtml(text: string, doc?: Document): string {
  if (doc) {
    const div = doc.createElement("div");
    div.textContent = text;
    return div.innerHTML as string;
  }
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Get SVG avatar icon for a message role.
 */
export function getRoleAvatar(role: string): string {
  switch (role) {
    case "user":
      return Icons.get(IconName.User, { size: 16 });
    case "assistant":
      return Icons.get(IconName.Bot, { size: 16 });
    case "error":
      return Icons.get(IconName.AlertCircle, { size: 16 });
    default:
      return Icons.get(IconName.Message, { size: 16 });
  }
}

/**
 * Get localized display name for a message role.
 */
export function getRoleName(role: string): string {
  switch (role) {
    case "user":
      return getString("chat-msg-role-user");
    case "assistant":
      return getString("chat-msg-role-assistant");
    case "system":
      return getString("chat-msg-role-system");
    case "error":
      return getString("chat-msg-role-error");
    default:
      return role;
  }
}

/**
 * Format a timestamp for display.
 * Delegates to the locale-aware `formatRelativeTime` for consistent i18n.
 */
export function formatTime(timestamp: number): string {
  return formatRelativeTime(timestamp);
}
