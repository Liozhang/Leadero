/**
 * check-tokens.cjs
 * Build-time check: validate CSS custom property (design token) integrity.
 *
 * Three guarantees:
 *   1. REFERENCE VALIDITY (fail) — every `var(--xxx)` reference resolves to a
 *      definition in one of these four sources:
 *        a. leadero-tokens.css / leadero-theme-fallback.css (static)
 *        b. Zotero native vars  (scripts/zotero-vars.json contract)
 *        c. Runtime-injected    (injectThemeVars() allowlist below)
 *        d. A chain reference to another token that itself resolves
 *      Catches typos (`var(--spac-2)`), references to deleted tokens, and
 *      tokens defined only in a commented-out block.
 *
 *   2. DEAD TOKENS (warn) — tokens defined in leadero CSS but never referenced
 *      anywhere. Warn-only (not fail) because some are intentionally unused
 *      (e.g. dark-mode overrides of tokens whose light value is unused, or
 *      reserved design-system slots). Report for housekeeping.
 *
 *   3. UNRESOLVABLE CHAINS (warn) — tokens defined as `var(--other)` where
 *      `--other` cannot be resolved through the four sources. These silently
 *      cascade to `unset` at runtime.
 *
 * Exclusions:
 *   - @keyframes blocks
 *   - var() inside var() fallback ("var(--x, var(--y))" — only --x is checked)
 *   - Non-CSS-files (.scss in scripts/ are data sources, not subjects)
 *
 * Usage: node scripts/check-tokens.cjs
 * Exits 1 on reference-validity violations, 0 otherwise.
 */

const fs = require("fs");
const path = require("path");

const CSS_ROOT = path.join(
  __dirname,
  "..",
  "addon",
  "content",
  "chat",
  "react",
);
const ZOTERO_VARS_PATH = path.join(__dirname, "zotero-vars.json");

// ─────────────────────────────────────────────────────────────
// Runtime-injected tokens: injectThemeVars() in chatWindow.js /
// hubWindow.js reads these from XUL :root and re-injects into the
// iframe. Leadero may reference them without a static definition.
// Keep in sync with the `vars` arrays in those two files.
// ─────────────────────────────────────────────────────────────
const RUNTIME_INJECTED = new Set([
  // —— from both chatWindow.js + hubWindow.js ——
  "--fill-primary",
  "--fill-secondary",
  "--fill-tertiary",
  "--fill-quarternary",
  "--fill-quinary",
  "--fill-senary",
  "--material-sidepane",
  "--material-mix-quarternary",
  "--material-mix-quinary",
  "--accent-blue",
  "--accent-red",
  "--accent-green",
  "--accent-yellow",
  "--color-accent",
  "--zotero-font-size",
  // —— hubWindow.js only (Hub iframe) ——
  "--material-background",
  "--accent-orange",
  "--accent-teal",
  "--accent-purple",
  "--accent-caramel",
  "--accent-blue-bg",
  "--accent-blue-faint",
  "--accent-blue-subtle",
  "--accent-blue-light",
  "--accent-blue-medium",
  "--accent-blue-soft",
  "--accent-blue-strong",
  "--accent-blue-ring",
  "--accent-blue-dark",
  "--accent-green-bg",
  "--accent-red-bg",
  "--accent-yellow-bg",
  "--accent-yellow-text",
  "--accent-caramel-bg",
  "--accent-caramel-light",
  "--accent-caramel-ring",
  "--leadero-brand",
  "--leadero-brand-bg",
  "--font-size-base",
]);

// ─────────────────────────────────────────────────────────────
// 1. Load all known-valid token sources
// ─────────────────────────────────────────────────────────────

/** Recursively collect .css files under CSS_ROOT. */
function collectCssFiles(dir, base = "") {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      result.push(...collectCssFiles(path.join(dir, entry.name), rel));
    } else if (entry.name.endsWith(".css")) {
      result.push({ rel, full: path.join(dir, entry.name) });
    }
  }
  return result;
}

// Zotero native contract
const zoteroVars = new Set(
  JSON.parse(fs.readFileSync(ZOTERO_VARS_PATH, "utf8")).vars.map(
    (v) => "--" + v,
  ),
);

