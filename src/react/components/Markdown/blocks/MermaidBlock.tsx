/**
 * MermaidBlock — renders a ```mermaid code block as a live diagram.
 *
 * Two rendering paths (mutually exclusive):
 *   - MermaidBlockIframe (iframe mode): renders directly via window.mermaid
 *     (CDN script loaded in chat.html). SVG is native HTML, fully accessible.
 *   - MermaidBlockLegacy (XUL mode): renders via leaderoAPI.renderDiagram into
 *     an isolated iframe (Blob URL) to bypass XUL's SVG suppression.
 *
 * Shared helpers (mermaidToolbarLabel, MermaidErrorDisplay) live in
 * ../mermaidShared.tsx and are imported by both MermaidBlock and SvgBlock.
 *
 * Extracted from MarkdownRenderer.tsx.
 */

import React, { useRef, useState, useEffect } from "react";
import { getString } from "../../../utils/locale";
import { runningInIframe } from "../../../utils/bridge";
import { sanitizeSvgHtml } from "../../../../utils/sanitizeSvgHtml";
import { MermaidErrorDisplay, mermaidToolbarLabel } from "../mermaidShared";
import Button from "@/components/ui/button";

/**
 * Renders a mermaid diagram. Dispatches to Iframe vs Legacy implementation
 * based on runningInIframe().
 */
export function MermaidBlock({ code }: { code: string }) {
  if (runningInIframe()) return <MermaidBlockIframe code={code} />;
  return <MermaidBlockLegacy code={code} />;
}

/**
 * Iframe mode: renders mermaid directly using window.mermaid (CDN loaded in chat.html).
 * SVG is native HTML, fully accessible — no double-iframe workaround needed.
 */
