// Pre-load script: set _globalThis before ESM modules load
// Mocha loads this via require() before test files.
globalThis._globalThis = globalThis;
