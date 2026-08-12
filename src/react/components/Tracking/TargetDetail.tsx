/**
 * TargetDetail — Detail view for a single tracked page.
 *
 * Overview section shows URL (openable), frequency, last-checked time, status.
 * Below the overview, a ChangeTimeline renders change events with diff summaries.
 *
 * @module react/components/Tracking/TargetDetail
 */

import React, { useState, useEffect, useCallback, useRef } from "react";
import { getString } from "../../utils/locale";
import { Icon, AlertCircleIcon } from "../../utils/icons";
import { formatTimeAgo } from "../../utils/formatTime";
import { trackRequest } from "../../utils/trackingBridge";
import { onBackendEvent } from "../../utils/bridge";
import { ChangeTimeline } from "./ChangeTimeline";
import Button from "@/components/ui/button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import { Badge } from "@/components/ui/Badge";
import type { TrackedItem } from "../../../types/tracking";
import { Spinner } from "@/components/ui/Spinner";

interface Props {
  targetId: string;
  onBack: () => void;
  onDeleteTarget?: (targetId: string) => void;
}

/** Get localized status label without module-top getString. */
function getStatusLabel(enabled: boolean): string {
  return enabled ? getString("status-active") : getString("status-paused");
}

export const TargetDetail: React.FC<Props> = ({
  targetId,
  onBack,
  onDeleteTarget,
}) => {
  const [target, setTarget] = useState<TrackedItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [checking, setChecking] = useState(false);

  // T-I1: mounted guard — prevent setState after unmount
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchTarget = useCallback(async () => {
    setError(null);
    try {
      const list = await trackRequest<TrackedItem[]>(
        "tracking.getTargets",
        undefined,
        8000,
      );
      if (!mountedRef.current) return;
      if (list && Array.isArray(list)) {
        const found = list.find((t) => String(t.itemId) === targetId) ?? null;
        setTarget(found);
        if (!found) {
          setError(getString("tracking-target-error"));
        }
      } else {
        setError(getString("tracking-target-error"));
      }
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(
        typeof e?.message === "string" ? e.message : String(e?.message || e),
      );
    }
    if (mountedRef.current) setLoading(false);
  }, [targetId]);

  useEffect(() => {
    fetchTarget();
  }, [fetchTarget]);

  // T-C2: subscribe to async check completion — Bridge responds {started:true}
  // immediately, real completion arrives via tracking.checkComplete / checkError.
  useEffect(() => {
    const expectedId = target?.itemId;
    const unsubComplete = onBackendEvent(
      "tracking.checkComplete",
      (payload: { itemId?: number }) => {
        // Only refresh when the event concerns this target (or no id provided).
        if (
          expectedId == null ||
          payload?.itemId == null ||
          payload.itemId === expectedId
        ) {
          setChecking(false);
          fetchTarget();
        }
      },
    );
    const unsubError = onBackendEvent(
      "tracking.checkError",
      (payload: { itemId?: number; error?: string }) => {
        if (
          expectedId == null ||
          payload?.itemId == null ||
          payload.itemId === expectedId
        ) {
          setChecking(false);
          setError(payload?.error || getString("tracking-check-failed"));
        }
      },
    );
    return () => {
      unsubComplete();
      unsubError();
    };
  }, [target, fetchTarget]);

  const handleToggle = useCallback(async () => {
    if (!target) return;
    setToggling(true);
    try {
      const enabled = target.monitoringMode === "active";
      await trackRequest("tracking.toggleTarget", {
        id: target.itemId,
        enabled,
      });
      if (!mountedRef.current) return;
      await fetchTarget();
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(
        typeof e?.message === "string" ? e.message : String(e?.message || e),
      );
    }
    if (mountedRef.current) setToggling(false);
  }, [target, fetchTarget]);

  const handleCheckNow = useCallback(async () => {
    if (!target) return;
    setChecking(true);
    setError(null);
    try {
      // Bridge responds immediately; refresh happens on tracking.checkComplete.
      await trackRequest("tracking.checkNow", { targetId: target.itemId });
    } catch (e: any) {
      if (!mountedRef.current) return;
      setChecking(false);
      setError(typeof e?.message === "string" ? e.message : String(e));
    }
  }, [target]);

  const handleOpenUrl = useCallback(() => {
    if (!target?.lastSeenUrl) return;
    try {
      const url = target.lastSeenUrl;
      // Open external via Zotero (same pattern as discovery.openItem in bridge)
      const zp = (Zotero as any).getActiveZoteroPane?.();
      if (zp && zp.launchURL) {
        zp.launchURL(url);
      } else if ((Zotero as any).launchURL) {
        (Zotero as any).launchURL(url);
      }
    } catch {
      /* best-effort */
    }
  }, [target]);

  if (loading) {
    return (
      <div className="tracking-dashboard">
        <div className="tracking-header">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <Icon name="arrowLeft" /> {getString("btn-back")}
          </Button>
        </div>
        <EmptyState
          icon={<Spinner size={16} />}
          busy
          title={getString("common-loading")}
        />
      </div>
    );
  }

  if (error && !target) {
    return (
      <div className="tracking-dashboard">
        <div className="tracking-header">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <Icon name="arrowLeft" /> {getString("btn-back")}
          </Button>
        </div>
        <EmptyState icon={<AlertCircleIcon size={24} />}>
          <ErrorBanner message={error} />
          <Button variant="outline" size="default" onClick={fetchTarget}>
            {getString("btn-refresh")}
          </Button>
        </EmptyState>
      </div>
    );
  }

  if (!target) return null;

  const isActive = target.monitoringMode === "active";
  const isPaused = !isActive;
  const changeCount = target.changeCount ?? 0;

  return (
    <div className="tracking-dashboard tracking-detail">
      <div className="tracking-header">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <Icon name="arrowLeft" /> {getString("btn-back")}
        </Button>
        <div className="tracking-header-title">
          {getString("tracking-title")}
        </div>
        <div className="tracking-header-actions">
          <Button
            variant="outline"
            size="sm"
            onClick={handleCheckNow}
            disabled={checking}
            tooltip={getString("tracking-check-now")}
          >
            ⟳
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleToggle}
            disabled={toggling}
          >
            {isPaused
              ? getString("tracking-resume-target")
              : getString("tracking-pause-target")}
          </Button>
          {onDeleteTarget && (
            <ConfirmButton
              variant="ghost"
              size="compact"
              className="tracking-card-delete-btn"
              title={getString("tracking-delete-target")}
              confirmMessage={getString("tracking-delete-target-confirm")}
              confirmLabel={getString("tracking-delete-target-confirm")}
              cancelLabel={getString("btn-cancel")}
              onConfirm={() => onDeleteTarget(String(target.itemId))}
            >
              {getString("tracking-delete-target")}
            </ConfirmButton>
          )}
        </div>
      </div>

      <div className="tracking-content-area">
        {error && (
          <ErrorBanner message={error} className="tracking-detail-error" />
        )}

        {/* ── Overview section ── */}
        <section className="common-overview">
          <h3 className="tracking-section-title">
            {getString("common-overview")}
          </h3>
          <dl className="tracking-overview-grid">
            <dt>{getString("common-url")}</dt>
            <dd>
              {target.lastSeenUrl ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="tracking-url-link"
                  onClick={handleOpenUrl}
                  tooltip={target.lastSeenUrl}
                >
                  {target.lastSeenUrl}
                </Button>
              ) : (
                <span className="tracking-url-link tracking-url-link-empty">
                  —
                </span>
              )}
            </dd>

            <dt>{getString(isPaused ? "status-paused" : "status-active")}</dt>
            <dd>
              <Badge tone={isActive ? "success" : "neutral"}>
                {getStatusLabel(isActive)}
              </Badge>
            </dd>

            <dt>{getString("tracking-frequency-label")}</dt>
            <dd>
              {getString(`tracking-frequency-${target.frequency ?? "daily"}`) ||
                target.frequency}
            </dd>

            <dt>{getString("tracking-changes-count")}</dt>
            <dd>{changeCount}</dd>

            <dt>{getString("tracking-last-checked")}</dt>
            <dd>
              {target.lastChecked
                ? formatTimeAgo(target.lastChecked)
                : getString("tracking-never-checked")}
            </dd>
          </dl>
        </section>

        {/* ── Change timeline ── */}
        <section className="tracking-changes-section">
          <h3 className="tracking-section-title">
            {getString("tracking-recent-changes")}
          </h3>
          <ChangeTimeline targetId={String(target.itemId)} />
        </section>
      </div>
    </div>
  );
};

export default TargetDetail;
