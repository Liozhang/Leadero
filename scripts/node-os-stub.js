/**
 * node:os stub for Zotero (esbuild alias target).
 *
 * onnxruntime-web 1.27's only use of node:os is:
 *   typeof navigator > "u" ? require("node:os").cpus().length : navigator.hardwareConcurrency
 * In Zotero (browser-like), `navigator` exists, so the node:os branch is never
 * taken at runtime. But esbuild can't resolve "node:os" when bundling for
 * firefox115, so we alias it here. cpus() returns a 4-element array as a sane
 * fallback in case the branch is somehow hit.
 */
module.exports = {
  cpus: () => [1, 2, 3, 4],
  totalmem: () => 8 * 1024 * 1024 * 1024,
  freemem: () => 4 * 1024 * 1024 * 1024,
  platform: () => "win32",
  arch: () => "x64",
  hostname: () => "localhost",
  type: () => "Windows_NT",
  release: () => "10.0",
  EOL: "\n",
};
