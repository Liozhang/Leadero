/**
 * useKeepAlive — Hub 各 Pane / sub-tab 共用的 keep-alive 计数 hook。
 *
 * 模式：lazy mount（首次访问某 key 才挂载，避免 N 个子视图同时 init）+ display 切换
 * （已挂载的不卸载，用 CSS .hidden 或 inline display 切换显隐，保留内部 state）。
 *
 * 提取前该模式在 5 处重复（HubMainArea / SettingsPane / SearchPane / BrainPane /
 * FollowingPane），逻辑完全同构。本 hook 只统一"mounted Set + effect"，slot 渲染
 * 仍由各调用方自行实现（差异太多：inline style vs .hidden、activeRef、selfScroll、
 * ErrorBoundary 位置、2-tab-1-slot 映射等，统一组件会过度设计）。
 *
 * @module react/hooks/useKeepAlive
 */

import { useEffect, useState } from "react";

/**
 * @param activeKey 当前激活的 key（首次渲染即加入 mounted）
 * @returns mounted Set + isMounted 查询函数
 */
export function useKeepAlive<T>(activeKey: T): {
  mounted: Set<T>;
  isMounted: (key: T) => boolean;
} {
  const [mounted, setMounted] = useState<Set<T>>(() => new Set<T>([activeKey]));

  useEffect(() => {
    setMounted((prev) =>
      prev.has(activeKey) ? prev : new Set(prev).add(activeKey),
    );
  }, [activeKey]);

  return { mounted, isMounted: (key: T) => mounted.has(key) };
}
