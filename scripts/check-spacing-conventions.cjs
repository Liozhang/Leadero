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
 *   RULE 3 — CLAMP SCALE CEILING (spec §22.1, v1.35): size clamps
 *   (min/max width/height) may consume --space-* only within the legislated
 *   spacing scale (--space-8 = 32px ceiling, §18.3). Larger clamps are
 *   layout constants: Layer 3 semantic tokens or whitelisted literals —
 *   never spacing-scale members. (2026-08-21: a sweep mapped 88–480px
 *   clamps onto a --space-9..16 "ladder" with values off by 2–10×; the
 *   ladder was reverted and this guard re-hardened the same day.)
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
  [
    "17px",
    "research stepper connector: 18-1 to cross the node circle center (research-dash.css)",
  ],
  [
    "60px",
    "chat welcome hero top offset — one-off above the token ceiling space-8 (input.css)",
  ],
  [
    "64px",
    "api-key input right reserve for overlaid toggle+copy buttons (hub.css)",
  ],
]);

/**
 * Relationship contract (RULE 2): [file, selector, required declaration].
 * Mirrors component-spec.md §18. Keep in sync with the spec.
 */
const CONTRACT = [
  // ── Tab 行配方：space-4 顶 + page-content-padding 水平（0 底，内容自带 top padding）
  // v1.52b：独立壳 100vh 退役——配方移入 usage-dashboard 基座本身（覆盖规则已去重）
  [
    "leadero-hub.css",
    ".leadero-root .hub-search-seg",
    "padding: var(--space-4) var(--page-content-padding) 0",
  ],
  [
    "leadero-hub.css",
    ".leadero-root .leadero-brain-tabs-row",
    "padding: var(--space-4) var(--page-content-padding) 0",
  ],

  // ── pane 滚动内容配方：v1.71 布局批（2026-08-26 用户裁决「立法上下 32 照原型 .page」）
  // 顶 16 → 上下 32；水平维持 page-content-padding。节距由 hub-sections 节内 py-24 制
  // 承担（原容器 gap 契约退役——gap 与节内 py 叠加会翻倍）。
  // v1.52b：hub-search-slot 契约退役——唯一消费点恒挂 is-self-scroll（视图自带滚动骨架），pane-scroll 由视图自身承担；slot 基座仅 flex 骨架。
  // Following 单页滚动体（2026-08-17 三 tab 合并，三节共用一个滚动容器）
  [
    "leadero-hub.css",
    ".leadero-root .hub-following-body",
    "padding: var(--space-8) var(--page-content-padding)",
  ],
  [
    "leadero-hub.css",
    ".leadero-root .hub-settings-content",
    "padding: var(--space-4) var(--page-content-padding)",
  ],
  [
    "leadero-usage.css",
    ".leadero-root .usage-dashboard",
    "padding: var(--space-8) var(--page-content-padding)",
  ],
  [
    "leadero-hub.css",
    ".leadero-root .leadero-brain-content",
    "padding: var(--space-4) var(--page-content-padding)",
  ],

  // ── 节奏：分节内 gap-4 / 页面分节 gap-8 / PAGE 头→内容 gap-8
  //（hub-home 三条已移除：leadero-hub-home.css 于补 Q 全迁 HomePane tsx utility，
  //  pane 滚动配方/分节 gap 由 utility 承载，CSS 扫描覆盖不到，契约见 spec §18.1）
  [
    "leadero-hub.css",
    ".leadero-root .hub-settings-view",
    "gap: var(--space-8)",
  ],
  //（v1.71 布局批：hub-following-body 的页面分节 gap-8 契约退役——节距改由
  //  hub-sections 节内 py-24 制承担，原 gap 与 py 叠加会翻倍，见 spec §18.1。）
  //（v1.36 页头退役：PAGE 头→内容 gap-8 关系随 PageHeader 组件消亡；
  //  页面分节 gap-8 关系保留，见 spec §18.1。）
  // 统计合并页分节：容器 gap-6(24) + 分节包装 margin-2(8) = 32（§18 页面分节节奏；
  // v1.52：选择器改裸包装类——原复合形式永不匹配消费点，注册节奏曾静默失效）
  [
    "leadero-usage.css",
    ".leadero-root .usage-section-gap",
    "margin-top: var(--space-2)",
  ],
  // 统计双列卡片区：duo gap-8（与 hub-home duo 同节奏）
  [
    "leadero-usage.css",
    ".leadero-root .usage-cards-duo",
    "gap: var(--space-8)",
  ],
  // 控件内距 · filter chip（v1.55 用户裁决「对齐 button」：水平 8 = Button xs 档；
  // 高度 24 归位控件阶梯 xs。首条控件内距契约条目，§5.4 形态段 + §18.1 同步）
  [
    "leadero-hub.css",
    '.leadero-root [data-slot="toggle-group"][data-variant="filter"] [data-slot="toggle-group-item"]',
    "padding: var(--space-0-5) var(--space-2)",
  ],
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
  const css = stripComments(fs.readFileSync(path.join(CSS_DIR, file), "utf-8"));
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

// ───────────────────────── RULE 3: clamp scale ceiling (spec §22.1) ─────────────────────────

const clampViolations = [];
const clampPropRe = /(min|max)-(width|height):\s*([^;]+);/g;
const scaleStepRe = /--space-([0-9]+(?:-[0-9]+)?)/g;

for (const file of cssFiles) {
  const css = loadCss(file);
  for (const m of css.matchAll(clampPropRe)) {
    const prop = `${m[1]}-${m[2]}`;
    const value = m[3];
    for (const s of value.matchAll(scaleStepRe)) {
      // "0-75" → 0.75 (3px), "1-25" → 1.25 (5px), "12" → 12 (48px): steps ×4px
      const stepStr = s[1];
      const step = parseFloat(stepStr.replace("-", "."));
      if (step > 8) {
        clampViolations.push(
          `${file}: ${prop}: ${value.trim()} (${s[0]} exceeds scale ceiling --space-8)`,
        );
      }
    }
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

if (clampViolations.length > 0) {
  failed = true;
  console.error(
    `✗ check-spacing-conventions: spacing scale used for size clamps (spec §22.1):`,
  );
  for (const v of clampViolations) {
    console.error(`    ${v}`);
  }
  console.error(
    `    → clamps beyond --space-8 (32px) must use the layout ladder allowlist (--space-9/10/11/12/16) or a Layer 3 semantic token (--*-width / --row-height-* family, spec §22.1 registry)`,
  );
} else {
  console.log(
    `✓ check-spacing-conventions: size clamps within spacing scale (§22.1)`,
  );
}

process.exit(failed ? 1 : 0);
