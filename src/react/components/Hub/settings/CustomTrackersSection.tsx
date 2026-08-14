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

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import ErrorBanner from "@/components/ui/ErrorBanner";
import Button from "@/components/ui/button";
import { SettingsSectionHeader } from "./SectionHeader";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  PlusIconSvg,
  TrashIconSvg,
  RefreshIconSvg,
  GlobeIconSvg,
  PencilIconSvg,
} from "../../../utils/icons";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Toggle } from "@/components/ui/switch";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";
import { ICON } from "../../../utils/iconSizes";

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
  const { query, highlight } = useSettingsSearch();

  // Creation form state.
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [selector, setSelector] = useState("");
  const [schedule, setSchedule] = useState("daily");
  const [creating, setCreating] = useState(false);
  // 编辑 Dialog state（针对单个 tracker + entity name）
  const [editingTracker, setEditingTracker] = useState<{
    entityId: number;
    tracker: CustomTrackerRow["trackers"][number];
    entityName: string;
  } | null>(null);
  const [editName, setEditName] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editSelector, setEditSelector] = useState("");
  const [editSchedule, setEditSchedule] = useState("daily");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await hubRequest<{ items: CustomTrackerRow[] }>(
        "unifiedTracking.listCustomTrackers",
        undefined,
        8000,
      );
      setItems(res?.items ?? []);
    } catch (e: unknown) {
      setError(toErrorMessage(e, getString("tracker-load-failed")));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const visibleItems = useMemo(() => {
    if (!query) return items;
    return items.filter((item) =>
      matchesQuery(item.name, query) ||
      item.trackers.some(
        (t) =>
          matchesQuery(t.url, query) ||
          matchesQuery(t.selector || "", query),
      ),
    );
  }, [items, query]);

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
      await hubRequest(
        "unifiedTracking.createCustomTracker",
        {
          name: trimmedName,
          url: trimmedUrl,
          selector: selector.trim() || undefined,
          schedule,
        },
        10000,
      );
      setName("");
      setUrl("");
      setSelector("");
      setSchedule("daily");
      toast.success(getString("tracker-create-success"));
      await refresh();
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, getString("tracker-create-failed")));
    } finally {
      setCreating(false);
    }
  }, [name, url, selector, schedule, toast, refresh]);

  const handleDelete = useCallback(
    async (entityId: number, trackerName: string) => {
      const ok = await confirm({
        message: getString("tracker-confirm-delete", {
          args: { name: trackerName },
        }),
        danger: true,
      });
      if (!ok) return;
      try {
        await hubRequest("unifiedTracking.deleteTracker", { entityId }, 8000);
        toast.success(getString("tracker-deleted"));
        await refresh();
      } catch (e: unknown) {
        toast.error(toErrorMessage(e, getString("tracker-delete-failed")));
      }
    },
    [confirm, toast, refresh],
  );

  // 打开编辑 Dialog 时预填字段
  useEffect(() => {
    if (editingTracker) {
      setEditName(editingTracker.entityName);
      setEditUrl(editingTracker.tracker.url);
      setEditSelector(editingTracker.tracker.selector || "");
      setEditSchedule(editingTracker.tracker.schedule);
    }
  }, [editingTracker]);

  const handleEditSave = useCallback(async () => {
    if (!editingTracker) return;
    const trimmedUrl = editUrl.trim();
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      toast.error(getString("tracker-create-url-invalid"));
      return;
    }
    try {
      await hubRequest(
        "unifiedTracking.updateCustomTracker",
        {
          entityId: editingTracker.entityId,
          trackerId: editingTracker.tracker.id,
          name: editName.trim(),
          url: trimmedUrl,
          selector: editSelector.trim() || undefined,
          schedule: editSchedule,
        },
        10000,
      );
      toast.success(getString("tracker-edit-success"));
      setEditingTracker(null);
      await refresh();
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, getString("tracker-edit-failed")));
    }
  }, [editingTracker, editName, editUrl, editSelector, editSchedule, toast, refresh]);

  const handleToggleEnabled = useCallback(
    async (entityId: number, trackerId: string, enabled: boolean) => {
      // 乐观更新；失败回滚
      setItems((prev) =>
        prev.map((it) =>
          it.entityId === entityId
            ? {
                ...it,
                trackers: it.trackers.map((t) =>
                  t.id === trackerId ? { ...t, enabled } : t,
                ),
              }
            : it,
        ),
      );
      try {
        await hubRequest(
          "unifiedTracking.updateCustomTracker",
          { entityId, trackerId, enabled },
          5000,
        );
      } catch (e: unknown) {
        toast.error(toErrorMessage(e, getString("tracker-edit-failed")));
        await refresh();
      }
    },
    [toast, refresh],
  );

  return (
    <ErrorBoundary>
      <section className="hub-settings-view">
        <SettingsSectionHeader
          title={getString("hub-settings-section-custom-trackers")}
          desc={getString("custom-trackers-desc")}
        />

        {/* Creation form */}
        <div className="hub-settings-card">
          <div className="hub-settings-card-body">
            <div className="hub-settings-form-row">
              <label className="hub-settings-form-cell">
                {getString("custom-trackers-field-name")}
                <Input
                  className="hub-settings-form-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={getString("custom-trackers-field-name-ph")}
                />
              </label>
              <label className="hub-settings-form-cell hub-settings-form-cell--wide">
                {getString("custom-trackers-field-url")}
                <Input
                  className="hub-settings-form-input"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/page"
                />
              </label>
            </div>
            <div className="hub-settings-form-row">
              <label className="hub-settings-form-cell hub-settings-form-cell--wide">
                {getString("custom-trackers-field-selector")}
                <Input
                  className="hub-settings-form-input"
                  value={selector}
                  onChange={(e) => setSelector(e.target.value)}
                  placeholder=".main-content"
                />
              </label>
              <label className="hub-settings-form-cell">
                {getString("custom-trackers-field-schedule")}
                <Select
                  className="hub-settings-form-select"
                  value={schedule}
                  onChange={setSchedule}
                  options={SCHEDULE_OPTIONS.map((opt) => ({
                    value: opt.value,
                    label: getString(opt.labelKey),
                  }))}
                />
              </label>
            </div>
            <div className="hub-settings-card-actions">
              <Button
                variant="default"
                icon={<PlusIconSvg size={ICON.md} />}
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
            <Button
              variant="ghost"
              size="icon"
              onClick={() => refresh()}
              tooltip={getString("custom-trackers-refresh")}
              aria-label={getString("custom-trackers-refresh")}
            >
              <RefreshIconSvg size={ICON.md} />
            </Button>
          </div>
          <div className="hub-settings-card-body">
            {error && (
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            )}
            {loading ? (
              <div className="hub-settings-empty-line">
                {getString("custom-trackers-loading")}
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="hub-settings-empty-line">
                {getString("hub-settings-search-no-results", {
                  query,
                })}
              </div>
            ) : (
              <ul className="hub-custom-trackers-list">
                {visibleItems.map((item) => (
                  <li key={item.entityId} className="hub-custom-trackers-item">
                    <div className="hub-custom-trackers-item-main">
                      <GlobeIconSvg size={ICON.md} />
                      <div className="hub-custom-trackers-item-text">
                        <div className="hub-custom-trackers-item-title">
                          {highlight(item.name)}
                          {item.status === "active" ? (
                            <Badge size="sm">
                              {getString("tracker-state-active")}
                            </Badge>
                          ) : item.status === "error" ? (
                            <Badge size="sm">
                              {getString("tracker-state-error")}
                            </Badge>
                          ) : (
                            <Badge tone="neutral" size="sm">
                              {getString("tracker-state-idle")}
                            </Badge>
                          )}
                        </div>
                        {item.trackers.map((t) => (
                          <div
                            key={t.id}
                            className="hub-custom-trackers-item-sub"
                          >
                            <Toggle
                              checked={t.enabled}
                              onChange={() =>
                                handleToggleEnabled(item.entityId, t.id, !t.enabled)
                              }
                              ariaLabel={getString(
                                t.enabled
                                  ? "tracker-toggle-off"
                                  : "tracker-toggle-on",
                              )}
                            />
                            <span className="hub-custom-trackers-item-url">
                              {highlight(t.url)}
                            </span>
                            {t.selector && (
                              <Badge tone="info" size="sm">
                                {t.selector}
                              </Badge>
                            )}
                            <Badge tone="neutral" size="sm">
                              {getString(`tracker-schedule-${t.schedule}`)}
                            </Badge>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="hub-custom-trackers-item-edit"
                              onClick={() =>
                                setEditingTracker({
                                  entityId: item.entityId,
                                  tracker: t,
                                  entityName: item.name,
                                })
                              }
                              tooltip={getString("common-edit")}
                              aria-label={getString("common-edit")}
                            >
                              <PencilIconSvg size={ICON.base} />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(item.entityId, item.name)}
                      tooltip={getString("custom-trackers-delete")}
                      aria-label={getString("custom-trackers-delete")}
                    >
                      <TrashIconSvg size={ICON.md} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      {/* 编辑 Dialog：改 entity name + 该 tracker 的 url/selector/schedule */}
      <Dialog
        open={!!editingTracker}
        onOpenChange={(next) => {
          if (!next) setEditingTracker(null);
        }}
        modal
      >
        <DialogContent
          className="discovery-form-dialog"
          ariaLabel={getString("tracker-edit-title")}
        >
          <div className="discovery-form-header">
            <span className="discovery-form-title">
              {getString("tracker-edit-title")}
            </span>
          </div>
          <div className="discovery-form-body">
            <label className="hub-settings-form-cell">
              {getString("custom-trackers-field-name")}
              <Input
                className="hub-settings-form-input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder={getString("custom-trackers-field-name-ph")}
              />
            </label>
            <label className="hub-settings-form-cell hub-settings-form-cell--wide">
              {getString("custom-trackers-field-url")}
              <Input
                className="hub-settings-form-input"
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                placeholder="https://example.com/page"
              />
            </label>
            <label className="hub-settings-form-cell hub-settings-form-cell--wide">
              {getString("custom-trackers-field-selector")}
              <Input
                className="hub-settings-form-input"
                value={editSelector}
                onChange={(e) => setEditSelector(e.target.value)}
                placeholder=".main-content"
              />
            </label>
            <label className="hub-settings-form-cell">
              {getString("custom-trackers-field-schedule")}
              <Select
                className="hub-settings-form-select"
                value={editSchedule}
                onChange={setEditSchedule}
                options={SCHEDULE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: getString(opt.labelKey),
                }))}
              />
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingTracker(null)}
            >
              {getString("common-cancel")}
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={handleEditSave}
              disabled={!editName.trim() || !editUrl.trim()}
            >
              {getString("common-save")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      </section>
    </ErrorBoundary>
  );
};
