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

import React, {
  createContext,
  useContext,
  useDeferredValue,
  useMemo,
  useState,
} from "react";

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

// ─── Input control (header input box + category-change clear) ───────────
//
// searchState（query/isSearching/highlight）面向子区消费；而 header 的输入框
// 与 SettingsPane 的"切换分类清空"逻辑需要直接读写原始输入。为避免把 setter
// 塞进只读的 SettingsSearchState（破坏子区契约），单独抽一个 input context。
// Provider 由 HubShellV2 挂载（tab 切换不卸载），保证 keep-alive 下搜索词持久。

export interface SettingsSearchInputValue {
  /** 用户原始输入（含空格/大小写），与输入框 value 双向绑定。 */
  rawInput: string;
  /** 写入原始输入。用于输入框 onChange 与切换分类时清空。 */
  setRawInput: (v: string) => void;
}

const SettingsSearchInputContext = createContext<SettingsSearchInputValue>({
  rawInput: "",
  setRawInput: () => {},
});

/**
 * 消费原始输入与 setter。供 Hub header 输入框与 SettingsPane
 * 的 handleSelectCategory（切分类清空搜索）使用。
 */
export function useSettingsSearchInput(): SettingsSearchInputValue {
  return useContext(SettingsSearchInputContext);
}

// ─── Provider ───────────────────────────────────────────────────────────

/**
 * 持有 settings 搜索的全部状态并向下提供两个 context：
 *   - SettingsSearchContext（query/isSearching/highlight，子区只读消费）
 *   - SettingsSearchInputContext（rawInput/setRawInput，输入框与清空逻辑）
 *
 * 必须挂载在一个 tab 切换时不卸载的层级（HubShellV2 顶层），否则
 * keep-alive 的 SettingsPane 切走再切回会丢失搜索词。
 */
export function SettingsSearchProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  // rawInput 是用户输入（含空格），query 是 trim 后小写的工作值。
  // useDeferredValue 延迟搜索计算到空闲帧，避免快速输入时 25 个 section 同步重渲染。
  const [rawInput, setRawInput] = useState("");
  const query = useDeferredValue(rawInput.trim().toLowerCase());

  const searchState = useMemo<SettingsSearchState>(
    () => ({
      query,
      isSearching: query.length > 0,
      highlight: (text: string) => {
        if (!query) return text;
        const lowerText = text.toLowerCase();
        const idx = lowerText.indexOf(query);
        if (idx === -1) return text;
        const before = text.slice(0, idx);
        const match = text.slice(idx, idx + query.length);
        const after = text.slice(idx + query.length);
        return (
          <>
            {before}
            <mark className="hub-settings-highlight">{match}</mark>
            {after}
          </>
        );
      },
    }),
    [query],
  );

  const inputValue = useMemo<SettingsSearchInputValue>(
    () => ({ rawInput, setRawInput }),
    [rawInput],
  );

  return (
    <SettingsSearchInputContext.Provider value={inputValue}>
      <SettingsSearchContext.Provider value={searchState}>
        {children}
      </SettingsSearchContext.Provider>
    </SettingsSearchInputContext.Provider>
  );
}
