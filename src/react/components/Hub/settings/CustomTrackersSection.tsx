/**
 * CustomTrackersSection — create/list/delete user-defined tracking targets.
 *
 * Lets the user add a parameterized custom tracker (url + optional CSS selector +
 * schedule) without writing code. The fetch + hash-diff logic lives entirely in
 * the audited CustomBackend; the user only supplies data.
 *
 * Mirrors the ToolsSection pattern: a bridge-driven list with refresh, plus a
 * creation form. No prefs — data lives in leadero_entities.
 *
 * @module react/components/Hub/settings/CustomTrackersSection
 */

import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import ErrorBoundary from "../../ui/ErrorBoundary";
import ErrorBanner from "../../ui/ErrorBanner";
import Button from "../../ui/Button";
import { Badge } from "../../ui/Badge";
import { useToast } from "../../ui/Toast";
import { useConfirm } from "../../ui/ConfirmDialog";
import { PlusIconSvg, TrashIconSvg, RefreshIconSvg, GlobeIconSvg } from "../../../utils/icons";

interface CustomTrackerRow {
  entityId: number;
  name: string;
  status: string;
  trackers: Array<{
    id: string;
    url: string;
    selector?: string;
    schedule: string;
    enabled: boolean;
  }>;
}

const SCHEDULE_OPTIONS: Array<{ value: string; labelKey: string }> = [
  { value: "hourly", labelKey: "tracker-schedule-hourly" },
  { value: "daily", labelKey: "tracker-schedule-daily" },
  { value: "weekly", labelKey: "tracker-schedule-weekly" },
  { value: "monthly", labelKey: "tracker-schedule-monthly" },
];

export const CustomTrackersSection: React.FC<{ isActive?: boolean }> = () => {
  const [items, setItems] = useState<CustomTrackerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  // Creation form state.
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [selector, setSelector] = useState("");
  const [schedule, setSchedule] = useState("daily");
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await hubRequest<{ items: CustomTrackerRow[] }>("unifiedTracking.listCustomTrackers", undefined, 8000);
      setItems(res?.items ?? []);
    } catch (e: any) {
      setError(toErrorMessage(e, getString("tracker-load-failed")));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleCreate = useCallback(async () => {
    const trimmedName = name.trim();
    const trimmedUrl = url.trim();
    if (!trimmedName || !trimmedUrl) {
      toast.error(getString("tracker-create-validation"));
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      toast.error(getString("tracker-create-url-invalid"));
      return;
    }
    setCreating(true);
    try {
      await hubRequest("unifiedTracking.createCustomTracker", {
        name: trimmedName,
        url: trimmedUrl,
        selector: selector.trim() || undefined,
        schedule,
      }, 10000);
      setName("");
      setUrl("");
      setSelector("");
      setSchedule("daily");
      toast.success(getString("tracker-create-success"));
      await refresh();
    } catch (e: any) {
      toast.error(toErrorMessage(e, getString("tracker-create-failed")));
    } finally {
      setCreating(false);
    }
  }, [name, url, selector, schedule, toast, refresh]);

  const handleDelete = useCallback(async (entityId: number, trackerName: string) => {
    const ok = await confirm({
      message: getString("tracker-confirm-delete", { args: { name: trackerName } }),
      danger: true,
    });
    if (!ok) return;
    try {
      await hubRequest("unifiedTracking.deleteTracker", { entityId }, 8000);
      toast.success(getString("tracker-deleted"));
      await refresh();
    } catch (e: any) {
      toast.error(toErrorMessage(e, getString("tracker-delete-failed")));
    }
  }, [confirm, toast, refresh]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">{getString("hub-settings-section-custom-trackers")}</h2>
          <p className="hub-settings-view-desc">{getString("custom-trackers-desc")}</p>
        </header>

        {/* Creation form */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <div className="hub-settings-form-row">
              <label className="hub-settings-form-label">
                {getString("custom-trackers-field-name")}
                <input
                  className="hub-settings-form-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={getString("custom-trackers-field-name-ph")}
                />
              </label>
              <label className="hub-settings-form-label" style={{ flex: 2 }}>
                {getString("custom-trackers-field-url")}
                <input
                  className="hub-settings-form-input"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/page"
                />
              </label>
            </div>
            <div className="hub-settings-form-row">
              <label className="hub-settings-form-label" style={{ flex: 2 }}>
                {getString("custom-trackers-field-selector")}
                <input
                  className="hub-settings-form-input"
                  value={selector}
                  onChange={(e) => setSelector(e.target.value)}
                  placeholder=".main-content"
                />
              </label>
              <label className="hub-settings-form-label">
                {getString("custom-trackers-field-schedule")}
                <select
                  className="hub-settings-form-select"
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                >
                  {SCHEDULE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {getString(opt.labelKey)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="hub-settings-card-actions">
              <Button
                variant="solid"
                tone="success"
                icon={<PlusIconSvg size={16} />}
                loading={creating}
                onClick={handleCreate}
              >
                {getString("custom-trackers-add")}
              </Button>
            </div>
          </div>
        </div>

        {/* Tracker list */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            <span>{getString("custom-trackers-list-title")}</span>
            <button
              className="hub-settings-icon-btn"
              onClick={() => refresh()}
              title={getString("custom-trackers-refresh")}
            >
              <RefreshIconSvg size={16} />
            </button>
          </div>
          <div className="hub-settings-card-body">
            {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}
            {loading ? (
              <div className="hub-settings-empty-line">{getString("custom-trackers-loading")}</div>
            ) : items.length === 0 ? (
              <div className="hub-settings-empty-line">{getString("custom-trackers-empty")}</div>
            ) : (
              <ul className="hub-custom-trackers-list">
                {items.map((item) => (
                  <li key={item.entityId} className="hub-custom-trackers-item">
                    <div className="hub-custom-trackers-item-main">
                      <GlobeIconSvg size={16} />
                      <div className="hub-custom-trackers-item-text">
                        <div className="hub-custom-trackers-item-title">
                          {item.name}
                          {item.status === "active" ? (
                            <Badge tone="success" size="sm">{getString("tracker-state-active")}</Badge>
                          ) : item.status === "error" ? (
                            <Badge tone="danger" size="sm">{getString("tracker-state-error")}</Badge>
                          ) : (
                            <Badge tone="neutral" size="sm">{getString("tracker-state-idle")}</Badge>
                          )}
                        </div>
                        {item.trackers.map((t) => (
                          <div key={t.id} className="hub-custom-trackers-item-sub">
                            <span className="hub-custom-trackers-item-url">{t.url}</span>
                            {t.selector && (
                              <Badge tone="info" size="sm">{t.selector}</Badge>
                            )}
                            <Badge tone="neutral" size="sm">{getString(`tracker-schedule-${t.schedule}`)}</Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                    <button
                      className="hub-settings-action-btn is-danger"
                      onClick={() => handleDelete(item.entityId, item.name)}
                      title={getString("custom-trackers-delete")}
                    >
                      <TrashIconSvg size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </ErrorBoundary>
  );
};
