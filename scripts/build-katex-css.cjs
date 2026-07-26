/**
 * Build KaTeX CSS with embedded woff2 fonts (base64 data URIs).
 *
 * katex.min.css references font files via relative url(fonts/XXX.woff2).
 * When CSS is inlined as a <style> tag (via webpack asset/source + injectStyles),
 * relative paths won't resolve. This script replaces woff2 url() references
 * with base64 data URIs so the CSS is fully self-contained.
 *
 * Run automatically as part of `npm run build`.
 */

const fs = require("fs");
const path = require("path");

const katexDistDir = path.join(
  __dirname,
  "..",
  "node_modules",
  "katex",
  "dist",
);
const outDir = path.join(__dirname, "..", "addon", "content", "css");

const cssPath = path.join(katexDistDir, "katex.min.css");
const fontsDir = path.join(katexDistDir, "fonts");

try {
  // Ensure output directory exists
  fs.mkdirSync(outDir, { recursive: true });

  let css = fs.readFileSync(cssPath, "utf8");

  // Match url(fonts/XXX.woff2) — capture the filename
  const woff2Regex = /url\(fonts\/([A-Za-z0-9_-]+\.woff2)\)/g;
  let replacements = 0;
  let totalBytes = 0;

  css = css.replace(woff2Regex, (match, filename) => {
    const fontPath = path.join(fontsDir, filename);
    try {
      const buf = fs.readFileSync(fontPath);
      const b64 = buf.toString("base64");
      totalBytes += buf.length;
      replacements++;
      return `url(data:font/woff2;base64,${b64})`;
    } catch {
      // Font file not found — keep original url (will fail at runtime)
      return match;
    }
  });

  const outPath = path.join(outDir, "katex-bundled.css");
  fs.writeFileSync(outPath, css, "utf8");

  const cssKb = (Buffer.byteLength(css, "utf8") / 1024).toFixed(1);
  const fontKb = (totalBytes / 1024).toFixed(1);
  console.log(
    `  ✓ katex-bundled.css built (${cssKb} KB, ${replacements} fonts embedded, ${fontKb} KB raw)`,
  );
} catch (e) {
  console.error("  ✗ Failed to build katex-bundled.css:", e.message);
  process.exit(1);
}
