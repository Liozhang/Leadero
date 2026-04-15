/**
 * Markdown to HTML converter using `marked`.
 *
 * Custom renderer replaces XUL-unsafe tags (<strong>, <em>, <del>)
 * with <span> + CSS classes that survive chrome:// sanitizer.
 */

import { marked } from "marked";

// Custom renderer: replace tags stripped by XUL sanitizer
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
};

marked.use({ renderer, gfm: true });

/**
 * Replace [[itemId:123]] citation markers with clickable spans.
 * Must run BEFORE marked.parse() because marked escapes square brackets.
 */
function replaceCitationLinks(md: string): string {
  return md.replace(
    /\[\[itemId:(\d+)\]\]/g,
    '<span class="citation-link" data-item-id="$1">[$1]</span>',
  );
}

export function markdownToHtml(md: string): string {
  const preprocessed = replaceCitationLinks(md);
  return marked.parse(preprocessed, { async: false }) as string;
}
