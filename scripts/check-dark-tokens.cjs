/**
 * check-dark-tokens.cjs
 * Build-time check: integrity of `@media (prefers-color-scheme: dark)` branches.
 *
 * Two guarantees:
 *
 *   A. DARK OVERRIDE VALIDITY (fail) — every `--token` redefined inside a
 *      dark block must correspond to a real token: a base definition outside
 *      dark blocks, a Zotero native var, a runtime-injected var, or at least
 *      one var() reference anywhere. A typo'd override (`--acccent-blue`)
 *      silently no-ops in dark mode; a dead override drifts from the light
 *      value it was meant to replace.
 *
 *   B. NO HARDCODED COLORS IN DARK SELECTOR RULES (fail) — inside a dark
 *      block, ordinary declarations (non-`--` properties) must not carry
 *      color literals (#hex / rgb() / hsl() / oklch() …). Dark values belong
 *      in token definitions; a selector rule with a literal is a dark-only
 *      hardcode that the token guards cannot see (precedent: the
 *      brain-concept yellow rgba fixed on 2026-08-18).
 *      Custom property definitions (`--x: #abc`) are the LEGAL place for
 *      literals and are not flagged.
 *
 * Usage: node scripts/check-dark-tokens.cjs
 * Exits 1 on any violation, 0 otherwise.
 */

const fs = require("fs");
const path = require("path");

// Keep in sync with scripts/check-tokens.cjs
const CSS_ROOTS = [
  path.join(__dirname, "..", "addon", "content", "chat", "react"),
  path.join(__dirname, "..", "addon", "content", "css"),
  path.join(__dirname, "..", "addon", "content", "cron"),
].filter((p) => fs.existsSync(p));

const CSS_SKIP = new Set([
  "katex-bundled.css",
  "github.css",
  "tw.css",
  "tw-source.css",
  "shadcn-utils.css",
]);

const RUNTIME_INJECTED = new Set(
  JSON.parse(fs.readFileSync(path.join(__dirname, "theme-vars.json"), "utf8")),
);
const ZOTERO_VARS = new Set(
  JSON.parse(
    fs.readFileSync(path.join(__dirname, "zotero-vars.json"), "utf8"),
  ).vars.map((v) => "--" + v),
);

// ─────────────────────────────────────────────────────────────

function collectCssFiles(dir, base = "") {
  const result = [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      result.push(...collectCssFiles(path.join(dir, entry.name), rel));
    } else if (entry.name.endsWith(".css") && !CSS_SKIP.has(entry.name)) {
      result.push(path.join(dir, entry.name));
    }
  }
  return result;
}

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * Extract bodies of `@media (prefers-color-scheme: dark)` blocks.
 * Returns { darkBodies: string[], lightSource: string } where lightSource
 * is the input with all dark blocks removed (for base-definition parsing).
 */
function splitDarkBlocks(source) {
  const darkBodies = [];
  let lightSource = "";
  const re = /@media[^{]*prefers-color-scheme\s*:\s*dark[^{]*\{/g;
  let last = 0;
  let m;
  while ((m = re.exec(source)) !== null) {
    lightSource += source.slice(last, m.index);
    let depth = 1;
    let j = m.index + m[0].length;
    while (j < source.length && depth > 0) {
      if (source[j] === "{") depth++;
      else if (source[j] === "}") depth--;
      j++;
    }
    darkBodies.push(source.slice(m.index + m[0].length, j - 1));
    last = j;
    re.lastIndex = j;
  }
  lightSource += source.slice(last);
  return { darkBodies, lightSource };
}

const DEF_RE = /(--[a-zA-Z][a-zA-Z0-9-]*)\s*:(?!:)\s*([^;{\n]+)/g;
const REF_RE = /var\((--[a-zA-Z][a-zA-Z0-9-]*)/g;
const COLOR_LITERAL_RE =
  /(?:#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\s*\()/;

// ─────────────────────────────────────────────────────────────

const files = CSS_ROOTS.flatMap((r) => collectCssFiles(r));
const baseDefinitions = new Set();
const lightReferences = new Set();
const darkReferences = new Set();
const darkDefined = [];
const violations = [];

for (const file of files) {
  const rel = path.relative(path.join(__dirname, ".."), file);
  const source = stripComments(fs.readFileSync(file, "utf8"));
  const { darkBodies, lightSource } = splitDarkBlocks(source);

  // Base definitions from the light remainder. References are split:
  // light-side refs prove a token is real; dark-only refs do NOT (a typo
  // override referenced by another dead dark rule would self-validate —
  // audit K closed this hole).
  let m;
  DEF_RE.lastIndex = 0;
  while ((m = DEF_RE.exec(lightSource)) !== null) baseDefinitions.add(m[1]);
  REF_RE.lastIndex = 0;
  while ((m = REF_RE.exec(lightSource)) !== null) lightReferences.add(m[1]);
  for (const body of darkBodies) {
    REF_RE.lastIndex = 0;
    while ((m = REF_RE.exec(body)) !== null) darkReferences.add(m[1]);
  }

  for (const body of darkBodies) {
    // Guarantee B: no color literals in selector-rule declarations.
    const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
    let r;
    while ((r = ruleRe.exec(body)) !== null) {
      const declarations = r[2];
      const declRe = /([a-zA-Z-][a-zA-Z0-9-]*)\s*:(?!:)\s*([^;]+)/g;
      let d;
      while ((d = declRe.exec(declarations)) !== null) {
        const prop = d[1];
        const value = d[2].trim();
        if (prop.startsWith("--")) continue; // token definitions are legal
        if (COLOR_LITERAL_RE.test(value)) {
          violations.push(
            `${rel}: dark selector \`${r[1].trim().slice(0, 60)}\` has ` +
              `hardcoded color in \`${prop}: ${value.slice(0, 50)}\` — ` +
              `move the value to a token`,
          );
        }
      }
    }
    // Guarantee A collection: dark-defined tokens.
    DEF_RE.lastIndex = 0;
    let t;
    while ((t = DEF_RE.exec(body)) !== null) {
      darkDefined.push({ name: t[1], rel });
    }
  }
}

const darkOnlyWarnings = [];
for (const { name, rel } of darkDefined) {
  const hasBase =
    baseDefinitions.has(name) ||
    ZOTERO_VARS.has(name) ||
    RUNTIME_INJECTED.has(name) ||
    lightReferences.has(name);
  if (!hasBase && darkReferences.has(name)) {
    // Defined AND referenced only inside dark blocks: not provably dead,
    // but nothing anchors it on the light side — report for review.
    darkOnlyWarnings.push(`${rel}: \`${name}\` exists only inside dark blocks`);
  } else if (!hasBase) {
    violations.push(
      `${rel}: dark override \`${name}\` has no base definition and no ` +
        `var() reference — typo or dead override (silently no-ops)`,
    );
  }
}

// ─────────────────────────────────────────────────────────────

if (violations.length > 0) {
  console.error("✗ check-dark-tokens: violations found:\n");
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}
if (darkOnlyWarnings.length > 0) {
  console.warn("  dark-only tokens (review):");
  for (const w of darkOnlyWarnings) console.warn(`  [~] ${w}`);
}
console.log(
  `✓ check-dark-tokens: ${darkDefined.length} dark overrides valid, ` +
    `no hardcoded colors in dark selector rules (${files.length} files)`,
);
