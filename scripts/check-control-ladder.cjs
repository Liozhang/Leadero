/**
 * check-control-ladder.cjs
 * Build-time check: control heights stay on the 4px ladder (spec §2, v1.39).
 *
 * Why this guard exists (2026-08-21): control heights drifted for days —
 * default h-9 (36px, off-ladder) next to h-8 inputs, registered as deviation
 * A1 since 2026-08-14 but never picked up, because no law bound control
 * heights to the grid and no guard looked. v1.39 legislated the ladder
 * 24/28/32(/40 lg); this guard keeps it.
 *
 * Scope: the five control primitives. Classes preceded by ":" (Tailwind
 * variant prefixes like file:h-7 or [&_svg]:size-4) are inner/icon sizing,
 * not control height — excluded by the whitespace/quote lookbehind.
 *
 * Usage: node scripts/check-control-ladder.cjs — exits 1 on violations.
 */

const fs = require("fs");
const path = require("path");

const UI = path.join(__dirname, "..", "src", "react", "components", "ui");

/** Allowed steps × 4px: 6=24 (xs), 7=28 (sm/floor), 8=32 (default), 10=40 (lg). */
const LADDER = new Set([6, 7, 8, 10]);

const FILES = [
  "button.tsx",
  "input.tsx",
  "select.tsx",
  "SearchInput.tsx",
  "number-field.tsx",
];

/** Future intentional off-ladder control size: "file.tsx:h-N" -> reason. */
const ALLOWED = new Map([]);

const violations = [];
for (const f of FILES) {
  let src = fs.readFileSync(path.join(UI, f), "utf-8");
  // Strip comments — doc-comments legitimately cite historical heights.
  src = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  // size-* = control footprint only on Button; elsewhere size-N is icon
  // sizing (size-4 = --icon-base), a different ladder (§1.10) not checked.
  const cls = f === "button.tsx" ? "(?:h|size)" : "h";
  const re = new RegExp(`(?<=[\\s"])${cls}-(\\d+)(?![\\d.])`, "g");
  for (const m of src.matchAll(re)) {
    const step = Number(m[1]);
    const key = `${f}:${m[0]}`;
    if (!LADDER.has(step) && !ALLOWED.has(key)) {
      violations.push(`${f}: ${m[0]} (${step * 4}px off ladder 24/28/32/40)`);
    }
  }
}

if (violations.length > 0) {
  console.error(`✗ check-control-ladder: control heights off the 4px ladder:`);
  for (const v of violations) console.error(`    ${v}`);
  console.error(`    → use ladder steps 6/7/8/10 (24/28/32/40); off-ladder needs an ALLOWED entry with a reason`);
  process.exit(1);
}
console.log(`✓ check-control-ladder: control heights on 24/28/32/40 ladder`);
