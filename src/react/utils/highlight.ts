/**
 * Highlight utility — wraps search query matches in <mark> tags.
 * Used by MarkdownRenderer and plain-text rendering for in-conversation search.
 */

/**
 * Escape special regex characters in a string.
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Highlight all occurrences of `query` in `text` by wrapping them in <mark> tags.
 * Returns the original text unchanged if query is empty.
 *
 * This function operates on plain text, not HTML. It is designed to be used
 * BEFORE markdown rendering (on the raw content) or on plain text nodes.
 */
export function highlightText(text: string, query: string): string {
  if (!query || !text) return text;
  const escaped = escapeRegex(query);
  return text.replace(new RegExp(`(${escaped})`, 'gi'), '<mark class="leadero-search-highlight">$1</mark>');
}

/**
 * Count the number of matches of `query` in `text` (case-insensitive).
 */
export function countMatches(text: string, query: string): number {
  if (!query || !text) return 0;
  const escaped = escapeRegex(query);
  const matches = text.match(new RegExp(escaped, 'gi'));
  return matches ? matches.length : 0;
}
