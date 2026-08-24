/**
 * check-css-orphans.cjs
 * Build-time check: every .css file under addon/content/chat/react/ must be
 * imported somewhere in src/react/ (directly or via index.tsx injectStyles).
 * Catches dead CSS files that bloat the bundle and risk style drift.
 *
 * Exclusions: katex-bundled.css (runtime-loaded, not imported).
 *
 * Usage: node scripts/check-css-orphans.cjs
 * Exits 1 on orphan found, 0 on pass.
 */

const fs = require('fs');
const path = require('path');

const CSS_ROOT = path.join(__dirname, '..', 'addon', 'content', 'chat', 'react');
const SRC_ROOT = path.join(__dirname, '..', 'src', 'react');

// Files that are intentionally loaded at runtime, not via import.
const ALLOWED_ORPHANS = new Set([
  'katex-bundled.css',
  // Tailwind v4 编译输入源文件（build-tailwind.mjs 读取，非运行时 import）
  'tw-source.css',
  // shadcn Base UI 样式定义（被 tw-source.css @import，编译时处理）
  'shadcn-utils.css',
]);

/** Recursively collect all .css files under CSS_ROOT (including subdirs). */
function collectCssFiles(dir, base = '') {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      result.push(...collectCssFiles(path.join(dir, entry.name), rel));
    } else if (entry.name.endsWith('.css')) {
      result.push(rel);
    }
  }
  return result;
}

/** Recursively collect all source files (.ts/.tsx) under SRC_ROOT. */
function collectSourceFiles(dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...collectSourceFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      result.push(full);
    }
  }
  return result;
}

const cssFiles = collectCssFiles(CSS_ROOT);
const sourceFiles = collectSourceFiles(SRC_ROOT);

// Read all source content once.
const sourceContents = sourceFiles.map((f) => fs.readFileSync(f, 'utf8'));

const orphans = [];
for (const cssRel of cssFiles) {
  if (ALLOWED_ORPHANS.has(cssRel) || ALLOWED_ORPHANS.has(path.basename(cssRel))) continue;
  const basename = path.basename(cssRel);
  // A CSS file is "used" if its basename appears in any source import or string.
  const isUsed = sourceContents.some((content) => content.includes(basename));
  if (!isUsed) {
    orphans.push(cssRel);
  }
}

/**
 * v1.52 S1 迁移收尾（2026-08-24 审计批 A）：退役类 deny-list。
 * hub-following-status 家族已全量迁移至 hub-status[data-tone]，源码/CSS 再出现即 fail。
 * (?![-\w]) 边界：放过 locale 键 hub-following-status-inactive（文案键，非类名）。
 */
const BANNED_CLASS_REGEX = /hub-following-status(?![-\w])/;
let bannedFound = false;
for (let i = 0; i < sourceFiles.length; i++) {
  if (BANNED_CLASS_REGEX.test(sourceContents[i])) {
    console.error(`\x1b[31m✖ check-css-orphans: banned class "hub-following-status" in ${sourceFiles[i]}\x1b[0m`);
    console.error('  已于 v1.52 S1 迁移收尾退役，请改用 hub-status + data-tone（见 hub.css 单源类注释）');
    bannedFound = true;
  }
}
for (const cssRel of cssFiles) {
  const content = fs.readFileSync(path.join(CSS_ROOT, cssRel), 'utf8');
  if (BANNED_CLASS_REGEX.test(content)) {
    console.error(`\x1b[31m✖ check-css-orphans: banned class "hub-following-status" in ${cssRel}\x1b[0m`);
    console.error('  已于 v1.52 S1 迁移收尾退役，请改用 hub-status + data-tone（见 hub.css 单源类注释）');
    bannedFound = true;
  }
}

if (bannedFound) process.exit(1);

if (orphans.length > 0) {
  console.error('\x1b[31m✖ check-css-orphans: orphan CSS files (not imported anywhere):\x1b[0m');
  for (const o of orphans) {
    console.error(`  ${o}`);
  }
  console.error('\nEither import these files or delete them. If runtime-loaded, add to ALLOWED_ORPHANS in scripts/check-css-orphans.cjs');
  process.exit(1);
} else {
  console.log('✓ check-css-orphans: no orphan CSS files');
}
