/**
 * Memory Observer — barrel re-export
 *
 * Sub-modules split by responsibility. This file re-exports for backward compatibility.
 */
export { rememberFact, getFacts, forgetFact } from "./fact-manager";
export { getProfileSummary } from "./profile-reader";
export { searchMemory } from "./memory-search";
export type { MemorySearchResult } from "./memory-search";
