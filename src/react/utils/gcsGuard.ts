/**
 * gcsGuard — getComputedStyle(null) 防御性补丁。
 *
 * Base UI / floating-ui 内部在 focus trap / tabbable 扫描时可能对 null
 * 元素调用 getComputedStyle，Firefox 直接抛 TypeError。此模块在 bundle
 * 最顶部替换 window.getComputedStyle，拦截 null/undefined 参数。
 *
 * 必须作为 side-effect import 放在 index.tsx 第一行（所有其他代码之前）。
 */

if (typeof window !== "undefined") {
  const orig = window.getComputedStyle.bind(window);
  const patched: typeof window.getComputedStyle = function (elt: Element, pseudo: string | null | undefined) {
    if (elt == null || typeof elt !== "object") {
      return orig(document.documentElement, pseudo ?? null);
    }
    return orig(elt, pseudo ?? null);
  };
  // 用 Object.defineProperty 确保不可被 minifier 当 dead code 移除
  try {
    Object.defineProperty(window, "getComputedStyle", {
      value: patched,
      writable: true,
      configurable: true,
    });
  } catch {
    // 如果 defineProperty 失败（已 frozen），直接赋值
    (window as unknown as Record<string, unknown>).getComputedStyle = patched;
  }
}

export {};
