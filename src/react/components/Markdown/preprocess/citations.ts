/**
 * Citation preprocessing — convert [[itemId:N]], [[chat:...]], (Author, Year)
 * patterns into HTML <span> citation links before react-markdown parses them.
 *
 * Extracted from MarkdownRenderer.tsx to keep the main file focused on rendering.
 */

import { escapeHtml } from '../../../../utils/escapeHtml';

/** 解析 `|key=value|key=value` 元数据块（内嵌最小证据包，§8 跨设备韧性）。 */
function parseMeta(blob: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!blob) return out;
  for (const seg of blob.split('|')) {
    const i = seg.indexOf('=');
    if (i > 0) {
      const k = seg.slice(0, i).trim();
      const v = seg.slice(i + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

/**
 * Replace citation patterns with clickable <span class="citation-link"> elements:
 *   - `[[itemId:123]]`, `[[itemId:123:page=5]]`, `[[itemId:123:ann=ABC]]`
 *   - `[[itemId:123|title=…|doi=…|url=…|verified=…]]`（内嵌最小证据包，索引未同步时仍可展示）
 *   - `[[chat:sessionId:timestamp]]`
 *   - `(Author, Year)` (heuristic, skips authors containing digits)
 *
 * 可选 `cslMap`：由 MarkdownRenderer 异步从后端解析的 `{ itemId → CSL 文内串 }`。
 * 命中时 span 可见文本用 CSL 串（如 "(Smith, 2023)"），否则维持 `[itemId]` 回落。
 *
 * Malformed `[[itemId:...]]` payloads are stripped to plain text as a fallback.
 */
export function preprocessCitations(
  md: string,
  cslMap?: Record<number, string>,
): string {
  let result = md.replace(
    /\[\[itemId:(\d+)(?::([\w=]+))?(?:\|([^\]]*))?\]\]/g,
    (_match, itemId: string, extra: string | undefined, metaBlob: string | undefined) => {
      let dataAttrs = `data-item-id="${itemId}"`;
      if (extra) {
        if (extra.startsWith('page=')) {
          dataAttrs += ` data-page-label="${escapeHtml(extra.slice(5))}"`;
        } else if (extra.startsWith('ann=')) {
          dataAttrs += ` data-annotation-key="${escapeHtml(extra.slice(4))}"`;
        }
      }
      // 内嵌最小证据包 → data-*；item 不在他设备库中时仍可只读展示
      const meta = parseMeta(metaBlob);
      if (meta.title) dataAttrs += ` data-title="${escapeHtml(meta.title)}"`;
      if (meta.doi) dataAttrs += ` data-doi="${escapeHtml(meta.doi)}"`;
      if (meta.url) dataAttrs += ` data-url="${escapeHtml(meta.url)}"`;
      if (meta.verified) dataAttrs += ` data-verified-at="${escapeHtml(meta.verified)}"`;
      // 原生 hover tooltip：标题（+ DOI），无需点击即可预览
      const hoverParts: string[] = [];
      if (meta.title) hoverParts.push(meta.title);
      if (meta.doi) hoverParts.push(`DOI: ${meta.doi}`);
      const titleAttr = hoverParts.length > 0 ? ` title="${escapeHtml(hoverParts.join(' · '))}"` : '';
      // 可见文本：优先用后端解析的 CSL 文内串（已含格式，不再加方括号），否则回落 [itemId]
      const idNum = Number(itemId);
      const resolved = cslMap && cslMap[idNum];
      const visible = resolved ? escapeHtml(resolved) : `[${itemId}]`;
      return `<span class="citation-link" ${dataAttrs}${titleAttr}>${visible}</span>`;
    },
  );

  // Fallback: strip malformed [[itemId:non-digit]] → plain text
  // 保留数字 id 开头的合法变体（含 :page=/:ann= 或 |meta 扩展）。
  result = result.replace(
    /\[\[itemId:([^\]]+)\]\]/g,
    (_match, inner: string) =>
      /^\d+(?::[\w=]+)?(?:\|[^|\]]+(?:=[^|\]]*)?)*$/.test(inner) ? _match : inner,
  );

  // Chat history references: [[chat:sessionId:timestamp]] → clickable link
  result = result.replace(
    /\[\[chat:([^:\]]+):(\d+)\]\]/g,
    (_match, sessionId: string, ts: string) => {
      // L-29: escape the captured sessionId before injecting it into an
      // attribute (the capture group accepts quotes) — matches the other
      // data-* attributes above which all go through escapeHtml.
      return `<span class="citation-link citation-chat" data-session-id="${escapeHtml(sessionId)}" data-timestamp="${escapeHtml(ts)}">💬history</span>`;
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
