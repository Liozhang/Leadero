import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Provider } from 'jotai';
import { getStore } from './store';
import { Sidebar } from './components/Sidebar/Sidebar';
import { ChatPane } from './components/Sidebar/ChatPane';

let roots = new Map<HTMLElement, Root>();

/** SVG elements that must be created in the SVG namespace */
const SVG_TAGS = new Set([
  'svg', 'animate', 'animateMotion', 'animateTransform', 'circle', 'clipPath',
  'defs', 'desc', 'ellipse', 'feBlend', 'feColorMatrix', 'feComponentTransfer',
  'feComposite', 'feConvolveMatrix', 'feDiffuseLighting', 'feDisplacementMap',
  'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG',
  'feFuncR', 'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode', 'feMorphology',
  'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile',
  'feTurbulence', 'filter', 'foreignObject', 'g', 'image', 'line', 'linearGradient',
  'marker', 'mask', 'metadata', 'path', 'pattern', 'polygon', 'polyline',
  'radialGradient', 'rect', 'stop', 'switch', 'symbol', 'text', 'textPath',
  'tspan', 'use', 'view',
]);

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Detect if container is inside a XUL document (not HTML) */
function isXULContext(container: HTMLElement): boolean {
  const owner = container.ownerDocument;
  return owner?.documentElement?.namespaceURI === 'http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul';
}

/**
 * Patch document.createElement in XUL contexts so SVG tags are created
 * in the correct namespace. React 18 detects element namespace by calling
 * createElement(tag) and reading .namespaceURI — in XUL docs this returns
 * the XUL namespace for unknown tags, causing "Flattening unsafe node" warnings.
 *
 * We patch both the instance method and Document.prototype to cover all
 * code paths React might use (ownerDocument.createElement, etc.).
 */
const patchedDocs = new WeakSet<Document>();
let patchedPrototype = false;

function patchXULDocumentForSVG(doc: Document): void {
  if (patchedDocs.has(doc)) return;
  patchedDocs.add(doc);

  // Patch instance method
  const originalCreateElement = doc.createElement.bind(doc);
  doc.createElement = function (tag: string): HTMLElement {
    if (SVG_TAGS.has(tag.toLowerCase())) {
      return doc.createElementNS(SVG_NS, tag) as HTMLElement;
    }
    return originalCreateElement(tag);
  } as typeof doc.createElement;

  // Patch prototype so React's internal ownerDocument.createElement calls
  // (which may go through the prototype chain) also produce SVG elements.
  if (!patchedPrototype) {
    try {
      const proto = Object.getPrototypeOf(doc) as Document;
      if (proto && proto.createElement) {
        const origProto = proto.createElement;
        proto.createElement = function (tag: string): HTMLElement {
          if (SVG_TAGS.has(tag.toLowerCase())) {
            return this.createElementNS(SVG_NS, tag) as HTMLElement;
          }
          return origProto.call(this, tag);
        } as typeof doc.createElement;
        patchedPrototype = true;
      }
    } catch {}
  }
}

function unmountFromElement(container: HTMLElement): void {
  const root = roots.get(container);
  if (root) {
    root.unmount();
    roots.delete(container);
  }
}

/**
 * Mount React chat window in the independent chat window.
 * Called by ChatWindowBridge after loading this bundle.
 */
export function renderChatWindow(
  container: HTMLElement,
  props: { sessionId: string; soulId: string },
): void {
  unmountFromElement(container);

  const doc = container.ownerDocument;
  if (isXULContext(container)) {
    patchXULDocumentForSVG(doc);
  }

  const root = createRoot(container);
  roots.set(container, root);

  const store = getStore();
  root.render(
    <Provider store={store}>
      <ChatPane sessionId={props.sessionId} soulId={props.soulId} isWindow />
    </Provider>
  );
}

/**
 * Mount React sidebar in the Zotero main window.
 * Called by sidebar.ts after loading this bundle.
 */
export function renderSidebar(
  container: HTMLElement,
  location: 'library' | 'reader',
): void {
  unmountFromElement(container);

  const doc = container.ownerDocument;
  if (isXULContext(container)) {
    patchXULDocumentForSVG(doc);
  }

  const root = createRoot(container);
  roots.set(container, root);

  const store = getStore();
  root.render(
    <Provider store={store}>
      <Sidebar location={location} />
    </Provider>
  );
}

export { unmountFromElement };
