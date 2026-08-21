/**
 * check-z-conventions.cjs
 * Build-time check: enforce the stacking ladder (component-spec.md §22.4).
 *
 * Why this guard exists (2026-08-21 legislative review): the 12-step --z-*
 * ladder existed in tokens but bare `z-index` numbers had no enforcement —
 * B11 registered two strays by hand. This guard makes the ban mechanical:
 *
 *   RULE 1 — CSS bare z-index ban [MUST]: z-index must consume a --z-* token
 *   in all leadero-authored CSS (tw.css/baseui/shadcn-utils excluded:
 *   generated or official-ported).
 *
 *   RULE 2 — TSX Tailwind z-* tracking [SHOULD, informational]: Tailwind
 *   z-<number> classes bypass the semantic ladder. Listed, not failed —
 *   they migrate on touch (spec §17-B12); official shadcn ports are labeled.
 *
 * Usage: node scripts/check-z-conventions.cjs
 * Exits 1 on RULE 1 violations, 0 otherwise.
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CSS_DIR = path.join(ROOT, "addon", "content", "chat", "react");
const SRC_DIR = path.join(ROOT, "src", "react");

const SKIP_FILES = new Set(["tw.css", "baseui.css", "shadcn-utils.css"]);

// Official shadcn v4 ports: z-10/z-20 come from upstream, not our decisions.
const OFFICIAL_TSX = new Set(["avatar.tsx", "sidebar.tsx"]);

function walk(dir, ext, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, ext, out);
    else if (entry.name.endsWith(ext)) out.push(p);
  }
  return out;
}

// ── RULE 1: bare z-index in CSS ──

const cssViolations = [];
for (const file of fs
  .readdirSync(CSS_DIR)
  .filter((f) => f.endsWith(".css") && !SKIP_FILES.has(f))) {
  const css = fs.readFileSync(path.join(CSS_DIR, file), "utf-8");
  for (const m of css.matchAll(/z-index:\s*([^;]+);/g)) {
    if (!/var\(--z-/.test(m[1])) {
      cssViolations.push(`${file}: z-index: ${m[1].trim()}`);
    }
  }
}

// ── RULE 2: Tailwind z-* in TSX (informational) ──

const tsxFinds = [];
for (const p of walk(SRC_DIR, ".tsx")) {
  const rel = path.relative(SRC_DIR, p).replaceAll("\\", "/");
  const src = fs.readFileSync(p, "utf-8");
  for (const m of src.matchAll(/\bz-(\d+|base|auto)\b/g)) {
    const official = OFFICIAL_TSX.has(path.basename(p)) ? " [official port]" : "";
    tsxFinds.push(`${rel}: ${m[0]}${official}`);
  }
}

// ───────────────────────── report ─────────────────────────

let failed = false;

if (cssViolations.length > 0) {
  failed = true;
  console.error(`✗ check-z-conventions: bare z-index in CSS (spec §22.4 [MUST]):`);
  for (const v of cssViolations) console.error(`    ${v}`);
  console.error(`    → consume the --z-* ladder (spec §22.4 table); new layers get registered tokens first`);
} else {
  console.log(`✓ check-z-conventions: no bare z-index in authored CSS`);
}

if (tsxFinds.length > 0) {
  console.log(`⚠ check-z-conventions: ${tsxFinds.length} Tailwind z-* in TSX (migrate on touch, §17-B12):`);
  for (const v of tsxFinds) console.log(`    ${v}`);
} else {
  console.log(`✓ check-z-conventions: no Tailwind z-* classes in TSX`);
}

process.exit(failed ? 1 : 0);
