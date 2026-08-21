/**
 * Final cleanup: fix the genuinely missed items from previous batches.
 */

const fs = require('fs');
const path = require('path');

const base = 'D:/github_code/leadero/addon/content';

// ── 1. Add missing tokens ──
const tokensPath = path.join(base, 'chat/react/leadero-tokens.css');
let tokens = fs.readFileSync(tokensPath, 'utf8');

const newTokens = `
  /* ── Misc ── */
  --radius-badge: 7px;               /* undo-badge border-radius */
  --badge-offset: -3px;              /* undo-badge top/right negative offset */
`;

const insertMarker = '  /* ── Semantic aliases ── */';
tokens = tokens.replace(insertMarker, newTokens + '\n' + insertMarker);
fs.writeFileSync(tokensPath, tokens);
console.log('leadero-tokens.css: added --radius-badge, --badge-offset');

// ── 2. leadero-components.css ──
const compPath = path.join(base, 'chat/react/leadero-components.css');
let comp = fs.readFileSync(compPath, 'utf8');

// margin: 60px auto var(--space-8) → var(--space-15) auto var(--space-8)
comp = comp.replace(/margin: 60px auto var\(--space-8\);/g, 'margin: var(--space-15) auto var(--space-8);');

// top: -3px; right: -3px → var(--badge-offset)
comp = comp.replace(/top: -3px; right: -3px;/g, 'top: var(--badge-offset); right: var(--badge-offset);');

// border-radius: 7px → var(--radius-badge)
comp = comp.replace(/border-radius: 7px;/g, 'border-radius: var(--radius-badge);');

fs.writeFileSync(compPath, comp);
console.log('leadero-components.css: fixed margin:60px, top/right:-3px, border-radius:7px');

// ── 3. markdown.css ──
const mdPath = path.join(base, 'css/markdown.css');
let md = fs.readFileSync(mdPath, 'utf8');

// gap: 2px → var(--space-0-5)
md = md.replace(/gap: 2px;/g, 'gap: var(--space-0-5);');

// padding: 5px 8px → var(--space-1-25) var(--space-2)
md = md.replace(/padding: 5px 8px;/g, 'padding: var(--space-1-25) var(--space-2);');

fs.writeFileSync(mdPath, md);
console.log('markdown.css: fixed gap:2px, padding:5px 8px');

// ── 4. leadero-layout.css ──
const layoutPath = path.join(base, 'chat/react/leadero-layout.css');
let layout = fs.readFileSync(layoutPath, 'utf8');

// max-width: 200px → var(--layout-phase-label-max)  (already exists in tokens)
layout = layout.replace(/max-width: 200px;/g, 'max-width: var(--layout-phase-label-max);');

fs.writeFileSync(layoutPath, layout);
console.log('leadero-layout.css: fixed max-width:200px');

// ── 5. leadero-brain.css ──
const brainPath = path.join(base, 'chat/react/leadero-brain.css');
let brain = fs.readFileSync(brainPath, 'utf8');

// padding: 1px var(--space-1-5) → var(--stroke-thin) var(--space-1-5)
brain = brain.replace(/padding: 1px var\(--space-1-5\);/g, 'padding: var(--stroke-thin) var(--space-1-5);');

fs.writeFileSync(brainPath, brain);
console.log('leadero-brain.css: fixed padding:1px');

// ── 6. leadero-research-dash.css ──
const rdPath = path.join(base, 'chat/react/leadero-research-dash.css');
let rd = fs.readFileSync(rdPath, 'utf8');

// margin-top: 1px → var(--stroke-thin)
rd = rd.replace(/margin-top: 1px;/g, 'margin-top: var(--stroke-thin);');

// padding: 1px var(--space-1) → var(--stroke-thin) var(--space-1)
rd = rd.replace(/padding: 1px var\(--space-1\);/g, 'padding: var(--stroke-thin) var(--space-1);');

fs.writeFileSync(rdPath, rd);
console.log('leadero-research-dash.css: fixed margin-top:1px, padding:1px');

console.log('\nCleanup complete.');
