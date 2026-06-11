// Pre-load: ensure _globalThis is available before any module imports
(globalThis as any)._globalThis = globalThis;

// Then load the full setup
await import("./setup.ts");
