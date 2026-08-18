/**
 * ModelDialog — Add / Edit model dialog（弹窗化模型编辑)
 *
 * 设计要点：
 *  - 双模式：mode="add" / mode="edit"
 *  - 复用 ModelDetailPage 的 draft + optimistic update + rollback 逻辑
 *  - Footer：Cancel (outline) + Delete (ghost icon, edit only) + Confirm (default)
 *  - Provider 字段仅在 add 模式可选，edit 模式 disabled
 *  - Capabilities：translation / chat / agent / vision 四选 Toggle 列表
 */

import { Card } from "@/components/ui/card";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { getString } from "../../../utils/locale";
import { hubRequest } from "../../../utils/hubBridge";
import { toErrorMessage } from "../../../utils/error";
import { useToast } from "@/components/ui/Toast";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { Toggle } from "@/components/ui/switch";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/Badge";
import Button from "@/components/ui/button";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../../utils/iconSizes";
import {
  PlusIconSvg,
  TrashIconSvg,
  CheckIconSvg,
} from "./icons";

export interface ModelRow {
  id: string;
  providerId: string;
  name: string;
  modelId: string;
  adapter: string;
  baseUrl: string;
  apiKey: string;
  temperature: number;
  contextWindow: number;
  maxOutputTokens?: number;
  thinkingEnabled: boolean;
  thinkingModel: string;
  supportsVision: boolean;
  capabilities: string[];
}

export interface ProviderRow {
  id: string;
  name: string;
  adapter: string;
  baseUrl: string;
  apiKey: string;
  isPreset: boolean;
  authMode?: string;
  recommendedModels?: string[];
}

interface ModelDialogProps {
  mode: "add" | "edit";
  model?: ModelRow | null;
  providers: ProviderRow[];
  defaultProviderId?: string;
  onClose: () => void;
  onCommitField?: (model: ModelRow, field: string, value: any) => Promise<void>;
  onAddModel: (payload: {
    providerId: string;
    modelId: string;
    name: string;
    capabilities: string[];
  }) => Promise<{ success: boolean; id: string }>;
  onDelete?: () => void;
}

const CAPABILITY_FEATURES = [
  "translation",
  "chat",
  "agent",
  "vision",
] as const;

const FEATURE_LABEL_KEY: Record<string, string> = {
  translation: "hub-settings-section-translation",
  chat: "hub-settings-section-chat",
  agent: "hub-settings-section-agent",
  vision: "hub-settings-section-vision",
};

function capabilityLabel(c: string): string {
  const key = FEATURE_LABEL_KEY[c];
  return key ? getString(key) : c;
}

/** 行内 "已保存" 反馈（绿色 ✓ Saved)。 */
function SaveMark(): React.ReactElement {
  return (
    <span className="hub-api-key-saved" role="status">
      <CheckIconSvg size={ICON.sm} />
      {getString("hub-settings-saved")}
    </span>
  );
}

