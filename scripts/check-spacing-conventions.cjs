/**
 * check-spacing-conventions.cjs
 * Build-time check: enforce the Hub spacing contract (component-spec.md §18).
 *
 * Why this guard exists (2026-08-15 spacing audit): tokens guarantee that a
 * VALUE is on-scale, not that the right token is used for the right
 * RELATIONSHIP. The audits found section gaps of 12/24/32 across panes, three
 * tab-row recipes, and on-scale raw px (4px/6px/2px) — all token-resolvable,
 * all inconsistent. Two mechanical rules close that gap:
 *
 *   RULE 1 — RAW PX BAN: margin/padding/gap (incl. logical props) must not use
 *   raw px values. Whitelist below contains every documented exception; adding
 *   a new one is a deliberate act of editing this list with a reason.
 *   (Border/width/height are NOT in scope — they have their own ladders.)
 *
 *   RULE 2 — RELATIONSHIP CONTRACT: the selectors below must contain exactly
 *   the contracted declaration. One recipe per relationship; changing a recipe
 *   means changing the contract here AND the spec in the same commit.
 *
 * Usage: node scripts/check-spacing-conventions.cjs
 * Exits 1 on violations, 0 otherwise.
 */

const fs = require("fs");
const path = require("path");

const CSS_DIR = path.join(__dirname, "..", "addon", "content", "chat", "react");

// Generated bundle — conventions are enforced at source only.
const SKIP_FILES = new Set(["tw.css", "baseui.css"]);

// Files under scan for RULE 1 (all leadero-authored css).
const cssFiles = fs
  .readdirSync(CSS_DIR)
  .filter((f) => f.endsWith(".css") && !SKIP_FILES.has(f));

/**
 * Documented raw-px exceptions (RULE 1). Each entry: value -> reason.
 * Keep this list SHORT. Every new entry must cite where and why.
 */
const PX_WHITELIST = new Map([
  ["0px", "zero is not a spacing decision"],
  ["1px", "hairlines / centering nudges (border-adjacent)"],
  ["17px", "research stepper connector: 18-1 to cross the node circle center (research-dash.css)"],
  ["60px", "chat welcome hero top offset — one-off above the token ceiling space-8 (input.css)"],
  ["64px", "api-key input right reserve for overlaid toggle+copy buttons (hub.css)"],
]);

/**
 * Relationship contract (RULE 2): [file, selector, required declaration].
 * Mirrors component-spec.md §18. Keep in sync with the spec.
 */
const CONTRACT = [
  // ── Tab 行配方：space-4 顶 + page-content-padding 水平（0 底，内容自带 top padding）
  // （stats pane 例外：由 .hub-stats-pane .usage-dashboard 的 padding 提供同值配方）
  ["leadero-hub.css", ".leadero-root .hub-search-tabs", "padding: var(--space-4) var(--page-content-padding) 0"],
  ["leadero-hub.css", ".leadero-root .hub-following-tabs", "padding: var(--space-4) var(--page-content-padding) 0"],
  ["leadero-hub.css", ".leadero-root .hub-automation-tabs", "padding: var(--space-4) var(--page-content-padding) 0"],
  ["leadero-hub.css", ".leadero-root .leadero-brain-tabs-row", "padding: var(--space-4) var(--page-content-padding) 0"],

  // ── pane 滚动内容配方：space-4 顶 + page-content-padding 水平
  ["leadero-hub.css", ".leadero-root .hub-search-slot", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub.css", ".leadero-root .hub-following-domain-content", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub.css", ".leadero-root .hub-following-entities-section", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub.css", ".leadero-root .hub-following-events-section", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub.css", ".leadero-root .hub-automation-content", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub.css", ".leadero-root .hub-settings-content", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub.css", ".leadero-root .hub-stats-pane .usage-dashboard", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-hub-home.css", ".leadero-root .hub-home-pane", "padding: var(--space-4) var(--page-content-padding)"],
  ["leadero-brain.css", ".leadero-root .leadero-brain-content", "padding: var(--space-4) var(--page-content-padding)"],

  // ── 节奏：分节内 gap-4 / 页面分节 gap-8 / PAGE 头→内容 gap-8
  ["leadero-hub-home.css", ".leadero-root .hub-home-section", "gap: var(--space-4)"],
  ["leadero-hub-home.css", ".leadero-root .hub-home-pane", "gap: var(--space-8)"],
  ["leadero-hub.css", ".leadero-root .hub-settings-view", "gap: var(--space-8)"],
  ["leadero-brain.css", ".leadero-root .leadero-brain-content-header", "margin-bottom: var(--space-8)"],
  // 统计合并页分节：容器 gap-6(24) + 标题 margin-2(8) = 32（§18 页面分节节奏）
  ["leadero-usage.css", ".leadero-root .usage-section-title.usage-section-gap", "margin-top: var(--space-2)"],
  // 统计双列卡片区：duo gap-8（与 hub-home duo 同节奏）
  ["leadero-usage.css", ".leadero-root .usage-cards-duo", "gap: var(--space-8)"],
];

// ───────────────────────── helpers ─────────────────────────

/** Strip /* ... *\/ comments so commented-out code doesn't trip the scanner. */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Extract a rule block body for a selector (first match), or null. */
function ruleBody(css, selector) {
  const re = new RegExp(
    selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]*)\\}",
  );
  const m = css.match(re);
  return m ? m[1] : null;
}

