/**
 * react-markdown component overrides and shared toolbar helpers.
 *
 * Contents:
 *   - MermaidErrorDisplay: error fallback shown when mermaid/SVG rendering fails
 *   - mermaidToolbarLabel: returns "Copied" feedback label
 *   - PreHandler: <pre> override — dispatches language-mermaid/svg/card to
 *     dedicated renderers, falls back to CodeBlock for normal code
 *   - InputHandler: <input> override — adds readOnly to checkboxes
 *   - getComponents: returns full override map, branching on iframe vs XUL
 *
 * Note: PreHandler imports MermaidBlock/SvgBlock, which in turn import the
 * toolbar helpers from this module. This forms a cycle, but it's safe in
 * ES modules because the cross-module references are resolved lazily inside
 * function bodies (not at module top-level).
 *
 * Extracted from MarkdownRenderer.tsx.
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { runningInIframe } from '../../utils/bridge';
import { CodeBlock } from './CodeBlock';
import { MermaidBlock } from './blocks/MermaidBlock';
import { SvgBlock } from './blocks/SvgBlock';
import { renderCardInline, CardData } from './cards';

/** Mermaid error display: shows source code + error message */
export function MermaidErrorDisplay({ code, error }: { code: string; error: string }): React.ReactElement {
  return (
    <div className="mermaid-error">
      <pre><code>{code}</code></pre>
      <div className="mermaid-error-msg">{getString('markdown-mermaid-error')} {error}</div>
    </div>
  );
}

/** Mermaid toolbar label: shows copied feedback */
export function mermaidToolbarLabel(copied: string | null, key: string, text: string): string {
  return copied === key ? getString('markdown-copied') : text;
}

/** Shared pre handler: detects mermaid/card language classes and renders accordingly */
export function PreHandler({ children }: any): React.ReactElement {
  if (React.isValidElement(children) && children.type === 'code') {
    const codeProps = children.props as { children?: string; className?: string };
    const code = typeof codeProps?.children === 'string' ? codeProps.children : '';
    const className = codeProps?.className || '';
    if (className === 'language-mermaid') return <MermaidBlock code={code} />;
    if (className === 'language-svg') return <SvgBlock code={code} />;
    if (className === 'language-card') {
      try { return <>{renderCardInline(JSON.parse(code) as CardData)}</>; } catch { /* fall through */ }
    }
    return <CodeBlock className={className}>{code}</CodeBlock>;
  }
  return <pre>{children}</pre>;
}

/** Shared input handler: adds readOnly to checkboxes for display-only */
export function InputHandler({ checked, disabled, type }: any): React.ReactElement {
  if (type === 'checkbox') return <input type="checkbox" checked={checked} disabled={disabled} readOnly />;
  return <input type={type} checked={checked} disabled={disabled} />;
}

/**
 * Component overrides for react-markdown.
 *
 * In iframe mode (standard HTML document): native elements work fine,
 * no XUL workarounds needed. SVG renders natively with accessibility.
 *
 * In legacy mode (XUL document): strong/em/del are replaced with span+CSS
 * because XUL sanitizer strips them. SVG elements are suppressed entirely.
 */
export function getComponents(): Record<string, React.FC<any>> {
  if (runningInIframe()) {
    // Iframe mode: use native HTML elements (standard HTML document)
    return {
      a: ({ href, children }: any) => (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => { if (href) { e.preventDefault(); window.open(href, '_blank', 'noopener'); } }}
        >
          {children}
        </a>
      ),
      pre: PreHandler,
      input: InputHandler,
    };
  }

  // Legacy mode: XUL-safe overrides
  return {
    strong: ({ children }) => <span className="md-bold">{children}</span>,
    em: ({ children }) => <span className="md-italic">{children}</span>,
    del: ({ children }) => <span className="md-strike">{children}</span>,
    svg: () => null,
    line: () => null,
    polyline: () => null,
    circle: () => null,
    path: () => null,
    rect: () => null,
    polygon: () => null,
    ellipse: () => null,
    g: ({ children }: any) => <>{children}</>,
    text: ({ children }: any) => <>{children}</>,
    a: ({ href, children }: any) => (
      <span
        className="citation-link"
        role="link"
        onClick={() => href && window.open(href, '_blank', 'noopener')}
        style={{ cursor: href ? 'pointer' : undefined }}
      >
        {children}
      </span>
    ),
    pre: PreHandler,
    input: InputHandler,
  };
}
