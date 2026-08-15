// gcsGuard 必须在所有其他 import 之前执行——它 patch window.getComputedStyle
// 来防止 Base UI / floating-ui 的 getComputedStyle(null) 崩溃。
import "./utils/gcsGuard";

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { Provider } from "jotai";
import { getStore } from "./store";
import { ChatSidebar } from "./components/Sidebar/ChatSidebar";
import { ChatPane } from "./components/Sidebar/ChatPane";
import { GlobeSpinner } from "./components/ui/GlobeSpinner";
import { PostMessageBridge } from "../bridge/PostMessageBridge";
import { getString, initLocaleCache } from "./utils/locale";
import { TranslatePanel } from "./components/Sidebar/TranslatePanel";
import { PaperGraphSection } from "./components/Graph/PaperGraphSection";
import { HubRoot } from "./components/Hub/HubRoot";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { ConfirmProvider } from "./components/ui/ConfirmDialog";
import { ToastProvider } from "./components/ui/Toast";
import { BackendEventToastBridge } from "./components/ui/BackendEventToastBridge";
import { PortalScopeRoot } from "./components/ui/portal-scope";
import { loadKatexStyles } from "./utils/loadKatexStyles";

/* Bundle CSS as raw strings via webpack asset/source.
   Inject as <style> tags at runtime — works in chrome:// iframes
   where <link rel="stylesheet"> fails to load. */
import leaderoTokensCss from "../../addon/content/chat/react/leadero-tokens.css";
import leaderoAnimationsCss from "../../addon/content/chat/react/leadero-animations.css";
import leaderoLayoutCss from "../../addon/content/chat/react/leadero-layout.css";
import leaderoHomepageCss from "../../addon/content/chat/react/leadero-homepage.css";

import leaderoThreadCss from "../../addon/content/chat/react/leadero-thread.css";
import leaderoAgentCss from "../../addon/content/chat/react/leadero-agent.css";
import leaderoTimelineCss from "../../addon/content/chat/react/leadero-timeline.css";
import leaderoToolDisplayCss from "../../addon/content/chat/react/leadero-tool-display.css";
import leaderoInputCss from "../../addon/content/chat/react/leadero-input.css";
import leaderoSidebarCss from "../../addon/content/chat/react/leadero-sidebar.css";
import leaderoCardsCss from "../../addon/content/chat/react/leadero-cards.css";
import leaderoUtilitiesCss from "../../addon/content/chat/react/leadero-utilities.css";
import leaderoMarkdownCss from "../../addon/content/chat/react/leadero-markdown.css";
import leaderoMdCodeBlockCss from "../../addon/content/chat/react/leadero-md-code-block.css";
import leaderoThemeFallbackCss from "../../addon/content/chat/react/leadero-theme-fallback.css";
import leaderoSharedCss from "../../addon/content/chat/react/leadero-shared.css";
import leaderoBrainCss from "../../addon/content/chat/react/leadero-brain.css";
import leaderoBrainConceptCss from "../../addon/content/chat/react/leadero-brain-concept.css";
import leaderoBrainGraphCss from "../../addon/content/chat/react/leadero-brain-graph.css";
import leaderoUsageCss from "../../addon/content/chat/react/leadero-usage.css";
import leaderoResearchDashCss from "../../addon/content/chat/react/leadero-research-dash.css";
// Discovery styles: discovery-forms.css is still needed by Hub GraphFilterDialog
// (discovery-form-* classes). The other 8 dashboard-only sub-files were removed
// when the standalone Discovery dashboard was deleted.
import discoveryFormsCss from "../../addon/content/chat/react/discovery/discovery-forms.css";
import semanticDashboardCss from "../../addon/content/chat/react/leadero-semantic.css";
import literatureSearchCss from "../../addon/content/chat/react/leadero-literature-search.css";
import journalSearchCss from "../../addon/content/chat/react/leadero-journal-search.css";
import taskCardCss from "../../addon/content/chat/react/leadero-task-card.css";
import leaderoHubCss from "../../addon/content/chat/react/leadero-hub.css";
import leaderoHubHomeCss from "../../addon/content/chat/react/leadero-hub-home.css";
import leaderoHubPaletteCss from "../../addon/content/chat/react/leadero-hub-palette.css";
// 报纸/学术期刊布局层（Edition 派生）：须在其余 leadero-*.css 之后、tw.css 之前
import leaderoJournalCss from "../../addon/content/chat/react/leadero-journal.css";
import leaderoBaseuiCss from "../../addon/content/chat/react/leadero-baseui.css";
import twCss from "../../addon/content/chat/react/tw.css";
import markdownCss from "../../addon/content/css/markdown.css";
// github.css (markdown-body 主题) 已于 2026-08-15 内容区换血时退役：
// 官方 @tailwindcss/typography prose 基座 + leadero-markdown.css 学术层取代。
// 文件保留在 addon/content/css/themes/ 仅供回滚参考。

