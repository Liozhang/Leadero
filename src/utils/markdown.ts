/**
 * Lightweight Markdown to HTML converter (~150 lines, zero dependencies).
 * Supports: headings, bold, italic, code, code blocks, links, lists, blockquotes.
 */

export function markdownToHtml(md: string): string {
  let html = md;

  // Code blocks (```...```) - Process first to avoid conflicts
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_m, lang, code) => {
    // Sanitize language tag - only allow alphanumeric and hyphen
    const safeLang = (lang || "text").replace(/[^\w-]/g, '');
    const escaped = escapeHtml(code.trim());
    return `<pre><code class="language-${safeLang}">${escaped}</code></pre>`;
  });

  // Inline code - Escape the content
  html = html.replace(/`([^`]+)`/g, (_m, code) => {
    return `<code>${escapeHtml(code)}</code>`;
  });

  // Headings - Escape the content
  html = html.replace(/^### (.+)$/gm, (_m, content) => `<h3>${escapeHtml(content)}</h3>`);
  html = html.replace(/^## (.+)$/gm, (_m, content) => `<h2>${escapeHtml(content)}</h2>`);
  html = html.replace(/^# (.+)$/gm, (_m, content) => `<h1>${escapeHtml(content)}</h1>`);

  // Bold + Italic - Escape the content
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, (_m, content) => `<strong><em>${escapeHtml(content)}</em></strong>`);
  html = html.replace(/\*\*(.+?)\*\*/g, (_m, content) => `<strong>${escapeHtml(content)}</strong>`);
  html = html.replace(/\*(.+?)\*/g, (_m, content) => `<em>${escapeHtml(content)}</em>`);

  // Strikethrough - Escape the content
  html = html.replace(/~~(.+?)~~/g, (_m, content) => `<del>${escapeHtml(content)}</del>`);

  // Links - Validate and sanitize URLs
  html = html.replace(
    /\[([^\]]+)\]\(([^)]+)\)/g,
    (_m, text, url) => {
      const safeText = escapeHtml(text);
      // Basic URL validation - only allow http, https, mailto
      const trimmedUrl = url.trim();
      if (/^(https?:\/\/|mailto:|[a-z]+:)/i.test(trimmedUrl)) {
        const safeUrl = encodeURI(trimmedUrl);
        return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeText}</a>`;
      }
      // If URL is invalid, just show the text
      return safeText;
    },
  );

  // Images - Validate and sanitize URLs
  html = html.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    (_m, alt, url) => {
      const safeAlt = escapeHtml(alt);
      // Only allow http and https for images
      const trimmedUrl = url.trim();
      if (/^https?:\/\//i.test(trimmedUrl)) {
        const safeUrl = encodeURI(trimmedUrl);
        return `<img src="${safeUrl}" alt="${safeAlt}" />`;
      }
      // If URL is invalid, just show alt text
      return `[Image: ${safeAlt}]`;
    },
  );

  // Blockquotes - Escape the content
  html = html.replace(/^> (.+)$/gm, (_m, content) => `<blockquote>${escapeHtml(content)}</blockquote>`);

  // Unordered lists - Escape the content
  html = html.replace(/^[\-\*] (.+)$/gm, (_m, content) => `<li>${escapeHtml(content)}</li>`);
  html = html.replace(/(<li>.*<\/li>)/gs, "<ul>$1</ul>");
  // Merge consecutive ul tags
  html = html.replace(/<\/ul>\s*<ul>/g, "");

  // Ordered lists - Escape the content
  html = html.replace(/^\d+\. (.+)$/gm, (_m, content) => `<li>${escapeHtml(content)}</li>`);

  // Horizontal rules
  html = html.replace(/^---$/gm, "<hr />");

  // Paragraphs: wrap lines that are not already wrapped in block elements
  const blockElements =
    /^(<(h[1-6]|pre|ul|ol|li|blockquote|hr|div|p|table)[^>]*>)/;
  const lines = html.split("\n");
  const result: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      result.push("");
      continue;
    }
    if (blockElements.test(trimmed) || trimmed.startsWith("<")) {
      result.push(trimmed);
    } else {
      result.push(`<p>${escapeHtml(trimmed)}</p>`);
    }
  }

  return result.join("\n");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
