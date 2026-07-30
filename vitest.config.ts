/**
 * Vitest configuration.
 *
 * The project has THREE test directories with DIFFERENT runners — vitest must
 * only pick up the ones that are actually vitest-compatible:
 *
 *   tests/      → vitest unit tests (pure Node, stub globalThis.Zotero) ✅
 *   test-node/  → vitest Node-only specs (e.g. ONNX operator gate)       ✅
 *   test/       → mocha specs run INSIDE Zotero via `zotero-plugin test`
 *                 (use `window.expect`, `Zotero.Item`, `Components.*`).
 *                 Importing these under Node throws → must be excluded.    ❌
 *
 * Without this config, vitest's default glob grabs every `*.spec.*` in the
 * repo (including `test/` and vendored `.scaffold/` files), producing ~90
 * spurious failures that mask the real suite.
 *
 * @see https://vitest.dev/config/
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Pure unit tests; no DOM needed — tests stub globalThis.Zotero manually.
    environment: "node",
    include: ["tests/**/*.test.ts", "test-node/**/*.spec.ts"],
    exclude: [
      "node_modules/**",
      // mocha + Zotero runner specs — NOT vitest.
      "test/**",
      ".scaffold/**",
      "addon/**",
      "build/**",
    ],
    // Fail fast on unhandled rejections (e.g. process.exit in stray files)
    // instead of letting them produce flaky "false positive" warnings.
    dangerouslyIgnoreUnhandledErrors: false,
    // Shared polyfills for modules written against the Zotero/rspack runtime.
    //   - `_globalThis` is injected by rspack; Node doesn't define it.
    //   - `Zotero` is provided by the host app; unit tests stub the bits we use.
    setupFiles: ["test-node/vitest-setup.ts"],
  },
});
