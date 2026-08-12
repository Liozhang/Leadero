/**
 * check-css-scope.cjs
 * Build-time check: all class selectors in leadero-*.css must be scoped
 * under `.leadero-root` to avoid losing to the XUL reset rules.
 *
 * Exclusions:
 *   - @keyframes blocks
 *   - CSS custom property declarations (--var: value)
 *   - Comments
 *   - Standalone pseudo-selectors that follow a .leadero-root–scoped rule
 *     (these are handled by the "same block" heuristic)
 *
 * Usage: node scripts/check-css-scope.cjs
 * Exits with code 1 on violation, 0 on pass.
 */

const fs = require('fs');
const path = require('path');

const CSS_DIR = path.join(__dirname, '..', 'addon', 'content', 'chat', 'react');
const PATTERN = /^leadero-.*\.css$/;
const REQUIRED_PREFIX = '.leadero-root';

const files = fs.readdirSync(CSS_DIR).filter(f => PATTERN.test(f));

let violations = 0;

for (const file of files) {
  const filePath = path.join(CSS_DIR, file);
  const lines = fs.readFileSync(filePath, 'utf-8').split('\n');
  let inKeyframes = false;
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const stripped = line.trimStart();
    const ln = i + 1;

    if (inBlockComment) {
      if (stripped.includes('*/')) inBlockComment = false;
      continue;
    }
    if (!stripped) continue;
    if (stripped.startsWith('/*')) {
      if (!stripped.includes('*/')) inBlockComment = true;
      continue;
    }
    if (stripped.startsWith('*')) continue;

    // Track @keyframes blocks
    if (stripped.startsWith('@keyframes')) { inKeyframes = true; continue; }
    if (inKeyframes) {
      if (stripped === '}') inKeyframes = false;
      continue;
    }

    // Skip @media, @layer, etc.
    if (stripped.startsWith('@')) continue;

    // Only check lines that start with `.` (class selectors)
    if (!stripped.startsWith('.')) continue;

    // Skip if already prefixed
    if (stripped.startsWith(REQUIRED_PREFIX)) continue;

    // Skip property declarations (contain `:` before `{`)
    const beforeBrace = stripped.includes('{') ? stripped.split('{')[0] : stripped;
    // A selector line should not contain `: ` (property) unless it's a pseudo-class
    // Simple heuristic: if it has `: ` with a space after colon, it's likely a property
    if (/:\s/.test(beforeBrace) && !beforeBrace.includes(':hover') && !beforeBrace.includes(':focus')
        && !beforeBrace.includes(':active') && !beforeBrace.includes(':disabled')
        && !beforeBrace.includes(':last-child') && !beforeBrace.includes(':first-child')
        && !beforeBrace.includes(':not(') && !beforeBrace.includes(':checked')
        && !beforeBrace.includes('::placeholder') && !beforeBrace.includes('::before')
        && !beforeBrace.includes('::after') && !beforeBrace.includes('::-webkit')) {
      continue;
    }

    // This looks like a class selector without .leadero-root prefix
    console.error(`  ${file}:${ln}: ${stripped.slice(0, 80)}`);
    violations++;
  }
}

if (violations > 0) {
  console.error(`\n✗ ${violations} selector(s) missing "${REQUIRED_PREFIX}" prefix`);
  process.exit(1);
} else {
  console.log(`✓ All ${files.length} CSS files pass scope check`);
  process.exit(0);
}
