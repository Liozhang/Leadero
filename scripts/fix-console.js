import fs from 'fs';
import path from 'path';

const buildFile = '.scaffold/build/addon/content/scripts/zoteroclaw.js';

console.log('Fixing console calls and removing problematic code in zoteroclaw.js...');

let content = fs.readFileSync(buildFile, 'utf8');

// Replace problematic console calls from zotero-plugin-toolkit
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

// Remove problematic React/ReactDOM require calls from zotero-plugin-toolkit
// These try to use Zotero's internal React which doesn't exist in our context
content = content.replace(/this\.React\s*=\s*_require\("react"\);?\s*/g, '');
content = content.replace(/this\.ReactDOM\s*=\s*_require\("react-dom"\);?\s*/g, '');
content = content.replace(/this\.VirtualizedTable\s*=\s*_require\("components\/virtualized-table"\);?\s*/g, '');
content = content.replace(/this\.IntlProvider\s*=\s*_require\("react-intl"\)\.IntlProvider;?\s*/g, '');
content = content.replace(/const\s+_require\s*=\s*win\.require;?\s*/g, '');

fs.writeFileSync(buildFile, content, 'utf8');

console.log('✓ Console calls fixed, React requires removed successfully');
