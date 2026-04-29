/**
 * Shared DOM utilities for XUL+HTML hybrid mode.
 *
 * Zotero's XUL environment has security restrictions on innerHTML.
 * This module provides a safe way to set HTML content in XUL containers.
 */

/**
 * Safely set HTML content on a container element in XUL context.
 *
 * Uses DOMParser to parse the HTML string, then replaces the container's
 * children with the parsed nodes. This avoids direct innerHTML assignment
 * which can be blocked by XUL security policies.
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
    // Move parsed nodes into the target container
    const fragment = (container.ownerDocument || document).createDocumentFragment();
    while (wrapper.firstChild) {
      fragment.appendChild(wrapper.firstChild);
    }
    container.appendChild(fragment);
  }
}
