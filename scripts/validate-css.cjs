const fs = require('fs');

const css = fs.readFileSync('.scaffold/build/addon/content/chat/react/leadero.css', 'utf8');

// Check for BOM
if (css.charCodeAt(0) === 0xFEFF) {
  console.log('WARNING: File starts with BOM');
} else {
  console.log('OK: No BOM');
}

// Check total lines and size
const lines = css.split('\n');
console.log(`OK: ${lines.length} lines, ${css.length} bytes`);

// Validate brace balance with comment/string awareness
let braceDepth = 0;
let inComment = false;
let inString = false;
let stringChar = '';
let errors = [];
let maxDepth = 0;

for (let i = 0; i < css.length; i++) {
  const ch = css[i];
  const next = css[i + 1];
  const prev = i > 0 ? css[i - 1] : '';

  // Track block comments
  if (!inString && ch === '/' && next === '*') {
    inComment = true;
    i++;
    continue;
  }
  if (inComment && ch === '*' && next === '/') {
    inComment = false;
    i++;
    continue;
  }
  if (inComment) continue;

  // Track strings (single and double quotes, and backslash escapes)
  if ((ch === '"' || ch === "'") && prev !== '\\') {
    if (!inString) {
      inString = true;
      stringChar = ch;
    } else if (ch === stringChar) {
      inString = false;
    }
    continue;
  }
  if (inString) continue;

  // Track braces
  if (ch === '{') {
    braceDepth++;
    if (braceDepth > maxDepth) maxDepth = braceDepth;
  }
  if (ch === '}') {
    braceDepth--;
    if (braceDepth < 0) {
      // Find line number
      const lineNum = css.substring(0, i).split('\n').length;
      errors.push(`Line ${lineNum}: Unexpected closing brace (depth went negative)`);
    }
  }
}

if (braceDepth !== 0) {
  errors.push(`Brace depth mismatch: final depth = ${braceDepth} (expected 0)`);
}

console.log(`OK: Max brace depth = ${maxDepth}, Final depth = ${braceDepth}`);

// Check @ rules
const atRuleMatches = css.match(/@[\w-]+/g) || [];
const validAtRules = new Set(['@media', '@keyframes', '@import', '@charset', '@namespace', '@supports', '@font-face', '@layer', '@container', '@font-feature-values']);
const unknownAtRules = atRuleMatches.filter(r => !validAtRules.has(r));
if (unknownAtRules.length > 0) {
  const unique = [...new Set(unknownAtRules)];
  console.log(`WARNING: Unknown @ rules: ${unique.join(', ')}`);
} else {
  console.log(`OK: All @ rules valid (${atRuleMatches.length} total)`);
}

// Check for unclosed comments
const commentCount = (css.match(/\/\*/g) || []).length;
const commentEndCount = (css.match(/\*\//g) || []).length;
if (commentCount !== commentEndCount) {
  errors.push(`Unclosed comments: ${commentCount} opens, ${commentEndCount} closes`);
}

// Check for common CSS mistakes
const doubleSemicolons = (css.match(/;;/g) || []).length;
if (doubleSemicolons > 0) {
  console.log(`WARNING: ${doubleSemicolons} double semicolons found`);
}

// Check for empty rules (selector { })
const emptyRuleMatches = css.match(/\{[\s]*\}/g) || [];
if (emptyRuleMatches.length > 0) {
  console.log(`INFO: ${emptyRuleMatches.length} empty rule blocks`);
}

// Check for CSS variable references that point to undefined variables
const varRefs = css.match(/var\(--[\w-]+\)/g) || [];
const definedVars = new Set(css.match(/--[\w-]+\s*:/g)?.map(v => v.replace(/\s*:.*/, '')) || []);
const undefinedVars = new Set();
for (const ref of varRefs) {
  const varName = ref.match(/var\((--[\w-]+)\)/)?.[1];
  if (varName && !definedVars.has(varName)) {
    undefinedVars.add(varName);
  }
}
const tagPrefixes = ['--tag-', '--space-', '--font-', '--text-', '--radius-', '--shadow-', '--transition-'];
const expectedExternal = new Set();
for (const v of undefinedVars) {
  const isTag = tagPrefixes.some(p => v.startsWith(p));
  if (!isTag) expectedExternal.add(v);
}
console.log(`INFO: ${undefinedVars.size} CSS variable references not defined in our CSS (expected from Zotero or external):`);
const extArr = [...expectedExternal].sort();
extArr.forEach(v => console.log(`  ${v}`));

// Summary
console.log('');
if (errors.length === 0) {
  console.log('RESULT: No syntax errors detected');
} else {
  console.log('RESULT: ERRORS FOUND:');
  errors.forEach(e => console.log(`  ERROR: ${e}`));
}