// ─────────────────────────────────────────────────────────────
// 2. Parse: extract definitions + references from each CSS file
// ─────────────────────────────────────────────────────────────

/**
 * Extract token definitions (`--name: value;`) and references (`var(--name)`)
 * from CSS source, skipping @keyframes blocks and comments.
 * @returns {{ definitions: Map<string, string>, references: Map<string, number[]> }}
 */
function parseCss(source) {
  // Strip /* ... */ comments first (CSS comments don't nest)
  const noComments = source.replace(/\/\*[\s\S]*?\*\//g, "");
  // Strip @keyframes blocks { ... } (non-nested by counting braces)
  let cleaned = "";
  let i = 0;
  while (i < noComments.length) {
    const keyframeStart = noComments.indexOf("@keyframes", i);
    if (keyframeStart === -1) {
      cleaned += noComments.slice(i);
      break;
    }
    cleaned += noComments.slice(i, keyframeStart);
    // Skip from @keyframes to its closing brace
    let braceOpen = noComments.indexOf("{", keyframeStart);
    if (braceOpen === -1) break;
    let depth = 1;
    let j = braceOpen + 1;
    while (j < noComments.length && depth > 0) {
      if (noComments[j] === "{") depth++;
      else if (noComments[j] === "}") depth--;
      j++;
    }
    i = j;
  }

  // Definitions: --name: value;  (any indentation, line-scoped)
  // Token names allow mixed case (leadero uses L1/L2 suffixes, e.g. --brain-level-L1-bg)
  const definitions = new Map();
  const defRe = /(--[a-zA-Z][a-zA-Z0-9-]*)\s*:\s*([^;]+)/g;
  let m;
  while ((m = defRe.exec(cleaned)) !== null) {
    // Keep first definition (later dark-mode @media overrides are same token)
    if (!definitions.has(m[1])) definitions.set(m[1], m[2].trim());
  }

  // References: var(--name[, fallback])
  const references = new Map();
  const refRe = /var\((--[a-zA-Z][a-zA-Z0-9-]*)/g;
  while ((m = refRe.exec(cleaned)) !== null) {
    const arr = references.get(m[1]) || [];
    arr.push(m.index);
    references.set(m[1], arr);
  }

  return { definitions, references };
}

// ─────────────────────────────────────────────────────────────
// 3. Run checks
// ─────────────────────────────────────────────────────────────

const PROJECT_ROOT = path.join(__dirname, "..");

/** Collect .ts/.tsx/.js/.jsx files under a root (for var() refs in JS). */
function collectSourceFiles(dir) {
  const result = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      result.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      result.push(full);
    }
  }
  return result;
}

const cssFiles = collectCssFiles(CSS_ROOT);
const allDefinitions = new Map(); // token -> Set of files defining it
const allReferences = new Map(); // token -> Set of files referencing it

for (const { rel, full } of cssFiles) {
  const src = fs.readFileSync(full, "utf8");
  const { definitions, references } = parseCss(src);
  for (const [tok] of definitions) {
    if (!allDefinitions.has(tok)) allDefinitions.set(tok, new Set());
    allDefinitions.get(tok).add(rel);
  }
  for (const [tok] of references) {
    if (!allReferences.has(tok)) allReferences.set(tok, new Set());
    allReferences.get(tok).add(rel);
  }
}

