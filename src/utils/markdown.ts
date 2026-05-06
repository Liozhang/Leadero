/**
 * Markdown to HTML converter using `marked`.
 *
 * Custom renderer replaces XUL-unsafe tags (<strong>, <em>, <del>)
 * with <span> + CSS classes that survive chrome:// sanitizer.
 */

import { marked, Marked } from "marked";

// Custom renderer: replace tags stripped by XUL sanitizer + escape raw HTML
const renderer = {
  strong(token: any) {
    return `<span class="md-bold">${token.text}</span>`;
  },
  em(token: any) {
    return `<span class="md-italic">${token.text}</span>`;
  },
  del(token: any) {
    return `<span class="md-strike">${token.text}</span>`;
  },
  // Escape any raw HTML in markdown to prevent XSS from AI-generated content
  html(token: any) {
    return token.text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  },
};

marked.use({ renderer, gfm: true });

/**
 * Replace [[itemId:123]] citation markers with clickable spans.
 * Must run BEFORE marked.parse() because marked escapes square brackets.
 */
function replaceCitationLinks(md: string): string {
  let result = md.replace(
    /\[\[itemId:(\d+)\]\]/g,
    '<span class="citation-link" data-item-id="$1">[$1]</span>',
  );

  // Fallback: strip malformed [[itemId:非数字]] → plain text (e.g., [[itemId:事实]] → 事实)
  result = result.replace(
    /\[\[itemId:([^\]]+)\]\]/g,
    (_match, inner: string) => /^\d+$/.test(inner) ? _match : inner,
  );

  // Also detect (Author, Year) / (Author et al., Year) patterns
  // Matches: (Smith, 2023), (Smith et al., 2023), (Smith and Jones, 2023), (Van der Berg, 2023)
  result = result.replace(
    /\(([A-Z][a-z]+(?:\s+[a-z]+)*(?:\s+(?:et\s+al\.|and\s+[A-Z][a-z]+(?:\s+[a-z]+)*))?)\s*,\s*(\d{4})\)/g,
    (_match, author: string, year: string) => {
      const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      return `<span class="citation-link citation-author-year" data-author="${safe(author)}" data-year="${safe(year)}">(${safe(author)}, ${safe(year)})</span>`;
    },
  );

  return result;
}

export function markdownToHtml(md: string): string {
  const preprocessed = replaceCitationLinks(md);
  const html = marked.parse(preprocessed, { async: false }) as string;
  return postProcessCards(html);
}

// ==================== Structured Card Post-Processing ====================

