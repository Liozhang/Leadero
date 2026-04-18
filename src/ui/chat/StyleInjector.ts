/**
 * StyleInjector — inject CSS stylesheets into XUL iframe documents
 * Extracted from ChatWindow.injectStylesheets().
 */

const XHTML_NS = "http://www.w3.org/1999/xhtml";

const cssFiles = [
  "chrome://leadero/content/css/chat.css",
  "chrome://leadero/content/chat/chatWindow.css",
  "chrome://leadero/content/chat/chatInput.css",
  "chrome://leadero/content/chat/chatSidebar.css",
  "chrome://leadero/content/chat/exportDialog.css",
  "chrome://leadero/content/css/markdown.css",
];

export function injectStylesheets(doc: Document): void {
  const target = doc.head || doc.documentElement;

  for (const href of cssFiles) {
    try {
      const link = doc.createElementNS(XHTML_NS, "link");
      link.setAttribute("rel", "stylesheet");
      link.setAttribute("href", href);
      link.setAttribute("type", "text/css");
      target.appendChild(link);
    } catch (e) {
      // Silently ignore stylesheet injection failures
    }
  }
}
