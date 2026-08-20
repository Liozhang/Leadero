/**
 * TaskContextPanel — lightweight research-context manager (X3).
 *
 * Lists active task contexts, supports creating new ones (zero required
 * fields beyond a label), closing, and shows link counts. This is the
 * minimal UI for the TaskContextStore — the loose, scale-aware container
 * that bundles the entities (items/notes/sessions/domains/protocols)
 * involved in one piece of research work.
 *
 * Progressive disclosure: only active contexts shown by default; closed
 * ones hidden. Creating takes a label + optional scale dropdown.
 */
import React, { useCallback, useEffect, useState } from "react";
import { bridgeRequest } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { PlusIconSvg, CheckIconSvg, XIconSvg } from "../../utils/icons";
import { Zap, Circle, RefreshCw, Diamond } from "lucide-react";
import { ICON } from "../../utils/iconSizes";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import Button from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import EmptyState from "@/components/ui/EmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { toErrorMessage } from "../../utils/error";

interface TaskContextItem {
  id: string;
  label: string;
  scale: string;
  status: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

/* scale 指示图标（原 Unicode 字形 ⚡◯⟳◆ 随宿主字体漂移，换 lucide 统一渲染） */
const SCALE_ICONS: Record<string, React.FC<{ size?: number | string }>> = {
  ephemeral: Zap,
  short: Circle,
  reusable: RefreshCw,
  long: Diamond,
};

function ScaleIcon({ scale }: { scale: string }): React.ReactElement {
  const Cmp = SCALE_ICONS[scale] ?? Circle;
  return <Cmp size={ICON.sm} />;
}

export function TaskContextPanel(): React.ReactElement {
  const toast = useToast();
  const [contexts, setContexts] = useState<TaskContextItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newScale, setNewScale] = useState("short");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await bridgeRequest<TaskContextItem[]>(
        "taskContext.list",
        "active",
      );
      setContexts(list || []);
    } catch (e: unknown) {
      setContexts([]);
      toast.error(toErrorMessage(e, getString("hub-settings-operation-failed")));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    const label = newLabel.trim();
    if (!label) return;
    setCreating(true);
    try {
      await bridgeRequest("taskContext.create", { label, scale: newScale });
      setNewLabel("");
      setNewScale("short");
      setShowCreate(false);
      await load();
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, getString("hub-settings-operation-failed")));
    } finally {
      setCreating(false);
    }
  };

  const handleClose = async (id: string) => {
    try {
      await bridgeRequest("taskContext.updateStatus", {
        contextId: id,
        status: "closed",
      });
      await load();
    } catch (e: unknown) {
      toast.error(toErrorMessage(e, getString("hub-settings-operation-failed")));
    }
  };

  return (
    <div className="flex flex-col gap-[var(--space-2)]">
      <div className="flex items-center justify-between">
        <h2 className="font-sans text-[length:var(--text-2xs)] font-medium text-[color:var(--fill-secondary)] uppercase tracking-[var(--tracking-wider)] m-0">
          {getString("taskcontext-title")}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          className="hub-taskcontext-add"
          onClick={() => setShowCreate(!showCreate)}
          aria-label={getString("taskcontext-create")}
          tooltip={getString("taskcontext-create")}
        >
          <PlusIconSvg size={ICON.sm} />
        </Button>
      </div>

      {showCreate && (
        <div className="flex gap-[var(--space-1)] items-center">
          <Input
            type="text"
            className="flex-1"
            placeholder={getString("taskcontext-label-placeholder")}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreate();
            }}
            autoFocus
          />
          <Select
            className="hub-taskcontext-scale"
            value={newScale}
            onChange={setNewScale}
            ariaLabel={getString("taskcontext-scale")}
            options={[
              {
                value: "ephemeral",
                label: getString("taskcontext-scale-ephemeral"),
              },
              {
                value: "short",
                label: getString("taskcontext-scale-short"),
              },
              {
                value: "reusable",
                label: getString("taskcontext-scale-reusable"),
              },
              {
                value: "long",
                label: getString("taskcontext-scale-long"),
              },
            ]}
          />
          <Button
            variant="ghost"
            size="icon"
            className="hub-taskcontext-confirm"
            onClick={handleCreate}
            disabled={!newLabel.trim() || creating}
            aria-label={getString("common-confirm")}
          >
            <CheckIconSvg size={ICON.sm} />
          </Button>
        </div>
      )}

      {loading ? (
        <EmptyState busy icon={<Spinner size={16} />} />
      ) : contexts.length === 0 ? (
        <EmptyState title={getString("taskcontext-empty")} />
      ) : (
        <Card as="ul" className="list-none m-0 p-0 hub-card">
          {contexts.map((ctx) => (
            <li
              key={ctx.id}
              className="flex items-center gap-[var(--space-1-5)] py-[var(--space-1)] px-[var(--space-2)] min-h-[var(--row-height-sm)] not-first:border-t not-first:border-[var(--fill-quinary)]"
            >
              <span
                className="text-[color:var(--fill-tertiary)] shrink-0"
                title={getString(`taskcontext-scale-${ctx.scale}`)}
              >
                <ScaleIcon scale={ctx.scale} />
              </span>
              <span className="flex-1 text-[length:var(--text-sm)] text-[color:var(--fill-primary)] overflow-hidden text-ellipsis whitespace-nowrap">
                {ctx.label}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="flex items-center justify-center w-[var(--icon-lg)] h-[var(--icon-lg)]"
                onClick={() => void handleClose(ctx.id)}
                tooltip={getString("taskcontext-close")}
                aria-label={getString("taskcontext-close")}
              >
                <XIconSvg size={ICON.xs} />
              </Button>
            </li>
          ))}
        </Card>
      )}
    </div>
  );
}
