#!/usr/bin/env node
/**
 * Dead-locale-key analyzer (L-41) — read-only.
 *
 * Three-layer safety model:
 *   1. REFERENCED: key appears as an exact string literal anywhere in
 *      src/ | addon/ (minus locale) | test/ tests/ test-node/ | scripts/
 *      (word-boundary match, incl. inside TSX labelKey="..." props).
 *   2. PROTECTED: key matches a dynamically-constructed prefix found in
 *      template literals (`prefix-${...}`) or concatenations ('prefix-' + ...).
 *   3. DEAD: everything else — deletion candidates.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === '.scaffold') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

// ── 1. Collect FTL keys (en-US = canonical set) ─────────────────────────
const ftlFiles = walk(path.join(ROOT, 'addon/locale/en-US')).filter((f) => f.endsWith('.ftl'));
const allKeys = new Set();
const keySource = new Map();
for (const f of ftlFiles) {
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^([a-zA-Z0-9][a-zA-Z0-9-]*)\s*=/);
    if (m) {
      allKeys.add(m[1]);
      keySource.set(m[1], path.basename(f));
    }
  }
}

// ── 2. Collect source corpus ────────────────────────────────────────────
const srcDirs = ['src', 'addon/content', 'test', 'tests', 'test-node', 'scripts'].map((d) => path.join(ROOT, d));
const corpus = [];
for (const d of srcDirs) {
  if (!fs.existsSync(d)) continue;
  for (const f of walk(d)) {
    // CRITICAL: the generated key list contains every FTL key as a literal —
    // must be excluded or everything counts as "referenced".
    if (f.endsWith('locale-keys.generated.ts')) continue;
    if (/\.(ts|tsx|js|jsx|xhtml|xul|html|cjs|mjs|md)$/.test(f)) {
      corpus.push(f);
    }
  }
}

// Key-shape token: must look like a fluent key (has at least one dash or
// matches camelCase-in-key forms like pref-brain-extractL1)
const KEY_RE = /[a-zA-Z][a-zA-Z0-9]*(?:-[a-zA-Z0-9_]+)+/g;

const referenced = new Set();
const dynamicPrefixes = new Set();
const dynamicSuffixes = new Set();

// ── 2pre. FTL-internal placeable references ─────────────────────────────
// Fluent values can reference other messages: `key = Hello { other-key }`.
// Deleting a message another message points at breaks Fluent at runtime.
for (const f of ftlFiles) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\{\s*([a-zA-Z][a-zA-Z0-9-]*)\s*\}/g)) {
    if (allKeys.has(m[1])) referenced.add(m[1]);
  }
  // selectors: { $var -> [variant] { other-msg } } — the inner refs are
  // covered by the same placeable regex above.
}

for (const f of corpus) {
  const src = fs.readFileSync(f, 'utf8');
  // 2a. exact literal references
  for (const m of src.matchAll(KEY_RE)) referenced.add(m[0]);

  // 2b. dynamic constructions: `static-prefix-${...}` (template literal)
  for (const m of src.matchAll(/`([a-zA-Z][a-zA-Z0-9-]*-)\$\{/g)) {
    dynamicPrefixes.add(m[1]);
  }
  // 2c. dynamic constructions: `...${x}-suffix` → protect suffix family too
  for (const m of src.matchAll(/\$\{[a-zA-Z0-9_.?]*\}(-[a-zA-Z][a-zA-Z0-9-]*)+`/g)) {
    // e.g. `${id}-desc` — protect any key ENDING with this suffix
    const suffix = m[1];
    dynamicSuffixes.add(suffix);
  }
  // 2d. concatenations: 'prefix-' + x  /  "prefix-" + x
  for (const m of src.matchAll(/['"]([a-zA-Z][a-zA-Z0-9-]*-)['"]\s*\+/g)) {
    dynamicPrefixes.add(m[1]);
  }
  // 2e. getString with template literal at all (conservative): record full
  // static segments inside backticks near getString(
  for (const m of src.matchAll(/getString\(\s*`([^`]*)`/g)) {
    const tpl = m[1];
    const staticPrefix = tpl.split('${')[0];
    if (staticPrefix.endsWith('-')) dynamicPrefixes.add(staticPrefix);
    const staticSuffix = tpl.split('$').pop().replace(/^{|}/g, '');
    if (staticSuffix.startsWith('-')) dynamicSuffixes.add(staticSuffix);
  }
}
// ── 3. Classify ─────────────────────────────────────────────────────────
const dead = [];
for (const key of allKeys) {
  if (referenced.has(key)) continue;
  let protectedDyn = false;
  for (const p of dynamicPrefixes) {
    if (key.startsWith(p)) { protectedDyn = true; break; }
  }
  if (!protectedDyn) {
    for (const s of dynamicSuffixes) {
      if (key.endsWith(s)) { protectedDyn = true; break; }
    }
  }
  if (protectedDyn) continue;
  dead.push(key);
}
dead.sort();

// ── 4. Report ───────────────────────────────────────────────────────────
const groups = new Map();
for (const k of dead) {
  const seg = k.split('-');
  const g = seg.slice(0, Math.min(2, seg.length - 1)).join('-');
  groups.set(g, (groups.get(g) || 0) + 1);
}
console.log(`total FTL keys: ${allKeys.size}`);
console.log(`referenced (exact literal): ${[...allKeys].filter(k => referenced.has(k)).length}`);
console.log(`dynamic prefixes protecting: ${[...dynamicPrefixes].sort().join(', ')}`);
console.log(`dynamic suffixes protecting: ${[...dynamicSuffixes].sort().join(', ') || '(none)'}`);
console.log(`DEAD candidates: ${dead.length}`);
console.log('--- by group (>=5) ---');
for (const [g, n] of [...groups.entries()].sort((a, b) => b[1] - a[1])) {
  if (n >= 5) console.log(`${String(n).padStart(4)}  ${g}`);
}
fs.writeFileSync(path.join(ROOT, 'dead-keys.json'), JSON.stringify(dead, null, 1));
console.log('full list → dead-keys.json');
