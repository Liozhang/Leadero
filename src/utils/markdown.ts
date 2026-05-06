/**
 * Markdown to HTML converter using `marked`.
 *
 * Custom renderer replaces XUL-unsafe tags (<strong>, <em>, <del>)
 * with <span> + CSS classes that survive chrome:// sanitizer.
 */

import { marked } from "marked";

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
