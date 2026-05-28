/**
 * HTML storage utilities for Zotero.
 *
 * Provides pure functions to prepare HTML content for storage as
 * Zotero notes (restricted HTML subset) or snapshot attachments
 * (full HTML documents).
 *
 * Architecture: Atomic Capability → Used by handler layer
 */

/**
 * Wrap HTML content in Zotero note format.
 * Zotero notes expect content wrapped in `<div class="zotero-note znv1">`.
 */
export function wrapNoteHtml(html: string): string {
  return `<div class="zotero-note znv1">${html}</div>`;
}

/**
 * Wrap HTML content in a full HTML document for snapshot storage.
 * Produces a self-contained page that opens correctly in browsers.
 */
export function wrapSnapshotHtml(html: string, title: string): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body>
${html}
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
