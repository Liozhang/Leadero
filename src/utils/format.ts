/**
 * Unified byte-size formatter.
 *
 * Replaces scattered local formatBytes implementations in:
 *  - core/cache/AICache.ts (private)
 *  - core/sync/WebDAVBackupManager.ts (exported, re-export kept for back-compat)
 *  - core/attachments/AttachmentConverter.ts (method)
 *
 * Handles bytes === 0 explicitly and supports up to GB.
 */

export function formatBytes(bytes: number, spaced: boolean = true): string {
  if (bytes === 0) return spaced ? '0 B' : '0B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = bytes / Math.pow(k, i);
  const formatted = val.toFixed(1);
  return spaced ? `${formatted} ${sizes[i]}` : `${formatted}${sizes[i]}`;
}
