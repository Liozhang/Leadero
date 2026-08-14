import fs from "fs";

const buildFile = ".scaffold/build/addon/content/scripts/leadero.js";

console.log(
  "Fixing console calls and removing problematic code in leadero.js...",
);

let content = fs.readFileSync(buildFile, "utf8");

// Polyfill structuredClone for Zotero's SpiderMonkey sandbox (mermaid needs it)
// JSON round-trip handles plain objects/configs used by mermaid internally
if (!content.includes("if (typeof structuredClone ===")) {
  content =
    'if (typeof structuredClone === "undefined") { globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v)); }\n' +
    content;
  console.log("✓ structuredClone polyfill added");
} else {
  console.log("⚠ structuredClone polyfill already exists");
}

// Replace problematic console calls
// These cause "console is not defined" errors in Zotero's SpiderMonkey

// Pattern 1: window$1.console.log(e) -> Zotero.debug(String(e))
content = content.replace(
  /window\$1\.console\.log\(e\)/g,
  "Zotero.debug(String(e))",
);

// Pattern 2: else console.error(e) -> else {}
content = content.replace(/else\s+console\.error\(e\);/g, "else {}");

// Pattern 3: Any remaining console.log -> Zotero.debug
content = content.replace(/\.console\.log\(/g, ".Zotero.debug(");

// Pattern 4: Any remaining console.error -> Zotero.logError
content = content.replace(/\.console\.error\(/g, ".Zotero.logError(");

// Pattern 5: Any remaining console.warn -> Zotero.debug
content = content.replace(/\.console\.warn\(/g, ".Zotero.debug(");

// Remove problematic React/ReactDOM require calls
// These try to use Zotero's internal React which doesn't exist in our context
content = content.replace(/this\.React\s*=\s*_require\("react"\);?\s*/g, "");
content = content.replace(
  /this\.ReactDOM\s*=\s*_require\("react-dom"\);?\s*/g,
  "",
);
content = content.replace(
  /this\.VirtualizedTable\s*=\s*_require\("components\/virtualized-table"\);?\s*/g,
  "",
);
content = content.replace(
  /this\.IntlProvider\s*=\s*_require\("react-intl"\)\.IntlProvider;?\s*/g,
  "",
);
content = content.replace(/const\s+_require\s*=\s*win\.require;?\s*/g, "");

// Fix DOMPurify v3 / mermaid v11 in Zotero sandbox.
//
// Background: mermaid bundles DOMPurify, whose createDOMPurify() factory calls
// getGlobal() → `typeof window === 'undefined' ? null : window`. Zotero's
// SpiderMonkey chrome-context sandbox has no `window`, so DOMPurify hits its
// "Not running in a browser" branch and returns a bare stub object with
// isSupported=false and NO sanitize/addHook methods. mermaid then calls
// stub.sanitize(nodeLabel) / stub.addHook(...); the missing methods either
// throw or — via .toString() — leak the factory source into the SVG as node
// text.
//
// v10 patch targeted the assignment `purify = createDOMPurify();` and swapped
// the whole value. mermaid v11 changed to `import DOMPurify from "dompurify"`,
// so esbuild inlines createDOMPurify() and binds its *return value* to an
// internal module variable (minified, name varies per build). There is no
// stable assignment to replace. Instead we patch INSIDE the factory: locate
// the sandbox stub return point — `return <VAR>.isSupported=!1,<VAR>;` (the
// variable name is captured, not hard-coded) — and inject identity/no-op
// methods on <VAR> right before it returns. The <VAR>.isSupported=!1 sentinel
// is stable across minified builds (it's a property assignment, preserved by
// esbuild), so this regex survives rebuilds even though <VAR> changes.
//
// Verified against mermaid 11.16.0 bundle: mermaid calls DOMPurify.sanitize
// (7 sites) and DOMPurify.addHook (2 sites) — both covered by this patch.
// Safe because securityLevel is "loose"/"strict" and mermaid's own label
// text is already trusted input.
//
// Applies to leadero.js (the main addon bundle). The mermaid-standalone.js
// bundle (used by the chat iframe) is patched separately by build-mermaid.cjs,
// which runs AFTER this script and patches the file it just generated.
const purifyPattern = /(return\s+)(\w+)(\.isSupported=!1,\2;)/g;
const purifyReplacement = (match, ret, v, rest) =>
  ret +
  v +
  ".sanitize=" +
  v +
  ".sanitize||function(d){return d}," +
  v +
  ".addHook=" +
  v +
  ".addHook||function(){}," +
  v +
  ".removeHook=" +
  v +
  ".removeHook||function(){}," +
  v +
  ".removeAllHooks=" +
  v +
  ".removeAllHooks||function(){}," +
  v +
  rest;
const patchedCount = (content.match(purifyPattern) || []).length;
content = content.replace(purifyPattern, (match, ret, v, rest) =>
  purifyReplacement(match, ret, v, rest),
);
if (patchedCount > 0) {
  console.log(
    `✓ DOMPurify v3/mermaid sandbox compatibility patched (leadero.js: ${patchedCount} site)`,
  );
} else {
  // Expected: mermaid lives in its own bundle (mermaid-standalone.js), patched
  // by build-mermaid.cjs. leadero.js has no DOMPurify code — nothing to do here.
  console.log(
    "  ℹ DOMPurify not in leadero.js (mermaid is bundled separately — patched by build-mermaid.cjs)",
  );
}

fs.writeFileSync(buildFile, content, "utf8");

// Validate XML files for common errors (unescaped &, etc.)
// (preferences.xhtml was removed with the native prefs pane — the list is
// kept as a no-op pattern for any future XML assets.)
const xmlFiles = [];
for (const file of xmlFiles) {
  if (!fs.existsSync(file)) continue;
  const xmlContent = fs.readFileSync(file, "utf8");
  const lines = xmlContent.split("\n");
  let hasError = false;
  lines.forEach((line, i) => {
    const matches = line.match(
      /&(?!(amp|lt|gt|quot|apos|#\d+;|#[xX][0-9a-fA-F]+;|[a-zA-Z]+;))/g,
    );
    if (matches) {
      console.error(
        `✗ XML error in ${file}:${i + 1} — unescaped &: ${line.trim().substring(0, 80)}`,
      );
      hasError = true;
    }
  });
  if (!hasError) {
    console.log(`✓ ${file} XML validation passed`);
  }
}

console.log("✓ Console calls fixed, React requires removed successfully");
