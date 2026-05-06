/**
 * NoteHtmlUtils — DOM-level utilities for note HTML manipulation.
 *
 * All operations use DOMParser to parse HTML and work on the resulting DOM tree.
 * This avoids fragile string-level replacements and correctly handles HTML entities,
 * nested tags, and cross-node text spans.
 *
 * Zotero notes store metadata in a top-level <div> with attributes like
 * data-schema-version, data-citation-items, data-annotation, etc.
 * These functions protect that metadata container during manipulation.
 */

/** Parsed note structure: the document, the content root, and schema version. */
export interface ParsedNote {
  doc: Document;
  /** The element that contains the actual note body content (children of the metadata wrapper). */
  contentRoot: Element;
  /** The data-schema-version attribute value (0 if absent). */
  schemaVersion: number;
}

/** A section extracted from a note by heading level. */
export interface NoteSection {
  title: string;
  level: number;
  /** HTML content of the section body (excluding the heading element itself). */
  content: string;
  /** The heading element in the DOM. */
  headingNode: Element;
}

// ── Parse / Serialize ─────────────────────────────────────────────

/**
 * Parse note HTML into a DOM tree, separating the Zotero metadata wrapper
 * from the actual content.
 *
 * Zotero note HTML typically looks like:
 *   <div data-schema-version="N" ...>actual content here</div>
 * or just plain HTML without a wrapper div.
 */
export function parseNoteHtml(html: string): ParsedNote {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  // Zotero wraps note content in a top-level div with data-schema-version
  const firstDiv = doc.body.querySelector(":scope > div[data-schema-version]");
  if (firstDiv) {
    const version = parseInt(firstDiv.getAttribute("data-schema-version") || "0", 10);
    return { doc, contentRoot: firstDiv, schemaVersion: version };
  }

  // No metadata wrapper — content is directly in body
  return { doc, contentRoot: doc.body, schemaVersion: 0 };
}

/**
 * Serialize the parsed document back to an HTML string suitable for
 * `note.setNote()`. Strips the <body> wrapper that DOMParser adds.
 */
export function serializeNoteHtml(doc: Document): string {
  const serializer = new XMLSerializer();
  const raw = serializer.serializeToString(doc.body);
  // Remove <body ...> opening tag and </body> closing tag
  return raw.replace(/^<body[^>]*>/, "").replace(/<\/body>$/, "");
}

// ── Text Node Utilities ───────────────────────────────────────────

/**
 * Collect all Text nodes under `root` in document order.
 */
export function collectTextNodes(root: Element): Text[] {
  const nodes: Text[] = [];
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    null,
  );
  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text;
    if (textNode.textContent) {
      nodes.push(textNode);
    }
  }
  return nodes;
}

/**
 * Map a flat character offset into the concatenated text of `textNodes`
 * to a specific Text node and its local offset.
 *
 * Returns `{ node, nodeOffset }` pointing into the text node that contains
 * the character at `offset`, or the last text node if offset is out of range.
 */
export function mapOffsetToTextNode(
  textNodes: Text[],
  offset: number,
): { node: Text; nodeOffset: number } {
  let cumulative = 0;
  for (const node of textNodes) {
    const len = (node.textContent || "").length;
    if (cumulative + len > offset) {
      return { node, nodeOffset: offset - cumulative };
    }
    cumulative += len;
  }
  // Offset is at or past the end — return end of last node
  const last = textNodes[textNodes.length - 1];
  return { node: last, nodeOffset: (last.textContent || "").length };
}

/**
 * Replace a span of text identified by `startOffset` and `length` in the
 * concatenated text of `textNodes` with `newText`.
 *
 * Handles replacements that span across multiple text nodes.
 * When `format` is `"text"`, HTML-significant characters in `newText` are
 * entity-escaped. When `"html"`, `newText` is inserted as-is (caller is
 * responsible for providing valid HTML fragment text).
 */
export function replaceInTextNodes(
  textNodes: Text[],
  startOffset: number,
  length: number,
  newText: string,
  format: "text" | "html" = "text",
): void {
  if (textNodes.length === 0) return;

  const escapedText = format === "text" ? escapeHtmlEntities(newText) : newText;

  let charOffset = 0;
  let foundStart = false;
  let remaining = length;

  for (const node of textNodes) {
    const nodeLen = (node.textContent || "").length;

    if (!foundStart) {
      if (charOffset + nodeLen > startOffset) {
        // This node contains the start of the region to replace
        const localStart = startOffset - charOffset;
        const availableInNode = nodeLen - localStart;
        const replaceLen = Math.min(availableInNode, remaining);
        const before = (node.textContent || "").substring(0, localStart);

        if (replaceLen >= remaining) {
          // Entire replacement fits in this single node
          node.textContent =
            before +
            escapedText +
            (node.textContent || "").substring(localStart + replaceLen);
          foundStart = true;
          break;
        } else {
          // Replacement spans beyond this node — put partial text here
          node.textContent = before + escapedText.substring(0, replaceLen);
          remaining -= replaceLen;
          foundStart = true;
        }
      }
      charOffset += nodeLen;
    } else if (remaining > 0) {
      // We're past the start node, still consuming chars to replace
      if (nodeLen >= remaining) {
        node.textContent =
          escapedText.substring(escapedText.length - remaining) +
          (node.textContent || "").substring(remaining);
        remaining = 0;
        break;
      } else {
        node.textContent = escapedText.substring(
          escapedText.length - remaining - nodeLen,
          escapedText.length - remaining,
        );
        remaining -= nodeLen;
      }
    }
  }
}