/**
 * Resolve a locale key, falling back to a literal when the key is unresolved.
 *
 * getString() returns the key itself when the locale cache is unavailable
 * (e.g. during the iframe init-timeout branch, before bridge init completes).
 * For error/fallback surfaces shown exactly when locale is unavailable, this
 * helper swaps the bare key for a readable English literal so users never see
 * a raw "chat-init-timeout"-style string.
 */
function localized(key: string, fallback: string): string {
  const value = getString(key);
  // iframe（无前缀）与 XUL（leadero- 前缀）两种 miss 形态都视为未解析。
  return value === key || value === `leadero-${key}` ? fallback : value;
}

function injectStyles(...sheets: string[]) {
  const target = document.head || document.documentElement;
  if (!target) return;
  // 合并为单个 <style>（布局 P10）：33 个运行期注入节点 → 1 个，降低 DOM 开销。
  // 级联顺序按 sheets 参数顺序不变（同 specificity 下后者覆盖前者），
  // 与之前逐节点 appendChild 的级联结果完全一致。
  const el = document.createElement("style");
  el.textContent = sheets.join("\n");
  target.appendChild(el);
}
try {
  injectStyles(
    leaderoTokensCss,
    leaderoAnimationsCss,
    leaderoLayoutCss,
    leaderoHomepageCss,
    leaderoThreadCss,
    leaderoAgentCss,
    leaderoTimelineCss,
    leaderoToolDisplayCss,
    leaderoInputCss,
    leaderoSidebarCss,
    leaderoSharedCss,
    leaderoCardsCss,
    leaderoUtilitiesCss,
    leaderoMarkdownCss,
    leaderoMdCodeBlockCss,
    leaderoThemeFallbackCss,
    leaderoBrainCss,
    leaderoBrainConceptCss,
    leaderoBrainGraphCss,
    leaderoUsageCss,
    leaderoResearchDashCss,
    discoveryFormsCss,
    semanticDashboardCss,
    literatureSearchCss,
    journalSearchCss,
    markdownCss,
    taskCardCss,
    leaderoHubCss,
    leaderoHubHomeCss,
    leaderoHubPaletteCss,
    leaderoJournalCss,
    leaderoBaseuiCss,
    twCss,
  );
} catch {
  /* non-critical */
}

/**
 * Generic helper for mounting dashboard panels inside iframe init branches.
 * Avoids duplicating cleanup / bridge / locale-cache / render boilerplate
 * across every dashboard type.
 */
function mountDashboard(
  root: Root,
  store: ReturnType<typeof getStore>,
  cleanup: () => void,
  message: MessageEvent,
  messageType: string,
  element: React.ReactNode,
  fallbackMessage: string,
  extraSetup?: (bridge: PostMessageBridge) => void,
): void {
  if (message.data?.type !== messageType) return;
  cleanup();
  const bridge = new PostMessageBridge();
  (window as any).__bridge = bridge;
  if (extraSetup) extraSetup(bridge);

  const wrapped = (
    <Provider store={store}>
      <PortalScopeRoot>
        <ConfirmProvider>
          <ToastProvider>
            <BackendEventToastBridge>
              <ErrorBoundary fallbackMessage={fallbackMessage}>
                {element}
              </ErrorBoundary>
            </BackendEventToastBridge>
          </ToastProvider>
        </ConfirmProvider>
      </PortalScopeRoot>
    </Provider>
  );

  // Render 策略（修复 dashboard key 裸露）：
  // 1. 5s 内 cache 完成 → 立即 render（cache 满，不裸露）
  // 2. 5s 超时 → 强制 render 兜底（避免无限白屏），但 cache 仍在后台加载
  // 3. 关键：超时分支触发 render 后，cache 后续完成时再 render 一次，确保
  //    getString 拿到正确翻译。BrainDashboard 等立即渲染型组件在 5s 超时
  //    render 时 cache 还空，原实现 race 完成后不再监听 cache → key 永久裸露。
  // 用状态机避免重复 reconciliation：cache 在 5s 内完成时只 render 一次。
  const render = () => {
    try {
      root.render(wrapped);
    } catch {
      /* 容器可能已脱离 DOM（窗口关闭） */
    }
  };
  const cachePromise = initLocaleCache();
  const timeoutPromise = new Promise<"timeout">((resolve) =>
    setTimeout(() => resolve("timeout"), 5000),
  );
  Promise.race([cachePromise.then(() => "cache" as const), timeoutPromise])
    .then((winner) => {
      render();
      if (winner === "timeout") {
        // 超时分支：cache 后续完成时强制 re-render
        cachePromise.then(render).catch(() => {});
      }
    })
    .catch(render);
}

const roots = new Map<HTMLElement, Root>();

/** Check if a root's container is still attached to the DOM */
function _isRootAlive(container: HTMLElement): boolean {
  return container.isConnected;
}

/** Expose render method for diagnostics */
export let __renderMethod: string = "none";

function unmountFromElement(container: HTMLElement): void {
  const root = roots.get(container);
  if (root) {
    root.unmount();
    roots.delete(container);
  }
}

/**
 * Mount a React element into a container with error handling.
 * Sets __renderMethod for diagnostics.
 */
