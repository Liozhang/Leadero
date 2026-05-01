/**
 * Build mermaid as a separate standalone bundle for iframe-based rendering.
 *
 * This creates addon/content/scripts/mermaid-standalone.js which is loaded
 * into an off-screen about:blank iframe via chrome:// URL. Since the iframe's
 * document is a standard HTML document, mermaid's internal DOM operations
 * (createElement, createElementNS, appendChild, etc.) work correctly —
 * unlike the XUL document context of the main Zotero window.
 *
 * Run automatically as part of `npm run build`.
 */

const esbuild = require("esbuild");
const path = require("path");

const outDir = path.join(
  __dirname,
  "..",
  ".scaffold",
  "build",
  "addon",
  "content",
  "scripts"
);

esbuild
  .build({
    entryPoints: [
      path.join(__dirname, "..", "src", "core", "utils", "mermaid-entry.ts"),
    ],
    bundle: true,
    format: "iife",
    target: "firefox115",
    outfile: path.join(outDir, "mermaid-standalone.js"),
    write: true,
    minify: true,
    define: {
      "process.env.NODE_ENV": '"production"',
    },
  })
  .then(() => {
    const fs = require("fs");
    const stats = fs.statSync(path.join(outDir, "mermaid-standalone.js"));
    const kb = (stats.size / 1024).toFixed(1);
    console.log(`  ✓ mermaid-standalone.js built (${kb} KB)`);
  })
  .catch(() => {
    console.error("  ✗ Failed to build mermaid-standalone.js");
    process.exit(1);
  });
