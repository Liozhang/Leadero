/**
 * SettingsSearch — Shared search context / hook for Hub Settings.
 *
 * Extracted from SettingsPane.tsx to break circular imports:
 *   SettingsPane.tsx → AdvancedPdfSection.tsx → PrefFields.tsx → SettingsPane.tsx
 *   SettingsPane.tsx → AiModelsSection.tsx → SettingsPane.tsx
 *   SettingsPane.tsx → ApiKeysSection.tsx → SettingsPane.tsx
 *
 * Settings sections (AdvancedPdfSection, AiModelsSection, ApiKeysSection,
 * PrefFields, etc.) should import `useSettingsSearch` and `matchesQuery` from
 * this file so SettingsPane.tsx stays dependency-free from its children.
 */

import React, { createContext, useContext } from "react";

// ─── Types ──────────────────────────────────────────────────────────────

export interface SettingsSearchState {
  /** 当前搜索词（trim 后的小写）。空串 = 无搜索。 */
  query: string;
  /** 是否在搜索态（query 非空）。子区据此决定是否强制展开所有分组。 */
  isSearching: boolean;
  /** 高亮匹配子串（用于渲染 <mark>）。空串时不渲染。 */
  highlight: (text: string) => React.ReactNode;
}

// ─── Context ─────────────────────────────────────────────────────────────

export const SettingsSearchContext = createContext<SettingsSearchState>({
  query: "",
  isSearching: false,
  highlight: (t) => t,
});

/**
 * Consumer hook for settings sections. Returns the current search state from
 * the nearest SettingsSearchContext.Provider (mounted by SettingsPane).
 */
export function useSettingsSearch(): SettingsSearchState {
  return useContext(SettingsSearchContext);
}

// ─── Helpers ─────────────────────────────────────────────────────────────

/**
 * Case-insensitive substring match. Used by settings sections to filter
 * fields/sections against the current search query.
 */
export function matchesQuery(text: string, query: string): boolean {
  if (!query) return true;
  return text.toLowerCase().includes(query);
}
