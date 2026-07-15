import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Provider } from 'jotai';
import { getStore } from './store';
import { ChatSidebar } from './components/Sidebar/ChatSidebar';
import { ChatPane } from './components/Sidebar/ChatPane';
import { GlobeSpinner } from './components/ui/GlobeSpinner';
import { PostMessageBridge } from '../bridge/PostMessageBridge';
import { BrainDashboard } from './components/Brain/BrainDashboard';
import { UsageDashboard } from './components/Usage/UsageDashboard';
import { ResearchDashboard } from './components/Research/ResearchDashboard';
import { getString, initLocaleCache } from './utils/locale';
import { TranslatePanel } from './components/Sidebar/TranslatePanel';
import { PaperGraphSection } from './components/Graph/PaperGraphSection';
import { PaperGraphWindow } from './components/PaperGraph/PaperGraphWindow';
import { DiscoveryDashboard } from './components/Discovery/DiscoveryDashboard';
import { TrackingDashboard } from './components/Tracking/TrackingDashboard';
import { HubRoot } from './components/Hub/HubRoot';
import { SemanticDashboard } from './components/Semantic/SemanticDashboard';
import { LiteratureSearchDashboard } from './components/LiteratureSearch/LiteratureSearchDashboard';
import PipelineDashboard from './components/Pipeline/PipelineDashboard';
import { CrossDomainPane } from './components/CrossDomain/CrossDomainPane';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ConfirmProvider } from './components/ui/ConfirmDialog';
import { ToastProvider } from './components/ui/Toast';
import { loadKatexStyles } from './utils/loadKatexStyles';

/* Bundle CSS as raw strings via webpack asset/source.
   Inject as <style> tags at runtime — works in chrome:// iframes
   where <link rel="stylesheet"> fails to load. */
import leaderoTokensCss from '../../addon/content/chat/react/leadero-tokens.css';
import leaderoAnimationsCss from '../../addon/content/chat/react/leadero-animations.css';
import leaderoLayoutCss from '../../addon/content/chat/react/leadero-layout.css';
import leaderoHeaderCss from '../../addon/content/chat/react/leadero-header.css';
import leaderoHomepageCss from '../../addon/content/chat/react/leadero-homepage.css';

import leaderoThreadCss from '../../addon/content/chat/react/leadero-thread.css';
import leaderoAgentCss from '../../addon/content/chat/react/leadero-agent.css';
import leaderoTimelineCss from '../../addon/content/chat/react/leadero-timeline.css';
import leaderoToolDisplayCss from '../../addon/content/chat/react/leadero-tool-display.css';
import leaderoInputCss from '../../addon/content/chat/react/leadero-input.css';
import leaderoSidebarCss from '../../addon/content/chat/react/leadero-sidebar.css';
import leaderoCardsCss from '../../addon/content/chat/react/leadero-cards.css';
import leaderoUtilitiesCss from '../../addon/content/chat/react/leadero-utilities.css';
import leaderoMarkdownCss from '../../addon/content/chat/react/leadero-markdown.css';
import leaderoMdCodeBlockCss from '../../addon/content/chat/react/leadero-md-code-block.css';
import leaderoThemeFallbackCss from '../../addon/content/chat/react/leadero-theme-fallback.css';
import leaderoSharedCss from '../../addon/content/chat/react/leadero-shared.css';
import leaderoBrainCss from '../../addon/content/chat/react/leadero-brain.css';
import leaderoBrainConceptCss from '../../addon/content/chat/react/leadero-brain-concept.css';
import leaderoBrainGraphCss from '../../addon/content/chat/react/leadero-brain-graph.css';
import leaderoUsageCss from '../../addon/content/chat/react/leadero-usage.css';
import leaderoResearchDashCss from '../../addon/content/chat/react/leadero-research-dash.css';
import leaderoPipelineCss from '../../addon/content/chat/react/leadero-pipeline.css';
// Discovery styles are split into 9 sub-files; load each directly because
// webpack asset/source does NOT resolve @import — injecting <style>@import url("./discovery/...")</style>
// fails on chrome:// iframes (relative path resolves to .../discovery/discovery/* which doesn't exist,
// and CSP blocks <style>-level @import anyway). Order matters: tokens first, layout before components.
import discoveryTokensCss from '../../addon/content/chat/react/discovery/discovery-tokens.css';
import discoveryDashboardCss from '../../addon/content/chat/react/discovery/discovery-dashboard.css';
import discoveryDomainCardCss from '../../addon/content/chat/react/discovery/discovery-domain-card.css';
import discoverySidebarCss from '../../addon/content/chat/react/discovery/discovery-sidebar.css';
import discoveryEntityCss from '../../addon/content/chat/react/discovery/discovery-entity.css';
import discoveryTimelineCss from '../../addon/content/chat/react/discovery/discovery-timeline.css';
import discoveryFormsCss from '../../addon/content/chat/react/discovery/discovery-forms.css';
import discoveryGraphCss from '../../addon/content/chat/react/discovery/discovery-graph.css';
import discoveryStatesCss from '../../addon/content/chat/react/discovery/discovery-states.css';
import trackingDashboardCss from '../../addon/content/chat/react/leadero-tracking.css';
import semanticDashboardCss from '../../addon/content/chat/react/leadero-semantic.css';
import literatureSearchCss from '../../addon/content/chat/react/leadero-literature-search.css';
import taskCardCss from '../../addon/content/chat/react/leadero-task-card.css';
import taskListPanelCss from '../../addon/content/chat/react/leadero-task-list-panel.css';
import paperGraphWindowCss from '../../addon/content/chat/react/leadero-paper-graph-window.css';
import leaderoCrossDomainCss from '../../addon/content/chat/react/leadero-cross-domain.css';
import leaderoHubCss from '../../addon/content/chat/react/leadero-hub.css';
import markdownCss from '../../addon/content/css/markdown.css';
import githubCss from '../../addon/content/css/themes/github.css';

