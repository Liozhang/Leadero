import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Provider } from 'jotai';
import { getStore } from './store';
import { Sidebar } from './components/Sidebar/Sidebar';
import { ChatPane } from './components/Sidebar/ChatPane';
import { setHtmlContent } from '../modules/_dom';

let roots = new Map<HTMLElement, Root>();

/** Expose render method for diagnostics */
export const __renderMethod: string = 'none';

function unmountFromElement(container: HTMLElement): void {
  const root = roots.get(container);
  if (root) {
    root.unmount();
    roots.delete(container);
  }
}

/**
 * Mount React chat window.
 * Same pattern as beaver-zotero: createRoot on html:div in XUL window.
 */
export function renderChatWindow(
  container: HTMLElement,
  props: { sessionId: string; soulId: string },
): void {
  unmountFromElement(container);

  const store = getStore();
  const element = (
    <Provider store={store}>
      <ChatPane sessionId={props.sessionId} soulId={props.soulId} isWindow />
    </Provider>
  );

  try {
    const root = createRoot(container);
    roots.set(container, root);
    root.render(element);
    (__renderMethod as any) = 'createRoot';
  } catch (e) {
    (__renderMethod as any) = 'createRoot-error:' + (e as Error).message;
    // XUL-safe error display
    setHtmlContent(container, '<div style="padding:20px;color:red;">createRoot error: '
      + (e as Error).message + '</div>');
  }
}

/**
 * Mount React sidebar in the Zotero main window.
 */
export function renderSidebar(
  container: HTMLElement,
  location: 'library' | 'reader',
): void {
  unmountFromElement(container);

  const store = getStore();
  const element = (
    <Provider store={store}>
      <Sidebar location={location} />
    </Provider>
  );

  try {
    const root = createRoot(container);
    roots.set(container, root);
    root.render(element);
  } catch (e) {
    // XUL-safe error display
    setHtmlContent(container, '<div style="padding:20px;color:red;">createRoot error: '
      + (e as Error).message + '</div>');
  }
}

export { unmountFromElement };
