/**
 * Vitest configuration.
 *
 * The project has THREE test directories with DIFFERENT runners — vitest must
 * only pick up the ones that are actually vitest-compatible:
 *
 *   tests/      → vitest unit tests (pure Node, stub globalThis.Zotero) ✅
 *   test-node/  → vitest Node-only specs (e.g. PDF translation slice specs)       ✅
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
  coverage: {
    // Only vitest-reachable tests (tests/ + test-node/) can be measured; the
    // mocha specs in test/ run inside real Zotero and aren't instrumentable by
    // v8. Baseline is intentionally modest given the test-to-source ratio and
    // ratchets up over time toward the 85% target.
    provider: "v8",
    reporter: ["text", "json", "html"],
    include: ["src/**/*.ts", "src/**/*.tsx"],
    exclude: [
      "src/**/*.d.ts",
      "src/**/index.ts",
      "src/**/fixtures/**",
      "src/**/__tests__/**",
    ],
    thresholds: {
      lines: 20,
      functions: 20,
      branches: 15,
      statements: 20,
    },
  },
});
