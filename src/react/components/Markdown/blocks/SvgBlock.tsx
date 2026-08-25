/**
 * SvgBlock — renders a ```svg code block as a live SVG graphic.
 *
 * Two rendering paths (mutually exclusive):
 *   - SvgBlockIframe (iframe mode): injects SVG via dangerouslySetInnerHTML —
 *     native HTML, fully accessible.
 *   - SvgBlockLegacy (XUL mode): renders into an isolated iframe (Blob URL)
 *     to bypass XUL's SVG suppression.
 *
 * Shared helpers (mermaidToolbarLabel, MermaidErrorDisplay) live in
 * ../mermaidShared.tsx.
 *
 * Extracted from MarkdownRenderer.tsx.
 */

import React, { useRef, useState, useEffect } from "react";
import { getString } from "../../../utils/locale";
import { copyText } from "../../../utils/clipboard";
import { runningInIframe } from "../../../utils/bridge";
import { sanitizeSvgHtml } from "../../../../utils/sanitizeSvgHtml";
import { MermaidErrorDisplay, mermaidToolbarLabel } from "../mermaidShared";
import Button from "@/components/ui/button";
import { safeDebug } from "../../../../utils/logger";

/**
 * Renders an SVG code block. Dispatches to Iframe vs Legacy implementation
 * based on runningInIframe().
 */
export function SvgBlock({ code }: { code: string }) {
  if (runningInIframe()) return <SvgBlockIframe code={code} />;
  return <SvgBlockLegacy code={code} />;
}

