/**
 * CronManagerPanel — Hub Settings 内的定时任务管理面板。
 *
 * 替代原独立 cron 窗口（cronDialog.xhtml）。通过 Hub bridge RPC
 * （cron.list/create/update/delete/run）调 CronScheduler。
 *
 * 功能：列表/创建/启用禁用/删除/立即运行。
 */
import React, { useCallback, useEffect, useState } from "react";
import { bridgeRequest } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { PlusIconSvg, PlayIconSvg, TrashIconSvg } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { Checkbox } from "@/components/ui/checkbox";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/Toast";
import { toErrorMessage } from "../../utils/error";

interface CronJob {
  id: string;
  name: string;
  enabled: boolean;
  description?: string;
  schedule: { kind: string; expr?: string; delayMinutes?: number };
  payload: { message?: string; soulId?: string };
  createdAt: number;
  updatedAt: number;
}

export function CronManagerPanel(): React.ReactElement {
  const toast = useToast();
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSchedule, setNewSchedule] = useState("0 * * * *");
  const [newMessage, setNewMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await bridgeRequest<CronJob[]>("cron.list");
      setJobs(list || []);
    } catch (e: unknown) {
      setError(toErrorMessage(e, "failed"));
      setJobs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || !newSchedule.trim()) return;
    setCreating(true);
    try {
      await bridgeRequest("cron.create", {
        name,
        enabled: true,
        schedule: { kind: "cron", expr: newSchedule.trim() },
        payload: {
          kind: "agentTurn",
          message: newMessage.trim() || `Run ${name}`,
        },
      });
      setNewName("");
      setNewSchedule("0 * * * *");
      setNewMessage("");
      setShowCreate(false);
      await load();
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, "Operation failed"));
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
      toast.error(toErrorMessage(e, "Operation failed"));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await bridgeRequest("cron.delete", { id });
      await load();
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, "Operation failed"));
    }
  };

  const handleRun = async (id: string) => {
    try {
      await bridgeRequest("cron.run", { id });
      toast.success(getString("cron-run-now-done"));
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, "Operation failed"));
    }
  };

  return (
    <div className="hub-cron-manager">
      <div className="hub-cron-header">
        <h3 className="hub-cron-title">{getString("cron-panel-title")}</h3>
        <Button
          variant="ghost"
          size="icon"
          className="hub-cron-add"
          onClick={() => setShowCreate(!showCreate)}
          aria-label={getString("cron-btn-add")}
          tooltip={getString("cron-btn-add")}
        >
          <PlusIconSvg size={ICON.sm} />
        </Button>
      </div>

      {showCreate && (
        <div className="hub-cron-create">
          <Input
            type="text"
            className="hub-cron-input"
            placeholder={getString("cron-name-placeholder")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Input
            type="text"
            className="hub-cron-input hub-cron-schedule-input"
            placeholder="0 * * * *"
            value={newSchedule}
            onChange={(e) => setNewSchedule(e.target.value)}
            title={getString("cron-schedule-hint")}
          />
          <Input
            type="text"
            className="hub-cron-input"
            placeholder={getString("cron-message-placeholder")}
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
          />
          <Button
            variant="ghost"
            size="sm"
            className="hub-cron-confirm"
            onClick={handleCreate}
            disabled={!newName.trim() || !newSchedule.trim() || creating}
          >
            {getString("cron-btn-add")}
          </Button>
        </div>
      )}

      {loading ? (
        <div className="hub-cron-loading">{getString("common-loading")}</div>
      ) : error ? (
        <div className="hub-cron-error">{getString("cron-load-failed")}</div>
      ) : jobs.length === 0 ? (
        <div className="hub-cron-empty">{getString("cron-empty")}</div>
      ) : (
        <ul className="hub-cron-list">
          {jobs.map((job) => (
            <li
              key={job.id}
              className={`hub-cron-item${job.enabled ? "" : " is-disabled"}`}
            >
              <label className="hub-cron-toggle">
                <Checkbox
                  checked={job.enabled}
                  onChange={() => void handleToggle(job)}
                />
                <span className="hub-cron-item-name">{job.name}</span>
              </label>
              <span className="hub-cron-item-schedule">
                {job.schedule?.expr || job.schedule?.kind || "—"}
              </span>
              <div className="hub-cron-item-actions">
                <Button
                  variant="ghost"
                  size="icon"
                  className="hub-cron-action-btn"
                  onClick={() => void handleRun(job.id)}
                  tooltip={getString("cron-run-now")}
                  aria-label={getString("cron-run-now")}
                >
                  <PlayIconSvg size={ICON.xs} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hub-cron-action-btn hub-cron-delete-btn"
                  onClick={() => void handleDelete(job.id)}
                  tooltip={getString("cron-btn-delete")}
                  aria-label={getString("cron-btn-delete")}
                >
                  <TrashIconSvg size={ICON.xs} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