function injectStyles(...sheets: string[]) {
  const target = document.head || document.documentElement;
  if (!target) return;
  for (const css of sheets) {
    const el = document.createElement('style');
    el.textContent = css;
    target.appendChild(el);
  }
}
try {
  injectStyles(
    leaderoTokensCss, leaderoAnimationsCss, leaderoLayoutCss, leaderoHeaderCss, leaderoHomepageCss,
    leaderoThreadCss, leaderoAgentCss, leaderoTimelineCss,
    leaderoToolDisplayCss, leaderoInputCss, leaderoSidebarCss,
    leaderoSharedCss, leaderoCardsCss,
    leaderoUtilitiesCss, leaderoMarkdownCss, leaderoMdCodeBlockCss, leaderoThemeFallbackCss,
    leaderoBrainCss, leaderoBrainConceptCss, leaderoBrainGraphCss,
    leaderoUsageCss, leaderoResearchDashCss, leaderoPipelineCss,
    discoveryTokensCss, discoveryDashboardCss, discoveryDomainCardCss,
    discoverySidebarCss, discoveryEntityCss, discoveryTimelineCss,
    discoveryFormsCss, discoveryGraphCss, discoveryStatesCss,
    trackingDashboardCss, semanticDashboardCss, literatureSearchCss,
    markdownCss, githubCss,
    taskCardCss, taskListPanelCss, paperGraphWindowCss, leaderoCrossDomainCss,
    leaderoHubCss,
  );
} catch { /* non-critical */ }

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
      <ConfirmProvider>
        <ToastProvider>
          <ErrorBoundary fallbackMessage={fallbackMessage}>
            {element}
          </ErrorBoundary>
        </ToastProvider>
      </ConfirmProvider>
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
    try { root.render(wrapped); } catch { /* 容器可能已脱离 DOM（窗口关闭） */ }
  };
  const cachePromise = initLocaleCache();
  const timeoutPromise = new Promise<'timeout'>(resolve =>
    setTimeout(() => resolve('timeout'), 5000),
  );
  Promise.race([
    cachePromise.then(() => 'cache' as const),
    timeoutPromise,
  ]).then((winner) => {
    render();
    if (winner === 'timeout') {
      // 超时分支：cache 后续完成时强制 re-render
      cachePromise.then(render).catch(() => {});
    }
  }).catch(render);
}

const roots = new Map<HTMLElement, Root>();

/** Check if a root's container is still attached to the DOM */
function _isRootAlive(container: HTMLElement): boolean {
  return container.isConnected;
}

/** Expose render method for diagnostics */
export let __renderMethod: string = 'none';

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
function mountElement(container: HTMLElement, element: React.ReactNode, label: string): void {
  unmountFromElement(container);

  // Ensure CSS scope class is present so all .leadero-root selectors work
  if (!container.classList.contains('leadero-root')) {
    container.classList.add('leadero-root');
  }

  const store = getStore();
  const wrapped = <Provider store={store}><ConfirmProvider><ToastProvider>{element}</ToastProvider></ConfirmProvider></Provider>;

  try {
    const root = createRoot(container);
    roots.set(container, root);
    root.render(wrapped);
    __renderMethod = label;
  } catch (e) {
    __renderMethod = `${label}-error:` + (e as Error).message;
    container.innerHTML = '<div style="padding:20px;color:red;">createRoot error: '
      + (e as Error).message + '</div>';
  }
}

/**
 * Mount React sidebar in the Zotero main window (still uses XUL direct mount).
 */
export function renderChatSidebar(
  container: HTMLElement,
  location: 'library' | 'reader',
): void {
  mountElement(container, <ErrorBoundary fallbackMessage={getString('error-sidebar-render')}><ChatSidebar location={location} /></ErrorBoundary>, 'createRoot-sidebar');
}

export { unmountFromElement };

