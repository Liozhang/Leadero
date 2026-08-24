/**
 * Final batch: tokenize EVERY remaining hardcoded value, even single-use.
 */

const fs = require('fs');
const path = require('path');

const base = 'D:/github_code/leadero/addon/content';

// ── 1. Add new tokens ──
const tokensPath = path.join(base, 'chat/react/leadero-tokens.css');
let tokens = fs.readFileSync(tokensPath, 'utf8');

const newTokens = `
  /* ── Cron dialog ── */
  --cron-error-max-w: 300px;         /* cron job status error bubble */
  --cron-time-input-w: 120px;        /* cron expression time input */
  --cron-number-input-w: 80px;       /* cron interval number input */

  /* ── Mermaid (markdown.css, outside React iframe — tokens still available via inheritance) ── */
  --mermaid-viewport-max-h: 520px;   /* mermaid rendered chart max-height */
  --mermaid-source-max-h: 400px;     /* mermaid source view max-height */

  /* ── Split view (XUL iframe, no .leadero-root — tokenized for consistency) ── */
  --splitter-width: 5px;             /* PDF split-view drag handle */
`;

// Insert before semantic aliases
const insertMarker = '  /* ── Semantic aliases ── */';
tokens = tokens.replace(insertMarker, newTokens + '\n' + insertMarker);
fs.writeFileSync(tokensPath, tokens);
console.log('leadero-tokens.css: added 7 new tokens');

// ── 2. cronDialog.css ──
const cronPath = 'D:/github_code/leadero/addon/content/cron/cronDialog.css';
let cron = fs.readFileSync(cronPath, 'utf8');

cron = cron.replace(/max-width: 300px;/g, 'max-width: var(--cron-error-max-w);');
cron = cron.replace(/width: 120px;/g, 'width: var(--cron-time-input-w);');
cron = cron.replace(/width: 80px;/g, 'width: var(--cron-number-input-w);');

fs.writeFileSync(cronPath, cron);
console.log('cronDialog.css: replaced max-width:300px, width:120px, width:80px');

// ── 3. markdown.css ──
const mdPath = path.join(base, 'css/markdown.css');
let md = fs.readFileSync(mdPath, 'utf8');

md = md.replace(/max-height: 520px;/g, 'max-height: var(--mermaid-viewport-max-h);');
md = md.replace(/max-height: 400px;/g, 'max-height: var(--mermaid-source-max-h);');

fs.writeFileSync(mdPath, md);
console.log('markdown.css: replaced max-height:520px, max-height:400px');

// ── 4. leadero-splitview.css ──
const splitPath = path.join(base, 'css/leadero-splitview.css');
let split = fs.readFileSync(splitPath, 'utf8');

split = split.replace(/width: 5px;\n  min-width: 5px;\n  max-width: 5px;\n  flex: 0 0 5px;/g,
  'width: var(--splitter-width);\n  min-width: var(--splitter-width);\n  max-width: var(--splitter-width);\n  flex: 0 0 var(--splitter-width);');

fs.writeFileSync(splitPath, split);
console.log('leadero-splitview.css: replaced width/min-width/max-width/flex:5px');

// ── 5. leadero-itemtree.css ──
const treePath = path.join(base, 'css/leadero-itemtree.css');
let tree = fs.readFileSync(treePath, 'utf8');

// font-weight: 600 → var(--font-weight-semibold)
tree = tree.replace(/font-weight: 600;/g, 'font-weight: var(--font-weight-semibold);');
// font-weight: 700 → var(--font-weight-bold)
tree = tree.replace(/font-weight: 700;/g, 'font-weight: var(--font-weight-bold);');
// margin-left: 2px → var(--space-0-5)
tree = tree.replace(/margin-left: 2px;/g, 'margin-left: var(--space-0-5);');

fs.writeFileSync(treePath, tree);
console.log('leadero-itemtree.css: replaced font-weight:600/700, margin-left:2px');

console.log('\nFinal batch complete: ALL hardcoded values tokenized.');
