import fs from 'fs';
import path from 'path';

const buildFile = '.scaffold/build/addon/content/scripts/zoteroclaw.js';

console.log('Fixing console calls and removing problematic code in zoteroclaw.js...');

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

// Fix DOMPurify v3 / mermaid v10.9.1 API incompatibility
// DOMPurify v3's createDOMPurify() returns a function directly, but mermaid calls purify.sanitize()
// Patch: after `purify = createDOMPurify()`, add `purify.sanitize = purify;`
const purifyPattern = /purify = createDOMPurify\(\);/;
if (purifyPattern.test(content)) {
  content = content.replace(purifyPattern, 'purify = createDOMPurify(); purify.sanitize = purify;');
  console.log('✓ DOMPurify v3/mermaid compatibility patched');
} else {
  console.log('⚠ DOMPurify patch pattern not found (mermaid may not be bundled)');
}

fs.writeFileSync(buildFile, content, 'utf8');

console.log('✓ Console calls fixed, React requires removed successfully');
