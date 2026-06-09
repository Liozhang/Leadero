/**
 * Lightweight SVG/HTML sanitizer for innerHTML injection.
 * Removes <script> elements and all on* event handler attributes
 * to prevent XSS from AI-generated SVG/Mermaid output.
 *
 * Uses DOMParser — only available in browser/iframe contexts,
 * not in Node.js workers.
 */

const ON_EVENT_RE = /^on/i;
const DANGEROUS_HREF_RE = /^\s*(javascript|data|vbscript):/i;

export function sanitizeSvgHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "image/svg+xml");

  // Fallback: if SVG parsing fails, try text/html
  if (doc.querySelector("parsererror")) {
    const htmlDoc = parser.parseFromString(html, "text/html");
    removeUnsafe(htmlDoc.body);
    return htmlDoc.body.innerHTML;
  }

  removeUnsafe(doc.documentElement);
  const serialized = new XMLSerializer().serializeToString(doc);
  // XMLSerializer may add xmlns attributes to child elements when serializing
  // an SVG document. React warns "Removed unsafe attribute xmlns" when it
  // encounters xmlns on non-root elements (e.g. <div>). In innerHTML context
  // the namespace is implicit, so stripping is safe.
  return serialized.replace(/ xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, "");
}

export function removeUnsafe(root: Element): void {
  // Remove dangerous elements
  const dangerousTags = ["script", "foreignObject", "animate", "set"];
  for (const tag of dangerousTags) {
    const elements = root.getElementsByTagName(tag);
    for (let i = elements.length - 1; i >= 0; i--) {
      elements[i].remove();
    }
  }

  // Remove on* event attributes and dangerous href values from all elements
  const walk = (node: Element) => {
    const attrs = Array.from(node.attributes);
    for (const attr of attrs) {
      if (ON_EVENT_RE.test(attr.name)) {
        node.removeAttribute(attr.name);
      }
      // Strip dangerous protocols from href and xlink:href
      if ((attr.name === "href" || attr.name === "xlink:href") && DANGEROUS_HREF_RE.test(attr.value)) {
        node.removeAttribute(attr.name);
      }
    }
    for (const child of Array.from(node.children)) {
      walk(child);
    }
  };
  walk(root);
}