function mountElement(
  container: HTMLElement,
  element: React.ReactNode,
  label: string,
): void {
  unmountFromElement(container);

  // Ensure CSS scope class is present so all .leadero-root selectors work
  if (!container.classList.contains("leadero-root")) {
    container.classList.add("leadero-root");
  }

  const store = getStore();
  const wrapped = (
    <Provider store={store}>
      <PortalScopeRoot>
        <ConfirmProvider>
          <ToastProvider>
            <BackendEventToastBridge>{element}</BackendEventToastBridge>
          </ToastProvider>
        </ConfirmProvider>
      </PortalScopeRoot>
    </Provider>
  );

  try {
    const root = createRoot(container);
    roots.set(container, root);
    root.render(wrapped);
    __renderMethod = label;
  } catch (e) {
    __renderMethod = `${label}-error:` + (e as Error).message;
    container.innerHTML =
      '<div style="padding:20px;color:red;">createRoot error: ' +
      (e as Error).message +
      "</div>";
  }
}

/**
 * Mount React sidebar in the Zotero main window (still uses XUL direct mount).
 */
export function renderChatSidebar(
  container: HTMLElement,
  location: "library" | "reader",
): void {
  mountElement(
    container,
    <ErrorBoundary fallbackMessage={getString("error-sidebar-render")}>
      <ChatSidebar location={location} />
    </ErrorBoundary>,
    "createRoot-sidebar",
  );
}

export { unmountFromElement };

/**
 * Mount TranslatePanel for native Zotero section.
 */
export function renderTranslatePanel(
  container: HTMLElement,
  props: { itemId?: number },
): void {
  mountElement(
    container,
    <TranslatePanel itemId={props.itemId} />,
    "createRoot-translate",
  );
}

/**
 * Mount PaperGraphSection for native Zotero section.
 */
export function renderPaperGraphSection(
  container: HTMLElement,
  props: { itemId?: number },
): void {
  if (!props.itemId) return;
  mountElement(
    container,
    <PaperGraphSection itemId={props.itemId} />,
    "createRoot-paper-graph",
  );
}

// Auto-mount: detect if running in iframe (HTML document) or XUL window
// Use two detection strategies for robustness:
// 1. document.contentType === 'text/html' (standard HTML document)
// 2. window.self !== window.top (always true in iframes, regardless of contentType)
if (
  typeof document !== "undefined" &&
  (document.contentType === "text/html" || window.self !== window.top)
) {
  const container = document.getElementById("root");
  if (container) {
    container.classList.add("leadero-root", "flex-col");
    const store = getStore();
    const root = createRoot(container);
    roots.set(container, root);

    // Phase 1: Immediate globe spinner (locale cache not loaded yet — avoid getString)
    // Fire-and-forget preload KaTeX CSS so it's ready before first formula render
    loadKatexStyles().catch(() => {});
    root.render(
      <Provider store={store}>
        <div
          className="leadero-chat-root bg-sidepane h-full display-flex flex-col"
          data-window=""
        >
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <GlobeSpinner size={200} />
          </div>
        </div>
      </Provider>,
    );

    // Phase 2: Full ChatPane when init message arrives from parent
    const onInit = function (e: MessageEvent) {
      // Guard: skip if container was removed from DOM
      if (!container.isConnected) return;

      // Hub 统一工作台
      if (e.data?.type === "leadero-hub-init") {
        mountDashboard(
          root,
          store,
          cleanup,
          e,
          "leadero-hub-init",
          <HubRoot />,
          localized("error-hub-render", "Failed to render the Hub window."),
        );
        return;
      }
      // Chat init
      if (e.data?.type === "leadero-init") {
        mountDashboard(
          root,
          store,
          cleanup,
          e,
          "leadero-init",
          <ChatPane
            sessionId={e.data.sessionId}
            soulId={e.data.soulId}
            isWindow
          />,
          localized("error-chat-render", "Failed to render the chat window."),
          () => {
            (window as any).__leaderoSession = {
              sessionId: e.data.sessionId,
              soulId: e.data.soulId,
            };
          },
        );
        return;
      }
    };
    function cleanup() {
      clearTimeout(initTimeout);
      window.removeEventListener("message", onInit);
      const prevBridge = (window as any).__bridge;
      if (prevBridge && typeof prevBridge.destroy === "function") {
        prevBridge.destroy();
      }
      (window as any).__bridge = null;
    }
    const initTimeout = window.setTimeout(() => {
      window.removeEventListener("message", onInit);
      // Show error feedback instead of leaving GlobeSpinner forever
      root.render(
        <Provider store={store}>
          <div
            className="leadero-chat-root bg-sidepane h-full display-flex flex-col"
            data-window=""
          >
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--accent-red)",
                fontFamily: "var(--font-sans)",
                padding: "var(--space-5)",
              }}
            >
              {localized(
                "chat-init-timeout",
                "Chat failed to start. Please reopen the window.",
              )}
            </div>
          </div>
        </Provider>,
      );
    }, 30000);
    window.addEventListener("message", onInit);
  }
}
