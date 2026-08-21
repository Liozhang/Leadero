/**
 * Batch 1: Tokenize hardcoded values using EXISTING tokens.
 * Strategy: exact string replacements with var() references.
 */

const fs = require('fs');
const path = require('path');

const base = 'D:/github_code/leadero/addon/content';

// ── leadero-hub.css ──
const hubPath = path.join(base, 'chat/react/leadero-hub.css');
let hub = fs.readFileSync(hubPath, 'utf8');

// min-height: 48px → var(--row-height-md)  (3 occurrences)
hub = hub.replace(/min-height: 48px;/g, 'min-height: var(--row-height-md);');

// padding-right: 64px → var(--space-16)
hub = hub.replace(/padding-right: 64px;/g, 'padding-right: var(--space-16);');

fs.writeFileSync(hubPath, hub);
console.log('leadero-hub.css: replaced min-height:48px ×3, padding-right:64px');

// ── leadero-research-dash.css ──
const rdPath = path.join(base, 'chat/react/leadero-research-dash.css');
let rd = fs.readFileSync(rdPath, 'utf8');

// height: 4px → var(--space-1)
rd = rd.replace(/height: 4px;/g, 'height: var(--space-1);');

fs.writeFileSync(rdPath, rd);
console.log('leadero-research-dash.css: replaced height:4px');

// ── leadero-layout.css ──
const layoutPath = path.join(base, 'chat/react/leadero-layout.css');
let layout = fs.readFileSync(layoutPath, 'utf8');

// width: 16px; height: 16px → var(--space-4)
layout = layout.replace(/width: 16px; height: 16px;/g, 'width: var(--space-4); height: var(--space-4);');

fs.writeFileSync(layoutPath, layout);
console.log('leadero-layout.css: replaced width/height:16px');

// ── leadero-components.css ──
const compPath = path.join(base, 'chat/react/leadero-components.css');
let comp = fs.readFileSync(compPath, 'utf8');

// width: 20px; height: 20px → var(--space-5)
comp = comp.replace(/width: 20px; height: 20px;/g, 'width: var(--space-5); height: var(--space-5);');

// width: 16px; height: 16px → var(--space-4)
comp = comp.replace(/width: 16px; height: 16px;/g, 'width: var(--space-4); height: var(--space-4);');

// height: 1px → var(--stroke-thin)
comp = comp.replace(/height: 1px;/g, 'height: var(--stroke-thin);');

// border-radius: 50% → var(--radius-full)  (5 occurrences)
comp = comp.replace(/border-radius: 50%;/g, 'border-radius: var(--radius-full);');

// line-height: 14px → var(--leading-none)  (14px font with 14px line-height = 1.0)
comp = comp.replace(/line-height: 14px;/g, 'line-height: var(--leading-none);');

fs.writeFileSync(compPath, comp);
console.log('leadero-components.css: replaced width/height:20px, width/height:16px, height:1px, border-radius:50% ×5, line-height:14px');

// ── cronDialog.css ──
const cronPath = path.join(base, '../cron/cronDialog.css');
let cron = fs.readFileSync(cronPath, 'utf8');

// width: 10px; height: 10px → var(--space-2-5)
cron = cron.replace(/width: 10px;\n  height: 10px;/g, 'width: var(--space-2-5);\n  height: var(--space-2-5);');

// border-radius: 50% → var(--radius-full)
cron = cron.replace(/border-radius: 50%;/g, 'border-radius: var(--radius-full);');

fs.writeFileSync(cronPath, cron);
console.log('cronDialog.css: replaced width/height:10px, border-radius:50%');

// ── leadero-splitview.css ──
const splitPath = path.join(base, 'css/leadero-splitview.css');
let split = fs.readFileSync(splitPath, 'utf8');

// width: 5px; min-width: 5px; max-width: 5px; flex: 0 0 5px → var(--space-1-25)
split = split.replace(/width: 5px;\n  min-width: 5px;\n  max-width: 5px;\n  flex: 0 0 5px;/g,
  'width: var(--space-1-25);\n  min-width: var(--space-1-25);\n  max-width: var(--space-1-25);\n  flex: 0 0 var(--space-1-25);');

fs.writeFileSync(splitPath, split);
console.log('leadero-splitview.css: replaced width/min-width/max-width/flex:5px');

// ── markdown.css ──
const mdPath = path.join(base, 'css/markdown.css');
let md = fs.readFileSync(mdPath, 'utf8');

// gap: 2px → var(--space-0-5)
md = md.replace(/gap: 2px;/g, 'gap: var(--space-0-5);');

// padding: 5px 8px → var(--space-1-25) var(--space-2)
md = md.replace(/padding: 5px 8px;/g, 'padding: var(--space-1-25) var(--space-2);');

fs.writeFileSync(mdPath, md);
console.log('markdown.css: replaced gap:2px, padding:5px 8px');

// ── leadero-itemtree.css ──
const treePath = path.join(base, 'css/leadero-itemtree.css');
let tree = fs.readFileSync(treePath, 'utf8');

// margin-left: 2px → var(--space-0-5)
tree = tree.replace(/margin-left: 2px;/g, 'margin-left: var(--space-0-5);');

fs.writeFileSync(treePath, tree);
console.log('leadero-itemtree.css: replaced margin-left:2px');

console.log('\nBatch 1 complete: all existing-token replacements applied.');
