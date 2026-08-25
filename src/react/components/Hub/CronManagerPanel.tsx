/**
 * CronManagerPanel — Hub Settings 内的定时任务管理面板。
 *
 * 替代原独立 cron 窗口（cronDialog.xhtml）。通过 Hub bridge RPC
 * （cron.list/create/update/delete/run）调 CronScheduler。
 *
 * 功能：列表/创建/启用禁用/删除/立即运行。
 */
import React, { useEffect, useState } from "react";
import ConfirmButton from "@/components/ui/ConfirmButton";
import { bridgeRequest } from "../../utils/bridge";
import { getString, formatRelativeTime } from "../../utils/locale";
import {
  PlusIconSvg,
  PlayIconSvg,
  TrashIconSvg,
  PencilIconSvg,
} from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { Toggle } from "@/components/ui/switch";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import EmptyState from "@/components/ui/EmptyState";
import ErrorBanner from "@/components/ui/ErrorBanner";
import SectionHeader from "@/components/ui/SectionHeader";
import { Spinner } from "@/components/ui/Spinner";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { ToggleField, NumberField } from "./settings/shared/PrefFields";
import { zoteroNotify } from "@/utils/zoteroNotification";
import { toErrorMessage } from "../../utils/error";
import { useHubResource } from "../../hooks/useHubResource";

interface CronJob {
  id: string;
  name: string;
  enabled: boolean;
  description?: string;
  schedule: { kind: string; expr?: string; delayMinutes?: number };
  payload: { message?: string; soulId?: string };
  createdAt: number;
  updatedAt: number;
  nextRunAt?: number;
  lastRunAt?: number;
}