export function ModelDialog({
  mode,
  model,
  providers,
  defaultProviderId,
  onClose,
  onCommitField,
  onAddModel,
  onDelete,
}: ModelDialogProps): React.ReactElement {
  const toast = useToast();

  // 初始化 draft
  const getInitialDraft = useCallback((): ModelRow => {
    if (mode === "edit" && model) {
      return { ...model };
    }
    return {
      id: "",
      providerId: defaultProviderId ?? providers[0]?.id ?? "",
      name: "",
      modelId: "",
      adapter: "",
      baseUrl: "",
      apiKey: "",
      temperature: 0.7,
      contextWindow: 8192,
      maxOutputTokens: undefined,
      thinkingEnabled: false,
      thinkingModel: "",
      supportsVision: false,
      capabilities: ["chat"],
    };
  }, [mode, model, defaultProviderId, providers]);

  const [draft, setDraft] = useState<ModelRow>(getInitialDraft);
  const [savedField, setSavedField] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  const saveTimer = useRef<number | null>(null);

  // draft 随 model/defaultProviderId 变化重置
  useEffect(() => {
    setDraft(getInitialDraft());
  }, [getInitialDraft]);

  useEffect(() => {
    if (savedField === null) return;
    const t = setTimeout(() => setSavedField(null), 1200);
    return () => clearTimeout(t);
  }, [savedField]);

  const commitField = useCallback(
    async (patch: Partial<ModelRow>) => {
      if (committing) return;
      const prev = { ...draft };
      const next = { ...draft, ...patch };
      setDraft(next);
      if (mode === "add") return; // Add mode: local draft only, backend commit on Confirm
      setCommitting(true);
      try {
        await onCommitField?.(next, Object.keys(patch)[0], Object.values(patch)[0]);
        setSavedField(Object.keys(patch)[0]);
      } catch (e) {
        setDraft(prev); // rollback
        throw e;
      } finally {
        setCommitting(false);
      }
    },
    [draft, onCommitField, mode],
  );

  const handleAdd = useCallback(async () => {
    if (!draft.providerId || !draft.modelId || !draft.name) {
      toast.error("Please fill in all required fields");
      return;
    }
    setCommitting(true);
    try {
      const res = await onAddModel({
        providerId: draft.providerId,
        modelId: draft.modelId,
        name: draft.name,
        capabilities: draft.capabilities ?? [],
      }) as { success: boolean; id: string; error?: string };
      if (res.success) {
        toast.success(getString("hub-settings-saved"));
        onClose();
      } else {
        toast.error(res.error || "Failed to add model");
      }
    } catch (e) {
      toast.error(toErrorMessage(e, "Failed to add model"));
    } finally {
      setCommitting(false);
    }
  }, [draft, onAddModel, onClose, toast]);

  const handleDelete = useCallback(async () => {
    if (!onDelete) return;
    await onDelete();
    onClose();
  }, [onDelete, onClose]);

  const toggleCap = useCallback((feat: string, on: boolean) => {
    setDraft((prev) => {
      const caps = new Set(prev.capabilities ?? []);
      on ? caps.add(feat) : caps.delete(feat);
      return { ...prev, capabilities: Array.from(caps) };
    });
  }, []);

  const providerOptions = providers.map((p) => ({
    value: p.id,
    label: p.name,
  }));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === "add"
              ? getString("hub-settings-model-add-title")
              : getString("hub-settings-model-edit-title")}
          </DialogTitle>
        </DialogHeader>

        <div className="hub-model-dialog-form">
          {/* Provider (add only) */}
          {mode === "add" && (
            <label className="hub-settings-form-row">
              <span className="hub-settings-form-label">
                {getString("hub-settings-section-providers")}
              </span>
              <Select
                className="hub-settings-form-select"
                value={draft.providerId}
                onChange={(v) => commitField({ providerId: v })}
                options={providerOptions}
              />
            </label>
          )}

          {/* Name */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-display-name-label")}
            </span>
            <Input
              value={draft.name}
              onChange={(e) =>
                setDraft((d) => ({ ...d, name: e.target.value }))
              }
              onBlur={() => commitField({ name: draft.name })}
            />
            {savedField === "name" && <SaveMark />}
          </label>

          {/* Model ID */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("hub-settings-model-id")}
            </span>
            <Input
              value={draft.modelId}
              onChange={(e) =>
                setDraft((d) => ({ ...d, modelId: e.target.value }))
              }
              onBlur={() => commitField({ modelId: draft.modelId })}
            />
            {savedField === "modelId" && <SaveMark />}
          </label>

          {/* Temperature */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-temperature-label")}
            </span>
            <NumberField
              value={draft.temperature}
              onChange={(v: number | undefined) =>
                commitField({ temperature: Number(v) })
              }
              min={0}
              max={2}
              step={0.1}
            />
            {savedField === "temperature" && <SaveMark />}
          </label>

          {/* Context Window */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-context-window-label")}
            </span>
            <NumberField
              value={draft.contextWindow}
              onChange={(v: number | undefined) =>
                commitField({ contextWindow: Number(v) })
              }
              min={1024}
              max={2000000}
              step={1024}
            />
            {savedField === "contextWindow" && <SaveMark />}
          </label>

          {/* Max Output Tokens */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-max-output-tokens-label")}
            </span>
            <NumberField
              value={draft.maxOutputTokens ?? 0}
              onChange={(v: number | undefined) =>
                commitField({
                  maxOutputTokens: Number(v) ? Number(v) : undefined,
                })
              }
              min={0}
              max={2000000}
              step={1024}
            />
            {savedField === "maxOutputTokens" && <SaveMark />}
          </label>

          {/* Thinking Model */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-thinking-model-label")}
            </span>
            <Input
              value={draft.thinkingModel}
              onChange={(e) =>
                setDraft((d) => ({ ...d, thinkingModel: e.target.value }))
              }
              onBlur={() => commitField({ thinkingModel: draft.thinkingModel })}
            />
            {savedField === "thinkingModel" && <SaveMark />}
          </label>

          {/* Thinking Enabled */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-thinking-enabled")}
            </span>
            <Toggle
              checked={!!draft.thinkingEnabled}
              onChange={(v) => commitField({ thinkingEnabled: v })}
              ariaLabel={getString("pref-model-thinking-enabled")}
            />
          </label>

          {/* Supports Vision */}
          <label className="hub-settings-form-row">
            <span className="hub-settings-form-label">
              {getString("pref-model-supports-vision-label")}
            </span>
            <Toggle
              checked={!!draft.supportsVision}
              onChange={(v) => commitField({ supportsVision: v })}
              ariaLabel={getString("pref-model-supports-vision-label")}
            />
          </label>

          {/* Capabilities */}
          <Card className="hub-settings-caps">
            <div className="hub-settings-caps-title">
              {getString("hub-settings-model-capabilities")}
            </div>
            <div className="hub-settings-caps-grid">
              {CAPABILITY_FEATURES.map((feat) => (
                <label key={feat} className="hub-settings-cap">
                  <Toggle
                    checked={(draft.capabilities ?? []).includes(feat)}
                    onChange={(v) => toggleCap(feat, v)}
                    ariaLabel={getString(FEATURE_LABEL_KEY[feat])}
                  />
                  <span>{capabilityLabel(feat)}</span>
                </label>
              ))}
            </div>
          </Card>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            {getString("hub-settings-model-detail-back")}
          </Button>
          {mode === "edit" && onDelete && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDelete}
              className="hub-settings-delete"
            >
              <TrashIconSvg size={ICON.base} />
              {getString("hub-settings-delete")}
            </Button>
          )}
          <Button
            variant="default"
            size="sm"
            onClick={mode === "add" ? handleAdd : () => onClose()}
            disabled={committing}
          >
            {committing ? (
              <Spinner size={14} />
            ) : (
              getString("hub-settings-save")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
