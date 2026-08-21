/**
 * check-surface-materials.cjs
 * Build-time check: material uniformity of light-mode surfaces (spec §19.2 方案 A).
 *
 * Why this guard exists (2026-08-21): the sidebar shipped with warm-gray
 * oklch(0.985) next to a pure-white page for days — every audit passed because
 * Plan A named the --hub-bg-* family, nobody named --sidebar (a shadcn bridge
 * token), and no guard compares surfaces to EACH OTHER. This guard makes the
 * relationship mechanical: all light-mode surface materials must be the
 * legislated Plan A white, deviation only via the registry below.
 *
 * Usage: node scripts/check-surface-materials.cjs — exits 1 on violations.
 */

const fs = require("fs");
const path = require("path");

const TOKENS = path.join(
  __dirname, "..", "addon", "content", "chat", "react", "leadero-tokens.css",
);

/** Legislated Plan A material (light mode). */
const PLAN_A_WHITE = "oklch(1 0 0)";

/** Surface family: every surface the user sees as a "container material". */
const SURFACES = [
  "--background",
  "--card",
  "--popover",
  "--sidebar",
  "--hub-bg-page",
  "--hub-bg-elev",
];

/**
 * Intentional deviations: token -> reason. Adding one is a deliberate act
 * (e.g. a future inset material); dark-mode elevation greys are NOT here —
 * only the light block (first definition) is checked.
 *
 * 2026-08-21: --hub-bg-page = stone-50 (oklch(0.985)) to make border-only
 * cards visible against the page. Cards remain pure white (--hub-bg-elev) with
 * a single 1px border signal (Flat §19.1). This is a material uniformity
 * exception, not a return to the pre-Plan-A gray-page stack.
 */
const ALLOWED_DEVIATIONS = new Map([
  ["--hub-bg-page", "stone-50 page bg makes border-only cards visible (Flat §19.1 single signal)"],
]);

function lightValue(token) {
  const css = fs.readFileSync(TOKENS, "utf-8");
  const re = new RegExp(`${token}:\\s*([^;]+);`);
  const m = css.match(re); // first definition = light block (dark overrides come later)
  return m ? m[1].trim() : null;
}

const violations = [];
for (const t of SURFACES) {
  const v = lightValue(t);
  if (v === null) {
    violations.push(`${t}: not defined in leadero-tokens.css`);
    continue;
  }
  if (v !== PLAN_A_WHITE && !ALLOWED_DEVIATIONS.has(t)) {
    violations.push(
      `${t}: ${v} ≠ Plan A white (${PLAN_A_WHITE}) — material seam against the page`,
    );
  }
}

if (violations.length > 0) {
  console.error(`✗ check-surface-materials: light surfaces off Plan A (spec §19.2):`);
  for (const v of violations) console.error(`    ${v}`);
  console.error(
    `    → one material for all light surfaces; deviations need an ALLOWED_DEVIATIONS entry with a reason`,
  );
  process.exit(1);
}
console.log(
  `✓ check-surface-materials: ${SURFACES.length} light surfaces on Plan A white`,
);
