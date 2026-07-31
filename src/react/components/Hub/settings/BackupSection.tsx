/**
 * BackupSection — WebDAV Cloud Backup。
 *
 * 字段/操作：
 *  - 12 个 group checkbox（backup.selectedGroups，存逗号分隔字符串）
 *  - backup.autoOnSync toggle
 *  - 3 个 action 按钮：Backup now / Restore / Delete remote backup
 *  - 进度反馈通过 bridge notify 推送 'backup.progress' 事件
 *
 * 消费时机：A 类（backup.autoOnSync / selectedGroups 每次操作时读 pref）。
 * selectedGroups 存逗号分隔字符串（与原生 prefBackup.ts:20 一致）。
 *
 * 二次确认（破坏性）：restore / delete 都用 useConfirm（替代原生 Services.prompt.confirm）。
 */
import React, { useCallback, useEffect, useState } from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "../../ui/ErrorBoundary";
import { Spinner } from "../../ui/Spinner";
import { Toggle } from "../../ui/Toggle";
import { ToggleField } from "./PrefFields";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useConfirm } from "../../ui/ConfirmDialog";
import { useToast } from "../../ui/Toast";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import { getBridge } from "../../../utils/bridge";

interface GroupItem {
  id: string;
}

const ALL_GROUP_DEFAULTS = [
  "chat",
  "memory",
  "brain",
  "agent",
  "token",
  "reading",
  "refs",
  "notes",
  "discovery",
  "cron",
  "datasource",
];

/**
 * Resolve a backup group id to a localized display name.
 * FTL defines pref-webdav-backup-group-<id> for known groups; if a group id
 * has no FTL entry, getString returns the key itself — detect that and fall
 * back to the raw id so unknown groups show a clean label instead of a bare
 * Fluent key.
 */
function groupLabel(id: string): string {
  const key = `pref-webdav-backup-group-${id}`;
  const label = getString(key);
  return label === key ? id : label;
}

export function BackupSection(): React.ReactElement {
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(
    new Set(ALL_GROUP_DEFAULTS),
  );
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<{
    stage: string;
    msg: string;
    pct?: number;
  } | null>(null);
  const [working, setWorking] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();

  // 拉组列表 + 当前 selectedGroups
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, selRaw] = await Promise.all([
          hubRequest<GroupItem[]>("backup.listGroups"),
          prefsGetDynamic("backup.selectedGroups"),
        ]);
        if (cancelled) return;
        setGroups(list ?? []);
        const sel = String(selRaw || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        setSelected(new Set(sel.length > 0 ? sel : ALL_GROUP_DEFAULTS));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 订阅进度通知
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    const unsub = bridge.on("backup.progress", (p: any) => {
      setProgress(p);
    });
    return unsub;
  }, []);

  const toggleGroup = useCallback(
    async (id: string, checked: boolean) => {
      const next = new Set(selected);
      if (checked) next.add(id);
      else next.delete(id);
      setSelected(next);
      // 走 hubRequest('settings.setGlobalParam') 触发 broadcastPrefChanged，让 Chat / Hub 跨窗口同步
      await hubRequest("settings.setGlobalParam", {
        key: "backup.selectedGroups",
        value: Array.from(next).join(","),
      });
    },
    [selected],
  );

  const handleBackup = useCallback(async () => {
    setWorking(true);
    setProgress({ stage: "start", msg: "", pct: 0 });
    try {
      const res = await hubRequest<{
        success: boolean;
        mainSize?: number;
        embSize?: number;
        tableCount?: number;
        error?: string;
      }>("backup.now", { groups: Array.from(selected) });
      if (res?.success) {
        toast.success(
          getString("hub-settings-backup-success", {
            tables: String(res.tableCount ?? "?"),
          }),
        );
      } else {
        toast.error(res?.error || "Backup failed");
      }
    } catch (e) {
      toast.error(toErrorMessage(e, "Backup failed"));
    } finally {
      setWorking(false);
      setProgress(null);
    }
  }, [selected, toast]);

  const handleRestore = useCallback(async () => {
    const ok = await confirm({
      title: getString("hub-settings-section-backup"),
      message: getString("pref-webdav-backup-restore-confirm"),
      danger: true,
      confirmLabel: getString("pref-webdav-backup-restore"),
    });
    if (!ok) return;
    setWorking(true);
    setProgress({ stage: "start", msg: "", pct: 0 });
    try {
      const res = await hubRequest<{ success: boolean; error?: string }>(
        "backup.restore",
        { groups: Array.from(selected) },
      );
      if (res?.success) {
        toast.success(getString("hub-settings-saved"));
      } else {
        toast.error(res?.error || "Restore failed");
      }
    } catch (e) {
      toast.error(toErrorMessage(e, "Restore failed"));
    } finally {
      setWorking(false);
      setProgress(null);
    }
  }, [confirm, selected, toast]);

  const handleDelete = useCallback(async () => {
    const ok = await confirm({
      title: getString("hub-settings-section-backup"),
      message: getString("pref-webdav-backup-delete-confirm"),
      danger: true,
      confirmLabel: getString("pref-webdav-backup-delete"),
    });
    if (!ok) return;
    setWorking(true);
    try {
      const res = await hubRequest<{ success: boolean; error?: string }>(
        "backup.delete",
      );
      if (res?.success) {
        toast.success(getString("hub-settings-saved"));
      } else {
        toast.error(res?.error || "Delete failed");
      }
    } catch (e) {
      toast.error(toErrorMessage(e, "Delete failed"));
    } finally {
      setWorking(false);
    }
  }, [confirm, toast]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-backup">
        <header className="hub-settings-view-header">
          <h2 className="hub-settings-view-title">
            {getString("hub-settings-section-backup")}
          </h2>
        </header>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-webdav-backup-auto")}
          </div>
          <div className="hub-settings-card-body">
            <ToggleField
              prefKey="backup.autoOnSync"
              labelKey="pref-webdav-backup-auto"
            />
          </div>
        </div>

        <div className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("pref-webdav-backup-content-label")}
          </div>
          <div className="hub-settings-card-body">
            {loading ? (
              <Spinner size={20} />
            ) : (
              <div className="hub-backup-groups">
                {groups.map((g) => (
                  <label className="hub-backup-group" key={g.id}>
                    <Toggle
                      checked={selected.has(g.id)}
                      onChange={(v) => toggleGroup(g.id, v)}
                      ariaLabel={groupLabel(g.id)}
                    />
                    <span>{groupLabel(g.id)}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {progress && (
          <div className="hub-settings-restart-hint">
            {working && <Spinner size={14} />}
            {progress.msg || progress.stage}
            {progress.pct != null ? ` (${progress.pct}%)` : ""}
          </div>
        )}

        <div className="hub-settings-actions">
          <button
            type="button"
            className="hub-settings-action-btn"
            onClick={handleBackup}
            disabled={working || selected.size === 0}
          >
            {getString("pref-webdav-backup-now")}
          </button>
          <button
            type="button"
            className="hub-settings-action-btn"
            onClick={handleRestore}
            disabled={working || selected.size === 0}
          >
            {getString("pref-webdav-backup-restore")}
          </button>
          <button
            type="button"
            className="hub-settings-action-btn is-danger"
            onClick={handleDelete}
            disabled={working}
          >
            {getString("pref-webdav-backup-delete")}
          </button>
        </div>
      </section>
    </ErrorBoundary>
  );
}
