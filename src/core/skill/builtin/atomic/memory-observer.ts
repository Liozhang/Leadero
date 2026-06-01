/**
 * Memory Observer — barrel re-export
 *
 * 各子模块按职责拆分，原文件仅做 re-export 以保持向后兼容。
 */
export { rememberFact, getFacts, forgetFact } from "./fact-manager";
export { getProfileSummary } from "./profile-reader";
export { searchMemory } from "./memory-search";
export type { MemorySearchResult } from "./memory-search";
