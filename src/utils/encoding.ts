/**
 * Encoding utilities for Zotero sandbox environment.
 *
 * The Zotero Cu.Sandbox lacks Node.js Buffer, so we provide
 * sandbox-safe alternatives for common encoding operations.
 */

/**
 * Convert Uint8Array to base64 string.
 *
 * Uses btoa() which is available in Zotero's chrome context.
 * For large arrays (>1MB), this may be slow due to string concatenation.
 *
 * @param bytes - Uint8Array to encode
 * @returns Base64 encoded string
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  // Chunk to avoid call stack overflow on very large arrays
  const CHUNK_SIZE = 8192;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}