function MermaidBlockIframe({ code }: { code: string }) {
  const mermaidContainerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const svgRef = useRef<string>("");

  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      try {
        const mermaid = (window as any).mermaid;
        if (!mermaid) {
          setError("Mermaid not loaded");
          return;
        }
        const id = `mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const { svg } = await mermaid.render(id, code);
        if (cancelled) return;
        svgRef.current = svg;
        setError(null);
        if (mermaidContainerRef.current) {
          mermaidContainerRef.current.innerHTML = sanitizeSvgHtml(svg);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || String(err));
      }
    };
    render();
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Zoom via CSS transform on the container
  useEffect(() => {
    if (mermaidContainerRef.current) {
      mermaidContainerRef.current.style.transform = `scale(${zoom})`;
      mermaidContainerRef.current.style.transformOrigin = "top center";
    }
  }, [zoom]);

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container">
      <div className="mermaid-toolbar">
        {showCode ? (
          <Button
            variant="ghost"
            size="sm"
            className="mermaid-zoom-btn"
            onClick={() => setShowCode(false)}
          >
            {getString("mermaid-btn-diagram")}
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="mermaid-zoom-btn"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(z * 1.25, 4))}
            >
              +
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="mermaid-zoom-btn"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(z / 1.25, 0.25))}
            >
              {"\u2212"}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="mermaid-zoom-btn"
              aria-label="Reset zoom"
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
          className="mermaid-action-btn"
          onClick={() => setShowCode((s) => !s)}
        >
          {showCode
            ? getString("mermaid-btn-diagram")
            : getString("mermaid-btn-code")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="mermaid-action-btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied("code");
              setTimeout(() => setCopied(null), 1500);
            } catch (_e) {
              /* clipboard write failed */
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
            className="mermaid-action-btn"
            onClick={async () => {
              if (!svgRef.current) return;
              try {
                await navigator.clipboard.writeText(svgRef.current);
                setCopied("svg");
                setTimeout(() => setCopied(null), 1500);
              } catch (_e) {
                /* clipboard write failed */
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
      </div>
      <div
        className={`mermaid-viewport${showCode ? " mermaid-viewport-hidden" : ""}`}
      >
        <div ref={mermaidContainerRef} className="mermaid-zoom-target" />
      </div>
      {showCode && (
        <pre className="mermaid-source-view">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

/**
 * Legacy mode (XUL): renders via leaderoAPI.renderDiagram into an isolated
 * iframe (Blob URL) to bypass XUL's SVG suppression.
 */
function MermaidBlockLegacy({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const svgRef = useRef<string>("");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const blobUrlRef = useRef<string>("");
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  function buildMermaidHtml(svg: string, z: number): string {
    return (
      "<!DOCTYPE html><html><head><style>" +
      "body{margin:0;padding:12px;display:flex;justify-content:center;background:transparent;overflow:auto}" +
      ".m-zoom{transform-origin:top center;transition:transform 0.15s ease}" +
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
    container.appendChild(iframe);
    iframeRef.current = iframe;

    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = "";
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframeRef.current = null;
    };
  }, []);

  // Load handler — adjusts iframe height after blob URL loads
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
      } catch (_e) {
        /* height adjustment failed */
      }
    };
    iframe.addEventListener("load", onLoad);
    return () => iframe.removeEventListener("load", onLoad);
  }, []);

  // Render SVG via leaderoAPI.renderDiagram
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      try {
        const api = (window as any).leaderoAPI?.render;
        if (!api?.renderDiagram) return;
        if (!iframeRef.current) return;

        const result = await api.renderDiagram(code);
        if (cancelled || !iframeRef.current) return;

        if (
          typeof result === "string" &&
          result.startsWith("__MERMAID_ERROR__:")
        ) {
          setError(result.replace("__MERMAID_ERROR__:", ""));
          return;
        }
        if (!result) return;

        svgRef.current = result;
        setError(null);

        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        const blob = new Blob([buildMermaidHtml(result, zoomRef.current)], {
          type: "text/html",
        });
        blobUrlRef.current = URL.createObjectURL(blob);
        iframeRef.current.src = blobUrlRef.current;
      } catch (err: any) {
        if (!cancelled) setError(err.message || String(err));
      }
    };
    render();
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Zoom update via DOM manipulation
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !svgRef.current) return;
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
    } catch (_e) {
      /* zoom transform update failed */
    }
  }, [zoom]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("code");
      setTimeout(() => setCopied(null), 1500);
    } catch {
      try {
        (Zotero as any).Utilities?.Internal?.copyTextToClipboard?.(code);
        setCopied("code");
        setTimeout(() => setCopied(null), 1500);
      } catch (_e) {
        /* copy code fallback failed */
      }
    }
  };

  const handleCopySvg = async () => {
    if (!svgRef.current) return;
    try {
      await navigator.clipboard.writeText(svgRef.current);
      setCopied("svg");
      setTimeout(() => setCopied(null), 1500);
    } catch {
      try {
        (Zotero as any).Utilities?.Internal?.copyTextToClipboard?.(
          svgRef.current,
        );
        setCopied("svg");
        setTimeout(() => setCopied(null), 1500);
      } catch (_e) {
        /* copy svg fallback failed */
      }
    }
  };

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;

    try {
      const fp = (Zotero as any).FilePicker;
      if (fp?.save) {
        const defaultName = `diagram-${Date.now()}.svg`;
        fp.save(svgRef.current, defaultName, (saved: boolean) => {
          if (saved) {
            setCopied("download");
            setTimeout(() => setCopied(null), 1500);
          }
        });
        return;
      }
    } catch (_e) {
      /* FilePicker save failed */
    }

    // Fallback: download via iframe blob URL
    const iframe = iframeRef.current;
    const iframeDoc = iframe?.contentDocument;
    if (iframeDoc) {
      try {
        const blob = new Blob([svgRef.current], { type: "image/svg+xml" });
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
      } catch (_e) {
        /* blob URL download failed */
      }
    }
  };

  if (error) {
    return <MermaidErrorDisplay code={code} error={error} />;
  }

  return (
    <div className="mermaid-container">
      <div className="mermaid-toolbar">
        {showCode ? (
          <Button
            variant="ghost"
            size="sm"
            className="mermaid-zoom-btn"
            onClick={() => setShowCode(false)}
            tooltip={getString("mermaid-tooltip-view-diagram")}
          >
            {getString("mermaid-btn-diagram")}
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="mermaid-zoom-btn"
              onClick={() => setZoom((z) => Math.min(z * 1.25, 4))}
              tooltip={getString("mermaid-tooltip-zoom-in")}
            >
              +
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="mermaid-zoom-btn"
              onClick={() => setZoom((z) => Math.max(z / 1.25, 0.25))}
              tooltip={getString("mermaid-tooltip-zoom-out")}
            >
              {"\u2212"}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="mermaid-zoom-btn"
              onClick={() => setZoom(1)}
              tooltip={getString("mermaid-tooltip-reset")}
            >
              1:1
            </Button>
          </>
        )}
        <div className="mermaid-toolbar-spacer" />
        <Button
          variant="ghost"
          size="sm"
          className="mermaid-action-btn"
          onClick={() => setShowCode((s) => !s)}
          tooltip={
            showCode
              ? getString("mermaid-tooltip-view-diagram")
              : getString("mermaid-tooltip-view-source")
          }
        >
          {showCode
            ? getString("mermaid-btn-diagram")
            : getString("mermaid-btn-code")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="mermaid-action-btn"
          onClick={handleCopyCode}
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
              className="mermaid-action-btn"
              onClick={handleCopySvg}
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
              className="mermaid-action-btn"
              onClick={handleDownloadSvg}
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
      {/* Container for manually-created HTML iframe (createElementNS) */}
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