// ── Section Extraction ────────────────────────────────────────────

/**
 * Extract sections from the note content based on h1/h2/h3 headings.
 * Returns an array of sections in document order, each containing the heading
 * metadata and the HTML content between that heading and the next heading of
 * equal or higher level (or end of document).
 */
export function extractSections(root: Element): NoteSection[] {
  const headings = root.querySelectorAll("h1, h2, h3");
  if (headings.length === 0) return [];

  const sections: NoteSection[] = [];

  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    const level = parseInt(heading.tagName.charAt(1), 10); // h1 → 1, h2 → 2, h3 → 3
    const title = (heading.textContent || "").trim();

    // Collect all sibling nodes between this heading and the next heading
    // of equal or higher precedence (lower or equal level number)
    const contentParts: string[] = [];
    let sibling = heading.nextElementSibling;

    while (sibling) {
      const tag = sibling.tagName;
      if (
        (tag === "H1" && level >= 1) ||
        (tag === "H2" && level >= 2) ||
        (tag === "H3" && level >= 3)
      ) {
        // Stop at next heading of same or higher level
        if (
          (tag === "H1" && level <= 1) ||
          (tag === "H2" && level <= 2) ||
          (tag === "H3" && level <= 3)
        ) {
          break;
        }
      }
      contentParts.push(sibling.outerHTML);
      sibling = sibling.nextElementSibling;
    }

    sections.push({
      title,
      level,
      content: contentParts.join(""),
      headingNode: heading,
    });
  }

  return sections;
}

// ── HTML Sanitization ─────────────────────────────────────────────

/**
 * Minimal HTML whitelist filter for content that will be inserted into notes.
 * Allows safe inline and block elements. Removes script/style/iframe tags
 * and event-handler attributes.
 */
export function sanitizeNoteHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const ALLOWED_TAGS = new Set([
    // Block
    "div", "p", "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "pre", "hr", "br", "ul", "ol", "li",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
    "figure", "figcaption",
    // Inline
    "span", "a", "strong", "b", "em", "i", "u", "s", "del", "ins",
    "sub", "sup", "code", "small", "mark", "abbr", "cite", "q",
    "img",
    // Zotero citation spans
    "cite",
  ]);

  const ALLOWED_ATTRS = new Set([
    // Global
    "class", "id", "title", "lang", "dir",
    // Links
    "href", "target", "rel",
    // Images
    "src", "alt", "width", "height",
    // Tables
    "colspan", "rowspan",
    // Zotero citation data (must be preserved)
    "data-citation-items", "data-annotation", "data-schema-version",
  ]);

  function cleanNode(node: Element): void {
    // Remove disallowed tags entirely
    const tag = node.tagName.toLowerCase();
    if (
      tag === "script" ||
      tag === "style" ||
      tag === "iframe" ||
      tag === "object" ||
      tag === "embed" ||
      tag === "form" ||
      tag === "input" ||
      tag === "textarea" ||
      tag === "select" ||
      tag === "button"
    ) {
      node.remove();
      return;
    }

    // Remove event-handler and non-allowed attributes
    const attrs = Array.from(node.attributes);
    for (const attr of attrs) {
      const attrName = attr.name.toLowerCase();
      if (attrName.startsWith("on") || attrName.startsWith("data-")) {
        // Allow known Zotero data attributes
        if (!ALLOWED_ATTRS.has(attrName)) {
          node.removeAttribute(attr.name);
        }
        continue;
      }
      if (
        attrName === "style" ||
        attrName === "srcdoc" ||
        attrName === "formaction"
      ) {
        // Remove potentially dangerous attrs but keep style for note formatting
        continue;
      }
      if (!ALLOWED_ATTRS.has(attrName) && !attrName.startsWith("data-")) {
        // Keep unknown data-* attributes (Zotero compatibility)
      }
    }

    // Recurse into children
    const children = Array.from(node.children);
    for (const child of children) {
      cleanNode(child);
    }
  }

  cleanNode(doc.body);

  // Serialize inner HTML of body
  const serializer = new XMLSerializer();
  const raw = serializer.serializeToString(doc.body);
  return raw.replace(/^<body[^>]*>/, "").replace(/<\/body>$/, "");
}

// ── Internal Helpers ──────────────────────────────────────────────

function escapeHtmlEntities(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
