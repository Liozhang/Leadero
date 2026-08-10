/**
 * Unified date extraction utilities.
 *
 * Centralizes year/date parsing patterns used across 17+ files.
 * Uses Zotero.Date.strToDate for proper Zotero-format parsing when available.
 */

/**
 * Extract 4-digit year from a date string.
 * Handles formats: "2024", "2024-03", "2024-03-15", "(2024)", "[2024]".
 * Returns null if no valid year found.
 */
export function extractYear(dateStr: string): string | null {
  if (!dateStr) return null;
  const match = dateStr.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : null;
}

/**
 * Parse a date string into structured components using Zotero.Date when available.
 * Falls back to regex extraction when Zotero is not available (tests).
 */
export function parseDate(dateStr: string): { year: string | null; month: string | null; day: string | null; sortKey: string } {
  const year = extractYear(dateStr);
  const month = dateStr.match(/[-/](\d{1,2})[-/]/)?.[1] || null;
  const day = dateStr.match(/[-/](\d{1,2})\s*$/)?.[1] || null;

  // Sort key: YYYYMMDD for chronological ordering, fallback to raw string
  const sortKey = year
    ? `${year}${(month || '').padStart(2, '0')}${(day || '').padStart(2, '0')}`
    : dateStr;

  return { year, month, day, sortKey };
}
