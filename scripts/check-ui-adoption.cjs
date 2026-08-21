#!/usr/bin/env node
/**
 * check-ui-adoption.cjs
 * Build-time guard: ensure React consumers do not regress to raw interactive
 * HTML elements. The Hub/UI layer is fully on shadcn Base UI primitives
 * (@/components/ui/*); a raw <button>/<input>/<select>/<textarea> in a consumer
 * file is a regression and must be routed through the matching ui/ primitive.
 *
 * Scope: all .tsx under src/react, EXCEPT src/react/components/ui (the primitives
 * themselves legitimately render raw elements — that is their implementation).
 *
 * This is a heuristic regex baseline that backs up the authoritative ESLint
 * rule `no-restricted-syntax` in eslint.config.mjs (which uses the AST and is
 * precise). Keep both in sync: same 4 elements, same ui/ exemption.
 *
 * Layer 2 (2026-08-21): inside ui/, every rendered interactive element must
 * be tagged with `data-slot` — the XUL reset in leadero-layout.css targets
 * `button/input/select/textarea :not([data-slot])` as UNLAYERED rules that
 * beat Tailwind utilities, so an untagged element silently loses padding,
 * hover background, and active color (real case: combobox clear button,
 * DetailPanel close button — both plain JSX). Two sources satisfy the tag:
 *   A. JSX opening tags   <button|input|select|textarea … data-slot=… >
 *   B. useRender({ defaultTagName: "button|…", state: { slot: "…" } }) —
 *      Base UI emits state entries as data-* attributes DYNAMICALLY
 *      (getStateAttributesProps.js builds `data-${key}`; a literal grep for
 *      "data-slot" in useRenderElement.js finds nothing — don't re-verify
 *      by string search). So a useRender call passes with either an explicit
 *      data-slot prop or a `slot:` entry in its state.
 *
 * Usage: node scripts/check-ui-adoption.cjs
 * Exits 1 on violation, 0 on pass.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "src", "react");
const UI_DIR = path.join(ROOT, "components", "ui");

// <button>/<input>/<select>/<textarea> as JSX opening tags.
// The (?=[\s/>]) lookahead rules out <Button (capital) and <inputX identifiers.
// NOTE: the lookahead needs a char AFTER the tag name — when the tag sits at
// end-of-line with attributes on the next line (common JSX formatting), the
// split() line has no trailing char and the lookahead would fail silently.
// Matching against `line + "\n"` restores it (this was a real blind spot that
// let 4 raw <select>/<input> regressions through).
const RAW_ELEMENTS = ["button", "input", "select", "textarea"];
const RAW_RE = new RegExp(`<(${RAW_ELEMENTS.join("|")})(?=[\\s/>])`);

// Lines that are comments — these may legitimately contain "<button" in prose.
const COMMENT_RE = /^\s*(\*|\/\/)/;

/** Recursively collect .tsx files under dir, skipping excluded dirs. */
function collectTsx(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === UI_DIR) continue; // exempt the primitives folder
      collectTsx(full, acc);
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      acc.push(full);
    }
  }
  return acc;
}

// Known intentional native <button> elements (semantic / CSS-driven cards).
// Keys are `file:firstClassNameToken` — the first token of the element's
// className attribute, scanned forward from the opening tag (attributes
// may span lines). Line-number keys drifted on every import insertion
// (补 L lesson); className keys survive reformatting.
const ALLOWED_RAW = new Set([
  "src/react/components/Hub/following/TrackedEntitiesSection.tsx:hub-tracking-entity-main",
  "src/react/components/Hub/research/MethodSelector.tsx:hub-research-method-card",
]);

/** First className token within `lines` starting at index i (searches 8 lines
 *  — attributes like key/type/aria-pressed may precede className). */
