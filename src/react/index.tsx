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
import { DiscoveryDashboard } from './components/Discovery/DiscoveryDashboard';
import { TrackingDashboard } from './components/Tracking/TrackingDashboard';
import { SemanticDashboard } from './components/Semantic/SemanticDashboard';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { loadKatexStyles } from './utils/loadKatexStyles';

/* Bundle CSS as raw strings via webpack asset/source.
   Inject as <style> tags at runtime — works in chrome:// iframes
   where <link rel="stylesheet"> fails to load. */
import leaderoTokensCss from '../../addon/content/chat/react/leadero-tokens.css';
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
import leaderoSharedCss from '../../addon/content/chat/react/leadero-shared.css';
import leaderoBrainCss from '../../addon/content/chat/react/leadero-brain.css';
import leaderoBrainConceptCss from '../../addon/content/chat/react/leadero-brain-concept.css';
import leaderoBrainGraphCss from '../../addon/content/chat/react/leadero-brain-graph.css';
import leaderoUsageCss from '../../addon/content/chat/react/leadero-usage.css';
import leaderoResearchDashCss from '../../addon/content/chat/react/leadero-research-dash.css';
import leaderoDiscoveryCss from '../../addon/content/chat/react/leadero-discovery.css';
import trackingDashboardCss from './components/Tracking/TrackingDashboard.css';
import semanticDashboardCss from '../../addon/content/chat/react/leadero-semantic.css';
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
    leaderoTokensCss, leaderoLayoutCss, leaderoHeaderCss, leaderoHomepageCss,
    leaderoThreadCss, leaderoAgentCss, leaderoTimelineCss,
    leaderoToolDisplayCss, leaderoInputCss, leaderoSidebarCss,
    leaderoSharedCss, leaderoCardsCss,
    leaderoUtilitiesCss, leaderoBrainCss, leaderoBrainConceptCss, leaderoBrainGraphCss,
    leaderoUsageCss, leaderoResearchDashCss, leaderoDiscoveryCss,
    trackingDashboardCss, semanticDashboardCss,
    markdownCss, githubCss,
  );
} catch { /* non-critical */ }

let roots = new Map<HTMLElement, Root>();

/** Check if a root's container is still attached to the DOM */
function isRootAlive(container: HTMLElement): boolean {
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
  const wrapped = <Provider store={store}>{element}</Provider>;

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
  mountElement(container, <ChatSidebar location={location} />, 'createRoot-sidebar');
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

    // Phase 1: Immediate globe spinner + tagline (no session info needed)
    // Fire-and-forget preload KaTeX CSS so it's ready before first formula render
    loadKatexStyles().catch(() => {});
    root.render(
      <Provider store={store}>
        <div className="leadero-chat-root bg-sidepane h-full display-flex flex-col" data-window="">
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <GlobeSpinner size={200} />
            <div className="leadero-tagline">
              <span className="leadero-tagline-text">{getString('homepage-tagline')}</span>
            </div>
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
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Brain failed to render">
                <BrainDashboard />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Brain failed to render">
                <BrainDashboard />
              </ErrorBoundary>
            </Provider>
          );
        });
        return;
      }
      // Usage Dashboard init
      if (e.data?.type === 'leadero-usage-init') {
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        // Timeout protection: render even if locale cache fails to load
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Usage failed to render">
                <UsageDashboard initialTab={e.data.initialTab} />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Usage failed to render">
                <UsageDashboard initialTab={e.data.initialTab} />
              </ErrorBoundary>
            </Provider>
          );
        });
        return;
      }
      // Research Dashboard init
      if (e.data?.type === 'leadero-research-init') {
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Research failed to render">
                <ResearchDashboard />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Research failed to render">
                <ResearchDashboard />
              </ErrorBoundary>
            </Provider>
          );
        });
        return;
      }
      // Discovery Dashboard init
      if (e.data?.type === 'leadero-discovery-init') {
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        // Timeout protection: render even if locale cache fails to load
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Discovery failed to render">
                <DiscoveryDashboard />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Discovery failed to render">
                <DiscoveryDashboard />
              </ErrorBoundary>
            </Provider>
          );
        });
        return;
      }
      // Tracking Dashboard init
      if (e.data?.type === 'leadero-tracking-init') {
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Page Monitor failed to render">
                <TrackingDashboard />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Page Monitor failed to render">
                <TrackingDashboard />
              </ErrorBoundary>
            </Provider>
          );
        });
        return;
      }
      // Semantic Search init
      if (e.data?.type === 'leadero-semantic-init') {
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Semantic Search failed to render">
                <SemanticDashboard />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Semantic Search failed to render">
                <SemanticDashboard />
              </ErrorBoundary>
            </Provider>
          );
        });
        return;
      }
      // Chat init
      if (e.data?.type === 'leadero-init') {
        cleanup();
        const bridge = new PostMessageBridge();
        (window as any).__bridge = bridge;
        (window as any).__leaderoSession = { sessionId: e.data.sessionId, soulId: e.data.soulId };
        // Await locale cache before rendering ChatPane to avoid raw i18n key flash
        const localeTimeout = new Promise<void>(resolve => setTimeout(resolve, 5000));
        Promise.race([initLocaleCache(), localeTimeout]).then(() => {
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Chat failed to render">
                <ChatPane sessionId={e.data.sessionId} soulId={e.data.soulId} isWindow />
              </ErrorBoundary>
            </Provider>
          );
        }).catch(() => {
          // Render even if locale cache fails — strings fall back to raw keys
          root.render(
            <Provider store={store}>
              <ErrorBoundary fallbackMessage="Chat failed to render">
                <ChatPane sessionId={e.data.sessionId} soulId={e.data.soulId} isWindow />
              </ErrorBoundary>
            </Provider>
          );
        });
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
    let initTimeout = window.setTimeout(() => {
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
