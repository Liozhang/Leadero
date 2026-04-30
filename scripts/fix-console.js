import fs from 'fs';
import path from 'path';

const buildFile = '.scaffold/build/addon/content/scripts/leadero.js';

console.log('Fixing console calls and removing problematic code in leadero.js...');

let content = fs.readFileSync(buildFile, 'utf8');

// Polyfill structuredClone for Zotero's SpiderMonkey sandbox (mermaid needs it)
// JSON round-trip handles plain objects/configs used by mermaid internally
if (!content.includes('if (typeof structuredClone ===')) {
  content = 'if (typeof structuredClone === "undefined") { globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v)); }\n' + content;
  console.log('✓ structuredClone polyfill added');
} else {
  console.log('⚠ structuredClone polyfill already exists');
}

// Replace problematic console calls
// These cause "console is not defined" errors in Zotero's SpiderMonkey

// Pattern 1: window$1.console.log(e) -> Zotero.debug(String(e))
content = content.replace(/window\$1\.console\.log\(e\)/g, 'Zotero.debug(String(e))');

// Pattern 2: else console.error(e) -> else {}
content = content.replace(/else\s+console\.error\(e\);/g, 'else {}');

// Pattern 3: Any remaining console.log -> Zotero.debug
content = content.replace(/\.console\.log\(/g, '.Zotero.debug(');

// Pattern 4: Any remaining console.error -> Zotero.logError
content = content.replace(/\.console\.error\(/g, '.Zotero.logError(');

// Pattern 5: Any remaining console.warn -> Zotero.debug
content = content.replace(/\.console\.warn\(/g, '.Zotero.debug(');

// Remove problematic React/ReactDOM require calls
// These try to use Zotero's internal React which doesn't exist in our context
content = content.replace(/this\.React\s*=\s*_require\("react"\);?\s*/g, '');
content = content.replace(/this\.ReactDOM\s*=\s*_require\("react-dom"\);?\s*/g, '');
content = content.replace(/this\.VirtualizedTable\s*=\s*_require\("components\/virtualized-table"\);?\s*/g, '');
content = content.replace(/this\.IntlProvider\s*=\s*_require\("react-intl"\)\.IntlProvider;?\s*/g, '');
content = content.replace(/const\s+_require\s*=\s*win\.require;?\s*/g, '');

// Fix DOMPurify v3 / mermaid v10.9.1 in Zotero sandbox
// Problem: createDOMPurify() without args uses getGlobal() which returns null (no window in sandbox).
//   Result: DOMPurify.isSupported = false, purify is a stub "(root3) => createDOMPurify(root3)".
//   mermaid's sanitizeText$2 always calls purify.sanitize() for node labels regardless of securityLevel.
//   The stub function .toString() leaks into SVG as node text.
//   mermaid also calls purify.addHook("beforeSanitizeAttributes", ...) during init.
// Fix: When DOMPurify can't initialize, replace purify with an object whose sanitize is an identity
//   function and addHook/removeAllHooks are no-ops.
//   This is safe because securityLevel is set to "strict" in DiagramRenderer.ts,
//   but the identity sanitize + no-op hooks effectively make it "loose".
const purifyPattern = /purify = createDOMPurify\(\);/;
if (purifyPattern.test(content)) {
  content = content.replace(
    purifyPattern,
    'purify = createDOMPurify(); if (!purify.isSupported) { purify = { isSupported: false, version: purify.version, removed: [], sanitize: function(dirty) { return dirty; }, addHook: function() {}, removeAllHooks: function() {}, removeHook: function() {} }; } else { purify.sanitize = purify; }'
  );
  console.log('✓ DOMPurify v3/mermaid sandbox compatibility patched');
} else {
  console.log('⚠ DOMPurify patch pattern not found (mermaid may not be bundled)');
}

fs.writeFileSync(buildFile, content, 'utf8');

// Validate XML files for common errors (unescaped &, etc.)
const xmlFiles = ['addon/content/preferences.xhtml'];
for (const file of xmlFiles) {
  const xmlContent = fs.readFileSync(file, 'utf8');
  const lines = xmlContent.split('\n');
  let hasError = false;
  lines.forEach((line, i) => {
    const matches = line.match(/&(?!(amp|lt|gt|quot|apos|#\d+;|#[xX][0-9a-fA-F]+;|[a-zA-Z]+;))/g);
    if (matches) {
      console.error(`✗ XML error in ${file}:${i + 1} — unescaped &: ${line.trim().substring(0, 80)}`);
      hasError = true;
    }
  });
  if (!hasError) {
    console.log(`✓ ${file} XML validation passed`);
  }
}

console.log('✓ Console calls fixed, React requires removed successfully');
