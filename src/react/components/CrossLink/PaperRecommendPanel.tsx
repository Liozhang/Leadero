/**
 * PaperRecommendPanel — Sidebar panel showing related paper recommendations
 * for the currently selected Zotero item.
 *
 * Categories: Citations, Cited By, Similar, In Library.
 * Data flows via bridge notify/onBackendEvent pattern.
 * Filters events by itemId to prevent stale data.
 */

import React, { useEffect, useState, useRef } from "react";
import type { RecommendationResult } from "../../../core/crosslink/PaperRecommendService";
import { RecommendCategory } from "./RecommendCategory";
import { sendToBackend, onBackendEvent } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import { Spinner } from "@/components/ui/Spinner";

interface PaperRecommendPanelProps {
  onClose: () => void;
}

export function PaperRecommendPanel({ onClose }: PaperRecommendPanelProps) {
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Track which itemId this panel is showing, to filter stale events
  const activeItemId = useRef<number | null>(null);

  // Listen for recommendation data via progress events, filtered by itemId
  useEffect(() => {
    const unsub1 = onBackendEvent("progress", (event: any) => {
      const data = event?.data;
      if (event?.type === "recommendations_loaded") {
        const itemId = data?.itemId;
        if (itemId == null) {
          setResult(data);
          setLoading(false);
          return;
        }
        // First load — capture itemId
        if (activeItemId.current === null) {
          activeItemId.current = itemId;
        }
        if (data.itemId !== activeItemId.current) return;
        setResult(data);
        setLoading(false);
      } else if (event?.type === "recommendations_updated") {
        if (data?.itemId !== activeItemId.current) return;
        setResult(data);
      } else if (event?.type === "recommendations_error") {
        setError(data?.error || "Unknown error");
        setLoading(false);
      }
    });

    return unsub1;
  }, []);

  // Request recommendations on mount, cancel polling on unmount
  useEffect(() => {
    sendToBackend("getRecommendations", {});
    return () => {
      sendToBackend("cancelRecommendations", {});
    };
  }, []);

  const visibleCategories =
    result?.categories.filter((c) => c.error !== "no_doi") || [];

  return (
    <div className="recommend-panel">
      <div className="recommend-panel-header">
        <span className="recommend-panel-title">
          {getString("recommend-panel-title")}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="recommend-panel-close"
          aria-label={getString("btn-close")}
          onClick={onClose}
        >
          {"\u00D7"}
        </Button>
      </div>

      <div className="recommend-panel-content">
        {loading && !result && (
          <div className="recommend-panel-loading">
            <Spinner size={16} />
            <div className="recommend-panel-loading-text">
              {getString("recommend-panel-loading")}
            </div>
          </div>
        )}

        {error && (
          <div className="recommend-panel-error">
            {error}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError(null);
                setLoading(true);
                sendToBackend("getRecommendations", {});
              }}
            >
              {getString("btn-retry")}
            </Button>
          </div>
        )}

        {!loading && result && visibleCategories.length === 0 && (
          <div className="recommend-panel-empty">
            {getString("recommend-panel-empty")}
          </div>
        )}

        {result &&
          visibleCategories.map((cat) => (
            <RecommendCategory key={cat.key} category={cat} />
          ))}
      </div>
    </div>
  );
}