interface CardData {
  type: string;
  [key: string]: any;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Detect ```card blocks in markdown HTML and replace with card HTML templates.
 * Called AFTER markdownToHtml() but BEFORE DOMParser.
 */
function postProcessCards(html: string): string {
  return html.replace(
    /<pre><code class="language-card">([\s\S]*?)<\/code><\/pre>/g,
    (_match, jsonStr: string) => {
      try {
        // marked encodes HTML entities inside <code> blocks — decode before parsing
        const decoded = jsonStr
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        const data = JSON.parse(decoded) as CardData;
        return renderCardHtml(data);
      } catch {
        return _match;
      }
    },
  );
}

function renderCardHtml(data: CardData): string {
  switch (data.type) {
    case "paper":
      return renderPaperCard(data);
    case "progress":
      return renderProgressCard(data);
    case "code":
      return renderCodeCard(data);
    case "error":
      return renderErrorCard(data);
    default:
      return `<div class="structured-card">${escapeHtml(JSON.stringify(data, null, 2))}</div>`;
  }
}

function renderPaperCard(data: CardData): string {
  const title = escapeHtml(data.title || "Untitled");
  const authors = Array.isArray(data.authors)
    ? escapeHtml(data.authors.join(", "))
    : "";
  const year = data.year ? escapeHtml(String(data.year)) : "";
  const abstract = data.abstract
    ? escapeHtml(data.abstract.slice(0, 300))
    : "";
  const doi = data.doi ? escapeHtml(data.doi) : "";

  const meta = [authors, year].filter(Boolean).join(" · ");

  return `<div class="structured-card paper-card">
    <div class="sc-title">${title}</div>
    ${meta ? `<div class="sc-meta">${meta}</div>` : ""}
    ${abstract ? `<div class="sc-abstract">${abstract}</div>` : ""}
    ${doi ? `<div class="sc-doi">DOI: ${doi}</div>` : ""}
  </div>`;
}

function renderProgressCard(data: CardData): string {
  const title = escapeHtml(data.title || "Progress");
  const percent = Math.max(0, Math.min(100, data.percent || 0));
  const steps = Array.isArray(data.steps)
    ? data.steps
        .map((s: any) => {
            const text = escapeHtml(s.text || "");
            const done = s.done ? " done" : "";
            const icon = s.done ? "&#10003;" : "&#9675;";
            return `<div class="sc-step${done}">${icon} ${text}</div>`;
          })
        .join("")
    : "";

  return `<div class="structured-card progress-card">
    <div class="sc-title">${title}</div>
    <div class="sc-progress-bar"><div class="sc-progress-fill" style="width:${percent}%"></div></div>
    ${steps ? `<div class="sc-steps">${steps}</div>` : ""}
  </div>`;
}

function renderCodeCard(data: CardData): string {
  const lang = escapeHtml(data.language || "");
  const code = escapeHtml(data.code || "");

  return `<div class="structured-card code-card">
    ${lang ? `<div class="sc-lang">${lang}</div>` : ""}
    <pre class="sc-code"><code>${code}</code></pre>
  </div>`;
}

function renderErrorCard(data: CardData): string {
  const title = escapeHtml(data.title || "Error");
  const message = escapeHtml(data.message || data.error || "Unknown error");

  return `<div class="structured-card error-card">
    <div class="sc-title">${title}</div>
    <div class="sc-error-msg">${message}</div>
  </div>`;
}

// ==================== Zotero Note Markdown → HTML ====================

/**
 * Separate Marked instance for Zotero notes.
 *
 * Unlike the global `marked` instance (which uses XUL-safe <span> workarounds),
 * this produces standard HTML suitable for Zotero's note editor:
 *   <strong>, <em>, <h1>-<h6>, etc.
 *
 * NOTE: GFM tables are preserved as raw markdown inside <pre> blocks
 * because Zotero 7 (CKEditor 5) strips <table> tags. Plugins like
 * Better Notes can render the markdown table syntax directly.
 *
 * Raw HTML in the source is escaped (safe but not rendered),
 * since AI-generated HTML could contain malicious content.
 */
const noteMarked = new Marked({ gfm: true });

const noteRenderer = {
  // Escape raw HTML tokens — AI output must use markdown syntax, not raw HTML
  html(_token: any) {
    return _token.text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  },
};

noteMarked.use({ renderer: noteRenderer });

/**
 * Escape a string for safe embedding in an HTML attribute value.
 */
function escapeAttr(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Pre-process citation markers for Zotero note context.
 *
 * Converts:
 *   [[42]]                          → <a href="zotero://select?noteId=42">[42]</a>
 *   [[itemId:123]]                  → <a href="zotero://select?itemId=123">[123]</a>
 *   [[42]] [引用校验失败: ...]       → link + warning text preserved
 *
 * Must run BEFORE noteMarked.parse() because marked would escape the brackets.
 */
function preprocessNoteCitations(md: string): string {
  // [[itemId:123]] → clickable Zotero link
  let result = md.replace(
    /\[\[itemId:(\d+)\]\]/g,
    (_match, id: string) =>
      `<a href="zotero://select?itemId=${id}">[${id}]</a>`,
  );

  // Fallback: strip malformed [[itemId:非数字]]
  result = result.replace(
    /\[\[itemId:([^\]]+)\]\]/g,
    (_match, inner: string) => (/^\d+$/.test(inner) ? _match : inner),
  );

  // [[42]] → clickable Zotero note link (standalone, not already converted above)
  // Avoid matching [[itemId:...]] which was already handled
  result = result.replace(
    /\[\[(\d+)\]\]/g,
    (_match, id: string) =>
      `<a href="zotero://select?noteId=${id}">[${id}]</a>`,
  );

  return result;
}

/**
 * Pre-process GFM tables: extract them before marked.parse() so they survive
 * Zotero 7's CKEditor 5 which strips <table> tags.
 *
 * Tables are replaced with placeholders, then restored as <pre>-wrapped
 * raw markdown after parsing. Better Notes and similar plugins can
 * recognize and render the markdown table syntax.
 */
function preprocessTables(md: string): { text: string; tables: Map<string, string> } {
  const tables = new Map<string, string>();
  let counter = 0;

  // Match GFM table blocks: separator row (| --- | --- |) with optional header/body rows
  // Captures: [header row]\n[separator row]\n[body rows...]
  const tableBlockRegex = /((?:^\|.+\|[ \t]*$\n?)(?:^\|[\s:|-]+\|[ \t]*$\n?)(?:^\|.+\|[ \t]*$\n?)*)/gm;

  const result = md.replace(tableBlockRegex, (match) => {
    const placeholder = `__TABLE_PLACEHOLDER_${counter}__`;
    tables.set(placeholder, match.trimEnd());
    counter++;
    return placeholder;
  });

  return { text: result, tables };
}

/**
 * Convert markdown to HTML suitable for Zotero notes.
 *
 * Produces standard HTML (no XUL workarounds) with:
 *   - GFM support (strikethrough, task lists)
 *   - Standard <strong>, <em>, <h1>-<h6> tags
 *   - GFM tables preserved as raw markdown in <pre> blocks (Zotero 7 strips <table>)
 *   - [[noteId]] / [[itemId:N]] converted to zotero:// links
 *   - Raw HTML escaped for safety
 */
export function noteMarkdownToHtml(md: string): string {
  const { text: withoutTables, tables } = preprocessTables(md);
  const preprocessed = preprocessNoteCitations(withoutTables);
  let html = noteMarked.parse(preprocessed, { async: false }) as string;

  // Restore table placeholders as <pre>-wrapped raw markdown
  for (const [placeholder, tableMd] of tables) {
    const escaped = escapeHtml(tableMd);
    const pre = `<pre>${escaped.replace(/\n/g, '<br/>')}</pre>`;
    html = html.replace(placeholder, pre);
  }

  return html;
}
