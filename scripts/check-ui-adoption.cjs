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
  process.exit(0);
}