function firstClassToken(lines, i) {
  for (let j = i; j < Math.min(i + 8, lines.length); j++) {
    const m = lines[j].match(/className=\{?[`"']([A-Za-z0-9_-]+)/);
    if (m) return m[1];
  }
  return "";
}

const files = collectTsx(ROOT, []);
let violations = 0;
const details = [];

for (const file of files) {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (COMMENT_RE.test(line)) continue;
    // Append \n so EOL tags (attributes on the next line) satisfy the lookahead.
    const m = (line + "\n").match(RAW_RE);
    if (m) {
      const rel = path
        .relative(path.join(__dirname, ".."), file)
        .replace(/\\/g, "/");
      const key = `${rel}:${firstClassToken(lines, i)}`;
      if (ALLOWED_RAW.has(key)) continue;
      details.push(
        `  ${rel}:${i + 1}: raw <${m[1]}> — use @/components/ui/${m[1]}`,
      );
      violations++;
    }
  }
}

if (violations > 0) {
  console.error(
    `✗ ${violations} raw interactive element(s) in consumers (must use shadcn Base UI primitives):`,
  );
  for (const d of details) console.error(d);
  console.error(
    "\nFix: import the matching component from @/components/ui/* instead.",
  );
  process.exit(1);
} else {
  console.log(
    `✓ UI adoption check passed — 0 raw interactive elements across ${files.length} consumer .tsx files`,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Layer 2 — ui/ primitives must hand-tag rendered interactive elements.
// The XUL reset (`button:not([data-slot])`, unlayered) beats Tailwind
// utilities, so a missing data-slot kills padding/hover-bg/active-color.
// ─────────────────────────────────────────────────────────────────────────────
const uiTsx = [];
(function collectUiTsx(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectUiTsx(full);
    else if (entry.isFile() && entry.name.endsWith(".tsx")) uiTsx.push(full);
  }
})(UI_DIR);

const tagViolations = [];
for (const file of uiTsx) {
  const rel = path
    .relative(path.join(__dirname, ".."), file)
    .replace(/\\/g, "/");
  const src = fs
    .readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

  // A. JSX opening tags — attributes span lines until the tag's closing ">"
  // (a ">" inside an attribute value would end the span early; no such case
  // exists in ui/ today).
  const tagRe = new RegExp(
    `<(${RAW_ELEMENTS.join("|")})(?=[\\s/>])([^>]*)>`,
    "g",
  );
  for (const m of src.matchAll(tagRe)) {
    if (!/data-slot\s*=/.test(m[2])) {
      tagViolations.push(`  ${rel}: <${m[1]}> opening tag without data-slot`);
    }
  }

  // B. useRender({ defaultTagName: "button" … }) — the tag comes from
  // state.slot (emitted as data-slot by Base UI) or an explicit data-slot
  // prop; window bounded to the next defaultTagName to avoid bleeding into
  // a following call.
  const renderRe = new RegExp(
    `defaultTagName:\\s*["'](${RAW_ELEMENTS.join("|")})["']`,
    "g",
  );
  const renderMatches = [...src.matchAll(renderRe)];
  for (let k = 0; k < renderMatches.length; k++) {
    const m = renderMatches[k];
    const end =
      k + 1 < renderMatches.length ? renderMatches[k + 1].index : m.index + 1600;
    const callSrc = src.slice(m.index, end);
    // Quoted key form `"data-slot":` (hyphenated keys require quotes in JS).
    const tagged =
      /["']?data-slot["']?\s*:/.test(callSrc) || /slot\s*:\s*["']/.test(callSrc);
    if (!tagged) {
      tagViolations.push(
        `  ${rel}: useRender(${m[1]}) without data-slot prop or state.slot`,
      );
    }
  }
}

if (tagViolations.length > 0) {
  console.error(
    `✗ ${tagViolations.length} untagged interactive element(s) in ui/ (XUL reset targets :not([data-slot]) — padding/hover/active utilities die):`,
  );
  for (const d of tagViolations) console.error(d);
  console.error(
    "\nFix: hand-write data-slot=\"…\" on the element (Base UI useRender does not emit it).",
  );
  process.exit(1);
} else {
  console.log(
    `✓ ui/ data-slot check passed — all interactive elements tagged across ${uiTsx.length} primitive .tsx files`,
  );
}

process.exit(0);