export function CronManagerPanel(): React.ReactElement {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSchedule, setNewSchedule] = useState("0 * * * *");
  const [newMessage, setNewMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [scheduleKind, setScheduleKind] = useState<"cron" | "delay">("cron");
  const [delayMinutes, setDelayMinutes] = useState(30);
  // 编辑 Dialog state
  const [editingJob, setEditingJob] = useState<CronJob | null>(null);
  const [editName, setEditName] = useState("");
  const [editSchedule, setEditSchedule] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [saving, setSaving] = useState(false);

  // useHubResource 统一 fetch/loading/error（补上此前缺失的 stale-request 防抖）
  const {
    data: jobList,
    loading,
    error,
    refresh: load,
  } = useHubResource<CronJob[]>("cron.list", { transport: "bridge" });
  const jobs = jobList ?? [];

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    if (scheduleKind === "cron" && !newSchedule.trim()) return;
    if (scheduleKind === "delay" && (!delayMinutes || delayMinutes <= 0))
      return;
    setCreating(true);
    try {
      const schedule =
        scheduleKind === "delay"
          ? { kind: "delay" as const, delayMinutes, anchorMs: Date.now() }
          : { kind: "cron" as const, expr: newSchedule.trim() };
      await bridgeRequest("cron.create", {
        name,
        enabled: true,
        schedule,
        deleteAfterRun: scheduleKind === "delay",
        payload: {
          kind: "agentTurn",
          message: newMessage.trim() || `Run ${name}`,
        },
      });
      setNewName("");
      setNewSchedule("0 * * * *");
      setDelayMinutes(30);
      setScheduleKind("cron");
      setNewMessage("");
      setShowCreate(false);
      await load();
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e, getString("hub-settings-operation-failed")));
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (job: CronJob) => {
    try {
      await bridgeRequest("cron.update", {
        id: job.id,
        patch: { enabled: !job.enabled },
      });
      await load();
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e, getString("hub-settings-operation-failed")));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await bridgeRequest("cron.delete", { id });
      await load();
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e, getString("hub-settings-operation-failed")));
    }
  };

  const handleRun = async (id: string) => {
    try {
      await bridgeRequest("cron.run", { id });
      zoteroNotify(getString("cron-run-now-done"));
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e, getString("hub-settings-operation-failed")));
    }
  };

  // 打开编辑 Dialog 时预填字段
  useEffect(() => {
    if (editingJob) {
      setEditName(editingJob.name);
      setEditSchedule(editingJob.schedule?.expr || "0 * * * *");
      setEditMessage(editingJob.payload?.message || "");
    }
  }, [editingJob]);

  const handleEditSave = async () => {
    if (!editingJob) return;
    const name = editName.trim();
    if (!name || !editSchedule.trim()) return;
    setSaving(true);
    try {
      await bridgeRequest("cron.update", {
        id: editingJob.id,
        patch: {
          name,
          schedule: { kind: "cron", expr: editSchedule.trim() },
          payload: {
            kind: "agentTurn",
            message: editMessage.trim() || `Run ${name}`,
          },
        },
      });
      setEditingJob(null);
      await load();
    } catch (e: unknown) {
      zoteroNotify(toErrorMessage(e, getString("hub-settings-operation-failed")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="hub-cron-manager">
      <SectionHeader
        level="overline"
        className="items-center gap-[var(--space-2)]"
        title={getString("cron-panel-title")}
        action={
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setShowCreate(!showCreate)}
            aria-label={getString("cron-btn-add")}
            tooltip={getString("cron-btn-add")}
          >
            <PlusIconSvg size={ICON.sm} />
          </Button>
        }
      />

      {/* 调度器全局设置（v1.63 从 FollowingPane 独立节并入）：节头 → 设置行 → 任务列表，
          单节承载"调度"功能面。pref 行复用 hub-settings-form-row，页面级 CSS 覆写
          为"标签左 / 控件右"网格（见 .hub-following-cron-prefs）。 */}
      <div className="hub-following-cron-prefs">
        <ToggleField prefKey="cron.enabled" labelKey="pref-cron-enabled" />
        <NumberField
          prefKey="cron.pollInterval"
          labelKey="pref-cron-poll-interval"
          defaultValue={60000}
          min={1000}
          max={3600000}
          step={1000}
        />
      </div>

      {showCreate && (
        <div className="hub-cron-create">
          <Input
            type="text"
           
            placeholder={getString("cron-name-placeholder")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Select
           
            value={scheduleKind}
            onChange={(v) => setScheduleKind(v as "cron" | "delay")}
            options={[
              { value: "cron", label: getString("cron-schedule-cron") },
              { value: "delay", label: getString("cron-schedule-delay") },
            ]}
          />
          {scheduleKind === "cron" ? (
            <Input
              type="text"
              className="hub-cron-input hub-cron-schedule-input"
              placeholder="0 * * * *"
              value={newSchedule}
              onChange={(e) => setNewSchedule(e.target.value)}
              title={getString("cron-schedule-hint")}
            />
          ) : (
            <Input
              type="number"
             
              placeholder="30"
              value={delayMinutes}
              onChange={(e) => setDelayMinutes(Number(e.target.value) || 0)}
              min={1}
            />
          )}
          <Input
            type="text"
           
            placeholder={getString("cron-message-placeholder")}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
          />
          <Button
            variant="outline"
            size="sm"
           
            onClick={handleCreate}
            disabled={
              !newName.trim() ||
              creating ||
              (scheduleKind === "cron" && !newSchedule.trim()) ||
              (scheduleKind === "delay" && (!delayMinutes || delayMinutes <= 0))
            }
          >
            {getString("cron-btn-add")}
          </Button>
        </div>
      )}

      {loading ? (
        <EmptyState busy icon={<Spinner size={16} />} />
      ) : error ? (
        <ErrorBanner message={error} onRetry={load} />
      ) : jobs.length === 0 ? (
        <EmptyState title={getString("cron-empty")} />
      ) : (
        <ul className="hub-cron-list">
          {jobs.map((job) => (
            <li
              key={job.id}
              className={`hub-cron-item${job.enabled ? "" : " is-disabled"}`}
            >
              <label className="hub-cron-toggle">
                <Toggle
                  checked={job.enabled}
                  onChange={() => void handleToggle(job)}
                  ariaLabel={job.name}
                />
                <span className="hub-cron-item-name">{job.name}</span>
              </label>
              <span className="hub-cron-item-schedule">
                {job.schedule?.expr || job.schedule?.kind || "—"}
              </span>
              {job.payload?.message && (
                <span
                  className="hub-cron-item-message"
                  title={job.payload.message}
                >
                  {job.payload.message}
                </span>
              )}
              {job.nextRunAt && job.nextRunAt > 0 && (
                <span className="hub-cron-item-next">
                  {getString("cron-next-run")}:{" "}
                  {formatRelativeTime(job.nextRunAt)}
                </span>
              )}
              <div className="hub-cron-item-actions">
                <Button
                  variant="ghost"
                  size="icon"
                 
                  onClick={() => void handleRun(job.id)}
                  tooltip={getString("cron-run-now")}
                  aria-label={getString("cron-run-now")}
                >
                  <PlayIconSvg size={ICON.xs} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                 
                  onClick={() => setEditingJob(job)}
                  tooltip={getString("cron-edit-title")}
                  aria-label={getString("cron-edit-title")}
                >
                  <PencilIconSvg size={ICON.xs} />
                </Button>
                <ConfirmButton
                  variant="ghost"
                  size="icon"
                 
                  confirmMessage={getString("cron-delete-confirm", { args: { name: job.name } })}
                  confirmLabel={getString("cron-btn-delete")}
                  cancelLabel={getString("btn-cancel")}
                  onConfirm={() => void handleDelete(job.id)}
                  aria-label={getString("cron-btn-delete")}
                >
                  <TrashIconSvg size={ICON.xs} />
                </ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* 编辑 Dialog：改 name/schedule/message（cron.update 支持全字段 patch） */}
      <Dialog
        open={!!editingJob}
        onOpenChange={(next) => {
          if (!next) setEditingJob(null);
        }}
        modal
      >
        <DialogContent
          className="w-[var(--form-dialog-width)] max-w-[90vw] max-h-[var(--dialog-max-h)] flex flex-col p-0 gap-0"
          ariaLabel={getString("cron-edit-title")}
        >
          <div className="py-[var(--space-3-5)] px-[var(--space-4-5)] flex justify-between items-center">
            <span className="[font:var(--ui-font-heading)] text-[color:var(--fill-primary)] m-0">
              {getString("cron-edit-title")}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-[var(--space-4-5)] flex flex-col gap-[var(--space-3-5)]">
            <Input
              type="text"
             
              placeholder={getString("cron-name-placeholder")}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
            <Input
              type="text"
              className="hub-cron-input hub-cron-schedule-input"
              placeholder="0 * * * *"
              value={editSchedule}
              onChange={(e) => setEditSchedule(e.target.value)}
              title={getString("cron-schedule-hint")}
            />
            <Input
              type="text"
             
              placeholder={getString("cron-message-placeholder")}
              value={editMessage}
              onChange={(e) => setEditMessage(e.target.value)}
            />
          </div>
          <DialogFooter className="border-t border-border px-[var(--space-4)] py-[var(--space-3)]">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingJob(null)}
            >
              {getString("common-cancel")}
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={handleEditSave}
              disabled={!editName.trim() || !editSchedule.trim() || saving}
            >
              {getString("common-save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
