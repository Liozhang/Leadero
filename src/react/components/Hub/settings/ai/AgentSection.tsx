/**
 * AgentSection — agent.subAgentMaxConcurrent + soul 选择器。
 * 消费时机：A 类（constants.ts:23 getSubAgentMaxConcurrent 每次读；soul 切换实时)。
 *
 * Soul 列表从 SoulManager.listVisibleSouls() 拉（通过 soul.list bridge case)，
 * 切换走 soul.switchSoul。SoulManager 的实现会即时更新活跃 soul。
 *
 * 注：完整的 Agent CRUD UI（agent 列表 + 详情 modal) 属 Phase 后续工作，
 * 这里只迁全局参数 + soul 选择这两个轻量字段。
 */
import { Card } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/LoadingState";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { getString } from "../../../../utils/locale";
import ErrorBoundary from "@/components/ui/ErrorBoundary";
import { SettingsSectionHeader } from "../shared/SectionHeader";
import { NumberField } from "../shared/PrefFields";
import { EmptyState } from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { hubRequest } from "../../../../utils/hubBridge";
import { toErrorMessage } from "../../../../utils/error";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import Button from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  TrashIconSvg,
  CheckIconSvg,
  PencilIconSvg,
} from "../shared/icons";
import { ICON } from "../../../../utils/iconSizes";

interface SoulConfig {
  id: string;
  name: string;
  // SoulConfig 真实字段是 personality（必填)，无 description。
  // UI 展示用 personality 作为副文本（SoulManager.listVisibleSouls 返回完整字段)。
  personality?: string;
}

interface AgentRow {
  id: string;
  name: string;
  description?: string;
  soulId: string;
  default?: boolean;
  tools?: string[];
}

/** 行内 "已保存" 反馈（绿色 ✓ Saved)。 */
function SaveMark(): React.ReactElement {
  return (
    <span className="hub-field-saved" role="status">
      <CheckIconSvg size={ICON.sm} />
      {getString("hub-settings-saved")}
    </span>
  );
}

/**
 * AgentDetailPage — Agent 详情/编辑页（Phase 2)。
 */
interface AgentDetailPageProps {
  agent: AgentRow;
  souls: SoulConfig[];
  onDelete: () => void;
  onCommitField: (agent: AgentRow, field: string, value: any) => Promise<void>;
}

function AgentDetailPage({
  agent,
  souls,
  onDelete,
  onCommitField,
}: AgentDetailPageProps): React.ReactElement {
  const [draft, setDraft] = useState<AgentRow>(agent);
  const [savedField, setSavedField] = useState<string | null>(null);

  useEffect(() => {
    if (savedField === null) return;
    const t = setTimeout(() => setSavedField(null), 1200);
    return () => clearTimeout(t);
  }, [savedField]);

  const commitField = async (field: string, value: any) => {
    const prevValue = (draft as any)[field];
    if (prevValue === value) return;
    setDraft((d) => ({ ...d, [field]: value }));
    try {
      await onCommitField(agent, field, value);
      setSavedField(field);
    } catch {
      // 回滚草稿即可；失败 toast 已由 onCommitField（hook 层）发出，此处不再
      // re-throw——调用方是 onBlur/onChange，重抛只会成为 unhandled rejection
      // （2026-08-25 审计批 B）。
      setDraft((d) => ({ ...d, [field]: prevValue }));
    }
  };

  const soulOptions = useMemo(() => {
    return souls.map((s) => ({ value: s.id, label: s.name }));
  }, [souls]);

  return (
    <div className="hub-settings-agent-detail">
      <div className="hub-settings-form">
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-display-name-label")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.name}
              spellCheck={false}
              onChange={(e) =>
                setDraft((d) => ({ ...d, name: e.target.value }))
              }
              onBlur={(e) => commitField("name", e.target.value)}
            />
            {savedField === "name" && <SaveMark />}
          </label>
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("hub-settings-agent-description")}
            </span>
            <Input
              className="hub-settings-form-input"
              type="text"
              value={draft.description ?? ""}
              spellCheck={false}
              onChange={(e) =>
                setDraft((d) => ({ ...d, description: e.target.value }))
              }
              onBlur={(e) => commitField("description", e.target.value)}
            />
            {savedField === "description" && <SaveMark />}
          </label>
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("hub-settings-section-soul")}
            </span>
            <Select
              className="hub-settings-form-select"
              options={soulOptions}
              value={draft.soulId}
              ariaLabel={getString("hub-settings-section-soul")}
              onChange={(v) => commitField("soulId", v)}
            />
          </label>
          <label className="hub-settings-form-row hub-settings-form-toggle">
            <span>{getString("hub-settings-agent-default")}</span>
            <Toggle
              checked={!!draft.default}
              ariaLabel={getString("hub-settings-agent-default")}
              onChange={(v) => commitField("default", v)}
            />
          </label>
          <label className="hub-settings-form-field">
            <span className="hub-settings-form-label">
              {getString("hub-settings-agent-tools")}
            </span>
            <Textarea
              className="hub-settings-form-textarea"
              rows={3}
              value={(draft.tools ?? []).join(", ")}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  tools: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                }))
              }
              onBlur={(e) =>
                commitField(
                  "tools",
                  e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                )
              }
            />
            {savedField === "tools" && <SaveMark />}
          </label>
        </div>
      </div>
    );
}

