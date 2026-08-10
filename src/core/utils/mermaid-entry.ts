/**
 * Mermaid standalone entry point — bundled separately for iframe-based rendering.
 *
 * When loaded via <script> in an about:blank iframe, this exposes the mermaid
 * API on the iframe's global scope. Since the iframe's document is a standard
 * HTML document (not XUL), mermaid's internal DOM operations work correctly.
 *
 * Built by scripts/build-mermaid.cjs → addon/content/scripts/mermaid-standalone.js
 */

import mermaidModule from "mermaid";

const mermaid = (mermaidModule as any).default || mermaidModule;
if (typeof globalThis !== "undefined") {
  (globalThis as any).mermaid = mermaid;
}
