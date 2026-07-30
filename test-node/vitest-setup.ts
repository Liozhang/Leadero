/**
 * Shared vitest setup for Node-only test suites.
 *
 * Two runtime mismatches between the Zotero/rspack bundle and plain Node:
 *
 *   1. `_globalThis` — rspack injects this as a `globalThis` alias; Node only
 *      has `globalThis` (and the older `global` / `self` in workers).
 *   2. `Zotero` — the host application object. Many modules read
 *      `Zotero.Prefs`, `Zotero.debug`, etc. at import time; unit tests replace
 *      these with stubs via `vi.spyOn` as needed.
 */

// rspack's `_globalThis` → Node's `globalThis`.
if (typeof (globalThis as any)._globalThis === "undefined") {
  (globalThis as any)._globalThis = globalThis;
}

// Minimal Zotero stub so `import`ing modules that touch `Zotero.*` at top level
// doesn't crash. Individual tests override these with `vi.spyOn` when they need
// controlled return values.
(globalThis as any).Zotero = {
  Prefs: {
    get: (_key: string, _default?: unknown) => undefined,
    set: (_key: string, _value: unknown) => {},
  },
  debug: (..._args: unknown[]) => {},
};
