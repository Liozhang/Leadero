/**
 * fix-ort-nodeos — Post-build patch: neutralize onnxruntime-web's node:os require.
 *
 * onnxruntime-web 1.27's only use of node:os is to read CPU count for thread
 * sizing: `typeof navigator > "u" ? require("node:os").cpus().length : navigator.hardwareConcurrency`.
 * In Zotero (browser-like), `navigator` exists so this branch is never taken at
 * runtime. But SpiderMonkey rejects the bundled require("node:os") statically
 * ("Dynamic require of node:os is not supported") before any code runs.
 *
 * esbuild's `alias` doesn't catch this because ORT wraps require in an internal
 * function (e.g. Gn("node:os")) — a dynamic require esbuild can't rewrite. So we
 * do a post-build text replace: any `XX("node:os")` call becomes an inline stub
 * object whose .cpus() returns a 4-element array. The surrounding ternary still
 * prefers navigator.hardwareConcurrency when navigator exists, so the stub is
 * only a fallback.
 *
 * Run after `zotero-plugin build` (same position as fix-console.js in package.json).
 */
import fs from 'fs';

const buildFile = '.scaffold/build/addon/content/scripts/leadero.js';

if (!fs.existsSync(buildFile)) {
  console.log('⚠ fix-ort-nodeos: build file not found, skipping');
  process.exit(0);
}

let content = fs.readFileSync(buildFile, 'utf8');
let changed = false;

// Match any function call with the literal "node:os" argument, e.g. Gn("node:os"),
// require("node:os"), e("node:os"). Replace with an inline stub object literal.
// The stub provides cpus() (the only thing ORT reads) + a few common os fields.
const stub =
  '({cpus:()=>[1,2,3,4],totalmem:()=>8589934592,freemem:()=>4294967296,platform:()=>"win32",arch:()=>"x64",EOL:"\\n"})';

const before = content;
content = content.replace(/[A-Za-z_$][A-Za-z0-9_$]*\("node:os"\)/g, stub);

if (content !== before) {
  changed = true;
  const matches = before.match(/[A-Za-z_$][A-Za-z0-9_$]*\("node:os"\)/g) || [];
  console.log(`✓ fix-ort-nodeos: replaced ${matches.length} occurrence(s) of X("node:os") with inline stub`);
} else {
  console.log('⚠ fix-ort-nodeos: no X("node:os") pattern found (already patched or ORT not bundled?)');
}

if (changed) {
  fs.writeFileSync(buildFile, content, 'utf8');
}
