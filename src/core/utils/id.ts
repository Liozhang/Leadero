/**
 * Shared ID generation utility.
 * All modules should use this instead of ad-hoc implementations.
 */

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
