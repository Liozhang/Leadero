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
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getString } from "../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "./SectionHeader";
import { Spinner } from "@/components/ui/Spinner";
import { Toggle } from "@/components/ui/switch";
import { ToggleField } from "./PrefFields";
import { SectionLoading } from "./SectionLoading";
import EmptyState from "@/components/ui/EmptyState";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { prefsGetDynamic } from "../../../utils/prefsHelpers";
import { getBridge } from "../../../utils/bridge";
import Button from "@/components/ui/button";
import { useSettingsSearch, matchesQuery } from "./SettingsSearch";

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    stage: string;
    msg: string;
    pct?: number;
  } | null>(null);
  const [working, setWorking] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const { query, highlight } = useSettingsSearch();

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
        setLoadError(null);
      } catch (e) {
        if (!cancelled) setLoadError(toErrorMessage(e, getString("hub-settings-load-failed")));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleGroups = useMemo(() => {
    if (!query) return groups;
    return groups.filter((g) => matchesQuery(groupLabel(g.id), query));
  }, [groups, query]);

  // 订阅进度通知
  useEffect(() => {
    const bridge = getBridge();
    if (!bridge) return;
    const unsub = bridge.on("backup.progress", (p: any) => {
      setProgress(p);
    });
    return unsub;
  }, []);

  // ref 跟踪最新 selected set，消除闭包快照导致的并发覆盖（修 #4）。
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const toggleGroup = useCallback(
    async (id: string, checked: boolean) => {
      const prev = selectedRef.current;
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      selectedRef.current = next;
      setSelected(next); // 乐观更新
      try {
        // 走 hubRequest('settings.setGlobalParam') 触发 broadcastPrefChanged，让 Chat / Hub 跨窗口同步
        await hubRequest("settings.setGlobalParam", {
          key: "backup.selectedGroups",
          value: Array.from(next).join(","),
        });
      } catch (e) {
        // 写入失败：回滚到 prev（原代码无 try/catch，reject 变成未处理 Promise rejection）（修 #7）。
        selectedRef.current = prev;
        setSelected(prev);
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
      }
    },
    [toast],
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
      }>("backup.now", { groups: Array.from(selectedRef.current) });
      if (res?.success) {
        toast.success(
          getString("hub-settings-backup-success", {
            tables: String(res.tableCount ?? "?"),
          }),
        );
      } else {
        toast.error(res?.error || getString("ux3-settings-backup-failed"));
      }
    } catch (e) {
      toast.error(toErrorMessage(e, getString("ux3-settings-backup-failed")));
    } finally {
      setWorking(false);
      setProgress(null);
    }
  }, [toast]);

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
        { groups: Array.from(selectedRef.current) },
      );
      if (res?.success) {
        // 恢复成功用专用文案（之前误用"已保存"，修 UX-L11）
        toast.success(getString("hub-settings-backup-restored"));
      } else {
        toast.error(res?.error || getString("ux3-settings-restore-failed"));
      }
    } catch (e) {
      toast.error(toErrorMessage(e, getString("ux3-settings-restore-failed")));
    } finally {
      setWorking(false);
      setProgress(null);
    }
  }, [confirm, toast]);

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
        // 删除成功用专用文案（之前误用"已保存"，修 UX-L11）
        toast.success(getString("hub-settings-backup-deleted"));
      } else {
        toast.error(res?.error || getString("ux3-settings-delete-failed"));
      }
    } catch (e) {
      toast.error(toErrorMessage(e, getString("ux3-settings-delete-failed")));
    } finally {
      setWorking(false);
    }
  }, [confirm, toast]);

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-backup">
        <SettingsSectionHeader
          title={getString("hub-settings-section-backup")}
          desc={getString("hub-settings-desc-backup")}
        />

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
            {loadError ? (
              <EmptyState title={getString("hub-settings-load-failed")} desc={loadError} />
            ) : loading ? (
              <SectionLoading />
            ) : (
              <div className="hub-backup-groups">
                {visibleGroups.map((g) => (
                  <label className="hub-backup-group" key={g.id}>
                    <Toggle
                      checked={selected.has(g.id)}
                      onChange={(v) => toggleGroup(g.id, v)}
                      ariaLabel={groupLabel(g.id)}
                    />
                    <span>{highlight(groupLabel(g.id))}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {progress && (
          <div
            className="hub-settings-restart-hint"
            role="status"
            aria-live="polite"
          >
            {working && <Spinner size={14} />}
            {progress.msg || progress.stage}
            {progress.pct != null ? ` (${progress.pct}%)` : ""}
          </div>
        )}

        <div className="hub-settings-actions">
          <Button
            variant="outline"
            size="sm"
            onClick={handleBackup}
            disabled={working || selected.size === 0}
          >
            {getString("pref-webdav-backup-now")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRestore}
            disabled={working || selected.size === 0}
          >
            {getString("pref-webdav-backup-restore")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDelete}
            disabled={working}
          >
            {getString("pref-webdav-backup-delete")}
          </Button>
        </div>
      </section>
    </ErrorBoundary>
  );
}
