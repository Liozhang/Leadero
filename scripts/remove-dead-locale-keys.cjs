#!/usr/bin/env node
/**
 * L-41 executor: remove the verified-dead locale keys (dead-keys.json) from
 * ALL THREE locales, preserving block structure (attributes/continuations
 * belong to their parent key). Verifies three-way symmetry afterwards.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const dead = new Set(JSON.parse(fs.readFileSync('dead-keys.json', 'utf8')));

function rewriteFile(ftlPath, label) {
  const lines = fs.readFileSync(ftlPath, 'utf8').split('\n');
  const out = [];
  let removed = 0;
  let skipping = false;
  for (const line of lines) {
    const keyMatch = line.match(/^([a-zA-Z0-9][a-zA-Z0-9-]*)\s*=/);
    const attrMatch = line.match(/^([a-zA-Z0-9][a-zA-Z0-9-]*)\.[a-zA-Z0-9-]+\s*=/);
    if (keyMatch && !attrMatch) {
      // New message block starts here
      if (dead.has(keyMatch[1])) {
        removed++;
        skipping = true;
        continue;
      }
      skipping = false;
      out.push(line);
      continue;
    }
    if (skipping) {
      // attribute lines (".label ="), multi-line value continuations, and
      // blank lines directly after a removed message are dropped too...
      // EXCEPT a blank line — it separates blocks; keep exactly one by
      // dropping it only if the previous kept line already ends a block.
      if (line.trim() === '') {
        // drop the blank that terminated the removed block, but only if the
        // previous emitted line isn't blank (avoid double blanks)
        if (out.length && out[out.length - 1].trim() !== '') {
          // skip this blank; the NEXT block will bring its own formatting
          skipping = false;
        }
        continue;
      }
      if (line.startsWith('.') || line.startsWith(' ') || line.startsWith('\t')) {
        continue; // attribute / continuation of the removed message
      }
      // any other non-empty, non-indented line without '=' is a comment or
      // section header — stop skipping and keep it
      skipping = false;
      out.push(line);
      continue;
    }
    out.push(line);
  }
  fs.writeFileSync(ftlPath, out.join('\n'), 'utf8');
  return removed;
}

function countKeys(ftlPath) {
  const n = new Set();
  for (const line of fs.readFileSync(ftlPath, 'utf8').split('\n')) {
    const m = line.match(/^([a-zA-Z0-9][a-zA-Z0-9-]*)\s*=/);
    if (m) n.add(m[1]);
  }
  return n;
}

let total = 0;
for (const loc of ['en-US', 'zh-CN', 'zh-TW']) {
  const dir = path.join('addon/locale', loc);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ftl'))) {
    const before = countKeys(path.join(dir, f));
    const removed = rewriteFile(path.join(dir, f), f);
    const after = countKeys(path.join(dir, f));
    if (removed > 0) {
      console.log(`${loc}/${f}: ${before.size} → ${after.size} (removed ${removed}, expected in-file ${before.size - after.size})`);
      total += removed;
    }
  }
}
console.log(`TOTAL removed per locale: ${total}`);

// Symmetry check
const [en, cn, tw] = ['en-US', 'zh-CN', 'zh-TW'].map((loc) => {
  const s = new Set();
  const dir = path.join('addon/locale', loc);
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ftl'))) {
    countKeys(path.join(dir, f)).forEach((k) => s.add(k));
  }
  return s;
});
const diff = (a, b, la, lb) => [...a].filter((k) => !b.has(k)).forEach((k) => console.log(`ASYMMETRY: ${k} in ${la} but not ${lb}`));
diff(en, cn, 'en-US', 'zh-CN'); diff(cn, en, 'zh-CN', 'en-US');
diff(en, tw, 'en-US', 'zh-TW'); diff(tw, en, 'zh-TW', 'en-US');
console.log(`final key sets: en=${en.size} zh-CN=${cn.size} zh-TW=${tw.size} symmetric=${en.size === cn.size && cn.size === tw.size}`);
