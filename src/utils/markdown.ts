/**
 * Markdown to HTML converter using `marked`.
 *
 * Custom renderer replaces XUL-unsafe tags (<strong>, <em>, <del>)
 * with <span> + CSS classes that survive chrome:// sanitizer.
 */

import { marked, Marked } from "marked";
import markedKatex from "marked-katex-extension";
import { escapeHtml } from "./escapeHtml";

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

  // Fallback: strip malformed [[itemId:non-digit]] → plain text (e.g., [[itemId:abc]] → abc)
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
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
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
  const percent = Math.max(0, Math.min(100, data.percent ?? 0));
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
 * NOTE: Zotero 7 uses ProseMirror (not CKEditor 5) and fully supports
 * <table> via prosemirror-tables. GFM tables are converted normally.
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
noteMarked.use(markedKatex({ nonStandard: true }));

/**
 * Pre-process citation markers for Zotero note context.
 *
 * Converts:
 *   [[itemId:123]] → text placeholder %%CITE_123%% (resolved after markdown parsing)
 *   [[itemId:非数字]] → stripped to plain text
 *
 * After noteMarked.parse(), postProcessCitations() replaces placeholders with
 * Zotero native <span class="citation" data-citation="..."> elements.
 */
function preprocessNoteCitations(md: string): string {
  // [[itemId:123]]（含可选 :page=/:ann= 与 |title=…|doi=… 元数据块）→ text placeholder。
  // note 路径由 postProcessCitations 注入完整 itemData，故 |meta 在此剥离。
  let result = md.replace(
    /\[\[itemId:(\d+)(?::[\w=]+)?(?:\|[^\]]*)?\]\]/g,
    (_match, id: string) => `%%CITE_${id}%%`,
  );

  // [[42]] → note link placeholder
  result = result.replace(
    /\[\[(\d+)\]\]/g,
    (_match, id: string) => `%%NOTE_${id}%%`,
  );

  // Fallback: strip malformed [[itemId:non-digit]]，但保留数字 id 开头的合法变体
  // （含 :page= 或 |meta 扩展），避免把增强标记误降级为纯文本。
  result = result.replace(
    /\[\[itemId:([^\]]+)\]\]/g,
    (_match, inner: string) =>
      /^\d+(?::[\w=]+)?(?:\|[^|\]]+(?:=[^|\]]*)?)*$/.test(inner) ? _match : inner,
  );

  return result;
}

/**
 * Post-process: replace citation placeholders with Zotero native citation spans.
 * Runs AFTER noteMarked.parse() to avoid HTML escaping by the custom renderer.
 *
 * Aggregates all citation itemData into a note-level `data-citation-items` container
 * (Zotero schema v2) and produces citation spans with only `uris` (no inline itemData).
 */
function postProcessCitations(html: string): string {
  // Replace %%NOTE_N%% with note links
  html = html.replace(/%%NOTE_(\d+)%%/g, (_match, idStr: string) => {
    return `<a href="zotero://select?noteId=${idStr}">[${idStr}]</a>`;
  });

  // Collect unique citation itemData for the note-level container
  const citationItemsByUri = new Map<string, any>();

  html = html.replace(/%%CITE_(\d+)%%/g, (_match, idStr: string) => {
    const itemId = parseInt(idStr, 10);
    try {
      const item = Zotero.Items.get(itemId);
      if (!item) return `[${itemId}]`;

      const itemData = (Zotero.Utilities as any).Item.itemToCSLJSON(item);
      const uri = (Zotero as any).URI.getItemURI(item);

      // Aggregate itemData at note level (deduplicated by URI)
      if (!citationItemsByUri.has(uri)) {
        citationItemsByUri.set(uri, { uris: [uri], itemData });
      }

      // Schema v2 span: only uris, no itemData
      const citation = {
        citationItems: [{ uris: [uri] }],
        properties: {},
      };
      const encoded = encodeURIComponent(JSON.stringify(citation));
      const formatted = (Zotero as any).EditorInstanceUtilities?.formatCitation?.({
        citationItems: [{ uris: [uri], itemData }],
        properties: {},
      })
        ?? `${(item.getField('title') || '').slice(0, 30)}`;
      return `<span class="citation" data-citation="${encoded}">${formatted}</span>`;
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      return `<a href="zotero://select?itemId=${itemId}">[${itemId}]</a>`;
    }
  });

  // Wrap in Zotero note container with aggregated citation metadata
  if (citationItemsByUri.size > 0) {
    const aggregated = JSON.stringify([...citationItemsByUri.values()]);
    const encodedItems = encodeURIComponent(aggregated);
    html = `<div data-citation-items="${encodedItems}" data-schema-version="2">${html}</div>`;
  }

  return html;
}

/**
 * Convert markdown to HTML suitable for Zotero notes.
 *
 * Produces standard HTML (no XUL workarounds) with:
 *   - Full GFM support (tables, strikethrough, task lists)
 *   - Standard <strong>, <em>, <h1>-<h6>, <table> tags
 *   - [[noteId]] / [[itemId:N]] converted to zotero:// links
 *   - Raw HTML escaped for safety
 */
export function noteMarkdownToHtml(md: string): string {
  const preprocessed = preprocessNoteCitations(md);
  const html = noteMarked.parse(preprocessed, { async: false }) as string;
  return postProcessCitations(html);
}
