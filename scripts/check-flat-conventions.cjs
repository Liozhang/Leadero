/**
 * check-flat-conventions.cjs
 * Build-time check: enforce the Flat baseline contract (component-spec.md §19).
 *
 * Why this guard exists (2026-08-21 legislative review): §19's three rules were
 * law since v1.32 but had no enforcement — flatness held by review discipline
 * alone. Two mechanical rules close that gap (rule 1 is a design-intent call
 * that stays human):
 *
 *   RULE 1 — NO HOVER LIFT (§19.1-3): interactive feedback is background tint
 *   or border deepen; translate/scale on any hover state is forbidden
 *   (2026-08-21: regex extended from translate-only — scale-on-hover had
 *   silently passed in 4 places).
 *
 *   RULE 2 — SHADOWS ARE TOKENIZED OR RINGS (§19.1-2): every box-shadow value
 *   must be `none`, a var(--shadow-*) token (overlays only), or ring geometry
 *   (`0 0 0 …` — focus rings and pulse indicators). Anything else is an
 *   off-token elevation attempt.
 *
 *   RULE 3 — NO DECORATIVE GRADIENTS (§19 anti-3D): linear-/radial-gradient
 *   banned in leadero-authored CSS. File exemption: shadcn-utils.css (official
 *   v4 port — skeleton shimmer internals). Line whitelist below carries every
 *   documented functional exception (data-viz two-tone fills).
 *
 * Usage: node scripts/check-flat-conventions.cjs
 * Exits 1 on violations, 0 otherwise.
 */

const fs = require("fs");
const path = require("path");

const CSS_DIR = path.join(__dirname, "..", "addon", "content", "chat", "react");

// Generated bundles + official shadcn v4 port (skeleton shimmer internals).
const SKIP_FILES = new Set(["tw.css", "baseui.css", "shadcn-utils.css"]);

const cssFiles = fs
  .readdirSync(CSS_DIR)
  .filter((f) => f.endsWith(".css") && !SKIP_FILES.has(f));

/** Documented functional-gradient exceptions: [file, matched snippet, reason]. */
const GRADIENT_WHITELIST = [
  [
    "leadero-research-dash.css",
    "gradient(90deg, var(--accent-green) 50%, var(--fill-quarternary) 50%)",
    "two-tone hard-stop progress fill (data-viz, not decoration)",
  ],
];

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

const hoverViolations = [];
const shadowViolations = [];
const gradientViolations = [];

for (const file of cssFiles) {
  const css = stripComments(
    fs.readFileSync(path.join(CSS_DIR, file), "utf-8"),
  );

  // ── RULE 1: hover lift ──
  // Match any rule whose selector mentions hover (:hover, .hover\:, group-hover)
  // and whose body applies a translate/scale transform.
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.matchAll(ruleRe)) {
    const sel = m[1];
    const body = m[2];
    if (/hover/i.test(sel) && /translate|scale/i.test(body)) {
      hoverViolations.push(`${file}: ${sel.trim().slice(0, 72)} → translate/scale on hover`);
    }
  }

  // ── RULE 2: shadows are tokens or rings ──
  const shadowRe = /box-shadow:\s*([^;]+);/g;
  for (const m of css.matchAll(shadowRe)) {
    const value = m[1].trim();
    const ok =
      value === "none" ||
      /^var\(--shadow/.test(value) ||
      /^var\(--focus-ring/.test(value) ||
      /^0\s+0\s+0\b/.test(value);
    if (!ok) {
      shadowViolations.push(`${file}: box-shadow: ${value.slice(0, 80)}`);
    }
  }

  // ── RULE 3: decorative gradients ──
  const gradRe = /(linear|radial)-gradient\(/g;
  for (const m of css.matchAll(gradRe)) {
    const idx = m.index;
    const line = css.slice(idx, idx + 120).split(";")[0];
    const whitelisted = GRADIENT_WHITELIST.some(
      ([wf, snip]) => wf === file && line.includes(snip),
    );
    if (!whitelisted) {
      gradientViolations.push(`${file}: ${m[1]}-gradient — ${line.slice(0, 90)}`);
    }
  }
}

// ───────────────────────── report ─────────────────────────

let failed = false;

function report(name, violations, remedy, informational = false) {
  if (violations.length > 0) {
    if (!informational) failed = true;
    const mark = informational ? "⚠" : "✗";
    console.error(`${mark} check-flat-conventions: ${name}:`);
    for (const v of violations) console.error(`    ${v}`);
    if (remedy) console.error(`    → ${remedy}`);
  } else {
    console.log(`✓ check-flat-conventions: ${name} clean`);
  }
}

report(
  "hover lift (§19.1-3)",
  hoverViolations,
  "feedback = --hub-bg-hover tint or border deepen; never translate/scale",
);
report(
  "off-token box-shadow (§19.1-2)",
  shadowViolations,
  "use var(--shadow-md/lg) (overlays only) or `0 0 0 …` ring geometry",
);
report(
  "decorative gradients (§19 anti-3D)",
  gradientViolations,
  "functional fills need a GRADIENT_WHITELIST entry with a reason",
);

process.exit(failed ? 1 : 0);