// Also scan JS/TS files for var() references. leadero's graph code
// (nodeRender.ts, GraphFilterDialog.tsx) builds token names inline, e.g.
// `var(--discovery-${et})`, `var(--type-${kind})`, `var(--level-${n})`.
// A token referenced only from JS must not be flagged as dead.
//
// IMPORTANT: JS references are used ONLY for dead-token suppression, NOT for
// the reference-validity check. JS contains dynamic templates (`${et}`),
// code-comment examples (`var(--xxx)`), and vendored bundles (mermaid) whose
// literal text is not a real leadero token reference. Validating them would
// produce false positives. Only CSS `var()` calls are hard-checked.
const jsReferences = new Set(); // tokens seen in JS (for dead-suppression only)
const jsRefRe = /var\((--[a-zA-Z][a-zA-Z0-9-]*)/g;
// Vendored / generated bundles to skip entirely (not leadero-authored code).
const JS_SKIP = /mermaid-standalone\.js$|katex.*\.js$/;
const SRC_DIRS = ["src", "addon/content"].map((d) =>
  path.join(PROJECT_ROOT, d),
);
for (const dir of SRC_DIRS) {
  for (const file of collectSourceFiles(dir)) {
    if (JS_SKIP.test(file)) continue;
    let src;
    try {
      src = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    let m;
    while ((m = jsRefRe.exec(src)) !== null) {
      // Skip template-literal placeholders (`var(--discovery-${et})` → the
      // regex captures `--discovery-`, which is not a real token). A real
      // leadero token never ends with a trailing dash.
      if (m[1].endsWith("-")) continue;
      jsReferences.add(m[1]);
    }
  }
}

// Combined "valid" set: leadero-defined OR Zotero-native OR runtime-injected
const isValid = (tok) =>
  allDefinitions.has(tok) || zoteroVars.has(tok) || RUNTIME_INJECTED.has(tok);

// Check 1: reference validity (FAIL)
const unresolvedRefs = [];
for (const [tok, files] of allReferences) {
  if (!isValid(tok)) {
    unresolvedRefs.push({ token: tok, files: [...files] });
  }
}

// Check 2: dead tokens (WARN)
const deadTokens = [];
for (const [tok, defFiles] of allDefinitions) {
  // Skip tokens that are also Zotero-native or runtime-injected
  // (those are contractually provided even if leadero never uses them)
  if (zoteroVars.has(tok) || RUNTIME_INJECTED.has(tok)) continue;
  // A token counts as "used" if referenced from CSS OR JS (inline styles).
  if (!allReferences.has(tok) && !jsReferences.has(tok)) {
    deadTokens.push({ token: tok, definedIn: [...defFiles] });
  }
}

// Check 3: unresolvable chains (WARN) — token defined as var(--x) where --x bad
const brokenChains = [];
for (const [tok, value] of allDefinitions) {
  const chainRe = /var\((--[a-zA-Z][a-zA-Z0-9-]*)/;
  const cm = chainRe.exec(value);
  if (cm && !isValid(cm[1])) {
    brokenChains.push({ token: tok, references: cm[1], value });
  }
}

// ─────────────────────────────────────────────────────────────
// 4. Report
// ─────────────────────────────────────────────────────────────

const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const GREEN = "\x1b[32m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

let exitCode = 0;

if (unresolvedRefs.length > 0) {
  console.error(
    `${RED}✖ check-tokens: ${unresolvedRefs.length} reference(s) to undefined tokens:${RESET}`,
  );
  for (const { token, files } of unresolvedRefs) {
    console.error(
      `  ${RED}${token}${RESET} ${DIM}← ${files.join(", ")}${RESET}`,
    );
  }
  console.error(
    `\n  These var() calls resolve to nothing and silently cascade to unset.`,
  );
  console.error(
    `  Fix the typo, define the token, or add to scripts/zotero-vars.json / RUNTIME_INJECTED.`,
  );
  exitCode = 1;
} else {
  console.log(
    `${GREEN}✓ check-tokens: all ${allReferences.size} referenced tokens resolve${RESET}`,
  );
}

if (deadTokens.length > 0) {
  console.warn(
    `${YELLOW}⚠ check-tokens: ${deadTokens.length} defined token(s) never referenced (informational):${RESET}`,
  );
  for (const { token, definedIn } of deadTokens) {
    console.warn(
      `  ${YELLOW}${token}${RESET} ${DIM}(${definedIn.join(", ")})${RESET}`,
    );
  }
  console.warn(
    `\n  These may be reserved slots, dark-mode-only values, or candidates for cleanup.${RESET}`,
  );
}

if (brokenChains.length > 0) {
  console.warn(
    `${YELLOW}⚠ check-tokens: ${brokenChains.length} token(s) defined via an unresolvable chain:${RESET}`,
  );
  for (const { token, references, value } of brokenChains) {
    console.warn(
      `  ${YELLOW}${token}${RESET}: ${DIM}${value}${RESET} ${YELLOW}→${RESET} ${RED}${references}${RESET} not defined`,
    );
  }
  exitCode = 1;
}

if (exitCode === 0) {
  console.log(`${GREEN}✓ check-tokens: ok${RESET}`);
}
process.exit(exitCode);