export function AgentSection(): React.ReactElement {
  const [souls, setSouls] = useState<SoulConfig[]>([]);
  const [activeSoul, setActiveSoul] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  const visibleSouls = useMemo(() => {
    return souls;
  }, [souls]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, active] = await Promise.all([
          hubRequest<SoulConfig[]>("soul.list"),
          hubRequest<string>("soul.getActive"),
        ]);
        if (cancelled) return;
        setSouls(list ?? []);
        setActiveSoul(active ?? "");
      } catch (e) {
        if (!toast) return;
        toast.error(toErrorMessage(e, getString("hub-settings-load-failed")));
      } finally {
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchSoul = useCallback(
    async (id: string) => {
      if (id === activeSoul) return;
      try {
        await hubRequest("soul.switchSoul", { id });
        setActiveSoul(id);
        toast.success(getString("hub-settings-saved"));
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-switch-failed")));
      }
    },
    [activeSoul, toast],
  );

  // ---- Agent CRUD (Phase 2) ----
  const refreshAgents = useCallback(async () => {
    try {
      const list = await hubRequest<AgentRow[]>("agent.listAgents");
      setAgents(list ?? []);
    } catch (e) {
      toast.error(toErrorMessage(e, getString("hub-settings-load-failed")));
    }
  }, [toast]);

  useEffect(() => {
    refreshAgents();
  }, [refreshAgents]);

  const commitAgentField = useCallback(
    async (agent: AgentRow, field: string, value: any) => {
      const patch: Record<string, any> = { [field]: value };
      try {
        await hubRequest("agent.updateAgent", {
          id: agent.id,
          patch,
        });
        setAgents((prev) =>
          prev.map((a) => (a.id === agent.id ? { ...a, [field]: value } : a)),
        );
      } catch (e) {
        toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
        throw e;
      }
    },
    [toast],
  );

  const deleteAgent = useCallback(
    async (agent: AgentRow) => {
      const ok = await confirm({
        title: getString("hub-settings-section-agent"),
        message: getString("hub-settings-delete-confirm", {
          name: agent.name,
        }),
        danger: true,
      });
      if (!ok) return;
      try {
        await hubRequest("agent.removeAgent", { id: agent.id });
        toast.success(getString("hub-settings-removed"));
        setEditingAgentId(null);
        await refreshAgents();
      } catch (e) {
        toast.error(toErrorMessage(e, getString("ux3-settings-delete-failed")));
      }
    },
    [confirm, toast, refreshAgents],
  );

  const createAgent = useCallback(async () => {
    try {
      const id = `agent_${Date.now()}`;
      // Use a stable sequential suffix so renamed/ deleted agents don't cause
      // "New Agent 3" to reappear after "New Agent 3" was deleted. Only names
      // that exactly reconstruct the localized default name count — a user
      // rename like "Claude 3.7 分析" or "年报 2024" must not inflate the suffix.
      const nextNum =
        agents.reduce((max, a) => {
          const m = a.name.match(/(\d+)\s*$/);
          if (
            m &&
            a.name ===
              getString("hub-settings-agent-new-default-name", { id: m[1] })
          ) {
            return Math.max(max, parseInt(m[1], 10));
          }
          return max;
        }, 0) + 1;
      await hubRequest("agent.addAgent", {
        id,
        name: getString("hub-settings-agent-new-default-name", {
          id: String(nextNum),
        }),
        soulId: souls[0]?.id ?? "",
        level: "custom",
      });
      toast.success(getString("hub-settings-saved"));
      await refreshAgents();
      setEditingAgentId(id);
    } catch (e) {
      toast.error(toErrorMessage(e, getString("hub-settings-save-failed")));
    }
  }, [souls, agents, toast, refreshAgents]);

  const visibleAgents = useMemo(() => {
    return agents;
  }, [agents]);

  const editingAgent = agents.find((a) => a.id === editingAgentId) ?? null;

  return (
    <ErrorBoundary>
      <section className="hub-settings-view hub-settings-agent">
        <SettingsSectionHeader
          title={getString("hub-settings-section-agent")}
        />

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-global")}
          </div>
          <div className="hub-settings-card-body">
            <NumberField
              prefKey="agent.subAgentMaxConcurrent"
              labelKey="pref-agent-subagent-max-concurrent-label"
              descKey="pref-agent-subagent-max-concurrent-desc"
              defaultValue={3}
              min={1}
              max={10}
              step={1}
            />
          </div>
        </Card>

        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-soul")}
          </div>
          <div className="hub-settings-card-body">
            {loading ? (
              <LoadingState />
            ) : visibleSouls.length === 0 ? (
              <EmptyState className="usage-empty-compact" desc={getString("hub-settings-no-souls")} />
            ) : (
              <div className="hub-soul-list">
                {visibleSouls.map((soul) => {
                  const isActive = soul.id === activeSoul;
                  return (
                    <Button
                      variant="ghost"
                      size="sm"
                      key={soul.id}
                      className={`hub-soul-item${isActive ? " is-active" : ""}`}
                      onClick={() => switchSoul(soul.id)}
                    >
                      <span className="hub-soul-item-name">{soul.name}</span>
                      {soul.personality && (
                        <span className="hub-soul-item-desc">
                          {soul.personality}
                        </span>
                      )}
                      {isActive && (
                        <span className="hub-status" data-tone="brand">
                          <span className="hub-status-dot" aria-hidden="true" />
                          {getString("hub-settings-soul-active")}
                        </span>
                      )}
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        {/* Agent CRUD (Phase 2) */}
        <Card className="hub-settings-card">
          <div className="hub-settings-card-title">
            {getString("hub-settings-section-agent")}
          </div>
          <div className="hub-settings-card-body">
            <Dialog
              open={!!editingAgent}
              onOpenChange={(open) => !open && setEditingAgentId(null)}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    {editingAgent
                      ? editingAgent.name
                      : getString("hub-settings-section-agent")}
                  </DialogTitle>
                </DialogHeader>
                {editingAgent && (
                  <DialogBody>
                    <AgentDetailPage
                      key={editingAgent.id}
                      agent={editingAgent}
                      souls={souls}
                      onDelete={() => deleteAgent(editingAgent)}
                      onCommitField={commitAgentField}
                    />
                  </DialogBody>
                )}
                <DialogFooter>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingAgentId(null)}
                  >
                    {getString("common-cancel")}
                  </Button>
                  {editingAgent && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => deleteAgent(editingAgent)}
                    >
                      <TrashIconSvg size={ICON.base} />
                      {getString("hub-settings-delete")}
                    </Button>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
            {agents.length === 0 ? (
              <EmptyState className="usage-empty-compact" desc={getString("hub-settings-no-agents")} />
            ) : (
              <div className="hub-agent-list">
                {visibleAgents.map((a) => (
                  <div className="hub-agent-item" key={a.id}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="hub-agent-item-name"
                      onClick={() => setEditingAgentId(a.id)}
                    >
                      {a.name}
                    </Button>
                    {a.description && (
                      <span className="hub-agent-item-desc">
                        {a.description}
                      </span>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditingAgentId(a.id)}
                      tooltip={getString("common-edit")}
                      aria-label={getString("common-edit")}
                    >
                      <PencilIconSvg size={ICON.base} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="hub-settings-card-actions">
            <Button
              variant="outline"
              size="sm"
              onClick={createAgent}
              disabled={souls.length === 0}
            >
              {getString("hub-settings-agent-create")}
            </Button>
          </div>
        </Card>
      </section>
    </ErrorBoundary>
  );
}
