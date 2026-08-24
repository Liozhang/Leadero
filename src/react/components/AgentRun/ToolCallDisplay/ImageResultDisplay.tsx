/**
 * ImageResultDisplay — Renders SVG and image content from tool results.
 *
 * SVG: encoded as data:image/svg+xml data URL and rendered via <img> to bypass XUL namespace issues.
 * Raster images: <img> with base64 data URL or remote URL.
 * Fallback: file card with Open/Save actions when image is unavailable.
 *
 * Uses window.leaderoAPI for file operations (bridge pattern).
 */

import React, { useEffect, useState, useCallback } from "react";
import { runningInIframe } from "../../../utils/bridge";
import { getString } from "../../../utils/locale";
import Button from "@/components/ui/button";
import { safeDebug } from "../../../../utils/logger";

interface ImageData {
  base64?: string;
  url?: string;
  prompt: string;
  revisedPrompt?: string;
}

interface ImageResultDisplayProps {
  result: any;
}

/* ── Helpers ── */

function isSvgContent(content: string): boolean {
  if (!content) return false;
  return (
    content.trim().toLowerCase().startsWith("<svg") ||
    content.includes("image/svg+xml")
  );
}

function svgToDataUrl(svg: string): string {
  if (svg.startsWith("data:")) return svg;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Get a renderable src from direct image data */
function getImageSrc(data: { base64?: string; url?: string }): string | null {
  if (data.base64) {
    return isSvgContent(data.base64) ? svgToDataUrl(data.base64) : data.base64;
  }
  if (data.url) {
    return data.url;
  }
  return null;
}

/** Determine file extension from content or URL */
function getFileExtension(image: ImageData): string {
  if (image.url) {
    const match = image.url.match(/\.(svg|png|jpe?g|gif|webp|bmp)(\?|$)/i);
    if (match) return match[1].toLowerCase();
  }
  if (image.base64 && isSvgContent(image.base64)) return "svg";
  return "png";
}

/* ── Component ── */

export const ImageResultDisplay: React.FC<ImageResultDisplayProps> = ({
  result,
}) => {
  const [image, setImage] = useState<ImageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let data = result;
    if (typeof data === "string" && data.trim().startsWith("{")) {
      try {
        data = JSON.parse(data);
      } catch (e) {
        safeDebug(
          "[Leadero] ImageResultDisplay: parse result JSON failed: " + e,
        );
      }
    }

    // SVG content from tool result
    const svgContent = data?.svgContent || data?.svg;
    if (
      typeof svgContent === "string" &&
      svgContent.trim().startsWith("<svg")
    ) {
      setImage({ base64: svgContent, prompt: data?.prompt || "" });
      setLoading(false);
      return;
    }

    // Direct image data (base64 or url)
    if (data?.base64 || data?.url) {
      setImage({
        base64: data.base64,
        url: data.url,
        prompt: data?.prompt || "",
      });
    }

    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    typeof result === "string"
      ? result
      : JSON.stringify(result?.svgContent ?? ""),
  ]);

  const handleOpen = useCallback(async () => {
    if (!image) return;
    try {
      const ext = getFileExtension(image);
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          await bridge.request("image.openInSystem", {
            content: image.base64 || image.url || "",
            ext,
          });
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.openInSystem) {
          await api.image.openInSystem(image.base64 || image.url || "", ext);
        }
      }
    } catch (e) {
      safeDebug("[Leadero] ImageResultDisplay: openInSystem failed: " + e);
    }
  }, [image]);

  const handleSave = useCallback(async () => {
    if (!image) return;
    try {
      const ext = getFileExtension(image);
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          await bridge.request("image.saveToFile", {
            content: image.base64 || "",
            filename: `leadero-image.${ext}`,
          });
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.saveToFile) {
          await api.image.saveToFile(
            image.base64 || "",
            `leadero-image.${ext}`,
          );
        }
      }
    } catch (e) {
      safeDebug("[Leadero] ImageResultDisplay: saveToFile failed: " + e);
    }
  }, [image]);

  if (loading) {
    return null;
  }

  const src = image ? getImageSrc(image) : null;

  if (!image || !src) return null;

  const _isSvg =
    isSvgContent(image.base64 ?? "") || (image.url?.endsWith(".svg") ?? false);

  return (
    <div className="tool-result-image">
      <img className="tool-result-image-img" src={src} alt={image.prompt} />
      <div className="tool-result-image-footer">
        {image.revisedPrompt && image.revisedPrompt !== image.prompt && (
          <div className="tool-result-image-prompt">{image.revisedPrompt}</div>
        )}
        <div className="tool-result-image-actions">
          <Button
            variant="ghost"
            size="sm"
            className="tool-result-image-btn"
            onClick={handleOpen}
          >
            {getString("btn-open")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="tool-result-image-btn"
            onClick={handleSave}
          >
            {getString("btn-save")}
          </Button>
        </div>
      </div>
    </div>
  );
};
