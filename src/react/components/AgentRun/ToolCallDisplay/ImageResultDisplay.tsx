/**
 * ImageResultDisplay — Renders generated images (raster + SVG) from cache or direct content.
 *
 * Raster images: <img> with base64 data URL or remote URL.
 * SVG: encoded as data:image/svg+xml data URL and rendered via <img> to bypass XUL namespace issues.
 * Fallback: file card with Open/Save actions when image is unavailable.
 *
 * Uses window.leaderoAPI for cache access and file operations (bridge pattern).
 */

import React, { useEffect, useState, useCallback } from 'react';
import { runningInIframe } from '../../../utils/bridge';
import { getString } from '../../../utils/locale';

interface CachedImage {
  base64: string;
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
  return content.trim().toLowerCase().startsWith('<svg') || content.includes('image/svg+xml');
}

function svgToDataUrl(svg: string): string {
  if (svg.startsWith('data:')) return svg;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Get a renderable src from cached or direct image data */
function getImageSrc(data: { base64?: string; url?: string }): string | null {
  if (data.base64) {
    return isSvgContent(data.base64) ? svgToDataUrl(data.base64) : data.base64;
  }
  if (data.url) {
    return data.url;
  }
  return null;
}

/** Get raw content for file operations (save/open) */
function getRawContent(image: CachedImage): string | null {
  if (image.base64) {
    const commaIdx = image.base64.indexOf(',');
    if (commaIdx !== -1) {
      try { return atob(image.base64.slice(commaIdx + 1)); }
      catch { return image.base64; }
    }
    return image.base64;
  }
  return null;
}

/** Determine file extension from content or URL */
function getFileExtension(image: CachedImage): string {
  if (image.url) {
    const match = image.url.match(/\.(svg|png|jpe?g|gif|webp|bmp)(\?|$)/i);
    if (match) return match[1].toLowerCase();
  }
  if (image.base64 && isSvgContent(image.base64)) return 'svg';
  return 'png';
}

/* ── Component ── */

export const ImageResultDisplay: React.FC<ImageResultDisplayProps> = ({ result }) => {
  const [image, setImage] = useState<CachedImage | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Defensive: parse JSON string results (AgentEngine stringifies for AI context)
    let data = result;
    if (typeof data === 'string' && data.trim().startsWith('{')) {
      try { data = JSON.parse(data); } catch {}
    }

    // Path 1: Direct SVG content from tool result
    const svgContent = data?.svgContent || data?.svg;
    if (typeof svgContent === 'string' && svgContent.trim().startsWith('<svg')) {
      setImage({ base64: svgContent, prompt: data?.prompt || '', revisedPrompt: data?.revisedPrompt, createdAt: 0 });
      setLoading(false);
      return;
    }

    // Path 2: imageId from cache (generate-image tool) — via bridge
    if (data?.imageId) {
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          bridge.request('image.getCachedImage', { imageId: data.imageId })
            .then((res: any) => {
              if (res?.data) setImage(res.data);
            })
            .catch(() => {});
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.getCachedImage) {
          const cached = api.image.getCachedImage(data.imageId);
          setImage(cached);
        }
      }
      setLoading(false);
      return;
    }

    setLoading(false);
  }, [typeof result === 'string' ? result : JSON.stringify(result?.imageId ?? result?.svgContent ?? '')]);

  const handleOpen = useCallback(async () => {
    if (!image) return;
    try {
      const ext = getFileExtension(image);
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          await bridge.request('image.openInSystem', {
            content: image.base64 || image.url || '',
            ext,
          });
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.openInSystem) {
          await api.image.openInSystem(image.base64 || image.url || '', ext);
        }
      }
    } catch {}
  }, [image]);

  const handleSave = useCallback(async () => {
    if (!image) return;
    try {
      const ext = getFileExtension(image);
      const raw = getRawContent(image);
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          await bridge.request('image.saveToFile', {
            content: raw || image.base64 || '',
            filename: `leadero-image.${ext}`,
          });
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.saveToFile) {
          await api.image.saveToFile(raw || image.base64 || '', `leadero-image.${ext}`);
        }
      }
    } catch {}
  }, [image]);

  if (loading) {
    return <div className="tool-result-image-loading">{getString('tool-result-loading-image')}</div>;
  }

  const src = image ? getImageSrc(image) : null;
  const isSvg = image ? isSvgContent(image.base64) || (image.url?.endsWith('.svg') ?? false) : false;
  const badge = isSvg ? 'SVG' : 'IMG';

  // Card view: image unavailable or no renderable src
  if (!image || !src) {
    const name = image?.prompt || result?.prompt || result?.message || badge;
    // Show actual error from API if available, otherwise generic "not found"
    const meta = !image
      ? (result?.error && result?.message
        ? `${result.message}`
        : getString('tool-result-image-not-found'))
      : (image.revisedPrompt && image.revisedPrompt !== image.prompt ? image.revisedPrompt : '');

    return (
      <div className="tool-result-image-card" onClick={handleOpen}>
        <span className="tool-result-image-card-badge">{badge}</span>
        <div className="tool-result-image-card-info">
          <div className="tool-result-image-card-name">{name}</div>
          {meta && <div className="tool-result-image-card-meta">{meta}</div>}
        </div>
        <button className="tool-result-image-btn" onClick={(e) => { e.stopPropagation(); handleOpen(); }}>{getString('btn-open')}</button>
      </div>
    );
  }

  // Inline view: render image with footer
  return (
    <div className="tool-result-image">
      <img className="tool-result-image-img" src={src} alt={image.prompt} />
      <div className="tool-result-image-footer">
          {image.revisedPrompt && image.revisedPrompt !== image.prompt && (
            <div className="tool-result-image-prompt">{image.revisedPrompt}</div>
          )}
          <div className="tool-result-image-actions">
            <button className="tool-result-image-btn" onClick={handleOpen}>{getString('btn-open')}</button>
            <button className="tool-result-image-btn" onClick={handleSave}>{getString('btn-save')}</button>
          </div>
        </div>
    </div>
  );
};
