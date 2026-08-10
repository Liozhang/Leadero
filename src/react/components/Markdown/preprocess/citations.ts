/**
 * Citation preprocessing — convert [[itemId:N]], [[chat:...]], (Author, Year)
 * patterns into HTML <span> citation links before react-markdown parses them.
 *
 * Extracted from MarkdownRenderer.tsx to keep the main file focused on rendering.
 */

import { escapeHtml } from '../../../../utils/escapeHtml';

/**
 * Replace citation patterns with clickable <span class="citation-link"> elements:
 *   - `[[itemId:123]]`, `[[itemId:123:page=5]]`, `[[itemId:123:ann=ABC]]`
 *   - `[[chat:sessionId:timestamp]]`
 *   - `(Author, Year)` (heuristic, skips authors containing digits)
 *
 * Malformed `[[itemId:...]]` payloads are stripped to plain text as a fallback.
 */
export function preprocessCitations(md: string): string {
  let result = md.replace(
    /\[\[itemId:(\d+)(?::([\w=]+))?\]\]/g,
    (_match, itemId: string, extra: string | undefined) => {
      let dataAttrs = `data-item-id="${itemId}"`;
      if (extra) {
        if (extra.startsWith('page=')) {
          dataAttrs += ` data-page-label="${escapeHtml(extra.slice(5))}"`;
        } else if (extra.startsWith('ann=')) {
          dataAttrs += ` data-annotation-key="${escapeHtml(extra.slice(4))}"`;
        }
      }
      return `<span class="citation-link" ${dataAttrs}>[${itemId}]</span>`;
    },
  );

  // Fallback: strip malformed [[itemId:non-digit]] → plain text
  // Keep valid formats (with or without :page=N or :ann=K); strip unknown prefixes but preserve base itemId
  result = result.replace(
    /\[\[itemId:([^\]]+)\]\]/g,
    (_match, inner: string) => /^\d+(?::(page=\w+|ann=\w+|[\w=]+))?$/.test(inner) ? _match : inner,
  );

  // Chat history references: [[chat:sessionId:timestamp]] → clickable link
  result = result.replace(
    /\[\[chat:([^:\]]+):(\d+)\]\]/g,
    (_match, sessionId: string, ts: string) => {
      return `<span class="citation-link citation-chat" data-session-id="${sessionId}" data-timestamp="${ts}">💬history</span>`;
    },
  );

  result = result.replace(
    /\(([A-Z][a-z]+(?:\s+[a-z]+)*(?:\s+(?:et\s+al\.|and\s+[A-Z][a-z]+(?:\s+[a-z]+)*))?)\s*,\s*(\d{4})\)/g,
    (_match, author: string, year: string) => {
      // Skip false positives: author text containing digits (e.g. "See Figure 2")
      if (/\d/.test(author)) return _match;
      return `<span class="citation-link citation-author-year" data-author="${author}" data-year="${year}">(${author}, ${year})</span>`;
    },
  );

  return result;
}
