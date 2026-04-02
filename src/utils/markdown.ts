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

export function markdownToHtml(md: string): string {
  return marked.parse(md, { async: false }) as string;
}
