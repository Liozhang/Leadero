/**
 * fix-ort-wasm — Post-build patch: neutralize onnxruntime-web's node:os require
 * AND inline the wasm worker .mjs module so ORT doesn't need import() at runtime.
 *
 * Two patches:
 * 1. Replace X("node:os") with an inline stub (node:os is only used for CPU
 *    count; Zotero has navigator so that branch isn't taken).
 * 2. Replace ORT's Qu function (which does `await import(url).default` to load
 *    the Emscripten .mjs glue) with a function that returns the module directly.
 *    SpiderMonkey can't `import()` a chrome:// URL, so we inline the .mjs content.
 *
 * Run after `zotero-plugin build` (same position as fix-console.js in package.json).
 */
import fs from 'fs';
import path from 'path';

const buildFile = '.scaffold/build/addon/content/scripts/leadero.js';
const ortDir = 'node_modules/onnxruntime-web/dist';

if (!fs.existsSync(buildFile)) {
  console.log('⚠ fix-ort-wasm: build file not found, skipping');
  process.exit(0);
}

let content = fs.readFileSync(buildFile, 'utf8');

// ── Patch 1: node:os stub ──
const osStub =
  '({cpus:()=>[1,2,3,4],totalmem:()=>8589934592,freemem:()=>4294967296,platform:()=>"win32",arch:()=>"x64",EOL:"\\n"})';
const before1 = content;
content = content.replace(/[A-Za-z_$][A-Za-z0-9_$]*\("node:os"\)/g, osStub);
if (content !== before1) {
  console.log('✓ fix-ort-wasm: patched node:os');
}

// ── Patch 1b: replace import.meta ──
// The inlined .jsep.mjs (ESM module) contains import.meta.url, which is illegal
// in non-module scripts (Zotero loads leadero.js as a plain script). This causes
// a SyntaxError that prevents the ENTIRE plugin from loading. Replace with a
// plain object literal.
const beforeMeta = content;
content = content.replace(/import\.meta\b/g, '({url:"chrome://leadero/content/scripts/leadero.js"})');
if (content !== beforeMeta) {
  console.log(`✓ fix-ort-wasm: replaced ${(beforeMeta.match(/import\.meta\b/g) || []).length} import.meta occurrence(s)`);
}

// ── Patch 2: inline the wasm .mjs module ──
// ORT's Qu = async e => (await import(/*webpackIgnore:true*/ e)).default
// We read the .jsep.mjs file (Emscripten glue), inject it as an IIFE that
// assigns to a global var, then replace Qu to return that var.
const mjsFile = path.join(ortDir, 'ort-wasm-simd-threaded.jsep.mjs');
if (fs.existsSync(mjsFile)) {
  let mjsContent = fs.readFileSync(mjsFile, 'utf8');
  // Wrap the ESM module: it does `export default ortWasmThreaded`.
  // Convert to an IIFE that sets globalThis.__ortWasmModule.
  // Replace the `export default` with an assignment.
  mjsContent = mjsContent.replace(
    /export\s+default\s+ortWasmThreaded/,
    'globalThis.__ortWasmModule = ortWasmThreaded',
  );
  // Remove the trailing isPthread bootstrap (it auto-runs in worker context;
  // we don't want it in the main thread).
  mjsContent = mjsContent.replace(
    /var isPthread[\s\S]*$/,
    '',
  );

  // Inject the module code at the top of leadero.js (as an IIFE).
  const injectedCode = `(function(){${mjsContent}})();\n`;

  // Now replace Qu. The pattern in the minified output is:
  // Qu=async e=>(await import(/*webpackIgnore:true*/ /*@vite-ignore*/e)).default
  // or a variation. We replace the import() call with a reference to our global.
  const quPattern = /([A-Za-z_$][A-Za-z0-9_$]*)=async\s+([A-Za-z_$][A-Za-z0-9_$]*)=>\(await import\(\/\*webpackIgnore:true\*\/[^)]*\)\)\.default/;
  const quMatch = content.match(quPattern);
  if (quMatch) {
    const fnName = quMatch[1];
    const replacement = `${fnName}=async()=>globalThis.__ortWasmModule`;
    content = content.replace(quPattern, replacement);
    console.log(`✓ fix-ort-wasm: replaced ${fnName} (import() → inlined module)`);

    // Inject the mjs content at the very top of the file.
    content = injectedCode + content;
  } else {
    console.log('⚠ fix-ort-wasm: Qu pattern not found — trying alternate pattern');
    // Try without the webpackIgnore comment
    const altPattern = /([A-Za-z_$][A-Za-z0-9_$]*)=async\s+([A-Za-z_$][A-Za-z0-9_$]*)=>\(await import\((?:\/\*[^*]*\*\/\s*)*([^)]+)\)\)\.default/;
    const altMatch = content.match(altPattern);
    if (altMatch) {
      const fnName = altMatch[1];
      const replacement = `${fnName}=async()=>globalThis.__ortWasmModule`;
      content = content.replace(altPattern, replacement);
      content = injectedCode + content;
      console.log(`✓ fix-ort-wasm: replaced ${fnName} (alt pattern)`);
    } else {
      console.log('⚠ fix-ort-wasm: could not find import() pattern to replace');
    }
  }
} else {
  console.log('⚠ fix-ort-wasm: .jsep.mjs not found at ' + mjsFile);
}

fs.writeFileSync(buildFile, content, 'utf8');
console.log('✓ fix-ort-wasm: done');
