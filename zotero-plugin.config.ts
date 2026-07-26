import { defineConfig } from "zotero-plugin-scaffold";
import pkg from "./package.json";

export default defineConfig({
  source: ["src", "addon"],
  dist: ".scaffold/build",
  name: pkg.config.addonName,
  id: pkg.config.addonID,
  namespace: pkg.config.addonRef,
  updateURL: `https://github.com/{{owner}}/{{repo}}/releases/download/release/${
    pkg.version.includes("-") ? "update-beta.json" : "update.json"
  }`,
  xpiDownloadLink:
    "https://github.com/{{owner}}/{{repo}}/releases/download/v{{version}}/{{xpiName}}.xpi",

  build: {
    assets: ["addon/**/*.*", "src/core/pdf/lib/*.jar"],
    define: {
      ...pkg.config,
      author: pkg.author,
      description: pkg.description,
      homepage: pkg.homepage || "https://github.com/Liozhang/leadero",
      buildVersion: pkg.version,
      buildTime: "{{buildTime}}",
    },
    prefs: {
      prefix: pkg.config.prefsPrefix,
    },
    esbuildOptions: [
      {
        entryPoints: ["src/index.ts"],
        define: {
          __env__: `"${process.env.NODE_ENV}"`,
          __buildVersion__: JSON.stringify(pkg.version),
        },
        banner: {
          js: `
// Expose globalThis as _globalThis — used throughout the codebase.
// Previously this helper was injected into the bundle as a side-effect of bundling ai@3;
// ai@7 no longer triggers it, so we define it explicitly here.
var _globalThis = globalThis;
// Polyfill console for Zotero SpiderMonkey environment
if (typeof console === 'undefined') {
  const logToZotero = (prefix, args) => {
    const msg = Array.from(args).map(a => {
      if (typeof a === 'string') return a;
      if (typeof a === 'number' || typeof a === 'boolean') return String(a);
      if (typeof a === 'object' && a !== null) {
        try {
          return JSON.stringify(a, function(key, value) {
            if (typeof value === 'object' && value !== null) {
              if (value.nodeType) return '[DOM Node]';
              if (typeof value[Symbol.iterator] === 'function') return '[Iterable]';
            }
            return value;
          });
        } catch (e) {
          return '[Object]';
        }
      }
      return String(a);
    }).join(' ');
    if (typeof Zotero !== 'undefined' && Zotero.debug) {
      Zotero.debug(prefix + ' ' + msg);
    }
  };
  this.console = {
    log: function(...args) { logToZotero('[console.log]', args); },
    error: function(...args) { logToZotero('[console.error]', args); },
    warn: function(...args) { logToZotero('[console.warn]', args); },
    info: function(...args) { logToZotero('[console.info]', args); },
    debug: function(...args) { logToZotero('[console.debug]', args); },
    group: function() {},
    groupCollapsed: function() {},
    groupEnd: function() {},
    trace: function() {},
    table: function() {},
    time: function() {},
    timeLog: function() {},
    timeEnd: function() {},
    clear: function() {},
    count: function() {},
    assert: function() {},
    dir: function() {},
    dirxml: function() {}
  };
}
// Global console reference
var console = this.console;
// Polyfill Buffer for jszip (used by docx library) in Zotero SpiderMonkey environment
if (typeof Buffer === "undefined") {
  this.Buffer = {
    from: function(d, e) {
      if (typeof d === "string") return new TextEncoder().encode(e || "utf-8");
      if (d instanceof Uint8Array || d instanceof ArrayBuffer) return new Uint8Array(d);
      return d;
    },
    isBuffer: function() { return false; },
    alloc: function(s) { return new Uint8Array(s); },
    concat: function(a, b) {
      var r = new Uint8Array(a.length + b.length);
      r.set(a);
      r.set(b, a.length);
      return r;
    },
  };
}
`,
        },
        // Drop code that tries to use Zotero's internal React (which causes errors)
        drop: process.env.NODE_ENV === "development" ? [] : ["console"],
        // Post-build: replace problematic console calls
        write: true,
        bundle: true,
        target: "firefox115",
        // onnxruntime-web patches: onLoad intercepts ORT's .jsep.mjs to replace
        // import.meta (illegal in non-module scripts) and node:os (not available
        // in SpiderMonkey). onEnd patches any remaining occurrences in the bundle.
        plugins: [
          {
            name: "leadero-ort-patch",
            setup(build) {
              build.onLoad(
                { filter: /ort-wasm-simd-threaded.*\.mjs$/ },
                async (args) => {
                  const fs = require("fs");
                  let content = fs.readFileSync(args.path, "utf8");
                  content = content.replace(
                    /import\.meta\b/g,
                    '({url:"chrome://leadero/content/scripts/leadero.js"})',
                  );
                  content = content.replace(
                    /export\s+default\s+ortWasmThreaded/,
                    "globalThis.__ortWasmModule = ortWasmThreaded",
                  );
                  content = content.replace(/var isPthread[\s\S]*$/, "");
                  content = content.replace(
                    /[A-Za-z_$][A-Za-z0-9_$]*\("node:os"\)/g,
                    "({cpus:()=>[1,2,3,4]})",
                  );
                  return { contents: content, loader: "js" };
                },
              );
              build.onEnd(() => {
                const fs = require("fs");
                const outfile = `.scaffold/build/addon/content/scripts/${pkg.config.addonRef}.js`;
                if (!fs.existsSync(outfile)) return;
                let content = fs.readFileSync(outfile, "utf8");
                const before = content;
                content = content.replace(
                  /[A-Za-z_$][A-Za-z0-9_$]*\("node:os"\)/g,
                  "({cpus:()=>[1,2,3,4]})",
                );
                content = content.replace(
                  /import\.meta\b/g,
                  '({url:"chrome://leadero/content/scripts/leadero.js"})',
                );
                if (content !== before) {
                  fs.writeFileSync(outfile, content, "utf8");
                }
              });
            },
          },
        ],
        outfile: `.scaffold/build/addon/content/scripts/${pkg.config.addonRef}.js`,
      },
    ],
  },

  test: {
    // Mocha 集成测试目录（在真实 Zotero 内跑）。Node 专用的 vitest 测试在
    // 顶层 test-node/（用 node:fs 等 Node API，不能被 scaffold 打包进 Zotero，
    // 跑它们用 `npm run test:unit`）。
    entries: "test",
    // Leadero 体积大（含 ORT ~13MB），默认 10s 等待不够。
    // waitForPlugin=true 跳过等待；测试用例内部自己轮询 Leadero 就绪。
    waitForPlugin: "() => Zotero.Leadero?.data?.initialized === true",
    // dashboard 加载需要时间，给足超时
    mocha: { timeout: 30000 },
    // 默认关闭 watch（用 --no-watch 或开 watch 都可）
    watch: false,
  },
});
