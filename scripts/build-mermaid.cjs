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
    const outFile = path.join(outDir, "mermaid-standalone.js");

    // Patch DOMPurify's sandbox stub return so mermaid works in Zotero's
    // SpiderMonkey chrome context (no `window`). See scripts/fix-console.js
    // for the full rationale — same regex/replacement, applied here because
    // this script generates mermaid-standalone.js AFTER fix-console.js runs
    // in the build chain.
    const purifyPattern = /(return\s+)(\w+)(\.isSupported=!1,\2;)/g;
    const purifyReplacement = (match, ret, v, rest) =>
      ret + v + ".sanitize=" + v + ".sanitize||function(d){return d}," +
      v + ".addHook=" + v + ".addHook||function(){}," +
      v + ".removeHook=" + v + ".removeHook||function(){}," +
      v + ".removeAllHooks=" + v + ".removeAllHooks||function(){}," +
      v + rest;
    let m = fs.readFileSync(outFile, "utf8");
    let purifyPatched = 0;
    m = m.replace(purifyPattern, (match, ret, v, rest) => {
      purifyPatched++;
      return purifyReplacement(match, ret, v, rest);
    });
    fs.writeFileSync(outFile, m, "utf8");

    const stats = fs.statSync(outFile);
    const kb = (stats.size / 1024).toFixed(1);
    const purifyNote = purifyPatched > 0
      ? `, DOMPurify patched: ${purifyPatched} site)`
      : ", ⚠ DOMPurify pattern not found)";
    console.log(`  ✓ mermaid-standalone.js built (${kb} KB${purifyNote}`);
  })
  .catch(() => {
    console.error("  ✗ Failed to build mermaid-standalone.js");
    process.exit(1);
  });