/**
 * Mount TranslatePanel for native Zotero section.
 */
export function renderTranslatePanel(
  container: HTMLElement,
  props: { itemId?: number },
): void {
  mountElement(container, <TranslatePanel itemId={props.itemId} />, 'createRoot-translate');
}

/**
 * Mount PaperGraphSection for native Zotero section.
 */
export function renderPaperGraphSection(
  container: HTMLElement,
  props: { itemId?: number },
): void {
  if (!props.itemId) return;
  mountElement(container, <PaperGraphSection itemId={props.itemId} />, 'createRoot-paper-graph');
}

// Auto-mount: detect if running in iframe (HTML document) or XUL window
// Use two detection strategies for robustness:
// 1. document.contentType === 'text/html' (standard HTML document)
// 2. window.self !== window.top (always true in iframes, regardless of contentType)
if (typeof document !== 'undefined' && (document.contentType === 'text/html' || window.self !== window.top)) {
  const container = document.getElementById('root');
  if (container) {
    container.classList.add('leadero-root', 'flex-col');
    const store = getStore();
    const root = createRoot(container);
    roots.set(container, root);

    // Phase 1: Immediate globe spinner (locale cache not loaded yet — avoid getString)
    // Fire-and-forget preload KaTeX CSS so it's ready before first formula render
    loadKatexStyles().catch(() => {});
    root.render(
      <Provider store={store}>
        <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <GlobeSpinner size={200} />
          </div>
        </div>
      </Provider>
    );

    // Phase 2: Full ChatPane when init message arrives from parent
    const onInit = function(e: MessageEvent) {
      // Guard: skip if container was removed from DOM
      if (!container.isConnected) return;

      // Brain Dashboard init
      if (e.data?.type === 'leadero-brain-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-brain-init',
          <BrainDashboard />, getString('error-brain-render'));
        return;
      }
      // Usage Dashboard init
      if (e.data?.type === 'leadero-usage-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-usage-init',
          <UsageDashboard initialTab={e.data.initialTab} />, getString('error-usage-render'));
        return;
      }
      // Research Dashboard init
      if (e.data?.type === 'leadero-research-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-research-init',
          <ResearchDashboard />, getString('error-research-render'));
        return;
      }
      // Discovery Dashboard init
      if (e.data?.type === 'leadero-discovery-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-discovery-init',
          <DiscoveryDashboard />, getString('error-discovery-render'));
        return;
      }
      // Tracking Dashboard init
      if (e.data?.type === 'leadero-tracking-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-tracking-init',
          <TrackingDashboard />, getString('error-tracking-render'));
        return;
      }
      // Semantic Search init
      if (e.data?.type === 'leadero-semantic-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-semantic-init',
          <SemanticDashboard />, getString('error-semantic-render'));
        return;
      }
      // Literature Search init
      if (e.data?.type === 'leadero-literature-search-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-literature-search-init',
          <LiteratureSearchDashboard />, getString('error-literature-render'));
        return;
      }
      // Methods init
      if (e.data?.type === 'leadero-pipeline-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-pipeline-init',
          <PipelineDashboard />, getString('error-pipeline-render'));
        return;
      }
      // Cross-Domain Discovery init
      if (e.data?.type === 'leadero-cross-domain-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-cross-domain-init',
          <CrossDomainPane />, getString('error-discovery-render'));
        return;
      }
      // Paper Graph init
      if (e.data?.type === 'leadero-paper-graph-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-paper-graph-init',
          <PaperGraphWindow seedItemId={e.data.seedItemId} />, getString('error-sidebar-render'));
        return;
      }
      // Hub 统一工作台
      if (e.data?.type === 'leadero-hub-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-hub-init',
          <HubRoot />,
          getString('error-hub-render'));
        return;
      }
      // Chat init
      if (e.data?.type === 'leadero-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-init',
          <ChatPane sessionId={e.data.sessionId} soulId={e.data.soulId} isWindow />,
          getString('error-chat-render'),
          () => {
            (window as any).__leaderoSession = { sessionId: e.data.sessionId, soulId: e.data.soulId };
          });
        return;
      }
    };
    function cleanup() {
      clearTimeout(initTimeout);
      window.removeEventListener('message', onInit);
      const prevBridge = (window as any).__bridge;
      if (prevBridge && typeof prevBridge.destroy === 'function') {
        prevBridge.destroy();
      }
      (window as any).__bridge = null;
    }
    const initTimeout = window.setTimeout(() => {
      window.removeEventListener('message', onInit);
      // Show error feedback instead of leaving GlobeSpinner forever
      root.render(
        <Provider store={store}>
          <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-red)', fontFamily: 'var(--font-sans)', padding: 'var(--space-5)' }}>
              {getString('chat-init-timeout')}
            </div>
          </div>
        </Provider>
      );
    }, 30000);
    window.addEventListener('message', onInit);
  }
}
