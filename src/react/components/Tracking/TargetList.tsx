/**
 * TargetList — Displays the list of tracked pages.
 *
 * Shows target name, URL, status badge, change count, and last-checked time.
 * Per-card actions: pause/resume, check-now, delete (two-tap confirm).
 * Empty state guides users to add their first tracked page.
 *
 * @module react/components/Tracking/TargetList
 */

import React, { useState, useEffect } from "react";
import { getString } from "../../utils/locale";
import { Icon, RssIcon } from "../../utils/icons";
import { formatTimeAgo } from "../../utils/formatTime";
import { trackRequest } from "../../utils/trackingBridge";
import { onBackendEvent } from "../../utils/bridge";
import Button from "@/components/ui/button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Badge } from "@/components/ui/Badge";
import EmptyState from "@/components/ui/EmptyState";
import { TintedIcon } from "@/components/ui/TintedIcon";
import type { EnrichedTrackedItem } from "../../../types/tracking";
import { Spinner } from "@/components/ui/Spinner";

interface Props {
  targets: EnrichedTrackedItem[];
  loading: boolean;
  onSelectTarget: (id: string) => void;
  onRefresh: () => void;
  onDeleteTarget?: (id: string) => void;
}

/** Get localized status label without module-top getString. */
function getStatusLabel(enabled: boolean): string {
  return enabled ? getString("status-active") : getString("status-paused");
}

export const TargetList: React.FC<Props> = ({
  targets,
  loading,
  onSelectTarget,
  onRefresh,
  onDeleteTarget,
}) => {
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  // Subscribe to async check completion/error so refresh fires after the
  // fire-and-forget check finishes (Bridge responds {started:true} early).
  useEffect(() => {
    const unsubComplete = onBackendEvent("tracking.checkComplete", () => {
      setCheckingId(null);
      onRefresh();
    });
    const unsubError = onBackendEvent(
      "tracking.checkError",
      (payload: { itemId?: number; error?: string }) => {
        setCheckingId(null);
        setCheckError(payload?.error || getString("tracking-check-failed"));
      },
    );
    return () => {
      unsubComplete();
      unsubError();
    };
  }, [onRefresh]);

  // Auto-clear check error banner after a few seconds
  useEffect(() => {
    if (!checkError) return;
    const t = window.setTimeout(() => setCheckError(null), 4000);
    return () => window.clearTimeout(t);
  }, [checkError]);

  const handleToggle = async (
    e: React.MouseEvent,
    target: EnrichedTrackedItem,
  ) => {
    e.stopPropagation();
    setTogglingId(String(target.itemId));
    try {
      const enabled = target.mode !== "active";
      await trackRequest("tracking.toggleTarget", {
        id: target.itemId,
        enabled,
      });
      onRefresh();
    } catch {
      /* best-effort; refresh will reset visual state */
    }
    setTogglingId(null);
  };

  const handleCheckNow = async (
    e: React.MouseEvent,
    target: EnrichedTrackedItem,
  ) => {
    e.stopPropagation();
    setCheckError(null);
    setCheckingId(String(target.itemId));
    try {
      // Bridge responds immediately with {started:true}; refresh happens on
      // tracking.checkComplete event (see useEffect above).
      await trackRequest("tracking.checkNow", { targetId: target.itemId });
    } catch (e: any) {
      setCheckingId(null);
      setCheckError(
        typeof e?.message === "string" ? e.message : String(e?.message || e),
      );
    }
  };

  return (
    <div className="tracking-dashboard">
      <div className="tracking-header">
        <div className="tracking-header-title">
          {getString("tracking-title")}
        </div>
        <div className="tracking-header-actions">
          <Button
            variant="outline"
            size="default"
            onClick={onRefresh}
            tooltip={getString("btn-refresh")}
            ariaLabel={getString("btn-refresh")}
          >
            <Icon name="refresh" />
          </Button>
        </div>
      </div>

      {checkError && (
        <ErrorBanner
          message={checkError}
          onDismiss={() => setCheckError(null)}
        />
      )}

      <div className="tracking-content-area">
        {loading ? (
          <EmptyState
            icon={<Spinner size={16} />}
            busy
            title={getString("common-loading")}
          />
        ) : targets.length === 0 ? (
          <EmptyState
            icon={<RssIcon size={24} />}
            title={getString("tracking-empty-title")}
            desc={getString("tracking-empty-desc")}
          />
        ) : (
          <div className="tracking-target-list">
            {targets.map((t) => {
              const isActive = t.mode === "active";
              const changeCount = t.changeCount ?? 0;
              return (
                <div
                  key={t.itemId}
                  className="tracking-target-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectTarget(String(t.itemId))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectTarget(String(t.itemId));
                    }
                  }}
                >
                  <div className="tracking-target-card-header">
                    <TintedIcon variant="item" size={36} title={t.itemType}>
                      <Icon name="fileText" size={20} />
                    </TintedIcon>
                    <span className="tracking-target-name">
                      {t.title || t.url}
                    </span>
                    <div className="tracking-target-stats">
                      {changeCount > 0 && (
                        <span
                          className="tracking-target-change"
                          title={getString("tracking-changes-count")}
                        >
                          {changeCount}
                        </span>
                      )}
                      {(t.weeklyChange ?? 0) > 0 && (
                        <span className="tracking-target-weekly">
                          +{t.weeklyChange}
                        </span>
                      )}
                      {(t.unreadCount ?? 0) > 0 && (
                        <span className="tracking-target-unread">
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="tracking-target-card-actions">
                      <Badge tone={isActive ? "success" : "neutral"}>
                        {getStatusLabel(isActive)}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        tooltip={
                          !isActive
                            ? getString("tracking-resume")
                            : getString("action-pause")
                        }
                        aria-label={
                          !isActive
                            ? getString("tracking-resume")
                            : getString("action-pause")
                        }
                        onClick={(e) => handleToggle(e, t)}
                        disabled={togglingId === String(t.itemId)}
                      >
                        {!isActive ? (
                          <Icon name="play" />
                        ) : (
                          <Icon name="pause" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        tooltip={getString("tracking-check-now")}
                        aria-label={getString("tracking-check-now")}
                        onClick={(e) => handleCheckNow(e, t)}
                        disabled={checkingId === String(t.itemId)}
                      >
                        <Icon name="refresh" />
                      </Button>
                      {onDeleteTarget && (
                        <ConfirmButton
                          variant="ghost"
                          size="compact"
                          className="tracking-card-delete-btn"
                          title={getString("tracking-delete-target")}
                          confirmMessage={getString(
                            "tracking-delete-target-confirm",
                          )}
                          confirmLabel={getString(
                            "tracking-delete-target-confirm",
                          )}
                          cancelLabel={getString("btn-cancel")}
                          onConfirm={() => onDeleteTarget(String(t.itemId))}
                        >
                          {"×"}
                        </ConfirmButton>
                      )}
                    </div>
                  </div>
                  {t.url && (
                    <div className="tracking-target-url" title={t.url}>
                      {t.url}
                    </div>
                  )}
                  <div className="tracking-target-meta">
                    <span>
                      {getString("tracking-frequency-label")}:{" "}
                      {getString(
                        `tracking-frequency-${t.frequency ?? "daily"}`,
                      ) || t.frequency}
                    </span>
                    <span>
                      {getString("tracking-last-checked")}:{" "}
                      {t.lastChecked
                        ? formatTimeAgo(t.lastChecked)
                        : getString("tracking-never-checked")}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default TargetList;
