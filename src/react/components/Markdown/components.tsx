/**
 * react-markdown component overrides and toolbar dispatch.
 *
 * Contents:
 *   - PreHandler: <pre> override — dispatches language-mermaid/svg/card to
 *     dedicated renderers, falls back to CodeBlock for normal code
 *   - InputHandler: <input> override — adds readOnly to checkboxes
 *   - getComponents: returns full override map, branching on iframe vs XUL
 *
 * Mermaid/SVG shared helpers (MermaidErrorDisplay, mermaidToolbarLabel) live
 * in ./mermaidShared to avoid a circular import with the block renderers.
 *
 * Extracted from MarkdownRenderer.tsx.
 */

import React from "react";
import { runningInIframe } from "../../utils/bridge";
import { getStore } from "../../store";
import { addToastAtom } from "../../atoms/chat";
import { getString } from "../../utils/locale";
import { CodeBlock } from "./CodeBlock";
import { MermaidBlock } from "./blocks/MermaidBlock";
import { SvgBlock } from "./blocks/SvgBlock";
import { renderCardInline, CardData } from "./cards";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

// Re-export for backward compatibility (external code may import these from here).
export { MermaidErrorDisplay, mermaidToolbarLabel } from "./mermaidShared";

/**
 * UX-L9: window.open can return null (iframe host blocked popups, no opener
 * available, etc.). Detect the failure, copy the address to the clipboard so
 * the user can open it manually, and surface a toast.
 */
function openExternalLink(href: string): void {
  const win = window.open(href, "_blank", "noopener");
  if (win) return;
  try {
    navigator.clipboard?.writeText(href).catch(() => {
      /* clipboard unavailable — the toast still shows the raw address */
    });
  } catch {
    /* clipboard API unavailable */
  }
  getStore().set(addToastAtom, {
    message: getString("ux3-input-link-open-failed", { args: { url: href } }),
    severity: "warning",
  });
}

/** Shared pre handler: detects mermaid/card language classes and renders accordingly */
export function PreHandler({ children }: any): React.ReactElement {
  if (React.isValidElement(children) && children.type === "code") {
    const codeProps = children.props as {
      children?: unknown;
      className?: string;
    };
    // Children can be a non-string (element array) when preprocessing injects
    // markup into the source (e.g. search <mark> in an unterminated fence).
    // Extract the plain text instead of rendering a blank code block.
    const code = extractText(codeProps?.children);
    const className = codeProps?.className || "";
    if (className === "language-mermaid") return <MermaidBlock code={code} />;
    if (className === "language-svg") return <SvgBlock code={code} />;
    if (className === "language-card") {
      try {
        return <>{renderCardInline(JSON.parse(code) as CardData)}</>;
      } catch {
        /* fall through */
      }
    }
    return <CodeBlock className={className}>{code}</CodeBlock>;
  }
  return <pre>{children}</pre>;
}

/** Recursively extract the plain-text content of react-markdown children */
function extractText(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractText).join("");
  if (React.isValidElement(node)) {
    const props = node.props as { children?: unknown } | undefined;
    return extractText(props?.children);
  }
  return "";
}

/** Shared input handler: renders display-only checkboxes via Base UI Checkbox.
 *  GFM task list items render as disabled checkboxes (no interaction). */
export function InputHandler({
  checked,
  disabled,
  type,
}: any): React.ReactElement {
  // 显示专用 checkbox（GFM 任务列表）：disabled + no-op onChange。
  // Base UI Checkbox 是受控组件需要 onChange，但 disabled 已阻止交互，no-op 永不触发。
  if (type === "checkbox")
    return (
      <Checkbox
        checked={!!checked}
        disabled={disabled ?? true}
        onChange={() => {}}
      />
    );
  return <Input type={type} checked={checked} disabled={disabled} />;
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
          onClick={(e) => {
            if (href) {
              e.preventDefault();
              openExternalLink(href);
            }
          }}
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
        onClick={() => href && openExternalLink(href)}
      >
        {children}
      </span>
    ),
    pre: PreHandler,
    input: InputHandler,
  };
}
