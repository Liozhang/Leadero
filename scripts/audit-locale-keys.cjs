#!/usr/bin/env node
/**
 * Audit locale keys: compare ALL_LOCALE_KEYS, FTL definitions, and code references.
 *
 * Outputs:
 * 1. Keys missing from FTL (in ALL_LOCALE_KEYS but not defined in FTL files)
 * 2. Orphaned FTL keys (in FTL files but not in ALL_LOCALE_KEYS)
 * 3. Code getString calls with keys not in ALL_LOCALE_KEYS
 * 4. FTL keys with truly empty values (no value and no attributes with value)
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FTL_DIRS = [
  path.join(ROOT, 'addon', 'locale', 'en-US'),
  path.join(ROOT, 'addon', 'locale', 'zh-CN'),
  path.join(ROOT, 'addon', 'locale', 'zh-TW'),
];
const GENERATED_FILE = path.join(ROOT, 'src', 'locale-keys.generated.ts');

// ---------------------------------------------------------------------------
// 1. Parse ALL_LOCALE_KEYS from generated file
// ---------------------------------------------------------------------------
const generatedContent = fs.readFileSync(GENERATED_FILE, 'utf8');
const allLocaleKeys = [];
const re = /^\s+"([^"]+)",$/gm;
let m;
while ((m = re.exec(generatedContent)) !== null) {
  allLocaleKeys.push(m[1]);
}
const allKeysSet = new Set(allLocaleKeys);

// ---------------------------------------------------------------------------
// 2. Parse FTL message IDs, values, and attributes from each locale file
// ---------------------------------------------------------------------------
function parseFTL(content) {
  const messages = {};
  const lines = content.split(/\r?\n/);
  let currentId = null;
  let currentAttrs = {};
  let currentValue = [];
  let inMultiline = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    // Attribute line (starts with .)
    if (trimmed.startsWith('.')) {
      if (currentId) {
        // Parse attribute: .attr-name = value
        const attrEq = trimmed.indexOf('=');
        if (attrEq > 0) {
          const attrName = trimmed.slice(1, attrEq).trim();
          const attrValue = trimmed.slice(attrEq + 1).trim();
          if (attrName && !currentAttrs[attrName]) {
            currentAttrs[attrName] = attrValue;
          }
        }
      }
      continue;
    }

    // Check if this line starts a new message
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      // Finalize previous message
      if (currentId) {
        messages[currentId] = {
          value: currentValue.join('\n').trim(),
          attributes: { ...currentAttrs },
        };
      }

      const possibleId = trimmed.slice(0, eqIndex).trim();
      // FTL IDs: lowercase start, can contain hyphens, digits, and uppercase letters
      if (/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(possibleId)) {
        currentId = possibleId;
        currentAttrs = {};
        const afterEq = trimmed.slice(eqIndex + 1).trim();
        if (afterEq === '') {
          currentValue = [];
          inMultiline = true;
        } else {
          currentValue = [afterEq];
          inMultiline = false;
        }
      } else {
        // Not a valid top-level ID
        currentId = null;
        currentValue = [];
        inMultiline = false;
      }
    } else if (currentId && inMultiline) {
      // Continuation of multiline value
      currentValue.push(trimmed);
    }
  }

  // Finalize last message
  if (currentId) {
    messages[currentId] = {
      value: currentValue.join('\n').trim(),
      attributes: { ...currentAttrs },
    };
  }

  return messages;
}

const localeData = {};
for (const dir of FTL_DIRS) {
  const localeName = path.basename(dir);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.ftl'));
  const allMessages = {};
  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    const messages = parseFTL(content);
    Object.assign(allMessages, messages);
  }
  localeData[localeName] = allMessages;
}

const enMessages = localeData['en-US'] || {};
const enKeys = new Set(Object.keys(enMessages));
const zhCNKeys = new Set(Object.keys(localeData['zh-CN'] || {}));
const zhTWKeys = new Set(Object.keys(localeData['zh-TW'] || {}));

// ---------------------------------------------------------------------------
// 3. Find getString calls in source code
// ---------------------------------------------------------------------------
const srcFiles = [];
function walkDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.name === 'node_modules') continue;
    if (entry.name.startsWith('.') && entry.name !== '.') continue;
    if (entry.name === 'typings' || entry.name === 'locale-keys.generated.ts') continue;
    if (entry.isDirectory()) {
      walkDir(full);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      srcFiles.push(full);
    }
  }
}
walkDir(path.join(ROOT, 'src'));

const codeKeys = new Set();
const codeKeySources = {};
for (const file of srcFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  const re2 = /getString\("([^"]+)"(?:\)|,)/g;
  let mm;
  while ((mm = re2.exec(content)) !== null) {
    const key = mm[1];
    codeKeys.add(key);
    if (!codeKeySources[key]) codeKeySources[key] = [];
    const lineNum = content.slice(0, mm.index).split('\n').length;
    codeKeySources[key].push(`${rel}:${lineNum}`);
  }
}

// ---------------------------------------------------------------------------
// 4. Helper: check if a message has substantive content
// ---------------------------------------------------------------------------
function hasContent(msg) {
  if (!msg) return false;
  if (msg.value && msg.value.trim()) return true;
  for (const [attrName, attrValue] of Object.entries(msg.attributes)) {
    if (attrValue && attrValue.trim()) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 5. Compare sets
// ---------------------------------------------------------------------------
const missingFromFTL = [...allKeysSet].filter(k => !enMessages[k]);
const orphanedFTL = [...enKeys].filter(k => !allKeysSet.has(k));
const codeNotInKeys = [...codeKeys].filter(k => !allKeysSet.has(k));

// Check empty values (messages with no value AND no substantive attributes)
const emptyInLocale = {};
for (const [locale, messages] of Object.entries(localeData)) {
  const empty = [];
  for (const [key, msg] of Object.entries(messages)) {
    if (!hasContent(msg)) {
      empty.push(key);
    }
  }
  if (empty.length) emptyInLocale[locale] = empty;
}

// ---------------------------------------------------------------------------
// 6. Report
// ---------------------------------------------------------------------------
console.log('=== Locale Audit Report ===');
console.log(`ALL_LOCALE_KEYS count: ${allKeysSet.size}`);
console.log(`en-US FTL messages count: ${enKeys.size}`);
console.log(`zh-CN FTL messages count: ${zhCNKeys.size}`);
console.log(`zh-TW FTL messages count: ${zhTWKeys.size}`);
console.log(`Source code getString literal count: ${codeKeys.size}`);
console.log();

console.log(`--- Keys in ALL_LOCALE_KEYS but MISSING from en-US FTL (${missingFromFTL.length}) ---`);
if (missingFromFTL.length) {
  for (const k of missingFromFTL) console.log(`  ${k}`);
} else {
  console.log('  (none)');
}
console.log();

console.log(`--- Orphaned FTL keys in en-US (not in ALL_LOCALE_KEYS) (${orphanedFTL.length}) ---`);
if (orphanedFTL.length) {
  for (const k of orphanedFTL) console.log(`  ${k}`);
} else {
  console.log('  (none)');
}
console.log();

console.log(`--- getString calls in code with keys NOT in ALL_LOCALE_KEYS (${codeNotInKeys.length}) ---`);
if (codeNotInKeys.length) {
  for (const k of codeNotInKeys) {
    console.log(`  ${k}`);
    for (const loc of (codeKeySources[k] || [])) {
      console.log(`    -> ${loc}`);
    }
  }
} else {
  console.log('  (none)');
}
console.log();

console.log('--- FTL keys with no substantive content (empty value + empty attributes) ---');
for (const [locale, empties] of Object.entries(emptyInLocale)) {
  console.log(`  ${locale}: ${empties.length} empty`);
  for (const k of empties.slice(0, 50)) console.log(`    ${k}`);
  if (empties.length > 50) console.log(`    ... and ${empties.length - 50} more`);
}

// Also check per-locale missing keys
console.log();
console.log('--- Keys missing from zh-CN (present in en-US but missing in zh-CN) ---');
const missingZhCN = [...enKeys].filter(k => !zhCNKeys.has(k));
console.log(`  ${missingZhCN.length} keys`);
for (const k of missingZhCN) console.log(`  ${k}`);

console.log();
console.log('--- Keys missing from zh-TW (present in en-US but missing in zh-TW) ---');
const missingZhTW = [...enKeys].filter(k => !zhTWKeys.has(k));
console.log(`  ${missingZhTW.length} keys`);
for (const k of missingZhTW) console.log(`  ${k}`);
