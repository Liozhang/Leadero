/**
 * TrackingDashboard — Main entry component for Item Tracker.
 *
 * Manages view state: 'list' | 'detail'.
 * Communicates with TrackingWindowBridge via PostMessageBridge.
 * Shows a top notification banner when there are unread change events.
 *
 * @module react/components/Tracking/TrackingDashboard
 */

import React, { useState, useCallback, useEffect, useRef } from "react";
import { TargetList } from "./TargetList";
import { TargetDetail } from "./TargetDetail";
import { ChangeLogView } from "./ChangeLogView";
import { getString } from "../../utils/locale";
import { trackRequest } from "../../utils/trackingBridge";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { RssIconSvg, ClockIconSvg, AlertCircleIcon } from "../../utils/icons";
import type { EnrichedTrackedItem } from "../../../types/tracking";
import "../../content/chat/react/leadero-tracking.css";

export const TrackingDashboard: React.FC<{
  isActive?: boolean;
  embeddedView?: "list" | "changelog";
}> = ({ isActive = true, embeddedView }) => {
  const [view, setView] = useState<"list" | "changelog" | "detail">("list");
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [items, setItems] = useState<EnrichedTrackedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await trackRequest<EnrichedTrackedItem[]>(
        "tracking.getTargets",
        undefined,
        8000,
      );
      if (Array.isArray(list)) {
        setItems(list);
        // Derive unread count from enriched items
        setUnreadCount(
          list.reduce((sum, it) => sum + (it.unreadCount ?? 0), 0),
        );
      } else {
        setItems([]);
        setUnreadCount(0);
      }
    } catch (e: any) {
      setError(
        typeof e?.message === "string"
          ? e.message
          : String(e?.message || e || "Failed to load tracked items"),
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Hub keep-alive：切回追踪功能区时刷新（独立窗口挂载时 isActive 缺省 true）。
  // mountedRef 跳过首次 effect（mount 时上面的 effect 已 fetch），避免双重请求。
  // 范式同 UsageDashboard.tsx:142。
  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isActive) fetchItems();
  }, [isActive, fetchItems]);

  const handleSelectItem = useCallback((itemId: number) => {
    setError(null);
    setSelectedItemId(itemId);
    setView("detail");
  }, []);

  const handleBackToList = useCallback(() => {
    setError(null);
    setView("list");
    setSelectedItemId(null);
    fetchItems();
  }, [fetchItems]);

  const handleDeleteItem = useCallback(
    async (itemId: number) => {
      if (!itemId) return;
      setError(null);
      setSuccessMessage(null);
      try {
        await trackRequest("tracking.removeTarget", { id: itemId });
        // Visible success feedback — user clicked twice (ConfirmButton) and the
        // delete succeeded; without this, the row simply disappears silently.
        setSuccessMessage(getString("tracking-delete-target-success"));
        if (view === "detail") {
          setView("list");
          setSelectedItemId(null);
        }
        fetchItems();
      } catch (e: any) {
        setError(
          typeof e?.message === "string"
            ? e.message
            : getString("tracking-delete-target-error"),
        );
      }
    },
    [view, fetchItems],
  );

  // Auto-dismiss success banner after a few seconds
  useEffect(() => {
    if (!successMessage) return;
    const t = window.setTimeout(() => setSuccessMessage(null), 3500);
    return () => window.clearTimeout(t);
  }, [successMessage]);

  // ── Error state ──
  if (error && view === "list") {
    return (
      <ErrorBoundary>
        <div className="tracking-dashboard">
          <div className="tracking-header">
            <div className="tracking-header-title">
              {getString("tracking-title")}
            </div>
          </div>
          <EmptyState icon={<AlertCircleIcon size={24} />}>
            <ErrorBanner message={error} />
            <Button variant="outline" size="default" onClick={fetchItems}>
              {getString("btn-refresh")}
            </Button>
          </EmptyState>
        </div>
      </ErrorBoundary>
    );
  }

  // ── View routing ──

  if (view === "detail" && selectedItemId != null) {
    return (
      <ErrorBoundary>
        <TargetDetail
          targetId={String(selectedItemId)}
          onBack={handleBackToList}
          onDeleteTarget={(id) => handleDeleteItem(Number(id))}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="tracking-dashboard">
        {successMessage && (
          <div className="tracking-success-banner" role="status">
            {successMessage}
          </div>
        )}
        {unreadCount > 0 && (
          <div className="tracking-unread-banner" role="status">
            <span className="tracking-unread-text">
              {getString("tracking-unread-changes")}: {unreadCount}
            </span>
            <Button variant="ghost" size="sm" onClick={fetchItems}>
              {getString("tracking-view-all")}
            </Button>
          </div>
        )}
        {!embeddedView && (
          <TabBar
            variant="underline"
            activeId={view}
            onChange={(id) => setView(id as "list" | "changelog")}
            tabs={[
              {
                id: "list",
                label: getString("tracking-tab-targets"),
                icon: RssIconSvg,
              },
              {
                id: "changelog",
                label: getString("tracking-tab-changelog"),
                icon: ClockIconSvg,
              },
            ]}
            className="tracking-view-tabs"
          />
        )}
        {(embeddedView ?? view) === "changelog" ? (
          <ChangeLogView onOpenTarget={(id) => handleSelectItem(Number(id))} />
        ) : (
          <TargetList
            targets={items}
            loading={loading}
            onSelectTarget={(id) => handleSelectItem(Number(id))}
            onRefresh={fetchItems}
            onDeleteTarget={(id) => handleDeleteItem(Number(id))}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};

export default TrackingDashboard;
