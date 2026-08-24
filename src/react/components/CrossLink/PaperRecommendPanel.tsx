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
import {
  sendToBackend,
  onBackendEvent,
  bridgeRequest,
} from "../../utils/bridge";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import { Spinner } from "@/components/ui/Spinner";
import { safeDebug } from "../../../utils/logger";

interface PaperRecommendPanelProps {
  onClose: () => void;
}

export function PaperRecommendPanel({ onClose }: PaperRecommendPanelProps) {
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Title of the Zotero item these recommendations are based on
  const [sourceTitle, setSourceTitle] = useState<string | null>(null);
  // Track which itemId this panel is showing, to filter stale events
  const activeItemId = useRef<number | null>(null);

  // Listen for recommendation data via progress events.
  //
  // Staleness semantics: the backend cancels the previous poll stream before
  // starting each new getRecommendations request, and every emit checks the
  // cancel flag — so a "recommendations_loaded" event we receive is always
  // the freshest request. Adopt it (latest wins) instead of freezing on the
  // first-load itemId; only "recommendations_updated" ticks (the 2s poll
  // loop) can still arrive from a just-cancelled stream and are filtered.
  useEffect(() => {
    const unsub1 = onBackendEvent("progress", (event: any) => {
      const data = event?.data;
      if (event?.type === "recommendations_loaded") {
        const itemId = data?.itemId;
        if (itemId == null) {
          activeItemId.current = null;
          setResult(data);
          setLoading(false);
          return;
        }
        activeItemId.current = itemId;
        setResult(data);
        setLoading(false);
      } else if (event?.type === "recommendations_updated") {
        if (data?.itemId !== activeItemId.current) return;
        setResult(data);
      } else if (event?.type === "recommendations_error") {
        setError(data?.error || "Unknown error");
        setLoading(false);
      } else if (event?.type === "recommend_added") {
        // A paper was imported via the context menu — refetch so it flips
        // to "in library" (black text + badge)
        sendToBackend("getRecommendations", {});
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

  // Follow the Zotero selection while the panel is open. The backend
  // computes recommendations for the currently selected item at request
  // time and has no push event for selection changes, so poll the
  // (cheap, local) selection and refetch when it moves.
  useEffect(() => {
    const POLL_MS = 2500;
    const timer = window.setInterval(async () => {
      try {
        const items = await bridgeRequest<
          Array<{ id: number; title: string }>
        >("zotero.getSelectedItems");
        const selected = items?.[0];
        if (selected?.title) setSourceTitle(selected.title);
        const selId = selected?.id ?? null;
        // Skip while a fetch is in flight (its loaded event will set
        // activeItemId) and when the selection hasn't moved.
        if (loading || selId === null || selId === activeItemId.current)
          return;
        activeItemId.current = selId;
        setResult(null);
        setError(null);
        setLoading(true);
        sendToBackend("getRecommendations", {});
      } catch (e) {
        safeDebug("[Leadero] PaperRecommendPanel: " + e);
        // Selection polling is best-effort; the panel keeps showing the
        // last known recommendations on failure.
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [loading]);

  const visibleCategories =
    result?.categories.filter((c) => c.error !== "no_doi") || [];

  return (
    <div className="recommend-panel">
      <div className="recommend-panel-header">
        <div className="recommend-panel-heading">
          <span className="recommend-panel-title">
            {getString("recommend-panel-title")}
          </span>
          {sourceTitle && (
            <div className="recommend-panel-source" title={sourceTitle}>
              {sourceTitle}
            </div>
          )}
        </div>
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
            <RecommendCategory
              key={cat.key}
              category={cat}
              sourceItemId={result.itemId ?? null}
            />
          ))}
      </div>
    </div>
  );
}