// ───────────────────────── RULE 1: raw px ─────────────────────────

const pxViolations = [];
const spacingPropRe =
  /((?:margin|padding|gap)(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?):\s*([^;]+);/g;

for (const file of cssFiles) {
  const css = stripComments(
    fs.readFileSync(path.join(CSS_DIR, file), "utf-8"),
  );
  for (const m of css.matchAll(spacingPropRe)) {
    const prop = m[1];
    const value = m[2];
    for (const piece of value.split(/\s+/)) {
      const px = piece.match(/^(\d+(?:\.\d+)?)px$/);
      if (px && !PX_WHITELIST.has(piece)) {
        pxViolations.push(`${file}: ${prop}: ${value.trim()}`);
      }
    }
  }
}

// ───────────────────────── RULE 2: contract ─────────────────────────

const contractViolations = [];
const fileCache = new Map();
function loadCss(file) {
  if (!fileCache.has(file)) {
    fileCache.set(
      file,
      stripComments(fs.readFileSync(path.join(CSS_DIR, file), "utf-8")),
    );
  }
  return fileCache.get(file);
}

for (const [file, selector, decl] of CONTRACT) {
  const css = loadCss(file);
  const body = ruleBody(css, selector);
  if (body === null) {
    contractViolations.push(
      `${file}: selector ${selector} not found (renamed? update contract + spec §18)`,
    );
  } else if (!body.includes(decl)) {
    contractViolations.push(
      `${file}: ${selector} must contain "${decl}" — found: {${body.trim().replace(/\s+/g, " ")}}`,
    );
  }
}

// ───────────────────────── report ─────────────────────────

let failed = false;

if (pxViolations.length > 0) {
  failed = true;
  console.error(`✗ check-spacing-conventions: raw px in margin/padding/gap:`);
  for (const v of pxViolations) {
    console.error(`    ${v}`);
  }
  console.error(
    `    → use --space-* tokens; if an exception is justified, add it to PX_WHITELIST in scripts/check-spacing-conventions.cjs with a reason`,
  );
} else {
  console.log(`✓ check-spacing-conventions: no raw px in spacing properties`);
}

if (contractViolations.length > 0) {
  failed = true;
  console.error(`✗ check-spacing-conventions: spacing contract violations:`);
  for (const v of contractViolations) {
    console.error(`    ${v}`);
  }
  console.error(
    `    → recipes are contractual (component-spec.md §18); change spec + CSS + this script together`,
  );
} else {
  console.log(
    `✓ check-spacing-conventions: ${CONTRACT.length} contracted relationships hold`,
  );
}

process.exit(failed ? 1 : 0);
