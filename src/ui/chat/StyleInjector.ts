/**
 * StyleInjector — inject CSS stylesheets into XUL iframe documents
 * Extracted from ChatWindow.injectStylesheets().
 */

const XHTML_NS = "http://www.w3.org/1999/xhtml";

const cssFiles: { href: string; attrs?: Record<string, string> }[] = [
  { href: "chrome://leadero/content/chat/react/leadero.css" },
  { href: "chrome://leadero/content/css/markdown.css", attrs: { "data-markdown-base": "" } },
  { href: "chrome://leadero/content/chat/exportDialog.css" },
];

export function injectStylesheets(doc: Document): void {
  const target = doc.head || doc.documentElement;

  for (const { href, attrs } of cssFiles) {
    try {
      const link = doc.createElementNS(XHTML_NS, "link");
      link.setAttribute("rel", "stylesheet");
      link.setAttribute("href", href);
      link.setAttribute("type", "text/css");
      if (attrs) {
        for (const [k, v] of Object.entries(attrs)) {
          link.setAttribute(k, v);
        }
      }
      target.appendChild(link);
    } catch (e) {
      // Silently ignore stylesheet injection failures
    }
  }
}