function SvgBlockIframe({ code }: { code: string }) {
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const el = svgContainerRef.current;
    if (!el) return;
    // Basic validation: check that code contains <svg
    if (!/<svg[\s>]/i.test(code.trim())) {
      setError("Invalid SVG: missing <svg> element");
      return;
    }
    setError(null);
    el.innerHTML = sanitizeSvgHtml(code);
    return () => {
      if (el) el.innerHTML = "";
    };
  }, [code]);

  // Zoom via CSS transform
  useEffect(() => {
    if (svgContainerRef.current) {
      svgContainerRef.current.style.transform = `scale(${zoom})`;
      svgContainerRef.current.style.transformOrigin = "top center";
    }
  }, [zoom]);

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container svg-block">
      <div className="mermaid-toolbar">
        {showCode ? (
          <Button variant="ghost" size="sm" onClick={() => setShowCode(false)}>
            {getString("mermaid-btn-svg")}
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              ariaLabel="Zoom in"
              onClick={() => setZoom((z) => Math.min(z * 1.25, 4))}
            >
              +
            </Button>
            <Button
              variant="ghost"
              size="icon"
              ariaLabel="Zoom out"
              onClick={() => setZoom((z) => Math.max(z / 1.25, 0.25))}
            >
              {"\u2212"}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              ariaLabel="Reset zoom"
              onClick={() => setZoom(1)}
            >
              1:1
            </Button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowCode((s) => !s)}
        >
          {showCode
            ? getString("mermaid-btn-svg")
            : getString("mermaid-btn-code")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            if (await copyText(code)) {
              setCopied("code");
              setTimeout(() => setCopied(null), 1500);
            } else {
              safeDebug("[Leadero] SvgBlock: copy code to clipboard failed");
            }
          }}
        >
          {mermaidToolbarLabel(
            copied,
            "code",
            getString("mermaid-btn-copy-code"),
          )}
        </Button>
        {!showCode && (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              if (await copyText(code)) {
                setCopied("svg");
                setTimeout(() => setCopied(null), 1500);
              } else {
                safeDebug("[Leadero] SvgBlock: copy svg to clipboard failed");
              }
            }}
          >
            {mermaidToolbarLabel(
              copied,
              "svg",
              getString("mermaid-btn-copy-svg"),
            )}
          </Button>
        )}
        {!showCode && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const blob = new Blob([code], { type: "image/svg+xml" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `diagram-${Date.now()}.svg`;
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
              setTimeout(() => URL.revokeObjectURL(url), 100);
              setCopied("download");
              setTimeout(() => setCopied(null), 1500);
            }}
          >
            {mermaidToolbarLabel(
              copied,
              "download",
              getString("mermaid-btn-download"),
            )}
          </Button>
        )}
      </div>
      <div
        className={`mermaid-viewport${showCode ? " mermaid-viewport-hidden" : ""}`}
      >
        <div ref={svgContainerRef} className="mermaid-zoom-target" />
      </div>
      {showCode && (
        <pre className="mermaid-source-view">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

function SvgBlockLegacy({ code }: { code: string }) {
  // 校验是纯派生（render 期不得 setState——2026-08-25 审计批 B：原 setError
  // 在组件体同步调用属 React 反模式），Iframe 变体的 useEffect 写法不适用
  // 此处无 DOM 副作用场景。
  const invalidSvg = !/<svg[\s>]/i.test(code.trim());
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const blobUrlRef = useRef<string>("");
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  function buildSvgHtml(svg: string, z: number): string {
    return (
      "<!DOCTYPE html><html><head><style>" +
      "body{margin:0;padding:12px;display:flex;justify-content:center;background:transparent;overflow:auto}" +
      ".m-zoom{transform-origin:top center;transition:transform 0.15s ease}" +
      "svg{max-width:100%;height:auto}" +
      "</style></head><body>" +
      '<div class="m-zoom" style="transform:scale(' +
      z +
      ')">' +
      svg +
      "</div>" +
      "</body></html>"
    );
  }

  // Create HTML iframe via createElementNS (XUL-safe)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const iframe = document.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "iframe",
    ) as HTMLIFrameElement;
    iframe.className = "mermaid-iframe";
    // H-15: sandbox WITHOUT allow-scripts. The blob URL inherits the creator
    // document's principal — in the XUL main window that is chrome-privileged,
    // so an unsandboxed frame let LLM-supplied <script>/<svg onload=…> run
    // with full privileges. "allow-same-origin" (no "allow-scripts") keeps
    // scripts dead while the zoom/height effects below can still reach
    // contentDocument.
    iframe.setAttribute("sandbox", "allow-same-origin");
    container.appendChild(iframe);
    iframeRef.current = iframe;

    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = "";
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframeRef.current = null;
    };
  }, []);

  // Load handler — adjusts iframe height
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const onLoad = () => {
      try {
        const doc = iframe.contentDocument;
        const svg = doc?.querySelector("svg");
        if (svg) {
          const h = parseFloat(svg.getAttribute("height") || "") || 200;
          iframe.style.height = Math.ceil(h * zoomRef.current + 24) + "px";
        }
      } catch (e) {
        safeDebug(
          "[Leadero] SvgBlock: onLoad adjust iframe height failed: " + e,
        );
      }
    };
    iframe.addEventListener("load", onLoad);
    return () => iframe.removeEventListener("load", onLoad);
  }, []);

  // Render SVG into iframe
  useEffect(() => {
    if (invalidSvg) return;
    const iframe = iframeRef.current;
    if (!iframe) return;

    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    // H-15: sanitize before embedding (defense in depth with the sandbox
    // attribute — strips event handlers and javascript: links from the
    // LLM-supplied markup itself).
    const blob = new Blob([buildSvgHtml(sanitizeSvgHtml(code), zoomRef.current)], {
      type: "text/html",
    });
    blobUrlRef.current = URL.createObjectURL(blob);
    iframe.src = blobUrlRef.current;
  }, [code, invalidSvg]);

  // Zoom update
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const zoomDiv = doc.querySelector<HTMLElement>(".m-zoom");
      if (zoomDiv) zoomDiv.style.transform = "scale(" + zoom + ")";
      const svg = doc.querySelector("svg");
      if (svg) {
        const h = parseFloat(svg.getAttribute("height") || "") || 200;
        iframe.style.height = Math.ceil(h * zoom + 24) + "px";
      }
    } catch (e) {
      safeDebug("[Leadero] SvgBlock: zoom update transform failed: " + e);
    }
  }, [zoom]);

  const handleCopy = async (text: string, key: string) => {
    // copyText 回退链（Zotero.Clipboard → navigator → textarea）取代本地双层 try
    if (await copyText(text)) {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } else {
      safeDebug("[Leadero] SvgBlock: copy fallback failed");
    }
  };

  const handleDownload = () => {
    try {
      const fp = (Zotero as any).FilePicker;
      if (fp?.save) {
        const defaultName = `diagram-${Date.now()}.svg`;
        fp.save(code, defaultName, (saved: boolean) => {
          if (saved) {
            setCopied("download");
            setTimeout(() => setCopied(null), 1500);
          }
        });
        return;
      }
    } catch (e) {
      safeDebug("[Leadero] SvgBlock: FilePicker save svg failed: " + e);
    }

    // Fallback: download via iframe blob URL
    const iframe = iframeRef.current;
    const iframeDoc = iframe?.contentDocument;
    if (iframeDoc) {
      try {
        const blob = new Blob([code], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = iframeDoc.createElement("a");
        a.href = url;
        a.download = `diagram-${Date.now()}.svg`;
        iframeDoc.body?.appendChild(a);
        a.click();
        iframeDoc.body?.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 100);
        setCopied("download");
        setTimeout(() => setCopied(null), 1500);
      } catch (e) {
        safeDebug(
          "[Leadero] SvgBlock: blob URL download fallback failed: " + e,
        );
      }
    }
  };

  if (invalidSvg) {
    return (
      <MermaidErrorDisplay
        code={code}
        error="Invalid SVG: missing <svg> element"
      />
    );
  }

  return (
    <div className="mermaid-container svg-block">
      <div className="mermaid-toolbar">
        {showCode ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowCode(false)}
            tooltip={getString("mermaid-tooltip-view-svg")}
          >
            {getString("mermaid-btn-svg")}
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setZoom((z) => Math.min(z * 1.25, 4))}
              tooltip={getString("mermaid-tooltip-zoom-in")}
              aria-label={getString("mermaid-tooltip-zoom-in")}
            >
              +
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setZoom((z) => Math.max(z / 1.25, 0.25))}
              tooltip={getString("mermaid-tooltip-zoom-out")}
              aria-label={getString("mermaid-tooltip-zoom-out")}
            >
              {"\u2212"}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setZoom(1)}
              tooltip={getString("mermaid-tooltip-reset")}
              aria-label={getString("mermaid-tooltip-reset")}
            >
              1:1
            </Button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowCode((s) => !s)}
          tooltip={
            showCode
              ? getString("mermaid-tooltip-view-svg")
              : getString("mermaid-tooltip-view-source")
          }
        >
          {showCode
            ? getString("mermaid-btn-svg")
            : getString("mermaid-btn-code")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => handleCopy(code, "code")}
          tooltip={getString("mermaid-tooltip-copy-source")}
        >
          {mermaidToolbarLabel(
            copied,
            "code",
            getString("mermaid-btn-copy-code"),
          )}
        </Button>
        {!showCode && (
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleCopy(code, "svg")}
              tooltip={getString("mermaid-tooltip-copy-svg")}
            >
              {mermaidToolbarLabel(
                copied,
                "svg",
                getString("mermaid-btn-copy-svg"),
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDownload}
              tooltip={getString("mermaid-tooltip-download-svg")}
            >
              {mermaidToolbarLabel(
                copied,
                "download",
                getString("mermaid-btn-download"),
              )}
            </Button>
          </>
        )}
      </div>
      <div
        className={`mermaid-viewport${showCode ? " mermaid-viewport-hidden" : ""}`}
      >
        <div ref={containerRef} />
      </div>
      {showCode && (
        <pre className="mermaid-source-view">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
