/**
 * PaperImagesDisplay — Renders a grid of extracted paper images.
 *
 * Shows extracted images from PDF with page numbers, captions, and
 * open/save actions. Each image is displayed as a thumbnail with
 * metadata, expandable to full view.
 */

import React, { useState, useCallback } from "react";
import { runningInIframe } from "../../../utils/bridge";
import { getString } from "../../../utils/locale";
import Button from "@/components/ui/button";

interface PaperImage {
  dataUrl: string;
  format: string;
  pageNumber: number;
  width?: number;
  height?: number;
  size?: number;
  caption?: string;
  label?: string;
}

interface PaperImagesDisplayProps {
  result: {
    success?: boolean;
    totalImages?: number;
    images: PaperImage[];
    itemId?: number;
    error?: string;
  };
}

export const PaperImagesDisplay: React.FC<PaperImagesDisplayProps> = ({
  result,
}) => {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  // Hooks must run unconditionally on every render (Rules of Hooks).
  // The early returns below used to sit ABOVE these useCallback calls,
  // which violated the rule and could corrupt React's hook order state.
  const handleOpen = useCallback(async (img: PaperImage) => {
    try {
      const ext = img.format === "png" ? "png" : "jpg";
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          await bridge.request("image.openInSystem", {
            content: img.dataUrl,
            ext,
          });
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.openInSystem) {
          await api.image.openInSystem(img.dataUrl, ext);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] PaperImagesDisplay: openInSystem failed: " + e);
    }
  }, []);

  const handleSave = useCallback(async (img: PaperImage) => {
    try {
      const ext = img.format === "png" ? "png" : "jpg";
      const raw = img.dataUrl.includes(",")
        ? img.dataUrl.slice(img.dataUrl.indexOf(",") + 1)
        : img.dataUrl;
      const filename = `figure-p${img.pageNumber}-${img.label || img.format}.${ext}`;
      if (runningInIframe()) {
        const bridge = (window as any).__bridge;
        if (bridge) {
          await bridge.request("image.saveToFile", { content: raw, filename });
        }
      } else {
        const api = (window as any).leaderoAPI;
        if (api?.image?.saveToFile) {
          await api.image.saveToFile(raw, filename);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] PaperImagesDisplay: saveToFile failed: " + e);
    }
  }, []);

  const formatSize = (bytes?: number) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  };

  if (result.error) {
    return <div className="tool-result-paper-images-error">{result.error}</div>;
  }

  const images = result.images || [];
  if (images.length === 0) {
    return (
      <div className="tool-result-paper-images-empty">
        No images found in this paper.
      </div>
    );
  }

  return (
    <div className="tool-result-paper-images">
      <div className="tool-result-paper-images-header">
        <span className="tool-result-paper-images-badge">
          {images.length} image{images.length !== 1 ? "s" : ""} extracted
        </span>
      </div>

      <div className="tool-result-paper-images-grid">
        {images.map((img, idx) => (
          <div
            key={idx}
            className={`tool-result-paper-images-card ${expandedIdx === idx ? "expanded" : ""}`}
            onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
          >
            <div className="tool-result-paper-images-thumb">
              <img
                src={img.dataUrl}
                alt={
                  img.caption || img.label || `Figure on page ${img.pageNumber}`
                }
              />
            </div>
            <div className="tool-result-paper-images-meta">
              <span className="tool-result-paper-images-page">
                p.{img.pageNumber}
              </span>
              {img.label && (
                <span className="tool-result-paper-images-label">
                  {img.label}
                </span>
              )}
              {img.width && img.height && (
                <span className="tool-result-paper-images-dims">
                  {img.width}x{img.height}
                </span>
              )}
              {img.size && (
                <span className="tool-result-paper-images-size">
                  {formatSize(img.size)}
                </span>
              )}
            </div>
            {img.caption && (
              <div className="tool-result-paper-images-caption">
                {img.caption}
              </div>
            )}
            {expandedIdx === idx && (
              <div
                className="tool-result-paper-images-actions"
                onClick={(e) => e.stopPropagation()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.currentTarget.click();
                  }
                }}
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className="tool-result-image-btn"
                  onClick={() => handleOpen(img)}
                >
                  {getString("btn-open")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="tool-result-image-btn"
                  onClick={() => handleSave(img)}
                >
                  {getString("btn-save")}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>

      {expandedIdx !== null && (
        <div
          className="tool-result-paper-images-fullview"
          onClick={() => setExpandedIdx(null)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.currentTarget.click();
            }
          }}
        >
          <img
            src={images[expandedIdx].dataUrl}
            alt={images[expandedIdx].caption || "Full view"}
            onClick={(e) => e.stopPropagation()}
          />
          <div
            className="tool-result-paper-images-fullview-actions"
            onClick={(e) => e.stopPropagation()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.click();
              }
            }}
          >
            <Button
              variant="ghost"
              size="sm"
              className="tool-result-image-btn"
              onClick={() => handleOpen(images[expandedIdx])}
            >
              {getString("btn-open")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="tool-result-image-btn"
              onClick={() => handleSave(images[expandedIdx])}
            >
              {getString("btn-save")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="tool-result-image-btn"
              onClick={() => setExpandedIdx(null)}
            >
              {getString("btn-close")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
