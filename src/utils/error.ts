/**
 * Shared error-to-message utility.
 * Normalizes a thrown value (Error / string / unknown) to a string message,
 * replacing the scattered `e.message || String(e)` and
 * `e instanceof Error ? e.message : String(e)` idioms.
 */
export function toErrorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  return String(e);
}
