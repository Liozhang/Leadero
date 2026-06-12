/**
 * Shared DOM utilities for XUL+HTML hybrid mode.
 *
 * Zotero's XUL environment has security restrictions on innerHTML.
 * This module provides a safe way to set HTML content in XUL containers.
 */

const DANGEROUS_TAGS = new Set([
  "script", "iframe", "object", "embed", "form", "base", "link", "meta",
]);
const DANGEROUS_PROTOCOLS = /^(javascript|vbscript|data)\s*:/i;

/** Strip dangerous elements and attributes from parsed DOM before injection. */
function sanitizeFragment(root: Element): void {
  const toRemove: Element[] = [];
  const walk = (el: Element) => {
    // Check tag name
    if (DANGEROUS_TAGS.has(el.tagName.toLowerCase())) {
      toRemove.push(el);
      return;
    }
    // Remove on* event attributes and dangerous href/src/xlink:href
    const attrs = Array.from(el.attributes);
    for (const attr of attrs) {
      if (attr.name.startsWith("on")) {
        el.removeAttribute(attr.name);
      } else if (
        (attr.name === "href" || attr.name === "src" || attr.name === "xlink:href") &&
        DANGEROUS_PROTOCOLS.test(attr.value)
      ) {
        el.removeAttribute(attr.name);
      }
    }
    // Recurse into children
    for (let i = 0; i < el.children.length; i++) {
      walk(el.children[i]);
    }
  };
  walk(root);
  for (const el of toRemove) {
    el.remove();
  }
}

/**
 * Safely set HTML content on a container element in XUL context.
 *
 * @internal — Only for use with trusted/internal HTML sources.
 * Uses DOMParser to parse the HTML string, sanitizes dangerous elements
 * and attributes, then replaces the container's children. This avoids
 * direct innerHTML assignment which can be blocked by XUL security policies.
 *
 * @param container - The parent element to set content on
 * @param html - HTML string to render inside the container
 */
export function setHtmlContent(container: HTMLElement, html: string): void {
  // Remove existing children one by one (XUL-safe, no innerHTML = "")
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }

  // Parse the HTML string into DOM nodes
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<wrapper>${html}</wrapper>`, "text/html");
  const wrapper = doc.body.firstChild;

  if (wrapper) {
    // Sanitize parsed DOM before injection
    sanitizeFragment(wrapper as Element);
    // Move parsed nodes into the target container
    const fragment = (container.ownerDocument || document).createDocumentFragment();
    while (wrapper.firstChild) {
      fragment.appendChild(wrapper.firstChild);
    }
    container.appendChild(fragment);
  }
}
