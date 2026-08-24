import { safeDebug } from "../../utils/logger";
// zoteroShim — chrome:// iframe 中的 Zotero 全局变量防御性补丁。
//
// Hub 运行在 chrome:// iframe 中，window.Zotero 可能未定义，
// 但大量 React 代码直接调用 Zotero.debug / Zotero.ProgressWindow 等 API 未加 typeof 守卫。
// 此模块在 bundle 最顶部执行，若 Zotero 不存在则注入安全 no-op 桩，避免 ReferenceError。
//
// 设计原则：
// - debug 等副作用 API 输出到 console.log，保持开发期可见
// - ProgressWindow / Items / getActiveZoteroPane 等需要返回对象的 API 提供空桩
// - 不尝试模拟真实 Zotero 行为；iframe 中本就无法访问这些 API
if (typeof window !== "undefined" && typeof (window as any).Zotero === "undefined") {
  const shim: Record<string, unknown> = {
    debug: (...args: unknown[]) => {
      console.log("[Zotero shim]", ...args);
    },
    locale: "en-US",
    getActiveZoteroPane: () => null,
    Items: { get: () => null },
    Clipboard: null,
    __leaderoJotaiStore: null,
  };

  class ProgressWindowStub {
    constructor(_opts?: unknown) {}
    changeHeadline(_msg?: string) {}
    addDescription(_msg?: string) {}
    addTab(_tab?: unknown) {
      return this;
    }
    show() {
      return this;
    }
    hide() {
      return this;
    }
    startCloseTimer(_ms?: number) {
      return this;
    }
  }

  shim.ProgressWindow = ProgressWindowStub;

  try {
    Object.defineProperty(window, "Zotero", {
      value: shim,
      writable: true,
      configurable: true,
    });
  } catch (e) {
    safeDebug("[Leadero] " + e);
    (window as unknown as Record<string, unknown>).Zotero = shim;
  }
}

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
  } catch (e) {
    safeDebug("[Leadero] " + e);
    // 如果 defineProperty 失败（已 frozen），直接赋值
    (window as unknown as Record<string, unknown>).getComputedStyle = patched;
  }
}

export {};
